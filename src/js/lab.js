// Mount every <div class="sketch" data-sketch="name"> on the page.
import { sketch } from "./lib/canvas.js";
import { flow } from "./sketches/flow.js";
import { boids } from "./sketches/boids.js";
import { dla } from "./sketches/dla.js";

const SKETCHES = { flow: () => flow({ fade: 0.05 }), boids, dla, "dla-center": () => dla({ seeds: "center", cell: 3 }) };

for (const host of document.querySelectorAll("[data-sketch]")) {
  const make = SKETCHES[host.dataset.sketch];
  if (!make) continue;
  const canvas = host.querySelector("canvas") || host.appendChild(document.createElement("canvas"));
  sketch(canvas, { ...make(), target: host });
}
