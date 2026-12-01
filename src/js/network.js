// Home sketch: the site as a modular network of coupled phase oscillators.
//
//   dθi/dt = ωi + (Ki / deg i) Σ_j A_ij sin(θj − θi)
//
// One module (cluster) per section, centred on the section's hub node (a real
// <a> laid over the canvas). Modules are dense inside and sparsely bridged, and
// each has its own mean frequency, so they tend to sync internally and drift
// against each other. Ki rises around the cursor, and hovering a section
// spreads coupling out from its hub hop by hop (drawn as a fading wavefront).
// Readout: phasor of r e^{iψ} = mean e^{iθ}, global r(t), and r(t) per module.
// Modules are bridged into a small world (at most one module is segregated,
// hanging on a single bridge). Click: rewire edges in a disc under the cursor;
// the [rewire] button draws a whole new graph.
import { sketch, rng } from "./lib/canvas.js";

const host = document.getElementById("net");
if (host) {
  const canvas = host.querySelector("canvas");
  const status = document.getElementById("net-status");
  const hubsDef = JSON.parse(host.dataset.hubs || "[]");
  const TAU = 2 * Math.PI;
  const K0 = 0.9, KMOUSE = 4.5, KHUB = 6, SIGMA = 120;
  const HOP = 0.12, FADE = 0.62; // spread: seconds per hop, alpha/coupling decay per hop
  const C = Math.max(1, hubsDef.length);

  let nodes = [], edges = [], seed = 11, time = 0;
  let spread = null; // { src, t0, dist[], out } while a section is hovered / fading out
  const N = 300, hist = new Float32Array(N), chist = new Float32Array(N * C);
  let histI = 0, sampleT = 0;
  const DT_HIST = 0.1; // r(t) sample period: N * DT_HIST = 30 s on screen

  // ── hub links ───────────────────────────────────────────────────
  const hubEls = hubsDef.map((h, i) => {
    const a = document.createElement("a");
    a.className = "hub";
    a.href = h.href;
    a.textContent = h.label;
    const on = () => { spread = { src: i, t0: time, dist: hops(i), out: null }; };
    const off = () => { if (spread?.src === i) spread.out = time; };
    a.addEventListener("pointerenter", on);
    a.addEventListener("pointerleave", off);
    a.addEventListener("focus", on);
    a.addEventListener("blur", off);
    host.append(a);
    return a;
  });

  const key = (i, j) => (i < j ? i * 4096 + j : j * 4096 + i);
  function link(i, j) {
    if (i === j || nodes[i].nb.includes(j)) return false;
    edges.push({ i, j });
    nodes[i].nb.push(j);
    nodes[j].nb.push(i);
    return true;
  }
  function pick(r, n, ok) { // random index satisfying ok (falls back to any)
    for (let t = 0; t < 200; t++) { const k = Math.floor(r() * n); if (ok(k)) return k; }
    return Math.floor(r() * n);
  }

  // click: reassign about half of the connections touching the disc under the cursor
  // (new partner among the 8 nearest nodes; 5% of the time anywhere, a long-range shortcut)
  const RW = 90;
  let fresh = []; // { e, t } newly made edges, drawn in accent while they fade
  let ring = null; // { x, y, t } click marker
  function rewireAt(x, y) {
    const inside = (m) => Math.hypot(m.x - x, m.y - y) < RW;
    const drop = edges.filter((e) => (inside(nodes[e.i]) || inside(nodes[e.j])) && Math.random() < 0.5);
    const gone = new Set(drop.map((e) => key(e.i, e.j)));
    edges = edges.filter((e) => !gone.has(key(e.i, e.j)));
    nodes.forEach((m) => { m.nb = []; });
    for (const e of edges) { nodes[e.i].nb.push(e.j); nodes[e.j].nb.push(e.i); }
    for (const e of drop) { // keep the end inside the disc, give it a new partner
      const i = inside(nodes[e.i]) ? e.i : e.j;
      const m = nodes[i];
      const cands = nodes.map((q, j) => [Math.hypot(q.x - m.x, q.y - m.y), j]).sort((p, q) => p[0] - q[0]).slice(1, 9); // 8 nearest
      for (let t = 0; t < 20; t++) {
        const j = Math.random() < 0.05 ? Math.floor(Math.random() * nodes.length)
          : cands[Math.floor(Math.random() * cands.length)]?.[1];
        if (j != null && link(i, j)) { fresh.push({ e: edges[edges.length - 1], t: time }); break; }
      }
    }
    for (const m of nodes) if (!m.nb.length) link(nodes.indexOf(m), nodes.map((q, j) => [Math.hypot(q.x - m.x, q.y - m.y), j]).sort((a, b) => a[0] - b[0])[1][1]);
    ring = { x, y, t: time };
    if (spread) spread.dist = hops(spread.src);
  }

  function hops(src) { // BFS hop distance from src
    const d = new Array(nodes.length).fill(Infinity), q = [src];
    d[src] = 0;
    for (let k = 0; k < q.length; k++) for (const j of nodes[q[k]].nb) if (d[j] === Infinity) { d[j] = d[q[k]] + 1; q.push(j); }
    return d;
  }

  // ── layout: deterministic per size and seed ───────────────────────
  function layout(s) {
    const r = rng(seed);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(TAU * r());
    const old = nodes;
    const n = Math.max(40, Math.min(170, Math.round((s.w * s.h) / 5200)));
    const pad = 24, rot = seed === 11 ? 0.4 : TAU * r();
    nodes = hubsDef.map((_, i) => {
      const a = -Math.PI / 2 + (i * TAU) / C + rot;
      return { x: s.w / 2 + 0.36 * s.w * Math.cos(a), y: s.h / 2 + 0.34 * s.h * Math.sin(a), hub: true, c: i };
    });
    const dmin = Math.sqrt((s.w * s.h) / n) * 0.62;
    for (let tries = 0; nodes.length < n && tries < 8000; tries++) {
      const x = pad + (s.w - 2 * pad) * r(), y = pad + (s.h - 2 * pad) * r();
      if (nodes.every((m) => Math.hypot(m.x - x, m.y - y) > (m.hub ? dmin * 1.6 : dmin))) nodes.push({ x, y });
    }
    const wc = Array.from({ length: C }, () => 2.4 + 0.7 * gauss()); // module mean frequency (rad/s)
    nodes.forEach((m, i) => {
      if (!m.hub) { // module = nearest hub (stretched y so modules are not thin slivers)
        let best = Infinity;
        for (let c = 0; c < C; c++) {
          const d = Math.hypot(nodes[c].x - m.x, (nodes[c].y - m.y) * 1.4);
          if (d < best) { best = d; m.c = c; }
        }
      }
      m.x = Math.round(m.x) + 0.5;
      m.y = Math.round(m.y) + 0.5;
      m.theta = old[i]?.theta ?? TAU * r();
      m.omega = wc[m.c] + 0.25 * gauss();
      m.nb = [];
    });
    // small world: dense local modules, bridged so that every module is integrated
    // except at most one (sometimes) segregated module with a single bridge
    edges = [];
    const byDist = (m) => nodes.map((q, j) => [Math.hypot(q.x - m.x, q.y - m.y), j]).sort((p, q) => p[0] - q[0]);
    const near = nodes.map(byDist);
    nodes.forEach((m, i) => near[i].filter(([, j]) => j !== i && nodes[j].c === m.c)
      .slice(0, m.hub ? 5 : 3).forEach(([, j]) => link(i, j)));
    const lone = r() < 0.5 ? Math.floor(r() * C) : -1;
    const bridges = Array(C).fill(0);
    for (let tries = 0; tries < 4000; tries++) {
      const open = bridges.findIndex((b, c) => c !== lone && b < 3);
      if (open < 0) break;
      const i = pick(r, nodes.length, (k) => nodes[k].c === open);
      const o = near[i].find(([, j]) => nodes[j].c !== open && nodes[j].c !== lone);
      if (o && link(i, o[1])) { bridges[open]++; bridges[nodes[o[1]].c]++; }
    }
    if (lone >= 0) { // the segregated module: one bridge to its nearest neighbour module
      const i = pick(r, nodes.length, (k) => nodes[k].c === lone && !nodes[k].hub);
      const o = near[i].find(([, j]) => nodes[j].c !== lone);
      if (o) link(i, o[1]);
    }
    for (let k = 0; k < 4; k++) { // a few long-range shortcuts between integrated modules
      const i = pick(r, nodes.length, (q) => nodes[q].c !== lone), j = pick(r, nodes.length, (q) => nodes[q].c !== lone);
      if (nodes[i].c !== nodes[j].c) link(i, j);
    }
    hubEls.forEach((a, i) => {
      a.style.left = `${nodes[i].x}px`;
      a.style.top = `${nodes[i].y}px`;
      a.classList.toggle("flip", nodes[i].x > s.w - 140); // label on the left near the right edge
    });
    if (spread) spread.dist = hops(spread.src);
  }

  // ── dynamics ──────────────────────────────────────────────────────
  const front = () => { // fraction-weighted hop reach of the spread, 0 when gone
    if (!spread) return { reach: -1, gain: 0 };
    const gain = spread.out == null ? 1 : Math.max(0, 1 - (time - spread.out) / 0.5);
    if (gain === 0) spread = null;
    return spread ? { reach: (time - spread.t0) / HOP, gain } : { reach: -1, gain: 0 };
  };
  const dth = [];
  function step(s, dt, f) {
    const { x: mx, y: my } = s.mouse;
    nodes.forEach((m, i) => {
      const d2 = (m.x - mx) ** 2 + (m.y - my) ** 2;
      let K = K0 + KMOUSE * Math.exp(-d2 / (2 * SIGMA * SIGMA));
      if (spread && spread.dist[i] <= f.reach) K += KHUB * f.gain * FADE ** spread.dist[i];
      let sum = 0;
      for (const j of m.nb) sum += Math.sin(nodes[j].theta - m.theta);
      dth[i] = m.omega + (K / Math.max(1, m.nb.length)) * sum;
    });
    nodes.forEach((m, i) => { m.theta = (m.theta + dth[i] * dt) % TAU; });
  }

  // ── drawing ───────────────────────────────────────────────────────
  function draw(s, dt) {
    time += dt;
    const f = front();
    for (let k = 0, n = Math.max(1, Math.round(dt * 120)); k < n; k++) step(s, dt / n, f);
    const { ctx, w, h, colors: c } = s;
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;

    ctx.strokeStyle = c.faint;
    ctx.beginPath();
    for (const e of edges) { ctx.moveTo(nodes[e.i].x, nodes[e.i].y); ctx.lineTo(nodes[e.j].x, nodes[e.j].y); }
    ctx.stroke();

    if (s.mouse.inside) { // coupling field of the cursor: edges darken where K is raised
      ctx.strokeStyle = c.fg;
      for (const e of edges) {
        const a = nodes[e.i], b = nodes[e.j];
        const d2 = ((a.x + b.x) / 2 - s.mouse.x) ** 2 + ((a.y + b.y) / 2 - s.mouse.y) ** 2;
        const g = Math.exp(-d2 / (2 * SIGMA * SIGMA));
        if (g < 0.05) continue;
        ctx.globalAlpha = 0.7 * g;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    fresh = fresh.filter((f) => time - f.t < 1.2);
    ctx.strokeStyle = c.accent;
    for (const f of fresh) {
      ctx.globalAlpha = 1 - (time - f.t) / 1.2;
      ctx.beginPath(); ctx.moveTo(nodes[f.e.i].x, nodes[f.e.i].y); ctx.lineTo(nodes[f.e.j].x, nodes[f.e.j].y); ctx.stroke();
    }
    if (ring && time - ring.t < 0.8) { // soft disc over the rewired area, fading out
      const g = ctx.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, RW);
      g.addColorStop(0, c.accent);
      g.addColorStop(0.6, c.accent);
      ctx.fillStyle = c.accent; // normalised to #rrggbb, so "00" = same hue at zero alpha (no grey fringe)
      g.addColorStop(1, `${ctx.fillStyle}00`);
      ctx.globalAlpha = 0.12 * (1 - (time - ring.t) / 0.8);
      ctx.fillStyle = g;
      ctx.fillRect(ring.x - RW, ring.y - RW, 2 * RW, 2 * RW);
    }
    ctx.globalAlpha = 1;

    if (spread) { // wavefront from the hovered hub: each hop fainter, the front edge grows in
      ctx.strokeStyle = c.accent;
      for (const e of edges) {
        const d = Math.min(spread.dist[e.i], spread.dist[e.j]);
        const grow = Math.min(1, f.reach - d); // 0..1 along the edge while the front crosses it
        if (grow <= 0) continue;
        const [a, b] = spread.dist[e.i] <= spread.dist[e.j] ? [nodes[e.i], nodes[e.j]] : [nodes[e.j], nodes[e.i]];
        ctx.globalAlpha = f.gain * FADE ** d;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * grow, a.y + (b.y - a.y) * grow);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // nodes: squares whose ink follows the phase
    for (const m of nodes) {
      const act = ((1 + Math.cos(m.theta)) / 2) ** 2;
      const sz = m.hub ? 6 : 4;
      ctx.globalAlpha = 0.05 + 0.95 * act;
      ctx.fillStyle = m.hub ? c.accent : c.fg;
      ctx.fillRect(m.x - sz / 2, m.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;

    // order parameters: global r e^{iψ} and per-module r_c
    let re = 0, im = 0;
    const cre = new Float32Array(C), cim = new Float32Array(C), cn = new Float32Array(C);
    for (const m of nodes) {
      const x = Math.cos(m.theta), y = Math.sin(m.theta);
      re += x; im += y; cre[m.c] += x; cim[m.c] += y; cn[m.c]++;
    }
    re /= nodes.length; im /= nodes.length;
    const r = Math.hypot(re, im);
    const rc = Array.from({ length: C }, (_, k) => (cn[k] ? Math.hypot(cre[k], cim[k]) / cn[k] : 0));
    sampleT += dt;
    if (histI === 0 || sampleT >= DT_HIST) {
      sampleT = 0;
      const slot = histI++ % N;
      hist[slot] = r;
      for (let k = 0; k < C; k++) chist[k * N + slot] = rc[k];
    }

    const H = 40, R = H / 2, W = Math.min(280, w / 3);
    const x0 = Math.round(w - W - 16), y0 = Math.round(h - H - 16), cx = x0 - R - 16, cy = y0 + R;
    ctx.fillStyle = c.bg; // plate so the graph never runs under the readout
    ctx.fillRect(cx - R - 10, y0 - 10, x0 + W - cx + R + 20, H + 20);
    ctx.strokeStyle = c.faint;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.moveTo(x0, y0 + 0.5); ctx.lineTo(x0 + W, y0 + 0.5); // r = 1
    ctx.moveTo(x0, y0 + H + 0.5); ctx.lineTo(x0 + W, y0 + H + 0.5); // r = 0
    ctx.stroke();
    ctx.strokeStyle = c.accent;
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(cx + re * R, cy - im * R);
    ctx.stroke();
    const filled = Math.min(histI, N); // series scroll in from the right
    const trace = (buf, off) => {
      ctx.beginPath();
      for (let k = N - filled; k < N; k++) {
        const x = x0 + (k / (N - 1)) * W, y = y0 + H - buf[off + ((histI + k) % N)] * H;
        if (k > N - filled) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    };
    ctx.globalAlpha = 0.45;
    for (let k = 0; k < C; k++) {
      ctx.strokeStyle = spread?.src === k ? c.accent : c.dim;
      trace(chist, k * N);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.fg;
    trace(hist, 0);
    if (status && s.frame % 6 === 0) {
      status.textContent = `kuramoto · n ${nodes.length} · r ${r.toFixed(2)} · modules ${rc.map((v) => v.toFixed(1)).join(" ")}`;
    }
  }

  const sk = sketch(canvas, {
    target: host,
    setup: layout,
    resize: layout,
    draw,
    stillFrames: 400, // reduced motion: settle the dynamics, draw once
    press(s) {
      rewireAt(s.mouse.x, s.mouse.y);
      if (s.reduced) for (let i = 0; i < 60; i++) draw(s, 1 / 30);
    },
  });
  document.getElementById("net-rewire")?.addEventListener("click", () => { // whole new graph, phases carry over
    seed += 1;
    fresh = [];
    layout(sk);
    histI = 0;
    if (sk.reduced) for (let i = 0; i < 400; i++) draw(sk, 1 / 30);
  });
}
