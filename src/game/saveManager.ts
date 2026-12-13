import { migrateSaveData } from './saveMigration';
import {
  CampaignSaveData,
  getMapMeta,
  MapId,
  SaveSlotSummary,
} from './types';
import { SEASON_DURATION_SEC, SEASON_ORDER, SEASONS, START_YEAR } from '../data/simulationData';

const LEGACY_SAVES_STORAGE_KEY = 'crownage_atlas_saves_v1';
const SAVE_SLOT_PREFIX = 'crownage_atlas_save_';
const CHRONICLE_STORAGE_KEY = 'crownage_atlas_chronicle_v1';

export const AUTOSAVE_SLOT_ID = 'autosave';
export const MANUAL_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4'] as const;
const ALL_KNOWN_SLOT_IDS = [AUTOSAVE_SLOT_ID, ...MANUAL_SLOT_IDS] as const;

function readLegacySaves(): Record<string, CampaignSaveData> {
  try {
    const raw = window.localStorage.getItem(LEGACY_SAVES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CampaignSaveData>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function readSlotRaw(slotId: string): CampaignSaveData | null {
  try {
    const raw = window.localStorage.getItem(`${SAVE_SLOT_PREFIX}${slotId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as CampaignSaveData;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore corrupt single slot without destroying others
  }
  const legacy = readLegacySaves()[slotId];
  return legacy && typeof legacy === 'object' ? legacy : null;
}

function readAllSlots(): CampaignSaveData[] {
  const result = new Map<string, CampaignSaveData>();

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(SAVE_SLOT_PREFIX)) continue;
      const slotId = key.slice(SAVE_SLOT_PREFIX.length);
      const data = readSlotRaw(slotId);
      if (data && (data.version === 1 || data.version === 2)) {
        result.set(slotId, data);
      }
    }
  } catch {
    for (const id of ALL_KNOWN_SLOT_IDS) {
      const data = readSlotRaw(id);
      if (data && (data.version === 1 || data.version === 2)) {
        result.set(id, data);
      }
    }
  }

  const legacy = readLegacySaves();
  for (const [id, data] of Object.entries(legacy)) {
    if (!result.has(id) && data && (data.version === 1 || data.version === 2)) {
      result.set(id, data);
    }
  }

  return Array.from(result.values());
}

export function buildSaveSummary(save: CampaignSaveData): SaveSlotSummary {
  const meta = getMapMeta(save.mapId);
  const realms = Array.isArray(save.realms) ? save.realms : [];
  const player = realms.find((r) => r && r.isPlayer);
  const safeElapsed = Math.max(0, Number.isFinite(save.elapsedSec) ? save.elapsedSec : 0);
  const totalSeasonIdx = Math.floor(safeElapsed / SEASON_DURATION_SEC);
  const year = START_YEAR + Math.floor(totalSeasonIdx / 4);
  const season = SEASONS[SEASON_ORDER[totalSeasonIdx % 4]];

  // Prefer actual current land % from tileCount or serialized currentLandPct over historical peakLandPct
  let landPct = 0;
  if (typeof save.currentLandPct === 'number' && Number.isFinite(save.currentLandPct)) {
    landPct = Math.max(0, Math.min(100, save.currentLandPct));
  } else if (player && Array.isArray(save.ownerRle)) {
    let totalLand = 0;
    const ownerRle = save.ownerRle;
    for (let i = 0; i + 1 < ownerRle.length; i += 2) {
      if (ownerRle[i] > 0) totalLand += ownerRle[i + 1];
    }
    landPct =
      totalLand > 0 && player.tileCount > 0
        ? Math.max(0, Math.min(100, (player.tileCount / totalLand) * 100))
        : Math.max(0, Math.min(100, player.peakLandPct || 0));
  }

  const legaciesCount = Array.isArray(save.completedLegacies) ? save.completedLegacies.length : 0;

  return {
    slotId: save.slotId,
    slotName: save.slotName || 'Campaign Save',
    isAutoSave: Boolean(save.isAutoSave),
    savedAt: save.savedAt || Date.now(),
    mapId: meta.id,
    mapName: meta.name,
    difficultyId: save.difficultyId,
    campaignStage: save.campaignStage,
    yearLabel: `${season.shortLabel} ${year}`,
    landPct,
    completedLegacies: legaciesCount,
    phase: save.phase,
  };
}

export function saveCampaignToSlot(save: CampaignSaveData): boolean {
  try {
    window.localStorage.setItem(`${SAVE_SLOT_PREFIX}${save.slotId}`, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function loadCampaignFromSlot(slotId: string): CampaignSaveData | null {
  try {
    const data = readSlotRaw(slotId);
    if (!data || (data.version !== 1 && data.version !== 2)) return null;
    return migrateSaveData(data);
  } catch {
    return null;
  }
}

export function deleteSaveSlot(slotId: string): void {
  try {
    window.localStorage.removeItem(`${SAVE_SLOT_PREFIX}${slotId}`);
  } catch {
    // ignore
  }
  const legacy = readLegacySaves();
  if (slotId in legacy) {
    delete legacy[slotId];
    try {
      if (Object.keys(legacy).length === 0) {
        window.localStorage.removeItem(LEGACY_SAVES_STORAGE_KEY);
      } else {
        window.localStorage.setItem(LEGACY_SAVES_STORAGE_KEY, JSON.stringify(legacy));
      }
    } catch {
      // ignore
    }
  }
}

export function listSaveSummaries(): SaveSlotSummary[] {
  const list: SaveSlotSummary[] = [];
  for (const save of readAllSlots()) {
    try {
      list.push(buildSaveSummary(save));
    } catch {
      // Skip malformed individual save slot without breaking others
    }
  }

  list.sort((a, b) => {
    if (a.isAutoSave !== b.isAutoSave) return a.isAutoSave ? -1 : 1;
    return b.savedAt - a.savedAt;
  });
  return list;
}

export function getLatestSaveSummary(): SaveSlotSummary | null {
  const saves = readAllSlots().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  for (const save of saves) {
    try {
      return buildSaveSummary(save);
    } catch {
      // continue to next valid slot
    }
  }
  return null;
}

export function getConqueredTheaters(): MapId[] {
  try {
    const raw = window.localStorage.getItem(CHRONICLE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MapId[]) : [];
  } catch {
    return [];
  }
}

export function recordConqueredTheater(mapId: MapId): MapId[] {
  const current = new Set<MapId>(getConqueredTheaters());
  current.add(mapId);
  const next = Array.from(current);
  try {
    window.localStorage.setItem(CHRONICLE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
