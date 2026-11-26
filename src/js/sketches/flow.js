// Flow field: particles follow the angle of a slowly evolving noise field.
// Each particle keeps a finite trail (newest point opaque, oldest transparent)
// and the canvas is redrawn from scratch every frame, so the picture stays
// continuous over time instead of accumulating ink. A dying particle stops
// moving and lets its trail drain before respawning elsewhere.
// The pointer adds a vortex; a press reseeds the particles.
import { noise } from "../lib/canvas.js";

const BUCKETS = 6; // alpha levels: one path per level keeps drawing cheap

export function flow({ density = 1 / 900, trail = 40, scale = 0.0032, accent = 0.04, vortex = true,
  ink = 0.6, speed = 0.6, clear = false } = {}) {
  let ps = [];
  const spawn = (s, p = {}) => Object.assign(p, {
    xs: p.xs || new Float32Array(trail), ys: p.ys || new Float32Array(trail),
    head: 0, n: 0, age: 0, life: 120 + Math.random() * 360, dying: false, hot: Math.random() < accent,
    x: Math.random() * s.w, y: Math.random() * s.h,
  });
  const init = (s) => {
    const n = Math.min(2500, Math.round(s.w * s.h * density));
    ps = Array.from({ length: n }, () => spawn(s));
    for (const p of ps) p.age = Math.random() * p.life; // desynchronise lifetimes
  };

  function step(s, p, v) {
    if (p.dying) { // drain the trail, then come back somewhere else
      p.n = Math.max(0, p.n - 2);
      if (!p.n) spawn(s, p);
      return;
    }
    let a = noise(p.x * scale, p.y * scale, s.t * 0.06) * Math.PI * 4;
    if (vortex && s.mouse.inside) {
      const dx = p.x - s.mouse.x, dy = p.y - s.mouse.y;
      const k = Math.exp(-(dx * dx + dy * dy) / 9000);
      a = a * (1 - k) + (Math.atan2(dy, dx) + Math.PI / 2) * k; // swirl around the pointer
    }
    p.x += Math.cos(a) * v;
    p.y += Math.sin(a) * v;
    p.head = (p.head + 1) % trail;
    p.xs[p.head] = p.x;
    p.ys[p.head] = p.y;
    p.n = Math.min(trail, p.n + 1);
    if (++p.age > p.life || p.x < 0 || p.y < 0 || p.x > s.w || p.y > s.h) p.dying = true;
  }

  return {
    setup: init, resize: init, theme() {},
    press: init,
    stillFrames: 120,
    draw(s, dt) {
      const { ctx, w, h, colors: c } = s;
      const v = 60 * Math.max(dt, 1 / 60) * speed;
      for (const p of ps) step(s, p, v);
      if (clear) ctx.clearRect(0, 0, w, h);
      else { ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, h); }
      ctx.lineWidth = 1;
      for (const hot of [false, true]) { // ink first, accent particles on top
        ctx.strokeStyle = hot ? c.accent : c.fg;
        for (let b = 0; b < BUCKETS; b++) {
          ctx.globalAlpha = (hot ? Math.min(1, ink * 1.6) : ink) * (1 - b / BUCKETS);
          ctx.beginPath();
          for (const p of ps) {
            if (p.hot !== hot || p.n < 2) continue;
            // segment j (0 = newest) falls in bucket floor(j / n * BUCKETS)
            const j0 = Math.ceil((b / BUCKETS) * (p.n - 1)), j1 = Math.ceil(((b + 1) / BUCKETS) * (p.n - 1));
            for (let j = j0; j < j1; j++) {
              const i0 = (p.head - j + trail) % trail, i1 = (p.head - j - 1 + trail) % trail;
              ctx.moveTo(p.xs[i0], p.ys[i0]);
              ctx.lineTo(p.xs[i1], p.ys[i1]);
            }
          }
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
