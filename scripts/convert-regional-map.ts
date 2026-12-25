// Converts a local Overpass "out geom" response into the game's supplemental map format.
import fs from 'node:fs';
import type { LatLon, OsmBuilding, OsmPark, OsmPlace, OsmRoad } from '../src/world/osmLoader';

interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
  tags: Record<string, string>;
}

const [input, output = 'public/data/jashore-regional.json'] = process.argv.slice(2);
if (!input) throw new Error('Pass an Overpass JSON file with geometry.');
const { elements } = JSON.parse(fs.readFileSync(input, 'utf8')) as { elements: Element[] };
const roads: OsmRoad[] = [];
const buildings: OsmBuilding[] = [];
const parks: OsmPark[] = [];
const places: OsmPlace[] = [];
const infrastructure: { id: string; kind: string; width?: number; coords: LatLon[] }[] = [];
const round = (n: number) => Math.round(n * 1e6) / 1e6;
function place(id: string, name: string, bn: string, amenity: string, lat: number, lon: number, tags = {}) {
  places.push({ id, osmType: id.startsWith('custom/') ? 'custom' : id.startsWith('node/') ? 'node' : 'way',
    amenity, name, lat: round(lat), lon: round(lon), tags: { ...tags, 'name:bn': bn, 'name:en': name } });
}

for (const element of elements) {
  const { id, tags } = element;
  const source = `${element.type}/${id}`;
  const vertices = element.geometry ?? [];
  const coords: LatLon[] = vertices.map(({ lat, lon }) => [round(lat), round(lon)]);
  const first = coords[0];
  const last = coords.at(-1);
  const validPolygon = coords.length >= 4 && first[0] === last?.[0] && first[1] === last[1];
  const publicRoad = tags.access !== 'private' && tags.access !== 'no' && tags.motor_vehicle !== 'no';
  if (tags.highway && element.nodes && element.nodes.length === coords.length) {
    // Preserve pedestrian links. Access-restricted motor ways are represented as background access paths.
    const highway = publicRoad ? tags.highway : 'path';
    const lanes = Number.parseInt(tags.lanes, 10) || undefined;
    roads.push({ id, highway, nodeIds: element.nodes, coords, name: tags.name, lanes,
      oneway: tags.oneway ?? (tags.junction === 'roundabout' ? 'yes' : undefined) });
  }
  if (validPolygon && tags.building && tags.building !== 'no') {
    const amenityType: Record<string, string> = { place_of_worship: 'mosque', bank: 'office', school: 'school',
      college: 'college', university: 'university', hospital: 'hospital', restaurant: 'retail', townhall: 'government' };
    const building = tags.aeroway === 'terminal' ? 'terminal' : amenityType[tags.amenity] ?? (tags.tourism === 'hotel' ? 'hotel' : tags.building);
    buildings.push({ id: source, building, coords, name: tags.name, height: Number.parseFloat(tags.height) || undefined,
      levels: Number.parseFloat(tags['building:levels']) || undefined });
  }
  if (validPolygon && (tags.leisure === 'park' || id === 581587769)) parks.push({ id: source, coords, name: tags.name });
  if (coords.length >= 2) {
    const kind = tags.railway === 'rail' ? 'rail' : tags.railway === 'platform' ? 'platform' : tags.aeroway;
    if (['rail', 'platform', 'runway', 'taxiway', 'apron'].includes(kind)) {
      infrastructure.push({ id: source, kind, width: Number.parseFloat(tags.width) || undefined, coords });
    }
  }
  const lat = element.lat ?? vertices.reduce((sum, point) => sum + point.lat, 0) / vertices.length;
  const lon = element.lon ?? vertices.reduce((sum, point) => sum + point.lon, 0) / vertices.length;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const en = tags['name:en'] ?? tags.name;
  const bn = tags['name:bn'] ?? tags.name;
  if (id === 238183604) {
    place(source, 'Jashore Airport Terminal', 'যশোর বিমানবন্দর', 'airport', lat, lon, tags);
  } else if (id === 581587769) {
    place(source, 'Jashore University of Science and Technology (JUST)', 'যশোর বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 'university', lat, lon, tags);
  } else if (id === 9855071754) {
    place(source, 'Jashore New Market', 'যশোর নিউ মার্কেট', 'marketplace', lat, lon, tags);
  } else if (en && element.type !== 'relation') {
    const kind = tags.railway === 'station' ? 'train_station' : tags.tourism === 'hotel' ? 'hotel' : tags.amenity;
    if (['train_station', 'place_of_worship', 'bank', 'restaurant', 'hotel', 'townhall', 'bus_station'].includes(kind)) {
      place(source, en, bn, kind, lat, lon, tags);
    }
  }
}
if (!places.some((p) => p.amenity === 'train_station')) {
  place('custom/jashore-junction', 'Jashore Junction Railway Station', 'যশোর জংশন রেলওয়ে স্টেশন',
    'train_station', 23.1543, 89.2086, { source: 'https://en.wikipedia.org/wiki/Jessore_Junction_railway_station' });
}
const variant = {
  attribution: '© OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright',
  source: 'OpenStreetMap, via Overpass geometry export',
  bounds: { south: 23.139, west: 89.109, north: 23.249, east: 89.253 },
  roads, buildings, parks, places, infrastructure,
};
fs.writeFileSync(output, JSON.stringify(variant));
console.log({ roads: roads.length, buildings: buildings.length, parks: parks.length, places: places.length, infrastructure: infrastructure.length });