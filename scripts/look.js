// Dev-only: pictures of places from chosen viewpoints, on one sheet. Nothing is saved to the player's progress.
//   const l = await import('/scripts/look.js'); await l.ready(); await l.shot(0, id, side, away, up); l.show()
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
Storage.prototype.setItem = () => {};
const sheet = document.createElement('canvas');
sheet.width = 1600;
sheet.height = 1200;
export async function ready() {
  for (let i = 0; i < 100 && (!window.__game || document.querySelector('.intro')); i++) await wait(350);
  document.querySelector('#home-openworld')?.click();
  await wait(700);
  return performance.now() | 0;
}
/** Looks at a building from `away` metres in direction (dx, dz), `up` metres high. */
export async function shot(cell, id, [dx, dz], away, up, aim = 0.45, cols = 2, rows = 3) {
  const g = window.__game;
  const f = g.colliderGrid.footprints.find((item) => item.id === id);
  if (!f) return `${id} missing`;
  const [x, z] = [f.cx + dx * away, f.cz + dz * away];
  const road = g.nav.findNearestRoadPoint(x, z);
  g.player.resetAt(road.x, road.z, 0);
  await wait(800);
  await new Promise((done) => {
    const render = g.postFx.render;
    g.postFx.render = function (scene, camera) {
      const [p, q] = [camera.position.clone(), camera.quaternion.clone()];
      camera.position.set(x, up, z);
      camera.lookAt(f.cx, f.height * aim, f.cz);
      camera.updateMatrixWorld();
      render.call(this, scene, camera);
      const from = g.renderer.domElement;
      const [w, h] = [sheet.width / cols, sheet.height / rows];
      const cut = Math.min(from.width / w, from.height / h);
      sheet.getContext('2d').drawImage(from, (from.width - w * cut) / 2, (from.height - h * cut) / 2, w * cut, h * cut,
        (cell % cols) * w, Math.floor(cell / cols) * h, w, h);
      camera.position.copy(p);
      camera.quaternion.copy(q);
      delete g.postFx.render;
      done();
    };
  });
  return 'ok';
}
export function show() {
  sheet.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;object-fit:contain;background:#000';
  document.body.append(sheet);
}
export const hide = () => sheet.remove();
