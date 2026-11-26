// Site chrome: theme toggle (auto → dark → light) and copy buttons.
(() => {
  const root = document.documentElement;
  const btn = document.querySelector(".theme");
  const order = ["auto", "dark", "light"];
  const current = () => root.dataset.theme || "auto";
  const show = () => { if (btn) btn.textContent = `[${current()}]`; };
  btn?.addEventListener("click", () => {
    const next = order[(order.indexOf(current()) + 1) % order.length];
    if (next === "auto") delete root.dataset.theme; else root.dataset.theme = next;
    try {
      if (next === "auto") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch { /* storage blocked (private mode): theme just won't persist */ }
    show();
    window.dispatchEvent(new Event("themechange"));
  });
  show();

  for (const b of document.querySelectorAll("[data-copy]")) {
    b.addEventListener("click", async () => {
      const src = document.querySelector(b.dataset.copy);
      try { await navigator.clipboard.writeText(src.textContent); b.textContent = "copied"; }
      catch { b.textContent = "select + ctrl-c"; }
      setTimeout(() => { b.textContent = "copy"; }, 1500);
    });
  }
})();
