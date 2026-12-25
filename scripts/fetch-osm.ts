import dns from 'node:dns';
import fs from 'node:fs/promises';
import path from 'node:path';

dns.setDefaultResultOrder('ipv4first');

const BBOX = {
  south: 23.14,
  west: 89.18,
  north: 23.20,
  east: 89.25,
};

const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

interface OsmWay {
  type: 'way';
  id: number;
  nodes?: number[];
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OsmRelation {
  type: 'relation';
  id: number;
  members?: Array<{ type: string; ref: number; role: string }>;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

type OsmElement = OsmNode | OsmWay | OsmRelation;

interface OverpassResponse {
  elements: OsmElement[];
  remark?: string;
}

export type LatLon = [number, number];

const roundCoord = (n: number): number => Math.round(n * 1e6) / 1e6;

function parseNumericHeight(raw?: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(',', '.');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(m|meter|meters)?$/);
  if (match) {
    const val = parseFloat(match[1]);
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }
  return undefined;
}

function parseLevels(raw?: string): number | undefined {
  if (!raw) return undefined;
  const val = parseFloat(raw.trim().replace(',', '.'));
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

function computeCentroid(coords: LatLon[]): LatLon | null {
  if (coords.length === 0) return null;
  let latSum = 0;
  let lonSum = 0;
  for (const [lat, lon] of coords) {
    latSum += lat;
    lonSum += lon;
  }
  return [roundCoord(latSum / coords.length), roundCoord(lonSum / coords.length)];
}

function resolveWayCoords(way: OsmWay, nodeMap: Map<number, OsmNode>): LatLon[] {
  if (!way.nodes) return [];
  const coords: LatLon[] = [];
  for (const nid of way.nodes) {
    const node = nodeMap.get(nid);
    if (node) {
      coords.push([roundCoord(node.lat), roundCoord(node.lon)]);
    }
  }
  return coords;
}

/**
 * Stitch outer way segments of a relation into closed polygons where possible.
 */
function resolveRelationOuterRings(
  rel: OsmRelation,
  wayMap: Map<number, OsmWay>,
  nodeMap: Map<number, OsmNode>,
): LatLon[][] {
  if (!rel.members) return [];
  const outerWays = rel.members
    .filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === ''))
    .map((m) => wayMap.get(m.ref))
    .filter((w): w is OsmWay => Boolean(w && w.nodes && w.nodes.length >= 2));

  const rings: LatLon[][] = [];
  const openSegments: number[][] = [];

  for (const w of outerWays) {
    const nodes = w.nodes!;
    if (nodes.length >= 4 && nodes[0] === nodes[nodes.length - 1]) {
      const coords = resolveWayCoords(w, nodeMap);
      if (coords.length >= 4) rings.push(coords);
    } else {
      openSegments.push([...nodes]);
    }
  }

  while (openSegments.length > 0) {
    const chain = openSegments.shift()!;
    let stitched = true;
    while (stitched && chain[0] !== chain[chain.length - 1]) {
      stitched = false;
      const tail = chain[chain.length - 1];
      for (let i = 0; i < openSegments.length; i++) {
        const seg = openSegments[i];
        if (seg[0] === tail) {
          chain.push(...seg.slice(1));
          openSegments.splice(i, 1);
          stitched = true;
          break;
        } else if (seg[seg.length - 1] === tail) {
          chain.push(...[...seg].reverse().slice(1));
          openSegments.splice(i, 1);
          stitched = true;
          break;
        }
      }
    }
    if (chain.length >= 4) {
      const coords: LatLon[] = [];
      for (const nid of chain) {
        const node = nodeMap.get(nid);
        if (node) coords.push([roundCoord(node.lat), roundCoord(node.lon)]);
      }
      if (coords.length >= 4) rings.push(coords);
    }
  }

  return rings;
}

function summarizeErrorText(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
}

async function queryOverpass(label: string, query: string): Promise<OsmElement[]> {
  let lastError: unknown;
  for (let round = 0; round < 2; round++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      console.log(`[${label}] Querying ${endpoint}...`);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          signal: AbortSignal.timeout(90000),
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'JashoreDrive3D/0.1 (OpenStreetMap 3D city driving game builder)',
          },
          body: `data=${encodeURIComponent(query)}`,
        });
        const text = await res.text();
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${summarizeErrorText(text)}`);
        }
        if (text.trimStart().startsWith('<')) {
          throw new Error(`XML/HTML response: ${summarizeErrorText(text)}`);
        }
        const data = JSON.parse(text) as OverpassResponse;
        if (data.remark) {
          throw new Error(`Overpass remark: ${data.remark}`);
        }
        if (!data.elements || !Array.isArray(data.elements)) {
          throw new Error('Malformed Overpass response (missing elements)');
        }
        console.log(`[${label}] Received ${data.elements.length} elements`);
        return data.elements;
      } catch (err) {
        console.warn(`[${label}] Failed on ${endpoint}:`, err instanceof Error ? err.message : err);
        lastError = err;
        await sleep(1500);
      }
    }
    if (round === 0) {
      console.log(`[${label}] Backing off 4s before retry round...`);
      await sleep(4000);
    }
  }
  throw new Error(`[${label}] All Overpass endpoints failed: ${String(lastError)}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchAllOsmElements(): Promise<OsmElement[]> {
  const midLat = (BBOX.south + BBOX.north) / 2;
  const midLon = (BBOX.west + BBOX.east) / 2;

  const queries: Array<{ label: string; ql: string }> = [
    {
      label: 'roads',
      ql: `[out:json][timeout:60][bbox:${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}];way["highway"];out body;>;out skel qt;`,
    },
    {
      label: 'places',
      ql: `[out:json][timeout:60][bbox:${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}];(node["amenity"];way["amenity"];relation["amenity"];);out center;`,
    },
    {
      label: 'water-parks',
      ql: `[out:json][timeout:60][bbox:${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}];(way["waterway"];way["natural"="water"];way["leisure"="park"];);out body;>;out skel qt;`,
    },
    {
      label: 'buildings-sw',
      ql: `[out:json][timeout:60][bbox:${BBOX.south},${BBOX.west},${midLat},${midLon}];(way["building"];relation["building"];);out body;>;out skel qt;`,
    },
    {
      label: 'buildings-se',
      ql: `[out:json][timeout:60][bbox:${BBOX.south},${midLon},${midLat},${BBOX.east}];(way["building"];relation["building"];);out body;>;out skel qt;`,
    },
    {
      label: 'buildings-nw',
      ql: `[out:json][timeout:60][bbox:${midLat},${BBOX.west},${BBOX.north},${midLon}];(way["building"];relation["building"];);out body;>;out skel qt;`,
    },
    {
      label: 'buildings-ne',
      ql: `[out:json][timeout:60][bbox:${midLat},${midLon},${BBOX.north},${BBOX.east}];(way["building"];relation["building"];);out body;>;out skel qt;`,
    },
  ];

  const cacheDir = path.resolve(process.cwd(), 'node_modules/.cache/jashore-osm');
  await fs.mkdir(cacheDir, { recursive: true });

  const all: OsmElement[] = [];
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    const cacheFile = path.join(cacheDir, `${q.label}.json`);
    let elements: OsmElement[] | null = null;
    try {
      const cached = await fs.readFile(cacheFile, 'utf-8');
      elements = JSON.parse(cached) as OsmElement[];
      console.log(`[${q.label}] Loaded ${elements.length} elements from cache`);
    } catch {
      elements = await queryOverpass(q.label, q.ql);
      await fs.writeFile(cacheFile, JSON.stringify(elements), 'utf-8');
      if (i < queries.length - 1) await sleep(3000);
    }
    all.push(...elements);
  }
  return all;
}

async function main() {
  const elements = await fetchAllOsmElements();

  const nodeMap = new Map<number, OsmNode>();
  const wayMap = new Map<number, OsmWay>();
  const relationMap = new Map<number, OsmRelation>();

  for (const el of elements) {
    if (el.type === 'node') {
      const existing = nodeMap.get(el.id);
      if (!existing || (!existing.tags && el.tags)) {
        nodeMap.set(el.id, el);
      }
    } else if (el.type === 'way') {
      const existing = wayMap.get(el.id);
      if (!existing || (!existing.tags && el.tags)) {
        wayMap.set(el.id, el);
      }
    } else if (el.type === 'relation') {
      const existing = relationMap.get(el.id);
      if (!existing || (!existing.tags && el.tags)) {
        relationMap.set(el.id, el);
      }
    }
  }

  const roads: Array<{
    id: number;
    highway: string;
    name?: string;
    oneway?: string;
    lanes?: number;
    nodeIds: number[];
    coords: LatLon[];
  }> = [];

  const buildings: Array<{
    id: string;
    building: string;
    name?: string;
    height?: number;
    levels?: number;
    coords: LatLon[];
  }> = [];

  const places: Array<{
    id: string;
    osmType: 'node' | 'way' | 'relation';
    amenity: string;
    name: string;
    lat: number;
    lon: number;
    tags: Record<string, string>;
  }> = [];

  const waterways: Array<{
    id: string;
    kind: 'waterway' | 'water';
    isArea: boolean;
    waterway?: string;
    name?: string;
    coords: LatLon[];
  }> = [];

  const parks: Array<{
    id: string;
    name?: string;
    coords: LatLon[];
  }> = [];

  const AMENITY_SET = new Set([
    'school',
    'college',
    'university',
    'hospital',
    'clinic',
    'fuel',
    'marketplace',
  ]);

  // Process amenity nodes
  for (const node of nodeMap.values()) {
    const amenity = node.tags?.amenity;
    if (amenity && AMENITY_SET.has(amenity)) {
      places.push({
        id: `node/${node.id}`,
        osmType: 'node',
        amenity,
        name: node.tags?.name || node.tags?.['name:en'] || node.tags?.['name:bn'] || `(unnamed ${amenity})`,
        lat: roundCoord(node.lat),
        lon: roundCoord(node.lon),
        tags: node.tags ?? {},
      });
    }
  }

  // Process ways
  for (const way of wayMap.values()) {
    const tags = way.tags;
    if (!tags) continue;
    const coords = resolveWayCoords(way, nodeMap);

    if (tags.amenity && AMENITY_SET.has(tags.amenity)) {
      const centroid = way.center
        ? ([roundCoord(way.center.lat), roundCoord(way.center.lon)] as LatLon)
        : computeCentroid(coords);
      if (centroid) {
        places.push({
          id: `way/${way.id}`,
          osmType: 'way',
          amenity: tags.amenity,
          name: tags.name || tags['name:en'] || tags['name:bn'] || `(unnamed ${tags.amenity})`,
          lat: centroid[0],
          lon: centroid[1],
          tags,
        });
      }
    }

    if (coords.length < 2) continue;

    if (tags.highway) {
      roads.push({
        id: way.id,
        highway: tags.highway,
        ...(tags.name ? { name: tags.name } : {}),
        ...(tags.oneway ? { oneway: tags.oneway } : {}),
        ...(tags.lanes && Number.isFinite(Number(tags.lanes)) ? { lanes: Number(tags.lanes) } : {}),
        nodeIds: way.nodes ?? [],
        coords,
      });
    }

    if (tags.building && coords.length >= 4) {
      const height = parseNumericHeight(tags.height);
      const levels = parseLevels(tags['building:levels']);
      buildings.push({
        id: `way/${way.id}`,
        building: tags.building,
        ...(tags.name ? { name: tags.name } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(levels !== undefined ? { levels } : {}),
        coords,
      });
    }

    if (tags.waterway || tags.natural === 'water') {
      const isClosed =
        coords.length >= 4 &&
        coords[0][0] === coords[coords.length - 1][0] &&
        coords[0][1] === coords[coords.length - 1][1];
      waterways.push({
        id: `way/${way.id}`,
        kind: tags.natural === 'water' ? 'water' : 'waterway',
        isArea: tags.natural === 'water' || isClosed,
        ...(tags.waterway ? { waterway: tags.waterway } : {}),
        ...(tags.name ? { name: tags.name } : {}),
        coords,
      });
    }

    if (tags.leisure === 'park' && coords.length >= 4) {
      parks.push({
        id: `way/${way.id}`,
        ...(tags.name ? { name: tags.name } : {}),
        coords,
      });
    }
  }

  // Process relations
  for (const rel of relationMap.values()) {
    const tags = rel.tags;
    if (!tags) continue;
    const rings = resolveRelationOuterRings(rel, wayMap, nodeMap);

    if (tags.building) {
      const height = parseNumericHeight(tags.height);
      const levels = parseLevels(tags['building:levels']);
      rings.forEach((coords, idx) => {
        buildings.push({
          id: `relation/${rel.id}#${idx}`,
          building: tags.building,
          ...(tags.name ? { name: tags.name } : {}),
          ...(height !== undefined ? { height } : {}),
          ...(levels !== undefined ? { levels } : {}),
          coords,
        });
      });
    }

    if (tags.natural === 'water') {
      rings.forEach((coords, idx) => {
        waterways.push({
          id: `relation/${rel.id}#${idx}`,
          kind: 'water',
          isArea: true,
          ...(tags.name ? { name: tags.name } : {}),
          coords,
        });
      });
    }

    if (tags.leisure === 'park') {
      rings.forEach((coords, idx) => {
        parks.push({
          id: `relation/${rel.id}#${idx}`,
          ...(tags.name ? { name: tags.name } : {}),
          coords,
        });
      });
    }

    if (tags.amenity && AMENITY_SET.has(tags.amenity)) {
      const allCoords = rings.flat();
      if (allCoords.length === 0 && rel.members) {
        for (const m of rel.members) {
          if (m.type === 'node') {
            const n = nodeMap.get(m.ref);
            if (n) allCoords.push([roundCoord(n.lat), roundCoord(n.lon)]);
          } else if (m.type === 'way') {
            const w = wayMap.get(m.ref);
            if (w) allCoords.push(...resolveWayCoords(w, nodeMap));
          }
        }
      }
      const centroid = rel.center
        ? ([roundCoord(rel.center.lat), roundCoord(rel.center.lon)] as LatLon)
        : computeCentroid(allCoords);
      if (centroid) {
        places.push({
          id: `relation/${rel.id}`,
          osmType: 'relation',
          amenity: tags.amenity,
          name: tags.name || tags['name:en'] || tags['name:bn'] || `(unnamed ${tags.amenity})`,
          lat: centroid[0],
          lon: centroid[1],
          tags,
        });
      }
    }
  }

  const output = {
    meta: {
      bbox: BBOX,
      fetchedAt: new Date().toISOString(),
      source: 'OpenStreetMap via Overpass API',
      attribution: '© OpenStreetMap contributors',
      copyrightUrl: 'https://www.openstreetmap.org/copyright',
      counts: {
        roads: roads.length,
        buildings: buildings.length,
        places: places.length,
        waterways: waterways.length,
        parks: parks.length,
      },
    },
    roads,
    buildings,
    places,
    waterways,
    parks,
  };

  const outDir = path.resolve(process.cwd(), 'public/data');
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, 'jashore.json');
  const jsonText = JSON.stringify(output);
  await fs.writeFile(outPath, jsonText, 'utf-8');

  const sizeMb = (Buffer.byteLength(jsonText, 'utf-8') / (1024 * 1024)).toFixed(2);
  console.log(`\nSaved ${outPath} (${sizeMb} MB)`);
  console.log('Counts:', output.meta.counts);

  // Audit named PRD mission targets in OSM data
  console.log('\n=== OSM Place Audit ===');
  const namedRecords: Array<{ source: string; name: string; amenity?: string; lat?: number; lon?: number }> = [];

  for (const p of places) {
    namedRecords.push({
      source: `place(${p.amenity})`,
      name: [p.name, p.tags['name:en'], p.tags['name:bn'], p.tags.alt_name, p.tags.short_name]
        .filter(Boolean)
        .join(' | '),
      amenity: p.amenity,
      lat: p.lat,
      lon: p.lon,
    });
  }
  for (const b of buildings) {
    if (b.name) {
      namedRecords.push({ source: 'building', name: b.name, lat: b.coords[0][0], lon: b.coords[0][1] });
    }
  }

  const targets = [
    { label: 'Jashore Zilla School', patterns: ['zilla school', 'যশোর জিলা স্কুল'] },
    { label: 'MM College', patterns: ['mm college', 'm.m. college', 'm m college', 'michael madhusudan', 'মাইকেল মধুসূদন'] },
    { label: 'Jashore General Hospital', patterns: ['general hospital', 'sadar hospital', '250 bed', 'জেনারেল হাসপাতাল'] },
    { label: 'Bazar / Marketplace', patterns: ['bazar', 'bazaar', 'market', 'বাজার'] },
  ];

  for (const target of targets) {
    const matches = namedRecords.filter((rec) => {
      const hay = rec.name.toLowerCase();
      return target.patterns.some((pat) => hay.includes(pat));
    });
    if (matches.length > 0) {
      console.log(`[FOUND] ${target.label}:`);
      for (const m of matches.slice(0, 5)) {
        console.log(`   - ${m.source}: "${m.name}" (${m.lat}, ${m.lon})`);
      }
    } else {
      console.log(`[MISSING] ${target.label} — NOT found in OSM query results`);
    }
  }

  console.log('\nAll amenities by type:');
  const byType = new Map<string, typeof places>();
  for (const p of places) {
    const list = byType.get(p.amenity) ?? [];
    list.push(p);
    byType.set(p.amenity, list);
  }
  for (const [amenity, list] of byType.entries()) {
    console.log(`  ${amenity}: ${list.length}`);
    for (const p of list) {
      console.log(`    - ${p.name} (${p.lat}, ${p.lon})`);
    }
  }
}

main().catch((err) => {
  console.error('Fetch failed:', err);
  process.exit(1);
});
