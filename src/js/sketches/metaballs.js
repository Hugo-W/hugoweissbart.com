// Metaballs vignette (replaces the old 'orbits' sketch) — two tiers:
//
// Tier 1, always on, plain 2D canvas through the normal sketch runtime: a
// falloff field f = Σ r²/d² of ~6 slowly drifting balls (the pointer is an
// extra ball, a click drops a pulse) is contoured with marching squares on
// a coarse ~8 px grid and stroked as 1 px isolines at three levels — outer
// in --faint, main in --fg, innermost in --accent. All arrays are allocated
// once per resize and each ball only writes its own bounding box, so a frame
// at 440×470 is a few thousand field adds + ~10k cell visits (≈0.2 ms,
// benchmarked under node — see the pure core below).
//
// Tier 2, hover only, real GPU only: mountMetaballsGL(host) does nothing
// until the first pointerenter, then lazily requests a WebGL2 context with
// failIfMajorPerformanceCaveat + a renderer-name check — software renderers
// are rejected and tier 2
// never happens (tier 1 keeps running alone). On success a flat-shaded
// raymarched 3D version of the same six balls is layered over the 2D canvas
// (transparent background, ink lambert bands, accent isolines echoing tier
// 1) and faded in via CSS opacity. The rAF loop runs only while hovered, so
// the not-hovered cost is exactly zero.
import { rng, reduced } from "../lib/canvas.js";

/* ── tier 1 core: pure, typed arrays only, no DOM (extracted verbatim for
   the node benchmark — keep this block self-contained) ────────────────── */

// Marching-squares segment table indexed by the 4-bit cell case (TL, TR, BR,
// BL above iso). Entries are flat [edgeA, edgeB, ...] pairs; edges are
// 0 top, 1 right, 2 bottom, 3 left. 0 marks the two saddle cases.
const SEGS = [
  [], [0, 3], [0, 1], [3, 1], [1, 2], 0, [0, 2], [2, 3],
  [3, 2], [0, 2], 0, [1, 2], [3, 1], [0, 1], [0, 3], [],
];

// f: Float32Array(cols*rows) with samples at pixel (i*cell, j*cell);
// balls: array of {x, y, r} in CSS px. Only each ball's bounding box
// (radius r/sqrt(minIso)) is touched, which is what keeps this cheap.
function fillField(f, cols, rows, cell, balls, n, minIso) {
  f.fill(0);
  const inv = 1 / Math.sqrt(minIso);
  for (let b = 0; b < n; b++) {
    const x = balls[b].x, y = balls[b].y, r = balls[b].r;
    const r2 = r * r, R = r * inv;
    const i0 = Math.max(0, Math.floor((x - R) / cell)), i1 = Math.min(cols - 1, Math.ceil((x + R) / cell));
    const j0 = Math.max(0, Math.floor((y - R) / cell)), j1 = Math.min(rows - 1, Math.ceil((y + R) / cell));
    for (let j = j0; j <= j1; j++) {
      const dy = j * cell - y, row = j * cols;
      for (let i = i0; i <= i1; i++) {
        const dx = i * cell - x;
        f[row + i] += r2 / (dx * dx + dy * dy + 1e-6);
      }
    }
  }
}

// One iso level: append line segments as x0,y0,x1,y1 quads into `seg` and
// return the count. Edge crossings are linearly interpolated.
function marchLevel(f, cols, rows, cell, iso, seg) {
  const ex = new Float32Array(4), ey = new Float32Array(4);
  let n = 0;
  for (let j = 0; j < rows - 1; j++) {
    const r0 = j * cols, r1 = r0 + cols;
    for (let i = 0; i < cols - 1; i++) {
      const v0 = f[r0 + i], v1 = f[r0 + i + 1], v2 = f[r1 + i + 1], v3 = f[r1 + i];
      const idx = (v0 > iso ? 1 : 0) | (v1 > iso ? 2 : 0) | (v2 > iso ? 4 : 0) | (v3 > iso ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      let pairs = SEGS[idx];
      if (!pairs) { // saddle: join through the centre when it is inside
        const inside = (v0 + v1 + v2 + v3) * 0.25 > iso;
        pairs = idx === 5 ? (inside ? [0, 1, 3, 2] : [0, 3, 1, 2])
                          : (inside ? [0, 3, 1, 2] : [0, 1, 3, 2]);
      }
      const x = i * cell, y = j * cell;
      ex[0] = x + cell * (iso - v0) / (v1 - v0);      ey[0] = y;
      ex[1] = x + cell;                               ey[1] = y + cell * (iso - v1) / (v2 - v1);
      ex[2] = x + cell * (1 - (iso - v2) / (v3 - v2)); ey[2] = y + cell;
      ex[3] = x;                                      ey[3] = y + cell * (1 - (iso - v3) / (v0 - v3));
      for (let k = 0; k < pairs.length; k += 2) {
        const o = n * 4, a = pairs[k], b = pairs[k + 1];
        seg[o] = ex[a]; seg[o + 1] = ey[a]; seg[o + 2] = ex[b]; seg[o + 3] = ey[b];
        n++;
      }
    }
  }
  return n;
}
/* ── end tier 1 core ───────────────────────────────────────────────────── */

export function metaballs({ cell = 8, count = 6 } = {}) {
  const LEVELS = [ { v: 0.5, c: "faint" }, { v: 1.0, c: "fg" }, { v: 2.4, c: "accent" } ];
  let cols = 0, rows = 0, f = null, seg = null, P = [], B = [], all = [], pulse = null, clock = 0;
  const ptr = { x: 0, y: 0, r: 0 }, xb = { x: 0, y: 0, r: 0 };

  const init = (s) => {
    cols = Math.ceil(s.w / cell) + 1;
    rows = Math.ceil(s.h / cell) + 1;
    f = new Float32Array(cols * rows);
    seg = new Float32Array((cols - 1) * (rows - 1) * 8); // max 2 segments per cell
    const rnd = rng(0x5eed);
    P = Array.from({ length: count }, () => ({
      fx: 0.18 + 0.64 * rnd(), fy: 0.18 + 0.64 * rnd(),
      ax: 0.09 + 0.10 * rnd(), ay: 0.09 + 0.10 * rnd(),
      w1: 0.11 + 0.22 * rnd(), p1: rnd() * 6.2832,
      w2: 0.11 + 0.22 * rnd(), p2: rnd() * 6.2832,
      r: 0.085 + 0.055 * rnd(),
    }));
    B = P.map(() => ({ x: 0, y: 0, r: 0 }));
    all = new Array(count + 2);
    pulse = null; clock = 0;
  };

  return {
    setup: init, resize: init, stillFrames: 150,
    press(s) { pulse = { x: s.mouse.x, y: s.mouse.y, t: 0 }; },
    draw(s, dt) {
      clock += dt;
      const { ctx, w, h, mouse, colors: c } = s, m = Math.min(w, h);
      for (let i = 0; i < P.length; i++) {
        const p = P[i], b = B[i];
        b.x = (p.fx + p.ax * Math.sin(clock * p.w1 + p.p1)) * w;
        b.y = (p.fy + p.ay * Math.sin(clock * p.w2 + p.p2)) * h;
        b.r = p.r * m;
      }
      let n = 0;
      for (let i = 0; i < B.length; i++) all[n++] = B[i];
      if (mouse.inside) { ptr.x = mouse.x; ptr.y = mouse.y; ptr.r = 0.085 * m; all[n++] = ptr; }
      if (pulse) { // click pulse: a ball that swells, then fades out
        pulse.t += dt;
        const k = pulse.t < 0.3 ? pulse.t / 0.3 : Math.max(0, 1 - (pulse.t - 1.1) / 0.5);
        if (k <= 0) pulse = null;
        else { xb.x = pulse.x; xb.y = pulse.y; xb.r = 0.17 * m * k; all[n++] = xb; }
      }
      fillField(f, cols, rows, cell, all, n, LEVELS[0].v);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      for (const L of LEVELS) {
        const cnt = marchLevel(f, cols, rows, cell, L.v, seg);
        ctx.strokeStyle = c[L.c];
        ctx.beginPath();
        for (let k = 0; k < cnt; k++) {
          const o = k * 4;
          ctx.moveTo(seg[o], seg[o + 1]);
          ctx.lineTo(seg[o + 2], seg[o + 3]);
        }
        ctx.stroke();
      }
    },
  };
}

/* ── tier 2: WebGL2 raymarcher, hover only, plain GLSL ES 3.00 ─────────── */

// @glsl vert
const VERT_SRC = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// @glsl frag
const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2  u_res;
uniform float u_az;    // camera orbit, driven by the pointer
uniform float u_el;
uniform vec3  u_ball[6];  // ball centres, animated on the CPU each frame
uniform float u_rad[6];
uniform vec3  u_fg;
uniform vec3  u_dim;
uniform vec3  u_bg;
uniform vec3  u_accent;

out vec4 frag;

const int   NB    = 6;   // same ball count as tier 1
const float K     = 0.45; // smooth-min blend radius
const int   STEPS = 56;  // sphere-tracing budget
const float FAR   = 6.0;

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float map(vec3 p) {
  float d = 1e5;
  for (int i = 0; i < NB; i++) d = smin(d, length(p - u_ball[i]) - u_rad[i], K);
  return d;
}

// the tier-1 falloff field, evaluated in 3D — used only for surface isolines
float field3(vec3 p) {
  float f = 0.0;
  for (int i = 0; i < NB; i++) {
    vec3 q = p - u_ball[i];
    float r = u_rad[i];
    f += r * r / max(dot(q, q), 1e-4);
  }
  return f;
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.0018, -0.0018);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) +
                   e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

float march(vec3 ro, vec3 rd) {
  float d = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float h = map(ro + rd * d);
    if (h < 0.0012 * max(d, 1.0)) return d;
    d += h * 0.85;
    if (d > FAR) break;
  }
  return -1.0;
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_res) / u_res.y;
  float ce = cos(u_el), se = sin(u_el);
  vec3 ro = vec3(ce * sin(u_az), se, ce * cos(u_az)) * 3.2;
  vec3 fwd = normalize(-ro);
  vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, fwd);
  vec3 rd = normalize(fwd * 1.9 + right * uv.x + up * uv.y);

  float hit = march(ro, rd);
  if (hit < 0.0) { frag = vec4(0.0); return; } // miss: transparent, page bg shows through

  vec3 p = ro + rd * hit;
  vec3 n = calcNormal(p);
  vec3 L = normalize(vec3(0.45, 0.8, 0.5));
  float dif = max(dot(n, L), 0.0);
  // flat toon shading: three quantised lambert bands of ink
  vec3 col = dif > 0.62 ? u_fg : (dif > 0.28 ? u_dim : mix(u_fg, u_bg, 0.62));
  // thin accent silhouette
  float rim = 1.0 - abs(dot(n, rd));
  if (rim > 0.9) col = u_accent;
  // isolines of the scalar field on the surface, echoing the 2D contours
  float fld = field3(p);
  float w = fwidth(fld) * 1.6;
  float g = abs(fract(fld * 1.6) - 0.5) * 2.0; // 0 exactly on an iso crossing
  float line = 1.0 - smoothstep(0.0, max(w, 1e-4), g);
  col = mix(col, u_accent, line * 0.8);

  frag = vec4(col, 1.0);
}`;

// Called once by the integrator with the sketch host div
// (<div class="sketch lab" data-sketch="metaballs">). Capability detection is
// lazy: nothing happens before the first pointerenter.
export function mountMetaballsGL(host) {
  if (reduced) return; // prefers-reduced-motion: tier 2 never starts
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const darkMq = window.matchMedia("(prefers-color-scheme: dark)");
  const SCALE = 0.6; // render resolution as a fraction of the dpr size
  const NB = 6;
  let gl = null, canvas = null, prog = null, uni = {};
  let dead = false, running = false, raf = 0;
  let az = 0.7, el = 0.4, azT = 0.7, elT = 0.4; // camera orbit (pointer-driven)
  let time = 0, last = 0, colors = null;
  const balls = new Float32Array(NB * 3), rads = new Float32Array(NB);
  const rnd = rng(0x6011);
  const GP = Array.from({ length: NB }, () => ({
    ax: 0.50 + 0.10 * rnd(), ay: 0.40 + 0.10 * rnd(), az: 0.30 + 0.08 * rnd(),
    w1: 0.23 + 0.09 * rnd(), p1: rnd() * 6.2832,
    w2: 0.19 + 0.09 * rnd(), p2: rnd() * 6.2832,
    w3: 0.15 + 0.08 * rnd(), p3: rnd() * 6.2832,
    r: 0.30 + 0.07 * rnd(),
  }));
  const probe = document.createElement("canvas").getContext("2d");
  const css3 = (v) => { // any CSS colour -> [r,g,b] floats
    probe.fillStyle = "#000"; probe.fillStyle = v;
    const n = parseInt(probe.fillStyle.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const readColors = () => {
    const cs = getComputedStyle(document.documentElement), g = (k) => cs.getPropertyValue(k).trim();
    return { fg: css3(g("--fg")), dim: css3(g("--dim")), bg: css3(g("--bg")), accent: css3(g("--accent")) };
  };
  const ro = new ResizeObserver(resize);

  function resize() {
    if (!canvas) return;
    const r = host.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr * SCALE));
    const h = Math.max(1, Math.round(r.height * dpr * SCALE));
    if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; }
  }

  function initGL() {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader compile");
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
    gl.useProgram(prog);
    for (const n of ["u_res", "u_az", "u_el", "u_ball", "u_rad", "u_fg", "u_dim", "u_bg", "u_accent"])
      uni[n] = gl.getUniformLocation(prog, n === "u_ball" || n === "u_rad" ? n + "[0]" : n); // array uniforms are queried with [0]
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    colors = readColors();
  }

  function frame(now) {
    raf = 0;
    if (!running || dead) return;
    if (mq.matches) { kill(); return; }          // reduced motion switched on mid-hover
    if (document.hidden) { raf = requestAnimationFrame(frame); return; } // paused: no GPU work
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; time += dt;
    az += (azT - az) * 0.07; el += (elT - el) * 0.07;
    for (let i = 0; i < NB; i++) {
      const p = GP[i];
      balls[i * 3]     = p.ax * Math.sin(time * p.w1 + p.p1);
      balls[i * 3 + 1] = p.ay * Math.sin(time * p.w2 + p.p2);
      balls[i * 3 + 2] = p.az * Math.sin(time * p.w3 + p.p3);
      rads[i] = p.r;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uni.u_res, canvas.width, canvas.height);
    gl.uniform1f(uni.u_az, az);
    gl.uniform1f(uni.u_el, el);
    gl.uniform3fv(uni.u_ball, balls);
    gl.uniform1fv(uni.u_rad, rads);
    gl.uniform3fv(uni.u_fg, colors.fg);
    gl.uniform3fv(uni.u_dim, colors.dim);
    gl.uniform3fv(uni.u_bg, colors.bg);
    gl.uniform3fv(uni.u_accent, colors.accent);
    gl.drawArrays(gl.TRIANGLES, 0, 3); // one full-screen triangle, no buffers
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!running) { running = true; last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); } };
  const stop = () => { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  const retheme = () => { if (gl) colors = readColors(); };

  function kill() { // give up on tier 2 for good; tier 1 is untouched
    dead = true; stop();
    ro.disconnect();
    host.removeEventListener("pointerenter", onEnter);
    host.removeEventListener("pointerleave", onLeave);
    host.removeEventListener("pointermove", onMove);
    window.removeEventListener("themechange", retheme);
    darkMq.removeEventListener?.("change", retheme);
    if (canvas) canvas.remove();
    const flat = host.querySelector("canvas"); if (flat) flat.style.opacity = ""; // context lost mid-hover: show tier 1 again
    canvas = null; gl = null; prog = null; uni = {};
  }

  function onEnter() {
    if (dead) return;
    if (mq.matches) { kill(); return; } // reduced motion: never start
    if (!gl) {
      canvas = document.createElement("canvas");
      gl = canvas.getContext("webgl2", {
        failIfMajorPerformanceCaveat: true, antialias: false, alpha: true, premultipliedAlpha: true,
      });
      // Chrome's SwiftShader (and Mesa llvmpipe) still pass the caveat flag,
      // so also reject software renderers by name.
      const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
      const name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "";
      if (!gl || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) { kill(); return; } // tier 1 only, forever
      const st = canvas.style; // .sketch is position:relative, so this stacks over the 2D canvas
      st.position = "absolute"; st.left = "0"; st.top = "0";
      st.width = "100%"; st.height = "100%";
      st.opacity = "0"; st.transition = "opacity .3s"; st.pointerEvents = "none";
      host.appendChild(canvas);
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); kill(); });
      try { initGL(); } catch { kill(); return; }
      resize();
      ro.observe(host);
      window.addEventListener("themechange", retheme);
      darkMq.addEventListener?.("change", retheme);
    }
    canvas.style.opacity = "1"; // fade in, and fade the 2D isolines out under it
    const flat = host.querySelector("canvas"); if (flat && flat !== canvas) { flat.style.transition = "opacity .3s"; flat.style.opacity = "0"; }
    start();
  }
  function onLeave() {
    if (canvas) canvas.style.opacity = "0"; // fade out over the last presented frame
    const flat = host.querySelector("canvas"); if (flat && flat !== canvas) flat.style.opacity = "";
    stop();                                 // rAF loop stopped: zero cost when not hovered
  }
  function onMove(e) {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    azT = ((e.clientX - r.left) / r.width - 0.5) * 1.5;  // pointer orbits the camera
    elT = (0.5 - (e.clientY - r.top) / r.height) * 0.9;
  }

  host.addEventListener("pointerenter", onEnter);
  host.addEventListener("pointerleave", onLeave);
  host.addEventListener("pointermove", onMove);
}
