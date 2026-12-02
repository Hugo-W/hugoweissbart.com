// Rasterise what is currently on screen (text, frame borders, canvases) into
// a w×h canvas: opaque black where the page has ink, transparent elsewhere.
// Shared by the "game of life me" and "fluid me" easter eggs.
export function rasterPage(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = "#000"; x.strokeStyle = "#000"; x.textBaseline = "alphabetic";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n; (n = walker.nextNode()); ) {
    const el = n.parentElement;
    if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName) || !n.nodeValue.trim()) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    x.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const m of n.nodeValue.matchAll(/\S+/g)) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) continue;
      x.fillText(m[0], r.left, r.bottom - r.height * 0.22);
    }
  }
  // Canvases may paint an opaque background (e.g. flow fades its trails with
  // a bg fill), so their ink is measured as contrast against the page bg,
  // not as alpha. Done on a separate layer, then composited.
  const cc = document.createElement("canvas"); cc.width = w; cc.height = h;
  const cx = cc.getContext("2d", { willReadFrequently: true });
  let any = false;
  for (const el of document.querySelectorAll("canvas, .frame, hr, .site-head, .site-foot")) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h || el === cc) continue;
    if (el.tagName === "CANVAS") { try { cx.drawImage(el, r.left, r.top, r.width, r.height); any = true; } catch {} continue; }
    x.lineWidth = 1.5; x.strokeRect(r.left, r.top, r.width, r.height);
  }
  if (any) {
    const bgc = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
    const one = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    one.fillStyle = bgc; one.fillRect(0, 0, 1, 1);
    const [br, bgr, bb] = one.getImageData(0, 0, 1, 1).data;
    const im = cx.getImageData(0, 0, w, h), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      const diff = (Math.abs(d[i] - br) + Math.abs(d[i + 1] - bgr) + Math.abs(d[i + 2] - bb)) / 3;
      d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = Math.min(255, a * diff * 1.6);
    }
    cx.putImageData(im, 0, 0);
    x.drawImage(cc, 0, 0);
  }
  return c;
}
