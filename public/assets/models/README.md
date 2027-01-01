# Vehicle models

`manifest.json` says which 3D model each vehicle uses. The game loads the ready-made copy in `baked/`; if a vehicle has no usable model, it shows a simple built-in shape instead.

## Vehicle IDs

| ID | Vehicle |
|---|---|
| `byd_yangwang_u9` | BYD Yangwang U9 |
| `ford_f150_raptor_r` | Ford F-150 Raptor R |
| `byd_atto_2` | BYD Atto 2 |
| `torino_byd` | Torino BYD Bus |
| `mig_29` | MiG-29 Fighter Jet |

The IDs come from `VEHICLES` in `src/game/vehicle.ts`. A new ID in the manifest alone does not add a vehicle. Traffic (CNG, easy bike, rickshaw and so on) does not use these files.

## Manifest entry

```json
{
  "models": {
    "ford_f150_raptor_r": {
      "url": "/assets/models/ford_f150_raptor_r.glb",
      "rotationYDeg": 180,
      "scaleMultiplier": 1.0,
      "yOffset": 0.03,
      "paintMaterials": ["RaptorPaaint"],
      "paintMapBase": "#700001",
      "glassMaterials": ["Window", "Light_glass"],
      "wheelMaterials": ["Rim_T"],
      "baked": "/assets/models/baked/ford_f150_raptor_r.bin"
    }
  }
}
```

| Field | Meaning |
|---|---|
| `url` | Original model: `.glb`, `.gltf`, `.fbx` or `.obj` |
| `mtlUrl` | Material file for an `.obj` model |
| `rotationYDeg` | Turns the model so it faces forward (`-Z`) |
| `scaleMultiplier` | Extra scale on top of fitting the vehicle's length |
| `yOffset` | Raises the model above the ground, in metres |
| `paintMaterials` | Materials that take the paint colour chosen in the Garage |
| `paintMapBase` | Factory colour in the paint texture that the chosen paint replaces |
| `glassMaterials` | Window materials |
| `wheelMaterials` | Rim materials, changed by the wheel finish |
| `wheelNodes` | Names of the wheel nodes |
| `wheelsByShape` | Finds wheels by tyre shape, for models whose rims share materials with the body |
| `moving` | Parts that move on their own (landing gear, canopy): source node name to in-game name |
| `maxTexture` | Largest texture size kept when baking |
| `baked` | The ready-made copy |

## Baking

The original model files are large and are **not in git** (see `.gitignore`), so keep your own copies in this folder. Only `baked/` and `manifest.json` are part of the built website.

A baked file stops being usable if the vehicle's manifest entry changes (other than `baked` and `paintMapBase`), or if its `halfLength`, `height`, cockpit steering wheel or open window changes in `vehicle.ts`. Bake again after such a change, or after replacing a model file:

1. Put the original model at the path given in `url`.
2. Run `npm run dev`.
3. Open `http://localhost:5173/scripts/bake-vehicles.html`. Add `?id=torino_byd` to bake one vehicle.

## People

`baked/people.bin` holds the people who walk in town and the police: ten bodies in one file with their pictures. It is made from `npc_pack.glb` in this folder (not in git) by opening `http://localhost:5173/scripts/bake-people.html` with the dev server running. `scripts/bake-people.ts` says which characters are used and which part of each picture is skin, top or trousers. Without the file the game draws simple figures.

Source: "20 NPC Characters Pack - Lowpoly" by the Sketchfab user ANTISEMITIC (the account's own name), https://sketchfab.com/3d-models/20-npc-characters-pack-lowpoly-be953ba983844586895ef8caf303e3f4, CC BY 4.0. Changed: clothes, colours, pose, fewer polygons.

## Trying a model without editing files

In the Garage, **Import .GLB Model** puts a `.glb` or `.gltf` file from your computer on the selected road vehicle until the page is reloaded.

Check a model's licence before adding it, and record its source and author.
