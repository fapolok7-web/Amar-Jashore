import type { WorldPlace } from '../world/places';
import type { SaveData } from '../store/save';

export type MissionType = 'school' | 'college' | 'ambulance' | 'delivery' | 'freeride';

export interface PlaceQuery {
  amenity?: string;
  nameContains?: string[];
}

export interface MissionConfig {
  id: string;
  type: MissionType;
  titleEn: string;
  titleBn: string;
  descEn: string;
  descBn: string;
  timeLimitSec: number; // 0 = no time limit (Free ride)
  maxDamage?: number;
  rewardCoins: number;
  unlockAfter: string | null;
  startQuery: PlaceQuery;
  targetQueries: PlaceQuery[];
}

export interface ResolvedMission {
  config: MissionConfig;
  startPlace: WorldPlace;
  waypoints: WorldPlace[]; // sequential delivery / destination places
}

function isNamedPlace(p: WorldPlace): boolean {
  return !p.name.startsWith('(unnamed') && !p.name.toLowerCase().includes('.com');
}

export function resolvePlaceQuery(
  query: PlaceQuery,
  places: WorldPlace[],
  excludeIds: Set<string>,
): WorldPlace | null {
  const candidates = places.filter((p) => {
    if (excludeIds.has(p.id)) return false;
    if (!isNamedPlace(p)) return false;
    if (query.amenity && p.amenity !== query.amenity) return false;
    return true;
  });

  if (query.nameContains && query.nameContains.length > 0) {
    for (const pattern of query.nameContains) {
      const needle = pattern.toLowerCase();
      const found = candidates.find((p) => p.name.toLowerCase().includes(needle));
      if (found) return found;
    }
  }

  // Fallback to any matching amenity from OSM data
  if (candidates.length > 0) return candidates[0];

  // Final fallback: any named OSM place not excluded
  return places.find((p) => !excludeIds.has(p.id) && isNamedPlace(p)) ?? places[0] ?? null;
}

export async function loadMissions(places: WorldPlace[]): Promise<ResolvedMission[]> {
  const res = await fetch('/data/missions.json');
  if (!res.ok) {
    throw new Error(`Failed to load /data/missions.json (${res.status})`);
  }
  const configs = (await res.json()) as MissionConfig[];

  return configs.map((config) => {
    const used = new Set<string>();
    const startPlace =
      resolvePlaceQuery(config.startQuery, places, used) ?? places[0];
    if (startPlace) used.add(startPlace.id);

    const waypoints: WorldPlace[] = [];
    for (const tq of config.targetQueries) {
      const wp = resolvePlaceQuery(tq, places, used);
      if (wp) {
        used.add(wp.id);
        waypoints.push(wp);
      }
    }

    return { config, startPlace, waypoints };
  });
}

export function isMissionUnlocked(config: MissionConfig, save: SaveData): boolean {
  if (!config.unlockAfter) return true;
  return Boolean(save.missionProgress[config.unlockAfter]?.completed);
}

export function calculateMissionStars(
  mission: MissionConfig,
  elapsedSec: number,
  damage: number,
): number {
  if (mission.type === 'freeride') return 3;
  const timeRatio = mission.timeLimitSec > 0 ? elapsedSec / mission.timeLimitSec : 0.5;
  const maxDmg = mission.maxDamage ?? 100;
  const dmgRatio = damage / maxDmg;

  if (timeRatio <= 0.55 && dmgRatio <= 0.25) return 3;
  if (timeRatio <= 0.8 && dmgRatio <= 0.65) return 2;
  return 1;
}
