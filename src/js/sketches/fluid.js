// 2D incompressible fluid (Jos Stam, "Stable Fluids" 1999): semi-Lagrangian
// advection + Jacobi pressure projection + a little vorticity confinement,
// on a coarse velocity grid (8 CSS px).
//
//   fluidMe()  — full-page easter egg: the page melts under the pointer.
//                Esc or the [esc] button exits (clicks/drags stir, so exit
//                needs its own button).
//
// The page is NOT advected as ink (repeated bilinear resampling blurs text
// into grey mush within a second). Instead each 2 px screen cell carries a
// "where did my content come from" map; the map is smooth, so advecting it
// costs no sharpness, and every frame re-samples the crisp page snapshot
// through it. Allocations happen once; per frame: fluid step on a ~190×115
// grid, one map advection, one ImageData blit (pixelated).
import { rasterPage } from "../lib/raster.js";

// ── solver core (pure, no DOM) ─────────────────────────────────────────
// Velocity grid: (cols+2)×(rows+2) array, stride W = cols+2, border at
// x∈{0,cols+1} / y∈{0,rows+1}, interior x∈1..cols, y∈1..rows; ix = x + W*y.
export function makeFluid(cols, rows, { iters = 18, vort = 0.3, damp = 0.99 } = {}) {
  const W = cols + 2, N = W * (rows + 2);
  const u = new Float32Array(N), v = new Float32Array(N);   // velocity
  const u0 = new Float32Array(N), v0 = new Float32Array(N); // advection src
  const p = new Float32Array(N), div = new Float32Array(N), curl = new Float32Array(N);

  const bnd = (f, b) => { // Stam set_bnd: reflect the normal component at walls
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      f[r] = b === 1 ? -f[r + 1] : f[r + 1];
      f[r + cols + 1] = b === 1 ? -f[r + cols] : f[r + cols];
    }
    for (let x = 1; x <= cols; x++) {
      f[x] = b === 2 ? -f[x + W] : f[x + W];
      f[(rows + 1) * W + x] = b === 2 ? -f[rows * W + x] : f[rows * W + x];
    }
    f[0] = 0.5 * (f[1] + f[W]);
    f[cols + 1] = 0.5 * (f[cols] + f[W + cols + 1]);
    f[(rows + 1) * W] = 0.5 * (f[rows * W] + f[(rows + 1) * W + 1]);
    f[(rows + 1) * W + cols + 1] = 0.5 * (f[rows * W + cols + 1] + f[(rows + 1) * W + cols]);
  };

  const advectVel = (f, tmp, dt) => { // semi-Lagrangian, backtrace in u,v
    tmp.set(f);
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      for (let x = 1; x <= cols; x++) {
        const i = r + x;
        let bx = x - dt * u[i], by = y - dt * v[i];
        if (bx < 0.5) bx = 0.5; else if (bx > cols + 0.5) bx = cols + 0.5;
        if (by < 0.5) by = 0.5; else if (by > rows + 0.5) by = rows + 0.5;
        const x0 = bx | 0, y0 = by | 0, sx = bx - x0, sy = by - y0;
        const i00 = y0 * W + x0, i10 = i00 + 1, i01 = i00 + W, i11 = i01 + 1;
        f[i] = (1 - sx) * ((1 - sy) * tmp[i00] + sy * tmp[i01]) + sx * ((1 - sy) * tmp[i10] + sy * tmp[i11]);
      }
    }
  };

  const project = () => { // make u,v divergence-free (Jacobi on the Poisson eq.)
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      for (let x = 1; x <= cols; x++) {
        const i = r + x;
        div[i] = -0.5 * (u[i + 1] - u[i - 1] + v[i + W] - v[i - W]);
        p[i] = 0;
      }
    }
    bnd(p, 0); bnd(div, 0);
    for (let k = 0; k < iters; k++) {
      for (let y = 1; y <= rows; y++) {
        const r = y * W;
        for (let x = 1; x <= cols; x++) {
          const i = r + x;
          p[i] = (div[i] + p[i - 1] + p[i + 1] + p[i - W] + p[i + W]) * 0.25;
        }
      }
      bnd(p, 0);
    }
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      for (let x = 1; x <= cols; x++) {
        const i = r + x;
        u[i] -= 0.5 * (p[i + 1] - p[i - 1]);
        v[i] -= 0.5 * (p[i + W] - p[i - W]);
      }
    }
    bnd(u, 1); bnd(v, 2);
  };

  const confine = (dt) => { // vorticity confinement keeps small swirls alive
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      for (let x = 1; x <= cols; x++) {
        const i = r + x;
        curl[i] = 0.5 * ((v[i + 1] - v[i - 1]) - (u[i + W] - u[i - W]));
      }
    }
    for (let y = 1; y <= rows; y++) {
      const r = y * W;
      for (let x = 1; x <= cols; x++) {
        const i = r + x;
        // gradient of |curl| (not curl): points towards vortex cores; the signed
        // version injects energy forever and the whole picture keeps drifting
        const dx = 0.5 * (Math.abs(curl[i + 1]) - Math.abs(curl[i - 1])), dy = 0.5 * (Math.abs(curl[i + W]) - Math.abs(curl[i - W]));
        const len = Math.sqrt(dx * dx + dy * dy) + 1e-5;
        u[i] += dt * vort * (dy / len) * curl[i];
        v[i] -= dt * vort * (dx / len) * curl[i];
      }
    }
  };

  return {
    cols, rows, W, u, v,
    addForce(x, y, du, dv, r = 2.5) { // gaussian splat of velocity
      const r2 = 2 * r * r;
      const x0 = Math.max(1, Math.floor(x - r)), x1 = Math.min(cols, Math.ceil(x + r));
      const y0 = Math.max(1, Math.floor(y - r)), y1 = Math.min(rows, Math.ceil(y + r));
      for (let j = y0; j <= y1; j++) {
        const rr = j * W;
        for (let i = x0; i <= x1; i++) {
          const dx = i - x, dy = j - y, w = Math.exp(-(dx * dx + dy * dy) / r2), k = rr + i;
          u[k] += du * w; v[k] += dv * w;
        }
      }
    },
    step(dt) { // add forces first, then step; advect the dye separately
      if (vort > 0) confine(dt);
      advectVel(u, u0, dt); advectVel(v, v0, dt);
      project();
      for (let i = 0; i < N; i++) { u[i] *= damp; v[i] *= damp; } // else confinement pumps energy until NaN
    },
    clear() { u.fill(0); v.fill(0); },
  };
}

// hex css colour -> [r,g,b] (same trick as ca.js)
const rgb = (css) => {
  const t = document.createElement("canvas").getContext("2d");
  t.fillStyle = css; t.fillRect(0, 0, 1, 1);
  return t.getImageData(0, 0, 1, 1).data;
};

// ── full-page easter egg: the page melts ───────────────────────────────
export function fluidMe() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.getElementById("fluidme")) return; // guard against double start
  import("../lib/canvas.js").then(({ palette }) => me(palette)); // dynamic: keeps this module importable under node
}

function me(palette) {
  if (document.getElementById("fluidme")) return;
  const w = innerWidth, h = innerHeight;
  let c = palette();
  let bg = rgb(c.bg), ink = rgb(c.fg), acc = rgb(c.accent);
  const vc = 8, dc = 2; // velocity / map cell size in CSS px
  const vcols = Math.ceil(w / vc), vrows = Math.ceil(h / vc);
  const cols = Math.ceil(w / dc), rows = Math.ceil(h / dc), n = cols * rows;
  // No vorticity confinement: it is an energy source, and even weak it keeps a
  // slow residual flow alive forever (the whole page creeps). Stirring makes
  // enough swirl by itself.
  const F = makeFluid(vcols, vrows, { iters: 10, vort: 0, damp: 0.99 });
  const { W, u, v } = F, k = dc / vc; // velocity cells per map cell
  // page snapshot: alpha per CSS px
  const px = rasterPage(w, h).getContext("2d").getImageData(0, 0, w, h).data;
  const page = new Uint8Array(w * h);
  for (let i = 0; i < page.length; i++) page[i] = px[i * 4 + 3];
  // source map, in CSS px of the snapshot; starts as the identity
  let mx = new Float32Array(n), my = new Float32Array(n), mx0 = new Float32Array(n), my0 = new Float32Array(n);
  const heat = new Float32Array(n); // accent amount per cell: follows local speed, cools back to grey
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { mx[j * cols + i] = (i + 0.5) * dc; my[j * cols + i] = (j + 0.5) * dc; }
  for (let b = 0; b < 6; b++) // gentle random impulse so it moves without input
    F.addForce(1 + Math.random() * vcols, 1 + Math.random() * vrows, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, 4);

  const cv = document.createElement("canvas");
  cv.id = "fluidme"; cv.width = cols; cv.height = rows;
  cv.style.cssText = `position:fixed;inset:0;width:${cols * dc}px;height:${rows * dc}px;z-index:9999;` +
    `image-rendering:pixelated;background:${c.bg};cursor:crosshair`;
  const x = cv.getContext("2d"), img = x.createImageData(cols, rows), p = img.data;
  const btn = document.createElement("button"); // clicks stir, so exit needs its own button
  btn.textContent = "[esc] exit";
  btn.style.cssText = `position:fixed;top:1ch;right:1ch;z-index:10000;font:inherit;font-size:.87rem;` +
    `color:${c.dim};background:${c.bg};border:1px solid ${c.faint};border-radius:0;padding:.1em .6ch;cursor:pointer`;
  btn.addEventListener("mouseenter", () => { btn.style.color = c.bg; btn.style.background = c.accent; });
  btn.addEventListener("mouseleave", () => { btn.style.color = c.dim; btn.style.background = c.bg; });
  let raf = 0, lx = -1, ly = -1, dead = false;
  const darkMq = matchMedia("(prefers-color-scheme: dark)");
  const exit = () => {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf);
    removeEventListener("keydown", key);
    removeEventListener("pointermove", move);
    removeEventListener("pointerdown", down);
    removeEventListener("themechange", retheme);
    darkMq.removeEventListener("change", retheme);
    removeEventListener("resize", exit);
    cv.remove(); btn.remove();
  };
  const key = (e) => { if (e.key === "Escape") exit(); };
  const move = (e) => { // pointer motion stirs
    if (lx >= 0) {
      let du = (e.clientX - lx) / vc, dv = (e.clientY - ly) / vc;
      du = Math.max(-10, Math.min(10, du)); dv = Math.max(-10, Math.min(10, dv));
      F.addForce(1 + e.clientX / vc, 1 + e.clientY / vc, du * 2, dv * 2, 3);
    }
    lx = e.clientX; ly = e.clientY;
  };
  const down = (e) => { // click = splash
    if (e.target === btn) return;
    for (let a = 0; a < 12; a++) {
      const t = (a / 12) * Math.PI * 2;
      F.addForce(1 + e.clientX / vc + Math.cos(t) * 4, 1 + e.clientY / vc + Math.sin(t) * 4, Math.cos(t) * 6, Math.sin(t) * 6, 2);
    }
    lx = e.clientX; ly = e.clientY;
  };
  const retheme = () => { c = palette(); bg = rgb(c.bg); ink = rgb(c.fg); acc = rgb(c.accent); };
  addEventListener("keydown", key);
  addEventListener("pointermove", move);
  addEventListener("pointerdown", down);
  addEventListener("themechange", retheme);
  darkMq.addEventListener("change", retheme);
  addEventListener("resize", exit); // the snapshot is of the old viewport
  btn.addEventListener("click", exit);
  document.body.appendChild(cv); document.body.appendChild(btn);

  let last = 0;
  const gmx = vcols + 0.999, gmy = vrows + 0.999, cmx = cols - 1.001, cmy = rows - 1.001;
  const loop = (now) => {
    if (dead) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const dtc = Math.min(2, Math.max(0.25, dt * 60));
    F.step(dtc);
    [mx, mx0] = [mx0, mx]; [my, my0] = [my0, my];
    const b0 = bg[0], b1 = bg[1], b2 = bg[2], i0 = ink[0], i1 = ink[1], i2 = ink[2], a0 = acc[0], a1 = acc[1], a2 = acc[2];
    for (let j = 0; j < rows; j++) {
      let gy = (j + 0.5) * k + 0.5; if (gy > gmy) gy = gmy; // padded velocity coords
      const y0 = gy | 0, sy = gy - y0, r0 = y0 * W, r1 = r0 + W;
      for (let i = 0; i < cols; i++) {
        let gx = (i + 0.5) * k + 0.5; if (gx > gmx) gx = gmx;
        const x0 = gx | 0, sx = gx - x0, q0 = r0 + x0, q1 = r1 + x0;
        const uu = (1 - sy) * ((1 - sx) * u[q0] + sx * u[q0 + 1]) + sy * ((1 - sx) * u[q1] + sx * u[q1 + 1]);
        const vv = (1 - sy) * ((1 - sx) * v[q0] + sx * v[q0 + 1]) + sy * ((1 - sx) * v[q1] + sx * v[q1 + 1]);
        // backtrace in map cells (velocity is in velocity cells per step)
        let bx = i - dtc * uu / k, by = j - dtc * vv / k;
        if (bx < 0) bx = 0; else if (bx > cmx) bx = cmx;
        if (by < 0) by = 0; else if (by > cmy) by = cmy;
        const xi = bx | 0, yi = by | 0, fx = bx - xi, fy = by - yi, o0 = yi * cols + xi, o1 = o0 + cols;
        const q = j * cols + i;
        const X = (1 - fy) * ((1 - fx) * mx0[o0] + fx * mx0[o0 + 1]) + fy * ((1 - fx) * mx0[o1] + fx * mx0[o1 + 1]);
        const Y = (1 - fy) * ((1 - fx) * my0[o0] + fx * my0[o0 + 1]) + fy * ((1 - fx) * my0[o1] + fx * my0[o1 + 1]);
        mx[q] = X; my[q] = Y;
        // colour: snapshot ink at the source, warmed toward the accent where
        // the fluid moves fast; the warmth cools back to grey over ~2-3 s, so
        // only fresh stirring glows and there are gradients, not orange slabs.
        const sp = (uu * uu + vv * vv) * 2.5, hq = heat[q] * 0.975;
        heat[q] = sp > hq ? (sp > 0.8 ? 0.8 : sp) : hq;
        const sxp = X < w - 1 ? X | 0 : w - 1, syp = Y < h - 1 ? Y | 0 : h - 1;
        const a = page[syp * w + sxp] / 255, o = q * 4;
        if (a < 0.1) { p[o] = b0; p[o + 1] = b1; p[o + 2] = b2; }
        else {
          const m = heat[q];
          p[o] = b0 + (i0 + (a0 - i0) * m - b0) * a;
          p[o + 1] = b1 + (i1 + (a1 - i1) * m - b1) * a;
          p[o + 2] = b2 + (i2 + (a2 - i2) * m - b2) * a;
        }
        p[o + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
