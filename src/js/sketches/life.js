// "game of life me": rasterise what is on screen (text, borders, canvases),
// threshold it into cells and run Conway's Game of Life on the whole viewport
// as a full-screen overlay. Esc or click to leave. Newborn cells in the accent.
// Light on memory: two Uint8Arrays and one small ImageData, scaled by CSS.
import { palette } from "../lib/canvas.js";

const CELL = 3;

function snapshot(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = "#000"; x.strokeStyle = "#000"; x.textBaseline = "alphabetic";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n; (n = walker.nextNode()); ) {
    const el = n.parentElement;
    if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName) || !n.nodeValue.trim()) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    x.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const m of n.nodeValue.matchAll(/\S+/g)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) continue;
      x.fillText(m[0], r.left, r.bottom - r.height * 0.22);
    }
  }
  for (const el of document.querySelectorAll("canvas, .frame, hr, .site-head, .site-foot")) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h) continue;
    if (el.tagName === "CANVAS") { try { x.drawImage(el, r.left, r.top, r.width, r.height); } catch {} continue; }
    x.lineWidth = 1.5; x.strokeRect(r.left, r.top, r.width, r.height);
  }
  const cols = Math.floor(w / CELL), rows = Math.floor(h / CELL);
  const d = x.getImageData(0, 0, cols * CELL, rows * CELL).data, g = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let a = 0;
    for (let v = 0; v < CELL; v++) for (let u = 0; u < CELL; u++) a += d[((j * CELL + v) * cols * CELL + i * CELL + u) * 4 + 3];
    g[j * cols + i] = a > 255 * CELL * CELL * 0.2 ? 1 : 0;
  }
  return { g, cols, rows };
}

export function gameOfLifeMe() {
  if (document.getElementById("gol")) return;
  const w = innerWidth, h = innerHeight;
  const { g: g0, cols, rows } = snapshot(w, h);
  let g = g0, n = new Uint8Array(g.length), born = new Uint8Array(g.length), gen = 0, last = 0, raf = 0;
  const cv = document.createElement("canvas");
  cv.id = "gol"; cv.width = cols; cv.height = rows;
  cv.style.cssText = `position:fixed;inset:0;width:100vw;height:100vh;z-index:9999;image-rendering:pixelated;cursor:pointer;background:${palette().bg}`;
  cv.title = "esc or click to exit";
  const x = cv.getContext("2d"), img = x.createImageData(cols, rows);
  const hex = (s) => { const t = document.createElement("canvas").getContext("2d"); t.fillStyle = s; t.fillRect(0, 0, 1, 1); return t.getImageData(0, 0, 1, 1).data; };
  const c = palette(), ink = hex(c.fg), acc = hex(c.accent), bg = hex(c.bg);
  const paint = () => {
    const p = img.data;
    for (let i = 0; i < g.length; i++) {
      const k = g[i] ? (born[i] ? acc : ink) : bg;
      p[i * 4] = k[0]; p[i * 4 + 1] = k[1]; p[i * 4 + 2] = k[2]; p[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  };
  const step = () => {
    for (let j = 0; j < rows; j++) {
      const up = ((j + rows - 1) % rows) * cols, mid = j * cols, dn = ((j + 1) % rows) * cols;
      for (let i = 0; i < cols; i++) {
        const l = (i + cols - 1) % cols, r = (i + 1) % cols;
        const k = g[up + l] + g[up + i] + g[up + r] + g[mid + l] + g[mid + r] + g[dn + l] + g[dn + i] + g[dn + r];
        const v = k === 3 || (k === 2 && g[mid + i]) ? 1 : 0;
        born[mid + i] = v && !g[mid + i] ? 1 : 0;
        n[mid + i] = v;
      }
    }
    [g, n] = [n, g]; gen++;
  };
  const exit = () => { cancelAnimationFrame(raf); removeEventListener("keydown", key); cv.remove(); };
  const key = (e) => { if (e.key === "Escape") exit(); };
  addEventListener("keydown", key);
  cv.addEventListener("click", exit);
  document.body.appendChild(cv);
  paint();
  const loop = (t) => {
    if (t - last > 90) { last = t; step(); paint(); }
    raf = requestAnimationFrame(loop);
  };
  setTimeout(() => { raf = requestAnimationFrame(loop); }, 700); // let the page show for a beat first
}
