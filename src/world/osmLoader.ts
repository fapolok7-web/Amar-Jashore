/// <reference types="vite/client" />
import { gunzip } from '../game/geometryCodec';
import type { BBox } from './projection';

export type LatLon = [number, number];

export interface OsmRoad {
  id: number;
  highway: string;
  name?: string;
  oneway?: string;
  lanes?: number;
  nodeIds: number[];
  coords: LatLon[];
}

export interface OsmBuilding {
  id: string;
  building: string;
  name?: string;
  height?: number;
  levels?: number;
  coords: LatLon[];
}

export interface OsmPlace {
  id: string;
  osmType: 'node' | 'way' | 'relation' | 'custom';
  amenity: string;
  name: string;
  lat: number;
  lon: number;
  tags: Record<string, string>;
}

export interface OsmWaterway {
  id: string;
  kind: 'waterway' | 'water';
  isArea: boolean;
  waterway?: string;
  name?: string;
  coords: LatLon[];
}

export interface OsmPark {
  id: string;
  name?: string;
  coords: LatLon[];
}

export interface OsmPublicSpace extends OsmPark {
  kind: 'park' | 'playground' | 'pitch' | 'garden' | 'recreation_ground';
  sport?: string;
}

export interface OsmInfrastructure {
  id: string;
  kind: 'rail' | 'platform' | 'runway' | 'taxiway' | 'apron';
  width?: number;
  coords: LatLon[];
}

interface RegionalMap {
  bounds: BBox;
  roads: OsmRoad[];
  buildings: OsmBuilding[];
  parks: OsmPark[];
  places: OsmPlace[];
  infrastructure: OsmInfrastructure[];
}

export interface JashoreOsmData {
  meta: {
    bbox: BBox;
    fetchedAt: string;
    source: string;
    attribution: string;
    copyrightUrl: string;
    counts: {
      roads: number;
      buildings: number;
      places: number;
      waterways: number;
      parks: number;
    };
  };
  roads: OsmRoad[];
  buildings: OsmBuilding[];
  places: OsmPlace[];
  waterways: OsmWaterway[];
  parks: OsmPark[];
  worldBounds?: BBox;
  infrastructure?: OsmInfrastructure[];
  publicSpaces?: OsmPublicSpace[];
}

let baseMap: Promise<JashoreOsmData> | null = null;

/** Starts the largest download. Called as soon as the page opens, so it arrives alongside the engine instead of after it. */
export function startMapDownload(): void {
  baseMap ??= loadBaseMap();
  baseMap.catch(() => { baseMap = null; }); // loadJashoreData tries once more and reports a second failure
}

async function loadBaseMap(): Promise<JashoreOsmData> {
  if (import.meta.env.PROD && typeof DecompressionStream !== 'undefined') {
    try {
      const gzip = await fetch('/data/jashore.json.gz');
      if (gzip.ok) return await new Response(await gunzip(await gzip.arrayBuffer())).json() as JashoreOsmData;
    } catch {
      // The plain file below holds the same map
    }
  }
  const response = await fetch('/data/jashore.json');
  if (!response.ok) throw new Error(`Failed to load /data/jashore.json (${response.status})`);
  return await response.json() as JashoreOsmData;
}

export async function loadJashoreData(
  onProgress?: (label: string, fraction: number) => void,
): Promise<JashoreOsmData> {
  onProgress?.('Loading Jashore OSM map data...', 0.15);
  const publicSpacesRequest = fetch('/data/jashore-public-spaces.json')
    .then(async (response) => response.ok ? await response.json() as { sites: OsmPublicSpace[] } : null)
    .catch(() => null);
  const [data, regionalResponse] = await Promise.all([baseMap ?? loadBaseMap(), fetch('/data/jashore-regional.json')]);
  if (!regionalResponse.ok) throw new Error(`Failed to load the Jashore regional map (${regionalResponse.status})`);
  const regional = (await regionalResponse.json()) as RegionalMap;
  const merge = <T extends { id: string | number }>(base: T[], extra: T[]): T[] => {
    const merged = new Map(base.map((item) => [item.id, item]));
    for (const item of extra) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }
    return [...merged.values()];
  };
  data.roads = merge(data.roads, regional.roads);
  data.buildings = merge(regional.buildings, data.buildings);
  data.places = merge(data.places, regional.places);
  data.parks = merge(data.parks, regional.parks);
  data.worldBounds = regional.bounds;
  data.infrastructure = regional.infrastructure;
  data.publicSpaces = (await publicSpacesRequest)?.sites ?? [];

  onProgress?.('Loading custom places...', 0.45);
  try {
    const customRes = await fetch('/data/custom-places.json');
    if (customRes.ok) {
      const customPlaces = (await customRes.json()) as OsmPlace[];
      if (Array.isArray(customPlaces) && customPlaces.length > 0) {
        data.places = [...data.places, ...customPlaces];
      }
    }
  } catch {
    // Custom places are optional
  }

  return data;
}
