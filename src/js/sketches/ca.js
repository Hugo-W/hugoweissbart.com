// Elementary 1D cellular automaton (Wolfram rules), one row per step,
// scrolling upward. Click: next rule. Started from a single cell.
const RULES = [30, 90, 110, 54, 150, 126, 22, 182];
export function ca({ cell = 3 } = {}) {
  let cols, rows, cur, hist, r = 0, rule = RULES[0];
  const init = (s) => {
    cols = Math.max(10, Math.floor(s.w / cell)); rows = Math.max(10, Math.floor(s.h / cell));
    cur = new Uint8Array(cols); cur[cols >> 1] = 1; hist = [cur];
  };
  const next = () => {
    const n = new Uint8Array(cols);
    for (let x = 0; x < cols; x++)
      n[x] = (rule >> (cur[(x + cols - 1) % cols] * 4 + cur[x] * 2 + cur[(x + 1) % cols])) & 1;
    cur = n; hist.push(n);
    if (hist.length > rows) hist.shift();
  };
  return {
    setup: init, resize: init, stillFrames: 400,
    press(s) { r = (r + 1) % RULES.length; rule = RULES[r]; init(s); },
    draw(s) {
      const { ctx, w, h, colors: c } = s;
      for (let i = 0; i < 2; i++) next();
      ctx.clearRect(0, 0, w, h);
      const off = (rows - hist.length) * cell;
      hist.forEach((row, j) => {
        const young = j > hist.length - 3;
        ctx.fillStyle = young ? c.accent : c.fg; ctx.globalAlpha = young ? 1 : 0.8;
        for (let x = 0; x < cols; x++) if (row[x]) ctx.fillRect(x * cell, off + j * cell, cell - 0.5, cell - 0.5);
      });
      ctx.globalAlpha = 1;
    },
  };
}
