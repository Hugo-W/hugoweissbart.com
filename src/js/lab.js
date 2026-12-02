// Mount every <div class="sketch" data-sketch="name"> on the page.
import { sketch } from "./lib/canvas.js";
import { flow } from "./sketches/flow.js";
import { boids } from "./sketches/boids.js";
import { dla } from "./sketches/dla.js";
import { radial } from "./sketches/radial.js";
import { gameOfLifeMe } from "./sketches/life.js";
import { ca } from "./sketches/ca.js";
import { metaballs, mountMetaballsGL } from "./sketches/metaballs.js";
import { fluidMe } from "./sketches/fluid.js";

const SKETCHES = { flow: () => flow({ trail: 50 }), boids, dla, radial, ca, metaballs, "dla-center": () => dla({ seeds: "center", cell: 3 }) };

for (const host of document.querySelectorAll("[data-sketch]")) {
  const make = SKETCHES[host.dataset.sketch];
  if (!make) continue;
  const canvas = host.querySelector("canvas") || host.appendChild(document.createElement("canvas"));
  sketch(canvas, { ...make(), target: host });
  if (host.dataset.sketch === "metaballs") mountMetaballsGL(host);
}

for (const a of document.querySelectorAll("[data-gol]")) a.addEventListener("click", (e) => { e.preventDefault(); gameOfLifeMe(); });
for (const a of document.querySelectorAll("[data-fluid]")) a.addEventListener("click", (e) => { e.preventDefault(); fluidMe(); });
