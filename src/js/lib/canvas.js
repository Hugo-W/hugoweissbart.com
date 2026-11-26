// Tiny Processing-style runtime shared by every sketch on the site.
//
//   sketch(canvas, { setup(s), draw(s, dt), resize(s), theme(s) })
//
// Handles: device-pixel-ratio sizing, pointer state, pausing when off-screen
// or in a background tab, prefers-reduced-motion (draws `stillFrames` frames
// then stops), and theme colours read from the CSS custom properties.

export const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function palette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (k) => cs.getPropertyValue(k).trim();
  return { bg: v("--bg"), fg: v("--fg"), dim: v("--dim"), faint: v("--faint"), accent: v("--accent") };
}

// mulberry32: small, seedable, good enough for layouts
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 3D value noise with smoothstep interpolation, output in [0, 1]
const P = new Uint8Array(512);
{
  const r = rng(1337), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
export function noise(x, y = 0, z = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  const xi = X & 255, yi = Y & 255, zi = Z & 255;
  const h = (i, j, k) => P[P[P[xi + i] + yi + j] + zi + k] / 255;
  const u = fade(x), v = fade(y), w = fade(z);
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

export function sketch(canvas, hooks) {
  const ctx = canvas.getContext("2d");
  const s = {
    canvas, ctx, w: 0, h: 0, t: 0, frame: 0, reduced,
    mouse: { x: -1e4, y: -1e4, inside: false, down: false },
    colors: palette(),
  };
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(r.width), h = Math.round(r.height);
    if (w === s.w && h === s.h) return false;
    s.w = w; s.h = h;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  };
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    s.mouse.x = e.clientX - r.left;
    s.mouse.y = e.clientY - r.top;
  };
  const target = hooks.target || canvas; // element that receives pointer events
  target.addEventListener("pointermove", (e) => { at(e); s.mouse.inside = true; });
  target.addEventListener("pointerleave", () => { s.mouse.inside = false; s.mouse.x = s.mouse.y = -1e4; s.mouse.down = false; });
  target.addEventListener("pointerdown", (e) => {
    if (e.target.closest?.("a, button")) return;
    at(e); s.mouse.down = true; hooks.press?.(s, e);
  });
  window.addEventListener("pointerup", () => { s.mouse.down = false; });

  const retheme = () => { s.colors = palette(); hooks.theme?.(s); if (!running) once(); };
  window.addEventListener("themechange", retheme);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", retheme);

  let visible = true, running = false, last = 0, stopped = false;
  const once = () => { for (let i = 0; i < (hooks.stillFrames || 1); i++) hooks.draw(s, 1 / 30); };
  fit();
  hooks.setup?.(s);
  new ResizeObserver(() => { if (fit()) { hooks.resize?.(s); if (!running) once(); } }).observe(canvas);

  if (reduced && !hooks.force) { once(); return s; }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  running = true;
  const loop = (now) => {
    if (stopped) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (visible && !document.hidden) { s.t += dt; s.frame++; hooks.draw(s, dt); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  s.stop = () => { stopped = true; running = false; };
  return s;
}
