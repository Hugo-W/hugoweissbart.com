// Flow field: particles follow the angle of a slowly evolving noise field and
// leave ink trails (the canvas is never fully cleared, only faded).
// The pointer adds a vortex; a press clears the paper.
import { noise } from "../lib/canvas.js";

export function flow({ density = 1 / 900, fade = 0.035, scale = 0.0032, accent = 0.04, vortex = true, ink = 0.5 } = {}) {
  let ps = [];
  const spawn = (s) => ({ x: Math.random() * s.w, y: Math.random() * s.h, life: 60 + Math.random() * 240, hot: Math.random() < accent });
  const clear = (s) => { s.ctx.fillStyle = s.colors.bg; s.ctx.fillRect(0, 0, s.w, s.h); };
  const init = (s) => {
    ps = Array.from({ length: Math.min(2500, Math.round(s.w * s.h * density)) }, () => spawn(s));
    clear(s);
  };
  return {
    setup: init, resize: init, theme: clear, press: clear,
    stillFrames: 240,
    draw(s, dt) {
      const { ctx, colors: c } = s;
      // fade towards paper: old strokes disappear slowly
      ctx.globalAlpha = fade;
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, s.w, s.h);
      ctx.lineWidth = 1;
      const z = s.t * 0.06, v = 60 * Math.max(dt, 1 / 60);
      for (const pass of [false, true]) { // ink first, accent particles on top
        ctx.globalAlpha = pass ? Math.min(1, ink * 1.8) : ink;
        ctx.strokeStyle = pass ? c.accent : c.fg;
        ctx.beginPath();
        for (const p of ps) {
          if (p.hot !== pass) continue;
          let a = noise(p.x * scale, p.y * scale, z) * Math.PI * 4;
          if (vortex && s.mouse.inside) {
            const dx = p.x - s.mouse.x, dy = p.y - s.mouse.y, d2 = dx * dx + dy * dy;
            const k = Math.exp(-d2 / 9000);
            a = a * (1 - k) + (Math.atan2(dy, dx) + Math.PI / 2) * k; // swirl around the pointer
          }
          const nx = p.x + Math.cos(a) * v * 0.6, ny = p.y + Math.sin(a) * v * 0.6;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(nx, ny);
          p.x = nx; p.y = ny;
          if (--p.life < 0 || nx < 0 || ny < 0 || nx > s.w || ny > s.h) Object.assign(p, spawn(s));
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  };
}
