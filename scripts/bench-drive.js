// Dev-only: a simple autopilot follows real roads and reports every frame that took too long, with what it was doing.
//   const d = await import('/scripts/bench-drive.js'); await d.drive([-553, 292], [-3498, 48], 30)
export async function drive(from, to, seconds = 30, top = 75) {
  const g = window.__game;
  const press = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
  const { points } = g.nav.findShortestRoute(...from, ...to);
  const start = points[1];
  g.player.resetAt(start.x, start.z, Math.atan2(-(points[2].x - start.x), -(points[2].z - start.z)));
  await new Promise((resolve) => setTimeout(resolve, 900));
  const spent = {};
  const undo = [];
  const time = (owner, name, label) => {
    const original = owner[name];
    const own = Object.hasOwn(owner, name);
    owner[name] = function timed(...args) {
      const t = performance.now();
      try { return original.apply(this, args); } finally { spent[label] = (spent[label] ?? 0) + performance.now() - t; }
    };
    undo.push(() => { if (own) owner[name] = original; else delete owner[name]; });
  };
  time(g.postFx, 'render', 'draw');
  time(g.physics, 'advance', 'physics');
  time(g.physics, 'syncNearbyBuildings', 'colliders');
  time(g.traffic, 'update', 'traffic');
  time(g.traffic, 'fillTraffic', 'spawn');
  time(g.worldProps, 'update', 'plants');
  time(g.nav, 'findShortestRoute', 'route');
  time(g.farms, 'update', 'farms');
  time(g.garrison, 'update', 'garrison');
  const raf = window.requestAnimationFrame;
  const gaps = [];
  const slow = [];
  const began = performance.now();
  let last = 0;
  let at = 1;
  let travelled = 0;
  let stuck = 0;
  let resets = 0;
  let old = g.player.getPosition();
  await new Promise((resolve) => {
    window.requestAnimationFrame = (callback) => raf.call(window, (now) => {
      if (callback.name !== 'frame') { callback(now); return; }
      const { x, z } = g.player.getPosition();
      while (at < points.length - 1 && Math.hypot(points[at].x - x, points[at].z - z) < 11) at++;
      const want = Math.atan2(-(points[at].x - x), -(points[at].z - z));
      const off = Math.atan2(Math.sin(want - g.player.heading), Math.cos(want - g.player.heading));
      const speed = g.player.getSpeedKmh();
      const limit = Math.max(16, top * (1 - Math.min(0.8, Math.abs(off) * 1.6)));
      press('KeyA', off > 0.03);
      press('KeyD', off < -0.03);
      press('KeyW', speed < limit);
      press('KeyS', speed > limit + 9);
      const step = Math.hypot(x - old.x, z - old.z);
      if (step < 5) travelled += step;
      stuck = step < 0.02 ? stuck + 1 : 0;
      if (stuck > 150) { stuck = 0; resets++; press('KeyR', true); press('KeyR', false); }
      old = { x, z };
      for (const key in spent) spent[key] = 0;
      const t = performance.now();
      callback(now);
      const main = performance.now() - t;
      if (last) gaps.push(now - last);
      last = now;
      if (main > 15) slow.push(`${((now - began) / 1000).toFixed(1)}s ${main.toFixed(0)}ms ${Object.entries(spent).filter(([, ms]) => ms > 1.5).map(([key, ms]) => `${key} ${ms.toFixed(0)}`).join(' ')}`);
      if (now - began > seconds * 1000 || at >= points.length - 1) { window.requestAnimationFrame = raf; resolve(); }
    });
  });
  for (const code of ['KeyA', 'KeyD', 'KeyW', 'KeyS']) press(code, false);
  undo.forEach((restore) => restore());
  const sorted = [...gaps].sort((a, b) => a - b);
  const over = (ms) => gaps.filter((gap) => gap > ms).length;
  return [`${gaps.length} frames, ${(1000 * gaps.length / gaps.reduce((a, b) => a + b, 0)).toFixed(1)} fps, 99% ${sorted[Math.floor(sorted.length * 0.99)].toFixed(0)}ms worst ${sorted.at(-1).toFixed(0)}ms; >20ms ${over(20)}, >40ms ${over(40)}; ${travelled.toFixed(0)} m, stuck ${resets}, canvas ${g.renderer.domElement.width}`, ...slow.slice(0, 40)].join('\n');
}
