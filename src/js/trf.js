// TRF explorer: simulate a response = stimulus ⋆ kernel + noise, then estimate the
// kernel back with (ridge) regression on the lagged design matrix X.
// Port of the ipywidgets "TRF Explorer" from the CNSP 2025 tutorial
// (github.com/Hugo-W/CNSP25_tutorial_HWeissbart, notebooks/part_1.ipynb),
// plus the ERP comparison: for impulse stimuli with non-overlapping epochs,
// XᵀX is diagonal and the TRF *is* the (value-weighted) event average.
import { palette, rng } from "./lib/canvas.js";

const FS = 100, DUR = 30, N = FS * DUR, TMIN = -0.2, TMAX = 0.6, JITTER = 0.025;
const LAGS = Array.from({ length: Math.round((TMAX - TMIN) * FS) }, (_, k) => k + Math.round(TMIN * FS));
const L = LAGS.length, WINDOW = (L - 1) / FS; // longest distance between two lags (s)
const KERNELS = {
  "biphasic (N1/P2)": { loc: 0.1, spread: 0.05, bipolar: true },
  "fast, ~150 ms": { loc: 0.15, spread: 0.05 },
  "slow, ~300 ms": { loc: 0.3, spread: 0.1 },
};
const STIMS = {
  events: "event onsets (word onsets)",
  valued: "valued pulses (surprisal)",
  smooth: "smooth signal (envelope)",
};
const DEFAULTS = { stim: "events", kernel: "biphasic (N1/P2)", interval: 0.3, cutoff: 4, snr: 0.5, ridge: true, loglam: 0, seed: 2025 };

// ── simulation ─────────────────────────────────────────────────────────
function kernel({ loc, spread, bipolar }) {
  let h = LAGS.map((l) => Math.exp(-0.5 * ((l / FS - loc) / spread) ** 2));
  if (bipolar) h = h.map((_, k) => (h[Math.min(L - 1, k + 1)] - h[Math.max(0, k - 1)]) / (k === 0 || k === L - 1 ? 1 : 2));
  const norm = Math.hypot(...h);
  return Float64Array.from(h, (v) => v / norm);
}

function gauss(r) { return () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }

function stimulus(p) {
  const r = rng(p.seed), g = gauss(r), x = new Float64Array(N), events = [];
  if (p.stim === "smooth") {
    // white noise, zero-phase Gaussian low-pass (-3 dB at the cutoff), unit variance
    const w = Float64Array.from({ length: N }, g);
    const sig = (Math.sqrt(Math.LN2) / (2 * Math.PI * p.cutoff)) * FS, half = Math.ceil(4 * sig);
    const k = Array.from({ length: 2 * half + 1 }, (_, i) => Math.exp(-0.5 * ((i - half) / sig) ** 2));
    for (let t = 0; t < N; t++) {
      let s = 0;
      for (let i = -half; i <= half; i++) if (t + i >= 0 && t + i < N) s += w[t + i] * k[i + half];
      x[t] = s;
    }
    const sd = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / N);
    for (let t = 0; t < N; t++) x[t] /= sd;
    return { x, events };
  }
  for (let t0 = 0; t0 < DUR; t0 += p.interval) {
    const i = Math.floor((t0 + (2 * r() - 1) * JITTER) * FS);
    if (i < 0 || i >= N || x[i]) continue;
    x[i] = p.stim === "valued" ? g() : 1;
    events.push(i);
  }
  return { x, events };
}

function respond(x, h, snr, seed) {
  const y = new Float64Array(N);
  for (let t = 0; t < N; t++) {
    let s = 0;
    for (let k = 0; k < L; k++) { const i = t - LAGS[k]; if (i >= 0 && i < N) s += x[i] * h[k]; }
    y[t] = s;
  }
  const sd = Math.sqrt(y.reduce((a, v) => a + v * v, 0) / N) || 1, g = gauss(rng(seed + 1));
  const sigma = sd / 10 ** snr;
  for (let t = 0; t < N; t++) y[t] += sigma * g();
  return y;
}

// ── estimation ─────────────────────────────────────────────────────────
// XᵀX and Xᵀy for X[t, k] = x[t − lag_k] (zero outside the recording)
function normal(x, y) {
  const A = new Float64Array(L * L), b = new Float64Array(L), u = new Float64Array(L);
  for (let t = 0; t < N; t++) {
    let any = false;
    for (let k = 0; k < L; k++) { const i = t - LAGS[k]; u[k] = i >= 0 && i < N ? x[i] : 0; any ||= u[k] !== 0; }
    if (!any) continue;
    for (let a = 0; a < L; a++) {
      if (!u[a]) continue;
      b[a] += u[a] * y[t];
      for (let c = a; c < L; c++) A[a * L + c] += u[a] * u[c];
    }
  }
  for (let a = 0; a < L; a++) for (let c = 0; c < a; c++) A[a * L + c] = A[c * L + a];
  return { A, b };
}

// cyclic Jacobi: A = V diag(e) Vᵀ (A symmetric L×L); eigenvalues sorted descending
function eig(A0) {
  const a = Float64Array.from(A0), v = new Float64Array(L * L);
  for (let i = 0; i < L; i++) v[i * L + i] = 1;
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0, diag = 0;
    for (let p = 0; p < L; p++) {
      for (let q = 0; q < L; q++) {
        if (p === q) diag += a[p * L + q] ** 2;
        else off += a[p * L + q] ** 2;
      }
    }
    if (off <= 1e-24 * diag) break;
    for (let p = 0; p < L - 1; p++) for (let q = p + 1; q < L; q++) {
      const apq = a[p * L + q];
      if (Math.abs(apq) < 1e-300) continue;
      const th = (a[q * L + q] - a[p * L + p]) / (2 * apq);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < L; k++) { // rotate columns p, q
        const akp = a[k * L + p], akq = a[k * L + q];
        a[k * L + p] = c * akp - s * akq; a[k * L + q] = s * akp + c * akq;
      }
      for (let k = 0; k < L; k++) { // rotate rows p, q
        const apk = a[p * L + k], aqk = a[q * L + k];
        a[p * L + k] = c * apk - s * aqk; a[q * L + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < L; k++) {
        const vkp = v[k * L + p], vkq = v[k * L + q];
        v[k * L + p] = c * vkp - s * vkq; v[k * L + q] = s * vkp + c * vkq;
      }
    }
  }
  const order = [...Array(L).keys()].sort((i, j) => a[j * L + j] - a[i * L + i]);
  return { e: order.map((i) => a[i * L + i]), V: order.map((i) => Float64Array.from({ length: L }, (_, k) => v[k * L + i])) };
}

// β = (XᵀX + λI)⁻¹ Xᵀy through the eigenbasis (exactly what ridge does: shrink each direction by e/(e+λ))
function solve({ e, V }, b, lam) {
  const beta = new Float64Array(L), floor = Math.max(...e) * 1e-15;
  e.forEach((ej, j) => {
    let proj = 0;
    for (let k = 0; k < L; k++) proj += V[j][k] * b[k];
    const w = proj / Math.max(ej + lam, floor);
    for (let k = 0; k < L; k++) beta[k] += w * V[j][k];
  });
  return beta;
}

// event-locked average, weighted by the event values (plain average for onsets)
function erp(x, y, events) {
  const out = new Float64Array(L), den = new Float64Array(L);
  for (const i of events) for (let k = 0; k < L; k++) {
    const t = i + LAGS[k];
    if (t >= 0 && t < N) { out[k] += x[i] * y[t]; den[k] += x[i] * x[i]; }
  }
  return out.map((v, k) => (den[k] ? v / den[k] : 0));
}

// ── plotting (1px lines, mono labels, theme colours) ──────────────────
const fit = (cv) => {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w: r.width, h: r.height };
};
const fmt = (v) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v) ? v.toExponential(0) : +v.toFixed(2));

function axes(cv, c, xr, yr, { xlabel = "", log = false } = {}) {
  const { g, w, h } = fit(cv), m = { l: 52, r: 10, t: 30, b: 26 };
  const X = (v) => m.l + ((v - xr[0]) / (xr[1] - xr[0])) * (w - m.l - m.r);
  const Y = (v) => m.t + (1 - (v - yr[0]) / (yr[1] - yr[0])) * (h - m.t - m.b);
  g.font = "11px ui-monospace, monospace"; g.lineWidth = 1;
  g.strokeStyle = c.faint; g.fillStyle = c.dim;
  g.strokeRect(m.l + 0.5, m.t + 0.5, w - m.l - m.r - 1, h - m.t - m.b - 1);
  if (!log && yr[0] < 0 && yr[1] > 0) { g.beginPath(); g.moveTo(m.l, Math.round(Y(0)) + 0.5); g.lineTo(w - m.r, Math.round(Y(0)) + 0.5); g.stroke(); }
  g.textAlign = "right";
  for (const v of [yr[0], yr[1]]) g.fillText(log ? `1e${Math.round(v)}` : fmt(v), m.l - 6, Y(v) + 4);
  g.textAlign = "center";
  const step = niceStep((xr[1] - xr[0]) / 6);
  for (let v = Math.ceil(xr[0] / step) * step; v <= xr[1] + 1e-9; v += step) g.fillText(fmt(v), X(v), h - m.b + 14);
  g.textAlign = "right"; g.fillText(xlabel, w - m.r, h - 3);
  g.save(); g.beginPath(); g.rect(m.l, m.t, w - m.l - m.r, h - m.t - m.b); g.clip();
  const line = (xs, ys, color, { dash = [], alpha = 1, width = 1 } = {}) => {
    g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = width; g.setLineDash(dash);
    g.beginPath(); ys.forEach((v, i) => (i ? g.lineTo(X(xs[i]), Y(v)) : g.moveTo(X(xs[i]), Y(v)))); g.stroke();
    g.globalAlpha = 1; g.setLineDash([]); g.lineWidth = 1;
  };
  // legend in the top margin, right-aligned: [[label, color, dashed], ...]
  const legend = (items) => {
    g.restore(); g.save();
    let x = w - m.r;
    g.textAlign = "right";
    for (const [label, color, dashed] of [...items].reverse()) {
      g.fillStyle = c.dim; g.fillText(label, x, m.t - 9); x -= g.measureText(label).width + 6;
      g.strokeStyle = color; g.setLineDash(dashed ? [4, 3] : []); g.lineWidth = dashed ? 1 : 2;
      g.beginPath(); g.moveTo(x - 16, m.t - 13); g.lineTo(x, m.t - 13); g.stroke();
      g.setLineDash([]); g.lineWidth = 1; x -= 30;
    }
  };
  return { g, X, Y, line, legend, done: () => g.restore() };
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
const range = (arrs, pad = 0.1) => {
  let lo = Infinity, hi = -Infinity;
  for (const a of arrs) for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const d = (hi - lo || 1) * pad;
  return [lo - d, hi + d];
};
const hex = (s) => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(s.trim()); return m ? m.slice(1).map((v) => parseInt(v, 16)) : [128, 128, 128]; };

// ── UI ─────────────────────────────────────────────────────────────────
const root = document.getElementById("trf-explorer"); // markup lives in content/tutorials/trfs/trf_app.md
if (root) {
  root.hidden = false;
  for (const [k, v] of Object.entries(STIMS)) root.querySelector("#stim").append(new Option(v, k));
  for (const k of Object.keys(KERNELS)) root.querySelector("#kernel").append(new Option(k, k));
  const $ = (id) => root.querySelector(`#${id}`);
  const [cvSig, cvTrf, cvXtx, cvEig] = root.querySelectorAll("canvas");
  const readout = root.querySelector(".readout");
  let P = { ...DEFAULTS }, sim = null, simKey = "";

  const sync = () => {
    for (const id of ["interval", "cutoff", "snr", "loglam"]) { $(id).value = P[id]; root.querySelector(`output[for=${id}]`).textContent = P[id]; }
    $("stim").value = P.stim; $("kernel").value = P.kernel; $("ridge").checked = P.ridge;
    root.querySelector('[data-for="interval"]').hidden = P.stim === "smooth";
    root.querySelector('[data-for="cutoff"]').hidden = P.stim !== "smooth";
    $("loglam").disabled = !P.ridge;
  };

  function simulate() {
    const key = [P.stim, P.kernel, P.interval, P.cutoff, P.snr, P.seed].join();
    if (key === simKey) return;
    const h = kernel(KERNELS[P.kernel]), { x, events } = stimulus(P);
    const y = respond(x, h, P.snr, P.seed), { A, b } = normal(x, y);
    sim = { h, x, y, events, A, b, E: eig(A), erp: events.length ? erp(x, y, events) : null };
    simKey = key;
  }

  function draw() {
    simulate();
    const c = palette(), { h, x, y, events, A, b, E } = sim;
    const lam = P.ridge ? 10 ** P.loglam : 0, beta = solve(E, b, lam), tk = LAGS.map((l) => l / FS);
    // signals
    const n = 10 * FS, ts = Array.from({ length: n }, (_, i) => i / FS);
    const ys = y.subarray(0, n), xs = x.subarray(0, n), ry = range([ys]);
    const sx = Math.max(...xs.map(Math.abs)) || 1, sy = Math.max(Math.abs(ry[0]), Math.abs(ry[1]));
    let ax = axes(cvSig, c, [0, 10], [-sy, sy], { xlabel: "time (s)" });
    ax.line(ts, Array.from(xs, (v) => (v / sx) * sy * 0.9), c.accent, { alpha: 0.9 });
    ax.line(ts, ys, c.fg, { alpha: 0.8 });
    ax.legend([["stimulus", c.accent], ["response", c.fg]]); ax.done();
    // kernels: y-range from truth and ERP; a wild TRF is clipped and reported
    const ref = range([h, ...(sim.erp ? [sim.erp] : [])], 0.25), full = range([beta], 0.05);
    const span = ref[1] - ref[0];
    const yr = [Math.max(Math.min(ref[0], full[0]), ref[0] - 1.5 * span), Math.min(Math.max(ref[1], full[1]), ref[1] + 1.5 * span)];
    const clipped = full[0] < yr[0] || full[1] > yr[1];
    ax = axes(cvTrf, c, [TMIN, TMAX - 1 / FS], yr, { xlabel: "lag (s)" });
    ax.line(tk, h, c.dim, { dash: [4, 3] });
    if (sim.erp) ax.line(tk, sim.erp, c.accent, { width: 2, alpha: 0.75 });
    ax.line(tk, beta, c.fg);
    ax.legend([["truth", c.dim, true], ["TRF", c.fg], ...(sim.erp ? [["ERP", c.accent]] : [])]); ax.done();
    // XᵀX heatmap: |value| from paper to ink
    {
      const { g, w, h: hh } = fit(cvXtx), off = document.createElement("canvas");
      off.width = off.height = L;
      const og = off.getContext("2d"), img = og.createImageData(L, L), max = Math.max(...A.map(Math.abs)) || 1;
      const [fr, fg, fb] = hex(c.fg), [br, bg, bb] = hex(c.bg);
      for (let i = 0; i < L * L; i++) {
        const t = Math.abs(A[i]) / max;
        img.data.set([br + (fr - br) * t, bg + (fg - bg) * t, bb + (fb - bb) * t, 255], 4 * i);
      }
      og.putImageData(img, 0, 0);
      const s = Math.min(w, hh) - 40;
      g.imageSmoothingEnabled = false;
      g.drawImage(off, (w - s) / 2, (hh - s) / 2 + 6, s, s);
      g.strokeStyle = c.faint; g.strokeRect(Math.round((w - s) / 2) + 0.5, Math.round((hh - s) / 2 + 6) + 0.5, Math.round(s), Math.round(s));
    }
    // eigen spectrum (log10)
    const le = E.e.map((v) => Math.log10(Math.max(v, E.e[0] * 1e-16)));
    const er = [Math.floor(Math.min(...le, P.ridge ? P.loglam : Infinity) - 0.5), Math.ceil(Math.max(...le, P.ridge ? P.loglam : -Infinity) + 0.5)];
    ax = axes(cvEig, c, [0, L - 1], er, { xlabel: "rank", log: true });
    if (P.ridge) ax.line([0, L - 1], [P.loglam, P.loglam], c.accent, { dash: [4, 3] });
    ax.line([...Array(L).keys()], le, c.fg);
    ax.legend([["eigenvalue", c.fg], ...(P.ridge ? [["λ", c.accent, true]] : [])]); ax.done();
    // readout
    const cond = E.e[0] / Math.max(E.e[L - 1], E.e[0] * 1e-16);
    const corr = (u, v) => { const mu = u.reduce((a, q) => a + q, 0) / L, mv = v.reduce((a, q) => a + q, 0) / L; let s = 0, su = 0, sv = 0;
      for (let k = 0; k < L; k++) { s += (u[k] - mu) * (v[k] - mv); su += (u[k] - mu) ** 2; sv += (v[k] - mv) ** 2; } return s / Math.sqrt(su * sv); };
    const lines = [`condition number κ(XᵀX) = ${cond.toExponential(1)}`, `r(TRF, truth) = ${corr(beta, h).toFixed(3)}${clipped ? "   (TRF off scale, clipped)" : ""}`];
    if (events.length) {
      let gap = Infinity;
      for (let i = 1; i < events.length; i++) gap = Math.min(gap, (events[i] - events[i - 1]) / FS);
      const overlap = gap <= WINDOW;
      const diff = Math.max(...beta.map((v, k) => Math.abs(v - sim.erp[k]))) / (Math.max(...sim.erp.map(Math.abs)) || 1);
      lines.unshift(`${events.length} events · shortest gap ${gap.toFixed(2)} s vs TRF window ${WINDOW.toFixed(2)} s → ${overlap ? "epochs OVERLAP" : "no overlap, XᵀX is diagonal"}`);
      lines.push(`max|TRF − ERP| / max|ERP| = ${diff.toExponential(1)}${diff < 1e-9 ? "   TRF ≡ ERP" : ""}`);
    }
    readout.textContent = lines.join("\n");
  }

  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };
  root.addEventListener("input", (e) => {
    const t = e.target;
    if (!t.id || !(t.id in P)) return;
    P[t.id] = t.type === "checkbox" ? t.checked : t.type === "range" ? +t.value : t.value;
    sync(); redraw();
  });
  $("reset").addEventListener("click", () => { P = { ...DEFAULTS }; sync(); redraw(); });
  $("resample").addEventListener("click", () => { P.seed += 1; redraw(); });
  window.addEventListener("themechange", redraw);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redraw);
  new ResizeObserver(redraw).observe(root);
  sync(); redraw();
}
