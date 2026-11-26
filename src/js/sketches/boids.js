// Boids (Reynolds 1987): separation, alignment, cohesion; the pointer is a
// predator. Each boid is a short heading stroke; a few carry the accent.
export function boids({ count = 140 } = {}) {
  let bs = [];
  const R = 46, SEP = 16, MAX = 2.4, FEAR = 110;
  const init = (s) => {
    const n = Math.round(Math.min(260, Math.max(60, (s.w * s.h) / 4000)) * (count / 140));
    bs = Array.from({ length: n }, (_, i) => {
      const a = Math.random() * 2 * Math.PI;
      return { x: Math.random() * s.w, y: Math.random() * s.h, vx: Math.cos(a) * MAX, vy: Math.sin(a) * MAX, hot: i < 3 };
    });
  };
  return {
    setup: init, resize: init,
    press(s) { // scatter
      for (const b of bs) {
        const dx = b.x - s.mouse.x, dy = b.y - s.mouse.y, d = Math.hypot(dx, dy) || 1;
        if (d < 200) { b.vx += (dx / d) * 6; b.vy += (dy / d) * 6; }
      }
    },
    draw(s, dt) {
      const { ctx, w, h, colors: c } = s, k = Math.max(dt, 1 / 60) * 60;
      ctx.clearRect(0, 0, w, h);
      for (const b of bs) {
        let ax = 0, ay = 0, cx = 0, cy = 0, vx = 0, vy = 0, n = 0;
        for (const o of bs) {
          if (o === b) continue;
          const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy);
          if (d > R) continue;
          n++; cx += o.x; cy += o.y; vx += o.vx; vy += o.vy;
          if (d < SEP && d > 0) { ax -= (dx / d) * (SEP - d) * 0.05; ay -= (dy / d) * (SEP - d) * 0.05; }
        }
        if (n) {
          ax += (cx / n - b.x) * 0.0016 + (vx / n - b.vx) * 0.05;
          ay += (cy / n - b.y) * 0.0016 + (vy / n - b.vy) * 0.05;
        }
        if (s.mouse.inside) {
          const dx = b.x - s.mouse.x, dy = b.y - s.mouse.y, d = Math.hypot(dx, dy);
          if (d < FEAR && d > 0) { ax += (dx / d) * 0.6 * (1 - d / FEAR); ay += (dy / d) * 0.6 * (1 - d / FEAR); }
        }
        b.vx += ax * k; b.vy += ay * k;
        const sp = Math.hypot(b.vx, b.vy) || 1;
        const lim = Math.min(MAX * (b.hot ? 1.15 : 1), Math.max(sp, MAX * 0.5));
        b.vx = (b.vx / sp) * lim; b.vy = (b.vy / sp) * lim;
        b.x = (b.x + b.vx * k + w) % w; b.y = (b.y + b.vy * k + h) % h;
      }
      ctx.lineWidth = 1;
      for (const pass of [false, true]) {
        ctx.strokeStyle = pass ? c.accent : c.fg;
        ctx.beginPath();
        for (const b of bs) {
          if (b.hot !== pass) continue;
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - b.vx * 3.2, b.y - b.vy * 3.2);
        }
        ctx.stroke();
      }
    },
  };
}
