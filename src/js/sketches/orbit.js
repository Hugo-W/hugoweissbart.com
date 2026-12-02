// Orbital mouse (ported from the 2020 p5 sketch): a few bodies pulled by a
// spring towards the pointer (or a slowly wandering target when the pointer
// is away), each leaving a fading trace. Click: re-launch.
export function orbit({ bodies = 3, trail = 220 } = {}) {
  let ms = [];
  const launch = (s) => {
    ms = Array.from({ length: bodies }, (_, i) => {
      const a = (i / bodies) * 2 * Math.PI + Math.random();
      const r = Math.min(s.w, s.h) * (0.15 + 0.2 * Math.random());
      return { x: s.w / 2 + Math.cos(a) * r, y: s.h / 2 + Math.sin(a) * r,
               vx: -Math.sin(a) * (2 + Math.random() * 2), vy: Math.cos(a) * (2 + Math.random() * 2), tr: [] };
    });
  };
  return {
    setup: launch, resize: launch, press: launch, stillFrames: 300,
    draw(s, dt) {
      const { ctx, w, h, colors: c } = s, k = Math.max(dt, 1 / 60) * 60;
      const tx = s.mouse.inside ? s.mouse.x : w / 2 + Math.cos(s.t * 0.3) * w * 0.18;
      const ty = s.mouse.inside ? s.mouse.y : h / 2 + Math.sin(s.t * 0.47) * h * 0.18;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ms.forEach((m, j) => {
        m.vx += (tx - m.x) * 0.0005 * k; m.vy += (ty - m.y) * 0.0005 * k;
        m.x += m.vx * k; m.y += m.vy * k;
        m.tr.push(m.x, m.y);
        if (m.tr.length > trail * 2) m.tr.splice(0, 2);
        ctx.strokeStyle = j === 0 ? c.accent : c.fg;
        for (let i = 2; i < m.tr.length; i += 2) { // fade the tail in 4 bands
          if (i % 40 === 2) { if (i > 2) ctx.stroke(); ctx.globalAlpha = (0.15 + 0.85 * i / m.tr.length) * (j ? 0.6 : 1); ctx.beginPath(); ctx.moveTo(m.tr[i - 2], m.tr[i - 1]); }
          ctx.lineTo(m.tr[i], m.tr[i + 1]);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = j === 0 ? c.accent : c.fg;
        ctx.fillRect(m.x - 2, m.y - 2, 4, 4);
      });
    },
  };
}
