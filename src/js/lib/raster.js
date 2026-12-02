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
  for (const el of document.querySelectorAll("canvas, .frame, hr, .site-head, .site-foot")) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h) continue;
    if (el.tagName === "CANVAS") { try { x.drawImage(el, r.left, r.top, r.width, r.height); } catch {} continue; }
    x.lineWidth = 1.5; x.strokeRect(r.left, r.top, r.width, r.height);
  }
  return c;
}
