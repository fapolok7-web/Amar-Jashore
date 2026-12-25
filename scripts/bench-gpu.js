// Dev-only: true cost of one frame, by drawing many back to back (a graphics chip slows its clock when lightly loaded,
// so timers inside a capped 30/60 fps loop mislead).  const b = await import('/scripts/bench-gpu.js'); await b.cost()
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let paused = null;
export function hold() { // stops the game's own loop while measuring
  if (paused) return;
  const raf = window.requestAnimationFrame;
  paused = { raf, queue: [] };
  window.requestAnimationFrame = (callback) => (callback.name === 'frame' ? (paused.queue.push(callback), 0) : raf.call(window, callback));
}
export function release() {
  if (!paused) return;
  window.requestAnimationFrame = paused.raf;
  paused.queue.forEach((callback) => window.requestAnimationFrame(callback));
  paused = null;
}
export async function cost(frames = 14, rounds = 3) {
  const g = window.__game;
  const gl = g.renderer.getContext();
  const pixel = new Uint8Array(4);
  const results = [];
  let cpu = 0;
  for (let round = 0; round < rounds; round++) {
    g.postFx.render(g.scene, g.followCam.camera);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const started = performance.now();
    cpu = 0;
    for (let i = 0; i < frames; i++) {
      const t = performance.now();
      g.postFx.render(g.scene, g.followCam.camera);
      cpu += performance.now() - t;
      if (i % 3 === 2) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    results.push((performance.now() - started) / frames);
    await wait(30);
  }
  return +Math.min(...results).toFixed(1);
}
/** Cost at a place with a fixed camera, so two builds can be compared. */
export async function at(x, z, yaw = 0) {
  const g = window.__game;
  release();
  const road = g.nav.findNearestRoadPoint(x, z);
  g.player.resetAt(road.x, road.z, yaw);
  await wait(1500);
  hold();
  await wait(120);
  return cost();
}
/** Milliseconds each change saves per frame. Changed and unchanged frames alternate, so slow drift cancels out. */
export async function compare(changes, rounds = 5, frames = 6) {
  const out = {};
  for (const [name, [apply, undo]] of Object.entries(changes)) {
    const saved = [];
    let base = 0;
    for (let i = 0; i < rounds; i++) {
      const a = await cost(frames, 1);
      apply();
      const b = await cost(frames, 1);
      undo();
      saved.push(a - b);
      base = base ? Math.min(base, a) : a;
    }
    saved.sort((a, b) => a - b);
    out[name] = `${saved[rounds >> 1].toFixed(1)} of ${base}`;
  }
  return out;
}
