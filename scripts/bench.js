// Dev-only drive benchmark. In the browser console of `npm run dev`:
//   const b = await import('/scripts/bench.js'); b.run(4)
// Drives at fixed places and reports frame time, main-thread time, graphics time and draw counts for each.
const SPOTS = [['doratana', -553, 292], ['airport road', -3498, 48], ['cantonment', -3300, -2600], ['arabpur', -2290, -160], ['station', -640, 1720], ['centre', 0, 0]];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function run(seconds = 4, only = null) {
  const g = window.__game;
  const gl = g.renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const { info } = g.renderer;
  const pending = [];
  let sample = null;
  const render = g.postFx.render.bind(g.postFx);
  info.autoReset = false;
  g.postFx.render = (...args) => {
    info.reset();
    const query = ext && sample && pending.length < 8 ? gl.createQuery() : null;
    if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    const started = performance.now();
    render(...args);
    if (sample) {
      sample.draw.push(performance.now() - started);
      sample.calls = Math.max(sample.calls, info.render.calls);
      sample.triangles = Math.max(sample.triangles, info.render.triangles);
    }
    if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push([query, sample]); }
    while (pending.length && gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)) {
      const [done, owner] = pending.shift();
      owner.gpu.push(gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(done);
    }
  };
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (callback) => raf.call(window, (now) => {
    const started = performance.now();
    callback(now);
    if (sample && callback.name === 'frame') {
      sample.main.push(performance.now() - started);
      if (sample.last) sample.gap.push(now - sample.last);
      sample.last = now;
    }
  });
  const stat = (list) => {
    const sorted = [...list].sort((a, b) => a - b);
    const at = (share) => +(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0).toFixed(1);
    return `${at(0.5)}/${at(0.95)}/${at(1)}`;
  };
  const rows = [];
  for (const [name, x, z] of SPOTS) {
    if (only && !only.includes(name)) continue;
    const road = g.nav.findNearestRoadPoint(x, z);
    g.player.resetAt(road.x, road.z, name.length);
    await wait(1200);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    sample = { main: [], draw: [], gpu: [], gap: [], calls: 0, triangles: 0, last: 0 };
    const mine = sample;
    await wait(seconds * 1000);
    sample = null;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    rows.push(`${name}: gap ${stat(mine.gap)} main ${stat(mine.main)} draw ${stat(mine.draw)} gpu ${stat(mine.gpu)} calls ${mine.calls} tris ${mine.triangles}`);
  }
  window.requestAnimationFrame = raf;
  g.postFx.render = render;
  info.autoReset = true;
  return [`${gl.drawingBufferWidth}x${gl.drawingBufferHeight}, median/95%/worst in ms`, ...rows].join('\n');
}
