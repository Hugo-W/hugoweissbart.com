// "game of life me": rasterise what is on screen (lib/raster.js), threshold it into cells and run Conway's Game of Life on the whole viewport
// as a full-screen overlay. Esc or click to leave. Newborn cells in the accent.
// Light on memory: two Uint8Arrays and one small ImageData, scaled by CSS.
import { palette, reduced } from "../lib/canvas.js";
import { rasterPage } from "../lib/raster.js";

const CELL = 3;

function snapshot(w, h) {
  const c = rasterPage(w, h), x = c.getContext("2d");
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
  if (reduced || document.getElementById("gol")) return;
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
  let dead = false, t0 = 0;
  const exit = () => { dead = true; clearTimeout(t0); cancelAnimationFrame(raf); removeEventListener("keydown", key); removeEventListener("resize", exit); cv.remove(); };
  const key = (e) => { if (e.key === "Escape") exit(); };
  addEventListener("keydown", key);
  addEventListener("resize", exit); // the snapshot is of the old viewport
  cv.addEventListener("click", exit);
  document.body.appendChild(cv);
  paint();
  const loop = (t) => {
    if (dead) return;
    if (t - last > 90) { last = t; step(); paint(); }
    raf = requestAnimationFrame(loop);
  };
  t0 = setTimeout(() => { raf = requestAnimationFrame(loop); }, 700); // let the page show for a beat first
}
