// Radial beauty (ported from the 2020 p5 sketch): one slowly rotating pen
// traces Lissajous-like figures; strokes are faint and accumulate into a
// mandala. Changes figure by itself every few seconds; click: next now.
export function radial() {
  let set = 0, t = 0;
  const clear = (s) => { s.ctx.clearRect(0, 0, s.w, s.h); t = 0; };
  return {
    setup: clear, resize: clear, theme: clear,
    press(s) { set = (set + 1) % 3; clear(s); },
    stillFrames: 2500,
    draw(s) {
      const { ctx, w, h, colors: c } = s, k = Math.min(w, h) / 600;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(k, k);
      ctx.strokeStyle = c.accent;
      ctx.globalAlpha = 0.08;
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 6; i++) {
        t++;
        ctx.save();
        ctx.rotate(t / 200);
        ctx.beginPath();
        if (set === 0) {
          const x = Math.cos(t / 300) * 200, y = Math.sin(t / 30) * 300;
          ctx.ellipse(x, y, Math.abs(x) / 2 + 0.1, Math.abs(y) / 2 + 0.1, 0, 0, 2 * Math.PI);
        } else if (set === 1) {
          ctx.moveTo(Math.cos(t / 300) * 300, Math.sin(t / 30) * 200);
          ctx.lineTo(Math.cos(t / 100) * 300, Math.sin(t / 50) * 200);
        } else {
          ctx.moveTo(Math.sin(t / 60) * 200 + Math.cos(t / 30) * 30, Math.cos(t / 60) * 200 + Math.sin(t / 30) * 30);
          ctx.lineTo(Math.cos(t / 60) * 200 + Math.sin(t / 30) * 30, Math.cos(t / 60) * 200 + Math.cos(t / 30) * 30);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      if (t > 2400) { set = (set + 1) % 3; clear(s); } // next figure (~6 s)
    },
  };
}
