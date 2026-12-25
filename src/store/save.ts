export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ControlType = 'buttons' | 'wheel';
export type TimeOfDay = 'day' | 'golden' | 'night' | 'rain';
export type Language = 'en' | 'bn';

export type PaintColorId =
  | 'titanium'
  | 'vermilion'
  | 'giallo'
  | 'alpine'
  | 'porcelain'
  | 'midnight'
  | 'riviera'
  | 'barolo';

export type LiveryId = 'plain' | 'twin_stripe' | 'targa' | 'tricolore';
export type PaintFinish = 'gloss' | 'satin' | 'pearl';
export type WheelFinish = 'factory' | 'silver' | 'bronze' | 'graphite';

export const STRADA_COLORS: Record<PaintColorId, { hex: string; labelKey: string }> = {
  titanium: { hex: '#646b73', labelKey: 'colorTitanium' },
  vermilion: { hex: '#c8281e', labelKey: 'colorVermilion' },
  giallo: { hex: '#e8b824', labelKey: 'colorGiallo' },
  alpine: { hex: '#214e3a', labelKey: 'colorAlpine' },
  porcelain: { hex: '#eeeae0', labelKey: 'colorPorcelain' },
  midnight: { hex: '#1a2842', labelKey: 'colorMidnight' },
  riviera: { hex: '#2e6e9e', labelKey: 'colorRiviera' },
  barolo: { hex: '#4e1824', labelKey: 'colorBarolo' },
};

const VALID_TIME_OF_DAY: ReadonlySet<TimeOfDay> = new Set(['day', 'golden', 'night', 'rain']);
const VALID_LIVERIES: ReadonlySet<LiveryId> = new Set(['plain', 'twin_stripe', 'targa', 'tricolore']);
const VALID_FINISHES: ReadonlySet<PaintFinish> = new Set(['gloss', 'satin', 'pearl']);
const VALID_WHEEL_FINISHES: ReadonlySet<WheelFinish> = new Set(['factory', 'silver', 'bronze', 'graphite']);

/**
 * Resolves either a PaintColorId key from STRADA_COLORS or a legacy hex color string
 * into a normalized CSS hex string.
 */
export function resolveColorHex(colorOrId: string): string {
  if (typeof colorOrId !== 'string') return '#e11d48';
  const trimmed = colorOrId.trim();
  const lower = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(STRADA_COLORS, lower)) {
    return STRADA_COLORS[lower as PaintColorId].hex;
  }
  if (/^#[\da-f]{6}$/i.test(trimmed) || /^#[\da-f]{3}$/i.test(trimmed)) {
    return trimmed;
  }
  return '#e11d48';
}

function isValidEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>): value is T {
  return typeof value === 'string' && allowed.has(value as T);
}

export interface GameSettings {
  music: boolean;
  sfx: boolean;
  graphics: GraphicsQuality;
  controlType: ControlType;
  sensitivity: number; // 0.5 to 1.8
  cameraDistance: number; // 0.7 to 1.5
  timeOfDay: TimeOfDay;
  language: Language;
}

export interface MissionRecord {
  completed: boolean;
  bestTimeSec?: number;
  stars: number;
}

export interface SaveData {
  coins: number;
  unlockedVehicles: string[];
  selectedVehicle: string;
  selectedColor: string;
  selectedLivery: LiveryId;
  selectedFinish: PaintFinish;
  selectedWheelFinish: WheelFinish;
  missionProgress: Record<string, MissionRecord>;
  discoveredPlaces: string[];
  hasStarted: boolean;
  settings: GameSettings;
}

// Named after the game's first title; changing it would lose everyone's progress
const SAVE_KEY = 'jashore_drive_3d_save_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  music: true,
  sfx: true,
  graphics: 'medium',
  controlType: 'buttons',
  sensitivity: 1.0,
  cameraDistance: 1.0,
  timeOfDay: 'day',
  language: 'en',
};

export const ALL_VEHICLE_IDS: string[] = [
  'byd_yangwang_u9',
  'ford_f150_raptor_r',
  'byd_atto_2',
  'torino_byd',
  'mig_29',
];

export function createDefaultSave(): SaveData {
  return {
    coins: 0,
    unlockedVehicles: [...ALL_VEHICLE_IDS],
    selectedVehicle: 'byd_yangwang_u9',
    selectedColor: 'giallo',
    selectedLivery: 'plain',
    selectedFinish: 'gloss',
    selectedWheelFinish: 'factory',
    missionProgress: {},
    discoveredPlaces: [],
    hasStarted: false,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = createDefaultSave();
    const rawColor = typeof parsed.selectedColor === 'string' ? parsed.selectedColor.trim() : '';
    const isValidColor =
      Object.prototype.hasOwnProperty.call(STRADA_COLORS, rawColor.toLowerCase()) ||
      /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(rawColor);

    const mergedSettings: GameSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
    };
    // An old or damaged save must never stop the game from starting
    const repair = <K extends keyof GameSettings>(key: K, valid: (value: GameSettings[K]) => boolean) => {
      if (!valid(mergedSettings[key])) mergedSettings[key] = DEFAULT_SETTINGS[key];
    };
    repair('timeOfDay', (value) => isValidEnum(value, VALID_TIME_OF_DAY));
    repair('graphics', (value) => ['low', 'medium', 'high'].includes(value));
    repair('controlType', (value) => ['buttons', 'wheel'].includes(value));
    repair('language', (value) => ['en', 'bn'].includes(value));
    repair('sensitivity', (value) => value >= 0.5 && value <= 1.8);
    repair('cameraDistance', (value) => value >= 0.7 && value <= 1.5);
    repair('music', (value) => typeof value === 'boolean');
    repair('sfx', (value) => typeof value === 'boolean');

    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : base.coins,
      unlockedVehicles: [...ALL_VEHICLE_IDS],
      selectedVehicle:
        typeof parsed.selectedVehicle === 'string' && ALL_VEHICLE_IDS.includes(parsed.selectedVehicle)
          ? parsed.selectedVehicle
          : base.selectedVehicle,
      selectedColor: isValidColor ? rawColor : base.selectedColor,
      selectedLivery: isValidEnum(parsed.selectedLivery, VALID_LIVERIES) ? parsed.selectedLivery : base.selectedLivery,
      selectedFinish: isValidEnum(parsed.selectedFinish, VALID_FINISHES) ? parsed.selectedFinish : base.selectedFinish,
      selectedWheelFinish: isValidEnum(parsed.selectedWheelFinish, VALID_WHEEL_FINISHES)
        ? parsed.selectedWheelFinish
        : base.selectedWheelFinish,
      missionProgress: Object.fromEntries(Object.entries(parsed.missionProgress ?? {})
        .filter(([, record]) => record && typeof record === 'object' && Number.isFinite(record.stars))),
      discoveredPlaces: Array.isArray(parsed.discoveredPlaces) ? parsed.discoveredPlaces.filter((id) => typeof id === 'string') : [],
      hasStarted: Boolean(parsed.hasStarted),
      settings: mergedSettings,
    };
  } catch {
    return createDefaultSave();
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetProgress(keepSettings = true): SaveData {
  const prev = loadSave();
  const fresh = createDefaultSave();
  if (keepSettings) {
    fresh.settings = { ...prev.settings };
  }
  writeSave(fresh);
  return fresh;
}
