// Home sketch: the site as a network of coupled phase oscillators (Kuramoto),
// rendered as ASCII. Sections are hub nodes (real links). An edge is only drawn
// when its two ends are in phase, so "connectivity" appears as synchrony.
//
//   dθi/dt = ωi + (Ki / deg i) Σ_j A_ij sin(θj − θi)
//
// Ki rises near the cursor and around a hovered hub; clicking empty space kicks
// nearby phases apart. Draft of the "navigate through a brain network" idea —
// the 3D parcellated brain would replace the layout, the dynamics can stay.
(() => {
  const host = document.getElementById("net");
  if (!host) return;
  const pre = host.querySelector("pre");
  const status = document.getElementById("net-status");
  const hubsDef = JSON.parse(host.dataset.hubs || "[]");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // deterministic layout: same network on every visit
  let seed = 7;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());

  // ── nodes in normalised [0,1]² coordinates ───────────────────────────
  const nodes = hubsDef.map((h, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / hubsDef.length + 0.35;
    return { u: 0.5 + 0.37 * Math.cos(a), v: 0.5 + 0.36 * Math.sin(a), hub: h };
  });
  const N = 56;
  for (let tries = 0; nodes.length < N && tries < 5000; tries++) {
    const u = 0.03 + 0.94 * rand(), v = 0.06 + 0.88 * rand();
    if (nodes.every((n) => Math.hypot((n.u - u) * 2.2, n.v - v) > (n.hub ? 0.16 : 0.085))) nodes.push({ u, v });
  }
  for (const n of nodes) {
    n.theta = 2 * Math.PI * rand();
    n.omega = 1.3 + 0.45 * gauss(); // rad/s
    n.nb = [];
  }
  // k-nearest-neighbour graph (+ a few long-range shortcuts: small world)
  const d2 = (a, b) => ((a.u - b.u) * 2.2) ** 2 + (a.v - b.v) ** 2;
  const edges = new Set();
  const link = (i, j) => {
    if (i === j) return;
    const key = i < j ? `${i}-${j}` : `${j}-${i}`;
    if (edges.has(key)) return;
    edges.add(key);
    nodes[i].nb.push(j);
    nodes[j].nb.push(i);
  };
  nodes.forEach((n, i) => {
    const k = n.hub ? 4 : 2;
    nodes.map((m, j) => [d2(n, m), j]).sort((a, b) => a[0] - b[0]).slice(1, k + 1).forEach(([, j]) => link(i, j));
  });
  for (let s = 0; s < 4; s++) link(Math.floor(rand() * nodes.length), Math.floor(rand() * nodes.length));
  const E = [...edges].map((k) => k.split("-").map(Number));

  // ── geometry (characters) ─────────────────────────────────────────────
  let cols = 0, rows = 0, cw = 8, lh = 15;
  const measure = () => {
    const probe = document.createElement("span");
    probe.textContent = "M".repeat(20);
    pre.append(probe);
    cw = probe.getBoundingClientRect().width / 20 || 8;
    probe.remove();
    lh = parseFloat(getComputedStyle(pre).lineHeight) || 15;
    cols = Math.max(20, Math.floor(host.clientWidth / cw));
    rows = host.clientWidth < 500 ? 22 : 20;
    for (const n of nodes) {
      n.x = Math.round(n.u * (cols - 1));
      n.y = Math.round(n.v * (rows - 1));
    }
    placeHubs();
  };

  // hub labels are real <a> elements laid over the ASCII
  const hubEls = [];
  let focus = -1;
  nodes.forEach((n, i) => {
    if (!n.hub) return;
    const a = document.createElement("a");
    a.className = "hub";
    a.href = n.hub.href;
    a.textContent = n.hub.label;
    a.addEventListener("pointerenter", () => { focus = i; });
    a.addEventListener("pointerleave", () => { focus = -1; });
    a.addEventListener("focus", () => { focus = i; });
    a.addEventListener("blur", () => { focus = -1; });
    host.append(a);
    hubEls.push([a, n]);
  });
  function placeHubs() {
    for (const [a, n] of hubEls) {
      a.style.left = `${(n.x + 0.5) * cw}px`;
      a.style.top = `${(n.y + 0.5) * lh}px`;
    }
  }

  // ── interaction ─────────────────────────────────────────────────────
  let mx = -1e4, my = -1e4;
  const pointer = (e) => {
    const r = host.getBoundingClientRect();
    mx = e.clientX - r.left;
    my = e.clientY - r.top;
  };
  host.addEventListener("pointermove", pointer);
  host.addEventListener("pointerleave", () => { mx = my = -1e4; });
  host.addEventListener("pointerdown", (e) => {
    if (e.target.closest("a")) return;
    pointer(e);
    for (const n of nodes) { // kick: scramble phases near the click
      const d = Math.hypot((n.x + 0.5) * cw - mx, (n.y + 0.5) * lh - my);
      if (d < 140) n.theta += Math.PI * (rand() * 2 - 1) * (1 - d / 140) * 2;
    }
  });

  // ── dynamics ────────────────────────────────────────────────────────
  const K0 = 0.35, KMOUSE = 4.0, KHUB = 5.0, SIGMA = 110;
  const dth = new Float64Array(nodes.length);
  const step = (dt) => {
    const nearFocus = new Set(focus >= 0 ? [focus, ...nodes[focus].nb] : []);
    nodes.forEach((n, i) => {
      const d = Math.hypot((n.x + 0.5) * cw - mx, (n.y + 0.5) * lh - my);
      const K = K0 + KMOUSE * Math.exp(-(d * d) / (2 * SIGMA * SIGMA)) + (nearFocus.has(i) ? KHUB : 0);
      let s = 0;
      for (const j of n.nb) s += Math.sin(nodes[j].theta - n.theta);
      dth[i] = n.omega + (K / Math.max(1, n.nb.length)) * s;
    });
    nodes.forEach((n, i) => { n.theta = (n.theta + dth[i] * dt) % (2 * Math.PI); });
  };

  // ── rendering ───────────────────────────────────────────────────────
  const NODE = "·∘oO@";
  const lineChar = (dx, dy) => {
    const a = Math.atan2(dy, dx * (cw / lh));
    const t = ((a + Math.PI) / Math.PI) * 4; // octants
    return "-\\|/-\\|/-"[Math.round(t) % 8];
  };
  const draw = () => {
    const g = Array.from({ length: rows }, () => new Array(cols).fill(" "));
    for (const [i, j] of E) {
      const a = nodes[i], b = nodes[j];
      const c = Math.cos(a.theta - b.theta); // phase coherence of the pair
      if (c < 0.55) continue;
      const ch = c > 0.93 ? lineChar(b.x - a.x, b.y - a.y) : c > 0.8 ? ":" : ".";
      // Bresenham between the two nodes
      let x0 = a.x, y0 = a.y;
      const x1 = b.x, y1 = b.y, dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        if (g[y0]?.[x0] === " ") g[y0][x0] = ch;
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    for (const n of nodes) {
      const act = (1 + Math.cos(n.theta)) / 2;
      if (g[n.y]) g[n.y][n.x] = NODE[Math.min(NODE.length - 1, Math.floor(act * NODE.length))];
    }
    pre.textContent = g.map((r) => r.join("")).join("\n");
    for (const [a, n] of hubEls) a.classList.toggle("fire", Math.cos(n.theta) > 0.97);

    // order parameter r e^{iψ} = mean of e^{iθ}
    let re = 0, im = 0;
    for (const n of nodes) { re += Math.cos(n.theta); im += Math.sin(n.theta); }
    const r = Math.hypot(re, im) / nodes.length;
    const bar = "#".repeat(Math.round(r * 10)).padEnd(10, ".");
    if (status) status.textContent = `kuramoto  n=${nodes.length}  r=${r.toFixed(2)} [${bar}]`;
  };

  // ── loop ────────────────────────────────────────────────────────────
  measure();
  window.addEventListener("resize", () => { measure(); draw(); });
  if (still) {
    for (let s = 0; s < 300; s++) step(1 / 30);
    draw();
    return;
  }
  let visible = true, last = performance.now(), acc = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (visible && !document.hidden) {
      acc += dt;
      while (acc > 1 / 60) { step(1 / 60); acc -= 1 / 60; }
      draw();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
