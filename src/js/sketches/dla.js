// Diffusion-limited aggregation on a coarse grid: random walkers stick when
// they touch the crystal. Grows from the bottom edge (or from clicks).
// The newest cells are drawn in the accent colour and cool down to ink.
export function dla({ cell = 4, walkers = 400, seeds = "floor" } = {}) {
  let cols, rows, grid, age, ws, clock = 0, cells = [];
  const idx = (x, y) => y * cols + x;
  const stick = (x, y) => { grid[idx(x, y)] = 1; age[idx(x, y)] = ++clock; cells.push([x, y]); };
  const walker = () => ({ x: Math.floor(Math.random() * cols), y: Math.floor(Math.random() * rows * 0.6) });
  const init = (s) => {
    cols = Math.max(10, Math.floor(s.w / cell));
    rows = Math.max(10, Math.floor(s.h / cell));
    grid = new Uint8Array(cols * rows);
    age = new Uint32Array(cols * rows);
    cells = []; clock = 0;
    if (seeds === "floor") for (let x = 0; x < cols; x += 9) stick(x, rows - 1);
    else stick(Math.floor(cols / 2), Math.floor(rows / 2));
    ws = Array.from({ length: walkers }, walker);
  };
  const touching = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy;
      if ((dx || dy) && X >= 0 && Y >= 0 && X < cols && Y < rows && grid[idx(X, Y)]) return true;
    }
    return false;
  };
  return {
    setup: init, resize: init,
    stillFrames: 300,
    press(s) {
      const x = Math.floor(s.mouse.x / cell), y = Math.floor(s.mouse.y / cell);
      if (x >= 0 && y >= 0 && x < cols && y < rows) stick(x, y);
    },
    draw(s) {
      const { ctx, w, h, colors: c } = s;
      for (let it = 0; it < 60; it++) {
        for (const p of ws) {
          p.x += Math.floor(Math.random() * 3) - 1;
          p.y += Math.floor(Math.random() * 3) - 1 + (Math.random() < 0.08 ? 1 : 0); // slight gravity
          if (p.x < 0 || p.x >= cols || p.y < 0 || p.y >= rows) { Object.assign(p, walker()); continue; }
          if (!grid[idx(p.x, p.y)] && touching(p.x, p.y)) { stick(p.x, p.y); Object.assign(p, walker()); }
        }
      }
      if (cells.length > cols * rows * 0.22) init(s); // full: start over
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = c.fg;
      ctx.globalAlpha = 0.85;
      for (const [x, y] of cells) if (clock - age[idx(x, y)] > 120) ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
      ctx.fillStyle = c.accent;
      ctx.globalAlpha = 1;
      for (const [x, y] of cells) if (clock - age[idx(x, y)] <= 120) ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
      ctx.fillStyle = c.dim;
      ctx.globalAlpha = 0.5;
      for (const p of ws) ctx.fillRect(p.x * cell + cell / 2 - 0.5, p.y * cell + cell / 2 - 0.5, 1, 1);
      ctx.globalAlpha = 1;
    },
  };
}
