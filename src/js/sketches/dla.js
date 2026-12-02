// Diffusion-limited aggregation on a coarse grid: random walkers stick when
// they touch the crystal. Grows from the bottom edge (or from clicks).
// The newest cells are drawn in the accent colour and cool down to ink.
// Cheap: cooled cells are painted once into an offscreen layer (cells are
// appended in age order, so `inked` just walks forward); each frame is one
// drawImage + the young cells + the walkers.
export function dla({ cell = 4, walkers = 400, seeds = "floor" } = {}) {
  let cols, rows, grid, age, ws, clock = 0, cells = [], hold = 0, full = false, bb, layer, lx, inked = 0;
  const idx = (x, y) => y * cols + x;
  const stick = (x, y) => { bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)]; grid[idx(x, y)] = 1; age[idx(x, y)] = ++clock; cells.push([x, y]); };
  // Spawn away from the crystal (outside its bounding box + margin); spawning
  // on/next to it made walkers stick instantly and fill the top in a rush.
  const walker = () => {
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(Math.random() * cols), y = Math.floor(Math.random() * rows * (seeds === "floor" ? 0.6 : 1));
      if (x < bb[0] - 4 || x > bb[2] + 4 || y < bb[1] - 4 || y > bb[3] + 4) return { x, y };
    }
    full = true; // no free spawn space left: the crystal is done
    return { x: Math.floor(Math.random() * cols), y: 0 };
  };
  const init = (s) => {
    cols = Math.max(10, Math.floor(s.w / cell));
    rows = Math.max(10, Math.floor(s.h / cell));
    grid = new Uint8Array(cols * rows);
    age = new Uint32Array(cols * rows);
    cells = []; clock = 0; hold = 0; full = false; bb = [cols, rows, 0, 0]; inked = 0;
    layer = document.createElement("canvas"); layer.width = s.canvas.width; layer.height = s.canvas.height;
    lx = layer.getContext("2d"); lx.setTransform(s.ctx.getTransform()); lx.fillStyle = s.colors.fg;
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
    theme(s) { // repaint the cooled layer in the new ink
      lx.clearRect(0, 0, s.w, s.h); lx.fillStyle = s.colors.fg;
      for (let i = 0; i < inked; i++) lx.fillRect(cells[i][0] * cell, cells[i][1] * cell, cell - 1, cell - 1);
    },
    stillFrames: 600,
    press(s) {
      const x = Math.floor(s.mouse.x / cell), y = Math.floor(s.mouse.y / cell);
      if (x >= 0 && y >= 0 && x < cols && y < rows) stick(x, y);
    },
    draw(s) {
      const { ctx, w, h, colors: c } = s;
      if (!hold) for (let it = 0; it < 25; it++) {
        for (const p of ws) {
          p.x += Math.floor(Math.random() * 3) - 1;
          p.y += Math.floor(Math.random() * 3) - 1 + (Math.random() < 0.08 ? 1 : 0); // slight gravity
          if (p.x < 0 || p.x >= cols || p.y < 0 || p.y >= rows) { Object.assign(p, walker()); continue; }
          if (!grid[idx(p.x, p.y)] && touching(p.x, p.y)) { stick(p.x, p.y); Object.assign(p, walker()); }
        }
      }
      // Done when the crystal nears an edge (floor: the top; centre: any side)
      // or gets dense. Then hold the picture ~0.5 s and fade before restarting.
      if (!hold) {
        const m = Math.max(4, Math.round(Math.min(cols, rows) * 0.06)), last = cells[cells.length - 1];
        const edge = seeds === "floor" ? last[1] < m : last[0] < m || last[1] < m || last[0] >= cols - m || last[1] >= rows - m;
        if (edge || full || cells.length > cols * rows * 0.4) hold = 1;
      } else if (++hold > 70) { init(s); return; }
      const fade = hold > 30 ? 1 - (hold - 30) / 40 : 1;
      while (inked < cells.length && clock - age[idx(cells[inked][0], cells[inked][1])] > 120) {
        lx.fillRect(cells[inked][0] * cell, cells[inked][1] * cell, cell - 1, cell - 1); inked++;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = 0.85 * fade;
      ctx.drawImage(layer, 0, 0, w, h);
      ctx.fillStyle = c.accent;
      ctx.globalAlpha = fade;
      for (let i = inked; i < cells.length; i++) ctx.fillRect(cells[i][0] * cell, cells[i][1] * cell, cell - 1, cell - 1);
      ctx.fillStyle = c.dim;
      ctx.globalAlpha = 0.5 * fade;
      for (const p of ws) ctx.fillRect(p.x * cell + cell / 2 - 0.5, p.y * cell + cell / 2 - 0.5, 1, 1);
      ctx.globalAlpha = 1;
    },
  };
}
