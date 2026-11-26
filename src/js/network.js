// Home sketch: the site as a network of coupled phase oscillators (Kuramoto).
//
//   dθi/dt = ωi + (Ki / deg i) Σ_j A_ij sin(θj − θi)
//
// Sections are hub nodes (real <a> links laid over the canvas). Edges are
// drawn as right-angle routes and only appear when their two ends are in
// phase; a node that fires sends a spike along its synced edges.
// Ki rises around the cursor and around a hovered hub; a click kicks phases apart.
// Draft of the "navigate a brain network" idea: a parcellated cortex could
// replace this layout, the dynamics stay.
import { sketch, rng } from "./lib/canvas.js";

const host = document.getElementById("net");
if (host) {
  const canvas = host.querySelector("canvas");
  const status = document.getElementById("net-status");
  const hubsDef = JSON.parse(host.dataset.hubs || "[]");
  const TAU = 2 * Math.PI;
  const K0 = 0.4, KMOUSE = 4.5, KHUB = 6, SIGMA = 120, SPEED = 260;

  let nodes = [], edges = [], spikes = [], focus = -1;
  const hist = new Float32Array(240); // order parameter history (sparkline)
  let histI = 0;

  // ── hub links ───────────────────────────────────────────────────
  const hubEls = hubsDef.map((h, i) => {
    const a = document.createElement("a");
    a.className = "hub";
    a.href = h.href;
    a.textContent = h.label;
    const on = () => { focus = i; }, off = () => { focus = -1; };
    a.addEventListener("pointerenter", on);
    a.addEventListener("pointerleave", off);
    a.addEventListener("focus", on);
    a.addEventListener("blur", off);
    host.append(a);
    return a;
  });

  // ── layout: deterministic per size ─────────────────────────────────
  function layout(s) {
    const r = rng(11);
    const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(TAU * r());
    const old = nodes;
    const n = Math.max(40, Math.min(170, Math.round((s.w * s.h) / 5200)));
    const pad = 24;
    nodes = hubsDef.map((_, i) => {
      const a = -Math.PI / 2 + (i * TAU) / hubsDef.length + 0.4;
      return { x: s.w / 2 + 0.36 * s.w * Math.cos(a), y: s.h / 2 + 0.34 * s.h * Math.sin(a), hub: true };
    });
    const dmin = Math.sqrt((s.w * s.h) / n) * 0.62;
    for (let tries = 0; nodes.length < n && tries < 8000; tries++) {
      const x = pad + (s.w - 2 * pad) * r(), y = pad + (s.h - 2 * pad) * r();
      if (nodes.every((m) => Math.hypot(m.x - x, m.y - y) > (m.hub ? dmin * 1.6 : dmin))) nodes.push({ x, y });
    }
    nodes.forEach((m, i) => {
      m.x = Math.round(m.x) + 0.5;
      m.y = Math.round(m.y) + 0.5;
      m.theta = old[i]?.theta ?? TAU * r();
      m.omega = 1.25 + 0.4 * gauss();
      m.nb = [];
      m.flash = 0;
    });
    // k nearest neighbours + a few long-range shortcuts (small world)
    const seen = new Set();
    edges = [];
    const link = (i, j) => {
      const key = i < j ? i * 4096 + j : j * 4096 + i;
      if (i === j || seen.has(key)) return;
      seen.add(key);
      const a = nodes[i], b = nodes[j];
      const corner = r() < 0.5 ? [b.x, a.y] : [a.x, b.y]; // right-angle route
      const l1 = Math.hypot(corner[0] - a.x, corner[1] - a.y), l2 = Math.hypot(b.x - corner[0], b.y - corner[1]);
      edges.push({ i, j, corner, l1, len: l1 + l2 });
      a.nb.push(edges.length - 1);
      b.nb.push(edges.length - 1);
    };
    nodes.forEach((m, i) => {
      const k = m.hub ? 5 : 2;
      nodes.map((q, j) => [Math.hypot(q.x - m.x, q.y - m.y), j]).sort((p, q) => p[0] - q[0])
        .slice(1, k + 1).forEach(([, j]) => link(i, j));
    });
    for (let c = 0; c < 5; c++) link(Math.floor(r() * nodes.length), Math.floor(r() * nodes.length));
    spikes = [];
    hubEls.forEach((a, i) => {
      a.style.left = `${nodes[i].x}px`;
      a.style.top = `${nodes[i].y}px`;
      a.classList.toggle("flip", nodes[i].x > s.w - 140); // label on the left near the right edge
    });
  }

  const other = (e, i) => (e.i === i ? e.j : e.i);
  // point at distance d along edge e, travelling from node `from`
  function along(e, from, d) {
    const a = nodes[from], b = nodes[other(e, from)];
    const fwd = from === e.i;
    const first = fwd ? e.l1 : e.len - e.l1;
    const [cx, cy] = e.corner;
    if (d <= first) { const t = first ? d / first : 0; return [a.x + (cx - a.x) * t, a.y + (cy - a.y) * t]; }
    const rest = e.len - first, t = rest ? (d - first) / rest : 1;
    return [cx + (b.x - cx) * t, cy + (b.y - cy) * t];
  }

  // ── dynamics ──────────────────────────────────────────────────────
  const dth = [];
  function step(s, dt) {
    const near = new Set();
    if (focus >= 0) { near.add(focus); for (const ei of nodes[focus].nb) near.add(other(edges[ei], focus)); }
    const { x: mx, y: my } = s.mouse;
    nodes.forEach((m, i) => {
      const d2 = (m.x - mx) ** 2 + (m.y - my) ** 2;
      const K = K0 + KMOUSE * Math.exp(-d2 / (2 * SIGMA * SIGMA)) + (near.has(i) ? KHUB : 0);
      let sum = 0;
      for (const ei of m.nb) sum += Math.sin(nodes[other(edges[ei], i)].theta - m.theta);
      dth[i] = m.omega + (K / Math.max(1, m.nb.length)) * sum;
    });
    nodes.forEach((m, i) => {
      const prev = m.theta;
      m.theta = (m.theta + dth[i] * dt) % TAU;
      if (m.theta < prev && !s.reduced) fire(m, i); // wrapped past 2π: spike
      m.flash = Math.max(0, m.flash - dt * 1.6);
    });
  }
  function fire(m, i) {
    m.flash = 1;
    for (const ei of m.nb) {
      const e = edges[ei];
      if (spikes.length < 90 && Math.cos(m.theta - nodes[other(e, i)].theta) > 0.85) spikes.push({ e, from: i, d: 0 });
    }
  }

  // ── drawing ───────────────────────────────────────────────────────
  function draw(s, dt) {
    for (let k = 0, n = Math.max(1, Math.round(dt * 120)); k < n; k++) step(s, dt / n);
    const { ctx, w, h, colors: c } = s;
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;

    // cursor crosshair: two hairlines, modern-instrument style
    if (s.mouse.inside) {
      ctx.strokeStyle = c.faint;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(s.mouse.y) + 0.5); ctx.lineTo(w, Math.round(s.mouse.y) + 0.5);
      ctx.moveTo(Math.round(s.mouse.x) + 0.5, 0); ctx.lineTo(Math.round(s.mouse.x) + 0.5, h);
      ctx.stroke();
    }

    // edges: visible only when the two ends are in phase
    const hot = new Set();
    if (focus >= 0) for (const ei of nodes[focus].nb) hot.add(ei);
    edges.forEach((e, ei) => {
      const a = nodes[e.i], b = nodes[e.j];
      const coh = Math.cos(a.theta - b.theta);
      if (coh < 0.6 && !hot.has(ei)) return;
      ctx.globalAlpha = hot.has(ei) ? 1 : ((coh - 0.6) / 0.4) ** 2 * 0.85;
      ctx.strokeStyle = hot.has(ei) ? c.accent : c.fg;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(e.corner[0], e.corner[1]); ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // spikes travelling along synced edges
    ctx.fillStyle = c.accent;
    spikes = spikes.filter((p) => {
      p.d += SPEED * dt;
      if (p.d >= p.e.len) return false;
      const [x, y] = along(p.e, p.from, p.d);
      ctx.fillRect(Math.round(x) - 1.5, Math.round(y) - 1.5, 3, 3);
      return true;
    });

    // nodes: squares whose ink follows the phase; firing draws a square ring
    nodes.forEach((m) => {
      const act = ((1 + Math.cos(m.theta)) / 2) ** 4;
      const sz = m.hub ? 6 : 3;
      ctx.globalAlpha = 0.25 + 0.75 * act;
      ctx.fillStyle = m.hub ? c.accent : c.fg;
      ctx.fillRect(m.x - sz / 2, m.y - sz / 2, sz, sz);
      if (m.flash > 0) {
        const rr = sz / 2 + 14 * (1 - m.flash);
        ctx.globalAlpha = m.flash * 0.5;
        ctx.strokeStyle = c.fg;
        ctx.strokeRect(Math.round(m.x - rr) + 0.5, Math.round(m.y - rr) + 0.5, Math.round(2 * rr), Math.round(2 * rr));
      }
    });
    ctx.globalAlpha = 1;
    hubEls.forEach((a, i) => a.classList.toggle("fire", nodes[i].flash > 0.75));

    // order parameter r = |mean e^{iθ}| and its sparkline, bottom right
    let re = 0, im = 0;
    for (const m of nodes) { re += Math.cos(m.theta); im += Math.sin(m.theta); }
    const r = Math.hypot(re, im) / nodes.length;
    hist[histI++ % hist.length] = r;
    const W = Math.min(180, w / 4), H = 28, x0 = w - W - 14, y0 = h - H - 12;
    ctx.strokeStyle = c.faint;
    ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(W), H);
    ctx.strokeStyle = c.fg;
    ctx.beginPath();
    for (let k = 0; k < hist.length; k++) {
      const v = hist[(histI + k) % hist.length];
      const x = x0 + (k / (hist.length - 1)) * W, y = y0 + H - v * H;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    if (status && s.frame % 6 === 0) {
      status.textContent = `kuramoto · n ${nodes.length} · edges ${edges.length} · sync r ${r.toFixed(2)}`;
    }
  }

  sketch(canvas, {
    target: host,
    setup: layout,
    resize: layout,
    draw,
    stillFrames: 400, // reduced motion: settle the dynamics, draw once
    press(s) {
      for (const m of nodes) { // kick: scramble phases near the click
        const d = Math.hypot(m.x - s.mouse.x, m.y - s.mouse.y);
        if (d < 160) m.theta = (m.theta + TAU * (1 - d / 160) * (Math.random() - 0.5) * 2 + TAU) % TAU;
      }
    },
  });
}
