// Render TeX left verbatim by build.py (only loaded on pages with `math: true`).
window.addEventListener("DOMContentLoaded", () => {
  const render = window.renderMathInElement; // global from KaTeX auto-render
  if (!render) return;
  render(document.querySelector("main"), {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "\\[", right: "\\]", display: true },
      { left: "\\(", right: "\\)", display: false },
      { left: "$", right: "$", display: false },
    ],
    throwOnError: false,
  });
});
