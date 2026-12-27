# Amar Jashore (আমার যশোর)

An open-world 3D driving game on the real streets of Jashore, Bangladesh, played in the browser on desktop and phone, in English or Bangla.

## Features

- The real road, building, water and park layout of Jashore, from OpenStreetMap
- Landmark buildings along several main roads, modelled after street photos
- Four road vehicles (BYD Yangwang U9, Ford F-150 Raptor R, BYD Atto 2, Torino BYD bus) and a flyable MiG-29 that starts on the airport runway
- School, college, ambulance and delivery missions, plus Free Ride with places to discover
- Traffic, pedestrians, vehicle damage and 20 repair shops
- Day, golden hour, night and rain
- Three graphics levels, keyboard and mouse or touch controls

## Getting started

You need Node.js 20.19+ or 22.12+ and a browser with WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173.

## Controls

| Key | Road vehicle | MiG-29 |
|---|---|---|
| W / S | Accelerate / brake and reverse | Engine power up / down |
| Up / Down | Accelerate / brake and reverse | Climb / descend |
| A / D, Left / Right | Steer | Turn |
| Space | Handbrake | Brake |
| R | Go to the nearest repair shop | Back to the runway |
| H | Horn | Horn |
| C | Change camera | Change camera |
| M | Full map | Full map |
| Esc | Pause | Pause |

Drag with the mouse to look around, scroll to zoom and double-click to look ahead again. On phones the game shows on-screen controls.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Local development server |
| `npm run build` | Type check and production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run check-physics` | Vehicle handling and flight checks on a flat test track |
| `npm run check-city` | Builds the whole city without a browser and checks it |
| `npm run fetch-osm` | Downloads the city map again from OpenStreetMap (Overpass API) |

## Project layout

```
src/
  boot.ts        starts the map download and loading screen, then loads the game
  main.ts        builds the scene and runs the game loop and mission logic
  game/          vehicles, physics, camera, traffic, people, damage, audio, missions, aircraft
  world/         roads, buildings, landmarks, terrain, lighting, post-processing
  ui/            menus, HUD, full map, loading flight
  store/         saved progress and settings (kept in the browser)
  i18n/          English and Bangla text
public/
  data/          map data, custom places, missions
  assets/models/ vehicle models (see its README)
  media/         sounds and pictures
scripts/         map tools, model baking, checks, benchmarks
```

Built with TypeScript, [Three.js](https://threejs.org), [Rapier](https://rapier.rs) and [Vite](https://vite.dev). There is no backend.

## Map data

| File in `public/data/` | Contents |
|---|---|
| `jashore.json` | City map, written by `npm run fetch-osm` |
| `jashore-regional.json` | Wider surroundings, written by `scripts/convert-regional-map.ts` from a saved Overpass response |
| `jashore-public-spaces.json` | Mapped public spaces |
| `custom-places.json` | Hand-added places |
| `missions.json` | Missions |

`fetch-osm` keeps its downloads in `node_modules/.cache/jashore-osm`; delete that folder to get fresh data. After the map changes, also run these to update the loading flight and the repair shop positions:

```bash
npx tsx scripts/build-intro-map.ts
```

```bash
npx tsx scripts/place-repair-shops.ts
```

## Deployment

`vercel.json` is set up for Vercel. The build output in `dist/` is a static site. The build compresses the city map and leaves the original vehicle models out; only the baked copies are published.

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Building references: street photos by [Shafayat_808](https://www.mapillary.com/app/user/Shafayat_808), [mozammel](https://www.mapillary.com/app/user/mozammel) and [SamsulArafin](https://www.mapillary.com/app/user/SamsulArafin) on Mapillary (CC BY-SA 4.0), and by [Srabony56](https://commons.wikimedia.org/wiki/Category:Jashore_Airport) on Wikimedia Commons (CC BY-SA 4.0)
- Aircraft: [MiG-29 - Fighter Jet - Free](https://sketchfab.com/3d-models/mig-29-fighter-jet-free-0a21787096244220b246ec8747e7b09c) by [bohmerang](https://sketchfab.com/bohmerang), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) (**non-commercial use only**), textures made smaller
- Sounds: "Male Grunt/Yelling sounds" by HaelDB and "75 CC0 breaking / falling / hit sfx" by rubberduck, from OpenGameArt (CC0)
- Font: Anek, [SIL Open Font License](src/fonts/OFL.txt)

The sources and licences of the four road vehicle models are not yet recorded here.
