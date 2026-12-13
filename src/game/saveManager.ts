import { migrateSaveData } from './saveMigration';
import {
  CampaignSaveData,
  getMapMeta,
  MapId,
  SaveSlotSummary,
} from './types';
import { SEASON_DURATION_SEC, SEASON_ORDER, SEASONS, START_YEAR } from '../data/simulationData';

const SAVES_STORAGE_KEY = 'crownage_atlas_saves_v1';
const CHRONICLE_STORAGE_KEY = 'crownage_atlas_chronicle_v1';

export const AUTOSAVE_SLOT_ID = 'autosave';
export const MANUAL_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4'] as const;

function readRawSaves(): Record<string, CampaignSaveData> {
  try {
    const raw = window.localStorage.getItem(SAVES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CampaignSaveData>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeRawSaves(map: Record<string, CampaignSaveData>): boolean {
  try {
    window.localStorage.setItem(SAVES_STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export function buildSaveSummary(save: CampaignSaveData): SaveSlotSummary {
  const meta = getMapMeta(save.mapId);
  const player = save.realms.find((r) => r.isPlayer);
  const totalSeasonIdx = Math.floor(save.elapsedSec / SEASON_DURATION_SEC);
  const year = START_YEAR + Math.floor(totalSeasonIdx / 4);
  const season = SEASONS[SEASON_ORDER[totalSeasonIdx % 4]];

  // Compute approximate land % from player.tileCount and non-zero tiles or peakLandPct fallback
  const landPct = player ? Math.max(0, Math.min(100, player.peakLandPct || 0)) : 0;

  return {
    slotId: save.slotId,
    slotName: save.slotName,
    isAutoSave: save.isAutoSave,
    savedAt: save.savedAt,
    mapId: save.mapId,
    mapName: meta.name,
    difficultyId: save.difficultyId,
    campaignStage: save.campaignStage,
    yearLabel: `${season.shortLabel} ${year}`,
    landPct,
    completedLegacies: save.completedLegacies.length,
    phase: save.phase,
  };
}

export function saveCampaignToSlot(save: CampaignSaveData): boolean {
  const all = readRawSaves();
  all[save.slotId] = save;
  return writeRawSaves(all);
}

export function loadCampaignFromSlot(slotId: string): CampaignSaveData | null {
  const all = readRawSaves();
  const data = all[slotId];
  if (!data || (data.version !== 1 && data.version !== 2)) return null;
  return migrateSaveData(data);
}

export function deleteSaveSlot(slotId: string): void {
  const all = readRawSaves();
  if (slotId in all) {
    delete all[slotId];
    writeRawSaves(all);
  }
}

export function listSaveSummaries(): SaveSlotSummary[] {
  const all = readRawSaves();
  const list = Object.values(all)
    .filter((s) => s && (s.version === 1 || s.version === 2))
    .map(buildSaveSummary);

  list.sort((a, b) => {
    if (a.isAutoSave !== b.isAutoSave) return a.isAutoSave ? -1 : 1;
    return b.savedAt - a.savedAt;
  });
  return list;
}

export function getLatestSaveSummary(): SaveSlotSummary | null {
  const all = readRawSaves();
  const saves = Object.values(all).filter((s) => s && (s.version === 1 || s.version === 2));
  if (saves.length === 0) return null;
  saves.sort((a, b) => b.savedAt - a.savedAt);
  return buildSaveSummary(saves[0]);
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
