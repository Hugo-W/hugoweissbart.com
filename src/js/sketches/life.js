// Conway's Game of Life on a torus. Newborn cells in the accent colour,
// survivors in ink. Click/drag: draw cells. Reseeds when the soup settles.
export function life({ cell = 6 } = {}) {
  let cols, rows, g, born, still = 0, acc = 0;
  const init = (s) => {
    cols = Math.max(10, Math.floor(s.w / cell)); rows = Math.max(10, Math.floor(s.h / cell));
    g = Uint8Array.from({ length: cols * rows }, () => (Math.random() < 0.27 ? 1 : 0));
    born = new Uint8Array(cols * rows); still = 0;
  };
  const poke = (s) => {
    const x = Math.floor(s.mouse.x / cell), y = Math.floor(s.mouse.y / cell);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = (x + dx + cols) % cols, Y = (y + dy + rows) % rows;
      if (Math.random() < 0.6) { g[Y * cols + X] = 1; born[Y * cols + X] = 1; }
    }
    still = 0;
  };
  const step = () => {
    const n = new Uint8Array(cols * rows); let changed = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
        if (dx || dy) k += g[((y + dy + rows) % rows) * cols + (x + dx + cols) % cols];
      const i = y * cols + x, v = k === 3 || (k === 2 && g[i]) ? 1 : 0;
      born[i] = v && !g[i] ? 1 : 0;
      if (v !== g[i]) changed++;
      n[i] = v;
    }
    g = n; still = changed < cols * rows * 0.002 ? still + 1 : 0;
  };
  return {
    setup: init, resize: init, stillFrames: 120,
    press: poke,
    draw(s, dt) {
      if (s.mouse.down) poke(s);
      acc += 1;
      if (acc % 4 === 0) { step(); if (still > 40) init(s); } // ~15 generations/s
      const { ctx, w, h, colors: c } = s;
      ctx.clearRect(0, 0, w, h);
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? c.accent : c.fg; ctx.globalAlpha = pass ? 1 : 0.8;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          if (g[i] && !!born[i] === !!pass) ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
