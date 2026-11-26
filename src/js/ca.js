// Lab: elementary cellular automaton (Wolfram rules 0–255), scrolling upward.
// Port of an old p5 sketch (CA_1D) to plain text.
(() => {
  const host = document.getElementById("ca");
  if (!host) return;
  const pre = host.querySelector("pre");
  const status = document.getElementById("ca-status");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ON = "█", OFF = " ";
  const ROWS = 24;
  const NICE = [30, 45, 54, 60, 73, 90, 105, 110, 122, 126, 150, 182];

  const q = new URLSearchParams(location.search).get("rule");
  let rule = q !== null && Number.isInteger(+q) ? ((+q % 256) + 256) % 256 : 110;
  let cols = 80, row = [], hist = [];

  const measure = () => {
    const probe = document.createElement("span");
    probe.textContent = "M".repeat(20);
    pre.append(probe);
    const cw = probe.getBoundingClientRect().width / 20 || 8;
    probe.remove();
    cols = Math.max(20, Math.floor(host.clientWidth / cw));
  };
  const seed = (single = true) => {
    row = Array.from({ length: cols }, () => (single ? 0 : Number(Math.random() < 0.5)));
    if (single) row[rule === 110 ? cols - 2 : Math.floor(cols / 2)] = 1;
    hist = [row];
  };
  const next = () => {
    row = row.map((_, i) => {
      const l = row[(i - 1 + cols) % cols], c = row[i], r = row[(i + 1) % cols];
      return (rule >> ((l << 2) | (c << 1) | r)) & 1;
    });
    hist.push(row);
    if (hist.length > ROWS) hist.shift();
  };
  const draw = () => {
    pre.textContent = hist.map((r) => r.map((v) => (v ? ON : OFF)).join("")).join("\n")
      + "\n".repeat(Math.max(0, ROWS - hist.length));
    const bits = rule.toString(2).padStart(8, "0");
    status.textContent = `rule ${String(rule).padStart(3)}  ${bits}  [111 110 101 100 011 010 001 000]`;
  };
  const setRule = (r) => {
    rule = (r + 256) % 256;
    seed(true);
    if (still) for (let i = 0; i < ROWS; i++) next();
    draw();
  };

  for (const b of document.querySelectorAll("[data-ca]")) {
    b.addEventListener("click", () => {
      const a = b.dataset.ca;
      if (a === "prev") setRule(rule - 1);
      else if (a === "next") setRule(rule + 1);
      else if (a === "rand") setRule(NICE[Math.floor(Math.random() * NICE.length)]);
      else { seed(false); draw(); }
    });
  }

  measure();
  setRule(rule);
  // mobile browsers fire resize on scroll (address bar): only restart when the width in chars changes
  window.addEventListener("resize", () => {
    const before = cols;
    measure();
    if (cols !== before) setRule(rule);
  });
  if (still) return;
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  setInterval(() => { if (visible && !document.hidden) { next(); draw(); } }, 90);
})();
