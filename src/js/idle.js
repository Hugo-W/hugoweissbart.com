// Hidden: leave the site alone for a while (or type "flow") and a noise flow
// field slowly draws itself over the page. Any input lifts it.
// Typing "fluid" melts the page into a fluid (loaded on demand).
import { sketch, reduced } from "./lib/canvas.js";
import { flow } from "./sketches/flow.js";

const IDLE_MS = 45_000;
let layer = null, s = null, timer = 0, typed = "";

function start() {
  if (layer || reduced || document.getElementById("fluidme") || document.getElementById("gol")) return;
  layer = document.createElement("canvas");
  layer.className = "idle";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  // transparent layer over the page; trails have finite length, so it never saturates
  const f = flow({ density: 1 / 2600, trail: 90, vortex: false, ink: 0.3, speed: 0.45, clear: true });
  s = sketch(layer, { ...f, force: true, press() {} });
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
  if (e.key.length !== 1) return poke(); // arrows, modifiers, Backspace...
  typed = (typed + e.key).slice(-5).toLowerCase();
  if (typed.endsWith("flow")) { typed = ""; clearTimeout(timer); start(); return; }
  if (typed === "fluid" && !reduced) { typed = ""; stop(); clearTimeout(timer); import("./sketches/fluid.js").then((m) => m.fluidMe()); return; }
  poke();
});
poke();
