import { glbVehicles } from '../src/game/glbVehicleLoader';
import { encodeModel } from '../src/game/bakedModel';
import { VEHICLES } from '../src/game/vehicle';
import { dropHidden } from './hidden-parts';

const log = (line: string) => { document.getElementById('log')!.textContent += `${line}\n`; };

/** ?id=torino_byd bakes a single vehicle. */
const only = new URLSearchParams(location.search).get('id');

await glbVehicles.loadManifest();
for (const spec of VEHICLES) {
  if (!glbVehicles.hasModel(spec.id) || (only && spec.id !== only)) continue;
  const model = await glbVehicles.loadSource(spec);
  if (!model) { log(`${spec.id}: could not be read`); continue; }
  // FBX and OBJ textures keep loading after the model itself is there
  const parts = [...model.body, ...model.steering, ...model.wheels.flatMap((wheel) => wheel.parts)];
  const missing = new Set<string>();
  for (const material of new Set(parts.map((part) => part.material))) {
    for (const [name, value] of Object.entries(material)) {
      if (!value?.isTexture) continue;
      for (let tries = 0; tries < 50 && !value.image; tries++) await new Promise((resolve) => setTimeout(resolve, 100));
      if (value.image instanceof HTMLImageElement) await value.image.decode().catch(() => { value.image = null; });
      if (!value.image) missing.add(`${material.name}.${name}`);
    }
  }
  // Closed bays hide the landing gear, so nothing of an aircraft may be left out
  const { before, after } = spec.kind === 'jet' ? { before: 0, after: 0 } : dropHidden(model, spec);
  const file = await encodeModel(model, glbVehicles.bakeKey(spec), glbVehicles.getConfig(spec.id)?.maxTexture);
  const response = await fetch(`/__bake?id=${spec.id}`, { method: 'POST', body: file });
  log(`${spec.id}: ${(file.size / 1e6).toFixed(1)} MB, ${parts.length} parts, ${before} -> ${after} triangles, ${response.ok ? 'saved' : 'NOT SAVED'}${missing.size ? `, no picture for ${[...missing].join(', ')}` : ''}`);
}
log('Done');
