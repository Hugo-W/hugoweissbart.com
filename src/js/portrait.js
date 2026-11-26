// About page: the portrait photo re-drawn as ASCII (luminance -> glyph density).
// Click toggles photo / ascii. The <img> is the no-JS fallback.
(() => {
  const host = document.querySelector("[data-portrait]");
  if (!host) return;
  const img = host.querySelector("img");
  const RAMP = " .,:;-=+*#%@"; // light -> dark (dark ink on light paper)
  const W = 64;

  const render = () => {
    const h = Math.round((W * img.naturalHeight) / img.naturalWidth / 2); // chars are ~2x taller than wide
    const c = document.createElement("canvas");
    c.width = W;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, h);
    const px = g.getImageData(0, 0, W, h).data;
    let out = "";
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        const a = px[k + 3] / 255;
        const lum = (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
        // ink = how much a pixel darkens the paper; glyphs take the text colour,
        // so the same density map reads right in both light and dark themes
        const v = a * (1 - lum);
        out += RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))];
      }
      out += "\n";
    }
    return out;
  };

  const pre = document.createElement("pre");
  pre.className = "ascii";
  pre.setAttribute("role", "img");
  pre.setAttribute("aria-label", img.alt);
  const show = (ascii) => {
    pre.hidden = !ascii;
    img.hidden = ascii;
  };
  const go = () => {
    pre.textContent = render();
    host.prepend(pre);
    show(true);
  };
  host.addEventListener("click", () => show(pre.hidden));
  host.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(pre.hidden); }
  });
  if (img.complete && img.naturalWidth) go();
  else img.addEventListener("load", go, { once: true });
})();
