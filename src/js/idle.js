// Hidden: leave the site alone for a while (or type "flow") and a noise flow
// field slowly draws itself over the page. Any input lifts it.
import { sketch, reduced } from "./lib/canvas.js";
import { flow } from "./sketches/flow.js";

const IDLE_MS = 45_000;
let layer = null, s = null, timer = 0, typed = "";

function start() {
  if (layer || reduced) return;
  layer = document.createElement("canvas");
  layer.className = "idle";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const f = flow({ density: 1 / 2200, fade: 0.012, vortex: false, ink: 0.22 });
  // transparent layer: fade to nothing instead of painting paper
  s = sketch(layer, {
    ...f, force: true,
    setup(st) { f.setup(st); st.ctx.clearRect(0, 0, st.w, st.h); },
    resize(st) { f.resize(st); st.ctx.clearRect(0, 0, st.w, st.h); },
    theme() {}, press() {},
    draw(st, dt) {
      st.ctx.save();
      st.ctx.globalCompositeOperation = "destination-out";
      st.ctx.globalAlpha = 0.012;
      st.ctx.fillRect(0, 0, st.w, st.h);
      st.ctx.restore();
      const bg = st.colors.bg;
      st.colors.bg = "rgba(0,0,0,0)"; // flow's own fade becomes a no-op
      f.draw(st, dt);
      st.colors.bg = bg;
    },
  });
  requestAnimationFrame(() => layer?.classList.add("on"));
}

function stop() {
  if (!layer) return;
  const l = layer, st = s;
  layer = s = null;
  l.classList.remove("on");
  setTimeout(() => { st?.stop?.(); l.remove(); }, 1300);
}

function poke() {
  stop();
  clearTimeout(timer);
  timer = setTimeout(start, IDLE_MS);
}

for (const ev of ["pointermove", "pointerdown", "wheel", "touchstart", "scroll"]) {
  window.addEventListener(ev, poke, { passive: true });
}
window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return poke();
  typed = (typed + e.key).slice(-4).toLowerCase();
  if (typed === "flow") { typed = ""; clearTimeout(timer); start(); return; }
  poke();
});
poke();
