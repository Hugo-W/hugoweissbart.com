// Elementary 1D cellular automaton (Wolfram rules), one row per step,
// scrolling upward, ~30 rows/s. Started from a single cell; the rule changes
// by itself every two screenfuls. Click: pause / resume.
// Cheap: the history lives in a cols×rows bitmap that is scrolled by one
// pixel row per step and blitted scaled up, so each frame is one drawImage
// plus the two newest rows in the accent.
const RULES = [30, 90, 110, 54, 150, 126, 22, 182];
export function ca({ cell = 3 } = {}) {
  let cols, rows, cur, prev, buf, bx, row, r = 0, rule = RULES[0], ink, acc = 0, steps = 0, paused = false;
  const rgb = (css) => { const t = document.createElement("canvas").getContext("2d"); t.fillStyle = css; t.fillRect(0, 0, 1, 1); return t.getImageData(0, 0, 1, 1).data; };
  const init = (s) => {
    cols = Math.max(10, Math.floor(s.w / cell)); rows = Math.max(10, Math.floor(s.h / cell));
    cur = new Uint8Array(cols); cur[cols >> 1] = 1; prev = new Uint8Array(cols); steps = 0;
    buf = document.createElement("canvas"); buf.width = cols; buf.height = rows;
    bx = buf.getContext("2d"); row = bx.createImageData(cols, 1);
    ink = rgb(s.colors.fg);
  };
  const next = () => {
    const n = prev;
    for (let x = 0; x < cols; x++)
      n[x] = (rule >> (cur[(x + cols - 1) % cols] * 4 + cur[x] * 2 + cur[(x + 1) % cols])) & 1;
    prev = cur; cur = n;
    // scroll up one pixel, write the new row at the bottom
    bx.globalCompositeOperation = "copy";
    bx.drawImage(buf, 0, -1);
    bx.globalCompositeOperation = "source-over";
    const d = row.data;
    for (let x = 0; x < cols; x++) { d[x * 4] = ink[0]; d[x * 4 + 1] = ink[1]; d[x * 4 + 2] = ink[2]; d[x * 4 + 3] = cur[x] ? 205 : 0; }
    bx.putImageData(row, 0, rows - 1);
  };
  return {
    setup: init, resize: init, stillFrames: 150,
    theme(s) { ink = rgb(s.colors.fg); },
    press() { paused = !paused; },
    draw(s, dt) {
      if (paused) return; // canvas keeps the last frame; zero cost
      const { ctx, w, h, colors: c } = s;
      acc += Math.min(dt, 0.1) * 30;
      while (acc >= 1) { acc--; next(); steps++; }
      if (steps > rows * 2) { r = (r + 1) % RULES.length; rule = RULES[r]; init(s); }
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(buf, 0, 0, cols * cell, rows * cell);
      ctx.fillStyle = c.accent;
      for (const [k, rw] of [[1, cur], [2, prev]])
        for (let x = 0; x < cols; x++) if (rw[x]) ctx.fillRect(x * cell, (rows - k) * cell, cell, cell);
    },
  };
}
