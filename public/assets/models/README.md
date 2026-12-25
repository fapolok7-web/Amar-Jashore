# Custom 3D Car Models (`.glb` / `.gltf`)

Drop your high-poly `.glb` or `.gltf` car models into this folder (`public/assets/models/`) and register them in `manifest.json`.
If a vehicle is not listed in `manifest.json`, **Amar Jashore** automatically falls back to its built-in procedural 3D model with **zero 404 network errors**.

## Supported Vehicle IDs
- `verona_corsa_6s`
- `verona_strale_82`
- `verona_falco_r`
- `sedan`
- `easybike`
- `bike`
- `cng`
- `ambulance`
- `suv`

## Example `manifest.json`
```json
{
  "models": {
    "verona_corsa_6s": {
      "url": "/assets/models/verona_corsa_6s.glb",
      "rotationYDeg": 180,
      "scaleMultiplier": 1.0,
      "paintMaterials": ["CarPaint", "BodyPaint"],
      "wheelMaterials": ["Alloy", "Rim"],
      "glassMaterials": ["Glass", "Window"],
      "wheelNodes": ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]
    }
  }
}
```

## Notes
- **Forward direction**: The game expects `-Z` to face forward. If your `.glb` car faces backwards (`+Z`), set `"rotationYDeg": 180`.
- **Auto-scaling**: Every imported model is automatically scaled to match its `VehicleSpec` length and grounded with tires touching `y = 0`.
- **Paint / Finish / Wheel Finish**: Changing Paint Colour, Gloss/Satin/Pearl finish, or Wheel Finish in the **Garage** automatically updates matching PBR materials on your `.glb` model!
- **Quick local test**: You can also click **Import .GLB Model** directly inside the in-game **Garage** to test any `.glb`/`.gltf` file from your computer immediately.
- **Fast loading**: `baked/*.bin` are ready-to-use copies of the models in `manifest.json`. After replacing a model file or changing its entry, run `npm run dev` and open `http://localhost:5173/scripts/bake-vehicles.html` once to write them again. **Only the baked copies are part of the built website**, so a model without a `baked` entry is not visible to players.
