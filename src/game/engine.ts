import {
  CIVIC_MAP,
  CIVIC_TREE,
  DIPLOMACY_ACTION_COSTS,
  LEGACY_PATH_META,
  NARRATIVE_EVENTS,
  POLICY_MAP,
  SEASON_DURATION_SEC,
  SEASON_ORDER,
  SEASONS,
  SOCIAL_POLICIES,
  START_YEAR,
  TECH_MAP,
  TECH_TREE,
} from '../data/simulationData';
import { audioEngine } from './audio';
import { PERSONALITY_EQUILIBRIUM, getPersonalityWeights } from './ai/personalities';
import { evaluateAiTurn } from './ai/planner';
import { createDefaultRng, createSeededRng, type Rng } from './ai/rng';
import {
  computeCoalitionFearScore,
  getCoalitionTargeting,
  hasBlockingAgreement,
  pairKey,
  relationKey,
  shouldAcceptAlliance,
  shouldAcceptPact,
  shouldAcceptPeace,
  shouldJoinOffensiveWar,
} from './ai/scoring';
import type { AiIntentAction, AiRealmMemory, AiRealmSnapshot, AiWorldSnapshot } from './ai/types';
import { WorldSpatialCache, type WorldSpatialCacheData } from './ai/worldCache';
import { GeneratedMap, generateRegionalMap, isGridCellInHomeland } from './maps';
import { migrateSaveData } from './saveMigration';
import {
  ActiveNarrativeEvent,
  AI_COLORS,
  AIPersonality,
  ALL_MAPS,
  ALLIANCE_BREAK_RELATION,
  ALLIANCE_BREAK_WARNING_SEC,
  ALLIANCE_MIN_RELATION,
  AssaultCorridor,
  BattleOddsPreview,
  CampaignSaveData,
  CampaignStage,
  Caravan,
  CivicId,
  Coalition,
  CORRIDOR_ATTACK_BONUS,
  CORRIDOR_WIDTH,
  DEFAULT_GOD_MODE,
  DIFFICULTIES,
  DifficultyConfig,
  DifficultyId,
  DiplomacyActionType,
  DiplomacyLogCategory,
  DiplomacyLogEntry,
  DiplomaticAlliance,
  DiplomaticDispatch,
  DiplomaticLedgerEntry,
  DiplomaticPact,
  DiplomaticPairState,
  Fleet,
  FloatingCallout,
  FORT_DEFENSE_BONUS,
  FORT_RADIUS,
  FoundingPreview,
  GamePhase,
  GARRISON_DEFENSE_BONUS,
  GARRISON_RADIUS,
  getMapMeta,
  GodModeConfig,
  GRID_H,
  GRID_W,
  GrowthEra,
  GrudgeEntry,
  GrudgeReason,
  HudSnapshot,
  LegacyPathId,
  LegacyPathStatus,
  MapId,
  MAX_CORRIDORS_PER_REALM,
  MAX_PLAYER_ALLIANCES,
  MAX_PLAYER_PACTS,
  MAX_REGIMENTS_PER_REALM,
  MERCENARY_LEVY_COST,
  MERCENARY_LEVY_TROOPS,
  OddsVerdict,
  Offensive,
  OUTPOST_ATTACK_BONUS,
  OUTPOST_DEFENSE_BONUS,
  OUTPOST_DURATION_SEC,
  OUTPOST_RADIUS,
  PACT_BREAK_WARNING_SEC,
  PACT_DURATION_SEC,
  PACT_END_GRACE_SEC,
  PACT_EXPIRY_NOTICE_SEC,
  Particle,
  PEACE_TRUCE_SEC,
  PendingWarConfirmation,
  PLAYER_COLOR,
  PolicyId,
  QueuedAttackOrder,
  Realm,
  Regiment,
  REGIMENT_SPECS,
  REGIMENT_UPKEEP_PER_SEC,
  RegimentClass,
  RegimentStance,
  REGIONAL_KINGDOM_NAMES,
  SeaConvoy,
  SeasonConfig,
  SeasonId,
  Structure,
  STRUCTURE_COSTS,
  SUPPLY_RANGE_DIRECT,
  SUPPLY_RANGE_STRETCHED,
  SupplyStatus,
  TAX_POLICIES,
  TaxPolicy,
  TechId,
  TERRAIN_INFO,
  TerrainType,
  TOWN_UPGRADES,
  TownUpgrade,
  TutorialMilestones,
  VICTORY_LAND_PCT,
  WAR_BOND_DEBT_PER_SEC,
  WAR_BOND_DURATION_SEC,
  WAR_BOND_GRANT,
  WAR_BOND_MAX_STACKS,
} from './types';

const TOTAL_CELLS = GRID_W * GRID_H;
const DIRS_4 = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; t: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return { dist: Math.hypot(px - x1, py - y1), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return { dist: Math.hypot(px - projX, py - projY), t };
}

export class GameEngine {
  public map!: GeneratedMap;
  public mapId: MapId = 'iberian_strait';
  public difficultyId: DifficultyId = 'lord';
  public diffConfig: DifficultyConfig = DIFFICULTIES[1];
  public phase: GamePhase = 'TITLE_MENU';
  public isTutorialMode = false;

  // Dynamic per-stage grid dimensions (200x125 Stage I-II, 280x175 Stage III, 360x210 Stage IV World)
  public gridW = GRID_W;
  public gridH = GRID_H;
  public totalCells = GRID_W * GRID_H;

  // Grid ownership & cached defense auras
  public owner: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public fortOwnerMask: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public outpostOwnerMask: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public mintOwnerMask: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  private fortAuraDirty = false;
  public territoryDirty = true;
  public diplomacyBordersDirty = true;

  public realms: Realm[] = [];
  private realmById = new Map<number, Realm>();
  public structures: Structure[] = [];
  public regiments: Regiment[] = [];
  public corridors: AssaultCorridor[] = [];
  public offensives: Offensive[] = [];
  public caravans: Caravan[] = [];
  public seaConvoys: SeaConvoy[] = [];
  public fleets: Fleet[] = [];
  public pacts: DiplomaticPact[] = [];
  public callouts: FloatingCallout[] = [];
  public particles: Particle[] = [];

  public elapsedSec = 0;
  public stageElapsedSec = 0;
  public simSpeed = 1;
  public selectedPortId: number | null = null;
  public selectedTownId: number | null = null;
  public selectedGarrisonId: number | null = null;
  public selectedGarrisonIds: number[] = [];
  public selectedRegimentId: number | null = null;
  public selectedRegimentIds: number[] = [];
  public shakeTime = 0;
  public shakeMagnitude = 0;
  public hitstopTimer = 0;
  public vaultPulseTimer = 0;
  private resourceNodeOwners = new Map<string, number>();
  public godMode: GodModeConfig = {
    ...DEFAULT_GOD_MODE,
    debug: { ...DEFAULT_GOD_MODE.debug },
  };

  public milestones: TutorialMilestones = {
    founded: false,
    expanded: false,
    musteredRegiment: false,
    drewCorridor: false,
    builtGarrisonOrOutpost: false,
    builtTown: false,
    builtFortOrPort: false,
    checkedOddsOrPact: false,
    declaredWar: false,
    suedForPeace: false,
  };

  public recentAlert: {
    text: string;
    tone: 'gold' | 'crimson' | 'emerald' | 'azure';
    id: number;
  } | null = null;

  // Grand-Strategy Simulation State (Seasons, Legacy Paths, Historical Dispatches)
  public activeEvent: ActiveNarrativeEvent | null = null;
  public victoryReason: string | null = null;
  public campaignStage: CampaignStage = 1;
  public originMapId: MapId | null = null;
  public conqueredTheaters: MapId[] = [];
  private lastSeasonIdx = 0;
  private nextEventTimer = 55;
  private eventSeq = 1;
  private usedEventIds = new Set<string>();
  private completedLegacies = new Set<LegacyPathId>();

  private nextId = 1;
  private regimentSeq = 1;
  private alertSeq = 1;
  private centroidTimer = 0;
  private supplyCheckAccum = 0;
  private offensiveStepAccum = 0;
  private caravanPathVisited = new Int32Array(TOTAL_CELLS);
  private caravanPathPrev = new Int32Array(TOTAL_CELLS);
  private caravanPathQueue = new Int32Array(TOTAL_CELLS);
  private bfsStamp = 1;
  public rng: Rng = createDefaultRng();
  private spatialCache = new WorldSpatialCache();
  public aiMemory = new Map<number, AiRealmMemory>();
  public lastAiTickMs = 0;

  // Phase 1-4 Diplomacy, War/Peace, Alliances, Coalitions & Reputation state
  public relations = new Map<string, number>();
  public claims = new Map<string, number>();
  public grudges: GrudgeEntry[] = [];
  public diplomaticPairs = new Map<string, DiplomaticPairState>();
  public alliances: DiplomaticAlliance[] = [];
  public coalitions: Coalition[] = [];
  private coalitionCooldownUntil = new Map<number, number>();
  public queuedOrders: QueuedAttackOrder[] = [];
  public playerReputation = 0;
  public diplomacyLog: DiplomacyLogEntry[] = [];
  public diplomaticDispatchQueue: DiplomaticDispatch[] = [];
  public recentConqueredTiles = new Map<number, number>();
  private aiDiplomacyTimer = 0;
  private diplomaticDispatchSeq = 1;
  private diplomacyLogSeq = 1;
  private relationDriftAccum = 0;
  private legacyCheckAccum = 0;
  private unreachableCaravanPairs = new Set<number>();
  private centroidSumX = new Float64Array(256);
  private centroidSumY = new Float64Array(256);
  private centroidCount = new Int32Array(256);
  private simNodeGoldSum = new Float64Array(256);
  private simNodeCount = new Int32Array(256);
  private simMarketCount = new Int32Array(256);
  private simGranaryCount = new Int32Array(256);
  private simMintCount = new Int32Array(256);
  private simRegUpkeepBase = new Float64Array(256);

  constructor(mapId: MapId = 'iberian_strait', difficultyId: DifficultyId = 'lord', seed?: number) {
    this.mapId = mapId;
    this.difficultyId = difficultyId;
    this.diffConfig = DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[1];
    if (seed !== undefined) {
      this.rng = createSeededRng(seed);
    }
    this.startTitleDemo(mapId);
  }

  public setSeed(seed: number): void {
    this.rng = createSeededRng(seed);
  }

  public getPlayer(): Realm | undefined {
    return this.realmById.get(1);
  }

  public getRealm(id: number): Realm | undefined {
    return this.realmById.get(id);
  }

  private rebuildRealmIndex(): void {
    this.realmById.clear();
    for (const r of this.realms) {
      this.realmById.set(r.id, r);
    }
  }

  public setAlert(text: string, tone: 'gold' | 'crimson' | 'emerald' | 'azure'): void {
    this.recentAlert = { text, tone, id: this.alertSeq++ };
  }

  public triggerShake(magnitude: number, duration = 0.24): void {
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private resetWorld(mapId: MapId, difficultyId: DifficultyId, tutorial: boolean): void {
    this.mapId = mapId;
    this.difficultyId = difficultyId;
    this.diffConfig = DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[1];
    this.map = generateRegionalMap(mapId);
    this.isTutorialMode = tutorial;

    this.gridW = this.map.width;
    this.gridH = this.map.height;
    this.totalCells = this.gridW * this.gridH;
    if (this.owner.length !== this.totalCells) {
      this.owner = new Uint8Array(this.totalCells);
      this.fortOwnerMask = new Uint8Array(this.totalCells);
      this.outpostOwnerMask = new Uint8Array(this.totalCells);
      this.mintOwnerMask = new Uint8Array(this.totalCells);
      this.caravanPathVisited = new Int32Array(this.totalCells);
      this.caravanPathPrev = new Int32Array(this.totalCells);
      this.caravanPathQueue = new Int32Array(this.totalCells);
      this.bfsStamp = 1;
    } else {
      this.owner.fill(0);
      this.fortOwnerMask.fill(0);
      this.outpostOwnerMask.fill(0);
      this.mintOwnerMask.fill(0);
    }
    this.fortAuraDirty = false;
    this.territoryDirty = true;
    this.diplomacyBordersDirty = true;

    this.realms = [];
    this.realmById.clear();
    this.structures = [];
    this.regiments = [];
    this.corridors = [];
    this.offensives = [];
    this.caravans = [];
    this.seaConvoys = [];
    this.fleets = [];
    this.pacts = [];
    this.callouts = [];
    this.particles = [];
    this.resourceNodeOwners.clear();

    this.elapsedSec = 0;
    this.stageElapsedSec = 0;
    this.relationDriftAccum = 0;
    this.legacyCheckAccum = 0;
    this.unreachableCaravanPairs.clear();
    this.selectedPortId = null;
    this.selectedTownId = null;
    this.selectedGarrisonId = null;
    this.selectedGarrisonIds = [];
    this.selectedRegimentId = null;
    this.selectedRegimentIds = [];
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.hitstopTimer = 0;
    this.recentAlert = null;
    const meta = getMapMeta(mapId);
    this.campaignStage = meta.stage;
    this.originMapId = meta.originMapId ?? null;
    this.activeEvent = null;
    this.victoryReason = null;
    this.lastSeasonIdx = 0;
    this.nextEventTimer = 52;
    this.usedEventIds.clear();
    this.completedLegacies.clear();
    this.nextId = 1;
    this.regimentSeq = 1;
    this.supplyCheckAccum = 0;
    this.godMode.brush = 'NONE';
    this.spatialCache.invalidate();
    this.aiMemory.clear();
    this.relations.clear();
    this.claims.clear();
    this.grudges = [];
    this.diplomaticPairs.clear();
    this.alliances = [];
    this.coalitions = [];
    this.coalitionCooldownUntil.clear();
    this.queuedOrders = [];
    this.diplomacyLog = [];
    this.diplomaticDispatchQueue = [];
    this.recentConqueredTiles.clear();
    this.aiDiplomacyTimer = 0;

    this.milestones = {
      founded: false,
      expanded: false,
      musteredRegiment: false,
      drewCorridor: false,
      builtGarrisonOrOutpost: false,
      builtTown: false,
      builtFortOrPort: false,
      checkedOddsOrPact: false,
      declaredWar: false,
      suedForPeace: false,
    };
  }

  public startTitleDemo(mapId: MapId): void {
    this.playerReputation = 0;
    this.resetWorld(mapId, this.difficultyId, false);
    this.phase = 'TITLE_MENU';
    const meta = getMapMeta(mapId);
    this.spawnAiRealms(meta.aiCount + 1, 2, false);
    for (let i = 0; i < 42; i++) {
      this.stepSimulation(0.22, true);
    }
  }

  public startNewMatch(mapId: MapId, difficultyId: DifficultyId, seed?: number): void {
    if (seed !== undefined) {
      this.rng = createSeededRng(seed);
    }
    this.playerReputation = 0;
    this.resetWorld(mapId, difficultyId, false);
    this.conqueredTheaters = [];
    this.phase = 'FOUNDING';
    const meta = getMapMeta(mapId);
    this.spawnAiRealms(meta.aiCount, meta.minorCount, true);
    this.recomputeCentroids();
  }

  /**
   * Starts a deterministic match immediately in PLAYING phase for headless simulation runs.
   * When includePlayer is true, places the player capital on a clean land spot automatically.
   */
  public startHeadlessMatch(
    mapId: MapId,
    difficultyId: DifficultyId,
    seed: number,
    includePlayer = true
  ): void {
    this.setSeed(seed);
    this.playerReputation = 0;
    this.resetWorld(mapId, difficultyId, false);
    this.conqueredTheaters = [];
    this.phase = 'FOUNDING';
    const meta = getMapMeta(mapId);
    this.spawnAiRealms(meta.aiCount, meta.minorCount, includePlayer);
    if (includePlayer) {
      const spots = this.pickSpawnSpots(1, 14);
      const fallbackSpot =
        spots[0] ??
        (() => {
          for (let y = 6; y < this.gridH - 6; y++) {
            for (let x = 6; x < this.gridW - 6; x++) {
              const idx = y * this.gridW + x;
              if (this.map.terrain[idx] !== TerrainType.Ocean && this.owner[idx] === 0) {
                return idx;
              }
            }
          }
          return -1;
        })();
      if (fallbackSpot >= 0) {
        this.foundPlayerRealm(fallbackSpot % this.gridW, (fallbackSpot / this.gridW) | 0);
      }
    } else {
      this.phase = 'PLAYING';
    }
    this.recomputeCentroids();
  }

  public startTutorial(mapId: MapId = 'iberian_strait'): void {
    this.playerReputation = 0;
    this.resetWorld(mapId, 'squire', true);
    this.conqueredTheaters = [];
    this.phase = 'FOUNDING';
    this.spawnAiRealms(4, 1, true);
    this.recomputeCentroids();
  }

  public exitTutorialToFreePlay(): void {
    if (!this.isTutorialMode) return;
    this.isTutorialMode = false;
    this.setAlert('Tutorial skipped — full Squire campaign active!', 'gold');
  }

  public completeTutorialStep(stepKey: keyof TutorialMilestones): void {
    this.milestones[stepKey] = true;
  }

  /**
   * 30-Minute Grand Campaign 3-Phase Growth Curve:
   * - Phase I · Slow Opening (0:00–4:00, leader < 16%): 0.22x -> 0.30x for deliberate scouting & early formations.
   * - Phase II · Steady Campaign (4:00–22:00, leader < 52%): Holds smoothly flat & measured at 0.30x -> 0.37x
   *   so wars unfold across 20+ minutes of tactical regiment maneuvers, supply lines, and sieges.
   * - Phase III · Endgame Surge (22:00+ or leader >= 52%): Ramps cleanly 0.38x -> 0.96x so superpowers can finish decisively.
   */
  public getGrowthEraInfo(isDemo = false): {
    id: GrowthEra;
    phaseNumber: 1 | 2 | 3;
    label: string;
    multiplier: number;
    description: string;
    nextPhaseHint: string;
  } {
    if (isDemo) {
      return {
        id: 'STEADY',
        phaseNumber: 2,
        label: 'Showcase',
        multiplier: 0.95,
        description: 'Live map demonstration.',
        nextPhaseHint: 'Live Atlas Preview',
      };
    }

    if (this.godMode.forcedEra !== 'AUTO') {
      if (this.godMode.forcedEra === 'OPENING') {
        return {
          id: 'OPENING',
          phaseNumber: 1,
          label: 'Slow Opening (Locked)',
          multiplier: 0.26,
          description: 'Era locked to Phase I via the Sovereign Vault.',
          nextPhaseHint: 'Vault Override Active',
        };
      }
      if (this.godMode.forcedEra === 'STEADY') {
        return {
          id: 'STEADY',
          phaseNumber: 2,
          label: 'Grand Campaign (Locked)',
          multiplier: 0.34,
          description: 'Era locked to Phase II via the Sovereign Vault.',
          nextPhaseHint: 'Vault Override Active',
        };
      }
      return {
        id: 'ENDGAME',
        phaseNumber: 3,
        label: 'Endgame Surge (Locked)',
        multiplier: 0.85,
        description: 'Era locked to Phase III via the Sovereign Vault.',
        nextPhaseHint: 'Vault Override Active',
      };
    }

    const totalLand = Math.max(1, this.map.totalLandTiles);
    let topLandPct = 0;
    for (const r of this.realms) {
      if (r.alive) {
        const pct = (r.tileCount / totalLand) * 100;
        if (pct > topLandPct) topLandPct = pct;
      }
    }

    // Phase III: Endgame Surge (22:00+ in current stage or dominant empire >= 52% land)
    if (this.stageElapsedSec >= 1320 || topLandPct >= 52) {
      const timeProgress = Math.max(0, (this.stageElapsedSec - 1320) / 600);
      const landProgress = Math.max(0, (topLandPct - 52) / 23);
      const surge = Math.min(1, Math.max(timeProgress, landProgress));
      const mult = 0.38 + surge * 0.58; // 0.38x -> 0.96x
      return {
        id: 'ENDGAME',
        phaseNumber: 3,
        label: 'Endgame Surge',
        multiplier: mult,
        description:
          'Late-campaign mobilization — growth ramps up so major powers can break fortified stalemates and close out the war.',
        nextPhaseHint: `Victory at ${VICTORY_LAND_PCT}% land control`,
      };
    }

    // Phase I: Slow Opening Consolidation (0:00–4:00, leader < 16% land)
    if (this.stageElapsedSec < 240 && topLandPct < 16) {
      const t = Math.max(0, Math.min(1, this.stageElapsedSec / 240));
      const mult = 0.22 + t * 0.08; // 0.22x -> 0.30x
      return {
        id: 'OPENING',
        phaseNumber: 1,
        label: 'Slow Opening',
        multiplier: mult,
        description:
          'Phase I (0:00–4:00) — deliberate growth lets you scout choke points, muster your first Regiments, and secure supply lines.',
        nextPhaseHint: 'Phase II at 4:00 or 16% land',
      };
    }

    // Phase II: Steady Campaign Plateau (4:00–22:00, leader < 52% land)
    const midT = Math.max(0, Math.min(1, (this.stageElapsedSec - 240) / 1080));
    const mult = 0.3 + midT * 0.07; // holds steadily average: 0.30x -> 0.37x
    return {
      id: 'STEADY',
      phaseNumber: 2,
      label: 'Steady War',
      multiplier: mult,
      description:
        'Phase II (4:00–22:00) — measured long-war plateau with zero sudden spikes; Field Regiments, Supply Lines, Sieges, and Corridors win fronts.',
      nextPhaseHint: 'Endgame at 22:00 or 52% land',
    };
  }

  private pickSpawnSpots(count: number, minDist: number): number[] {
    const spots: number[] = [];
    const landCells: number[] = [];
    for (let y = 5; y < this.gridH - 5; y++) {
      for (let x = 5; x < this.gridW - 5; x++) {
        const idx = y * this.gridW + x;
        if (this.map.terrain[idx] !== TerrainType.Ocean && this.owner[idx] === 0) {
          landCells.push(idx);
        }
      }
    }
    if (landCells.length === 0) return spots;

    let attempts = 0;
    while (spots.length < count && attempts < 8500) {
      attempts++;
      const candidate = landCells[Math.floor(this.rng.next() * landCells.length)];
      const cx = candidate % this.gridW;
      const cy = (candidate / this.gridW) | 0;

      let nearbyLand = 0;
      let touchesOwned = false;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && nx < this.gridW && ny >= 0 && ny < this.gridH) {
            const cIdx = ny * this.gridW + nx;
            if (this.owner[cIdx] !== 0) {
              touchesOwned = true;
              break;
            }
            if (this.map.terrain[cIdx] !== TerrainType.Ocean) nearbyLand++;
          }
        }
        if (touchesOwned) break;
      }
      if (touchesOwned) continue;
      const minLand = attempts > 4500 ? 8 : 16;
      if (nearbyLand < minLand) continue;

      let tooClose = false;
      const spacing = attempts > 3600 ? minDist * 0.65 : minDist;
      for (const s of spots) {
        const sx = s % this.gridW;
        const sy = (s / this.gridW) | 0;
        if (Math.hypot(cx - sx, cy - sy) < spacing) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) spots.push(candidate);
    }
    return spots;
  }

  private spawnAiRealms(majorCount: number, minorCount: number, reservePlayerSpace: boolean): void {
    const personalities: AIPersonality[] = ['Expansionist', 'Fortifier', 'Corsair', 'Diplomat'];
    const namePool = REGIONAL_KINGDOM_NAMES[this.mapId];
    const resScale = this.gridW / 200;
    const totalNeeded = majorCount + minorCount + (reservePlayerSpace ? 2 : 0);
    const spots = this.pickSpawnSpots(totalNeeded, Math.round(18 * resScale));

    const usableSpots =
      reservePlayerSpace && spots.length > majorCount + minorCount ? spots.slice(2) : spots;

    const totalSpawn = Math.min(usableSpots.length, majorCount + minorCount);
    for (let i = 0; i < totalSpawn; i++) {
      const isMinor = i >= majorCount;
      const id = i + 2;
      const spotIdx = usableSpots[i];
      const sx = spotIdx % this.gridW;
      const sy = (spotIdx / this.gridW) | 0;
      const color = AI_COLORS[i % AI_COLORS.length];

      const startTroops = this.isTutorialMode
        ? 340
        : isMinor
          ? 310
          : Math.round(420 * (0.85 + this.diffConfig.aiGrowthMult * 0.2));

      const personality: AIPersonality = this.isTutorialMode
        ? 'Diplomat'
        : personalities[i % personalities.length];
      const realm: Realm = {
        id,
        name: namePool[i % namePool.length],
        isPlayer: false,
        isMinor,
        personality,
        color,
        troops: startTroops,
        maxTroops: isMinor ? 1200 : 1850,
        gold: isMinor ? 75 : 120,
        caravanIncomePerMin: 0,
        seaTradeIncomePerMin: 0,
        taxPolicy: 'BALANCED',
        warBondDebtSec: 0,
        warBondStacks: 0,
        nodeGoldPerSec: 0,
        tileCount: 0,
        capitalIdx: spotIdx,
        centroidX: sx,
        centroidY: sy,
        alive: true,
        aiThinkTimer: 1.6 + this.rng.next() * 1.8,
        expandCooldown: 0,
        caravansRaided: 0,
        fortsBuilt: 0,
        fleetsLaunched: 0,
        peakLandPct: 0,
        stability: 74,
        science: 0,
        culture: 0,
        influence: 25,
        activeTechId: TECH_TREE[i % 2].id,
        techProgress: 0,
        completedTechs: [],
        activeCivicId: CIVIC_TREE[i % 2].id,
        civicProgress: 0,
        completedCivics: [],
        activePolicies: ['feudal_levies'],
        relationToPlayer:
          personality === 'Diplomat'
            ? 15
            : personality === 'Expansionist'
              ? -12
              : 0,
        tradeCharterSec: 0,
        claimFromPlayerSec: 0,
        culturalExchangeSec: 0,
      };
      this.realms.push(realm);
      this.realmById.set(realm.id, realm);
      this.claimInitialPatch(realm, sx, sy, (isMinor ? 1.8 : 2.3) * resScale);
      this.addStructure('CAPITAL', realm.id, sx, sy);
      this.initRelationsForRealm(realm);
    }
    this.territoryDirty = true;
  }

  private claimInitialPatch(realm: Realm, cx: number, cy: number, radius: number): void {
    const rCeil = Math.ceil(radius);
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        if (dx * dx + dy * dy > radius * radius) continue;
        const idx = ny * this.gridW + nx;
        if (this.map.terrain[idx] !== TerrainType.Ocean && this.owner[idx] === 0) {
          this.owner[idx] = realm.id;
          realm.tileCount++;
        }
      }
    }
    this.recomputeRealmCap(realm);
  }

  private addStructure(
    type: Structure['type'],
    ownerId: number,
    x: number,
    y: number,
    stationedTroops = 0
  ): Structure {
    const idx = y * this.gridW + x;
    const isOutpost = type === 'OUTPOST';
    const ownerRealm = this.getRealm(ownerId);
    const outpostDur =
      isOutpost && ownerRealm && this.hasTech(ownerRealm, 'siege_engineering')
        ? Math.round(OUTPOST_DURATION_SEC * 1.45)
        : OUTPOST_DURATION_SEC;
    const structure: Structure = {
      id: this.nextId++,
      type,
      ownerId,
      x,
      y,
      idx,
      hp: type === 'FORT' ? 160 : 100,
      maxHp: type === 'FORT' ? 160 : 100,
      caravanTimer: 3.2 + this.rng.next() * 3.5,
      townUpgrade: 'NONE',
      rallyX: null,
      rallyY: null,
      fleetCooldown: 0,
      seaTradeTimer: 4.5 + this.rng.next() * 4.0,
      stationedTroops,
      maxStationed: type === 'GARRISON' ? 1800 : 0,
      remainingSec: isOutpost ? outpostDur : null,
      maxDurationSec: isOutpost ? outpostDur : null,
    };
    this.structures.push(structure);
    if (type === 'FORT' || type === 'OUTPOST') {
      this.recomputeFortAura();
    }
    return structure;
  }

  public evaluateFoundingSpot(x: number, y: number): FoundingPreview {
    if (x < 0 || x >= this.gridW || y < 0 || y >= this.gridH) {
      return {
        valid: false,
        x,
        y,
        terrainLabel: 'Out of Bounds',
        hasCoastNearby: false,
        hasHighlandsNearby: false,
        hasForestNearby: false,
        openSpaceRating: 'Tight Chokepoint',
      };
    }
    const idx = y * this.gridW + x;
    const terrain = this.map.terrain[idx] as TerrainType;
    if (terrain === TerrainType.Ocean || this.owner[idx] !== 0) {
      return {
        valid: false,
        x,
        y,
        terrainLabel: terrain === TerrainType.Ocean ? 'Open Sea' : 'Claimed Territory',
        hasCoastNearby: false,
        hasHighlandsNearby: false,
        hasForestNearby: false,
        openSpaceRating: 'Tight Chokepoint',
      };
    }

    let hasCoast = false;
    let hasHighlands = false;
    let hasForest = false;
    let openLand = 0;

    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        if (dx * dx + dy * dy > 36) continue;
        const nIdx = ny * this.gridW + nx;
        const nt = this.map.terrain[nIdx] as TerrainType;
        if (nt !== TerrainType.Ocean && this.owner[nIdx] === 0) openLand++;
        if (this.map.isCoast[nIdx]) hasCoast = true;
        if (nt === TerrainType.Highlands) hasHighlands = true;
        if (nt === TerrainType.Forest) hasForest = true;
      }
    }

    const openSpaceRating =
      openLand >= 68 ? 'Wide Plains' : openLand >= 38 ? 'Balanced Basin' : 'Tight Chokepoint';

    return {
      valid: true,
      x,
      y,
      terrainLabel: TERRAIN_INFO[terrain].label,
      hasCoastNearby: hasCoast,
      hasHighlandsNearby: hasHighlands,
      hasForestNearby: hasForest,
      openSpaceRating,
    };
  }

  public resolveFoundingCell(
    x: number,
    y: number
  ): { x: number; y: number; snapped: boolean; preview: FoundingPreview } {
    const direct = this.evaluateFoundingSpot(x, y);
    if (direct.valid) {
      return { x, y, snapped: false, preview: direct };
    }
    let bestX = x;
    let bestY = y;
    let bestDist = 2.6;
    let bestPreview: FoundingPreview | null = null;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const d = Math.hypot(dx, dy);
        if (d > bestDist) continue;
        const nx = x + dx;
        const ny = y + dy;
        const candidate = this.evaluateFoundingSpot(nx, ny);
        if (candidate.valid) {
          bestDist = d;
          bestX = nx;
          bestY = ny;
          bestPreview = candidate;
        }
      }
    }
    if (bestPreview) {
      return { x: bestX, y: bestY, snapped: true, preview: bestPreview };
    }
    return { x, y, snapped: false, preview: direct };
  }

  public foundPlayerRealm(x: number, y: number): boolean {
    if (this.phase !== 'FOUNDING') return false;
    const resolved = this.resolveFoundingCell(x, y);
    if (!resolved.preview.valid) return false;
    x = resolved.x;
    y = resolved.y;

    const idx = y * this.gridW + x;
    const player: Realm = {
      id: 1,
      name: 'Your Crown',
      isPlayer: true,
      isMinor: false,
      personality: 'Expansionist',
      color: PLAYER_COLOR,
      troops: this.isTutorialMode ? 900 : this.diffConfig.playerStartTroops,
      maxTroops: 2200,
      gold: this.isTutorialMode ? 560 : this.diffConfig.playerStartGold,
      caravanIncomePerMin: 0,
      seaTradeIncomePerMin: 0,
      taxPolicy: 'BALANCED',
      warBondDebtSec: 0,
      warBondStacks: 0,
      nodeGoldPerSec: 0,
      tileCount: 0,
      capitalIdx: idx,
      centroidX: x,
      centroidY: y,
      alive: true,
      aiThinkTimer: 0,
      expandCooldown: 0,
      caravansRaided: 0,
      fortsBuilt: 0,
      fleetsLaunched: 0,
      peakLandPct: 0,
      stability: 78,
      science: 0,
      culture: 0,
      influence: 40,
      activeTechId: 'masonry_bastions',
      techProgress: 0,
      completedTechs: [],
      activeCivicId: 'feudal_charters',
      civicProgress: 0,
      completedCivics: [],
      activePolicies: ['feudal_levies', 'march_wardens'],
      relationToPlayer: 100,
      tradeCharterSec: 0,
      claimFromPlayerSec: 0,
      culturalExchangeSec: 0,
    };
    this.realms.unshift(player);
    this.realmById.set(player.id, player);
    this.claimInitialPatch(player, x, y, 2.6 * (this.gridW / 200));
    this.addStructure('CAPITAL', player.id, x, y);
    this.initRelationsForRealm(player);
    this.phase = 'PLAYING';
    this.milestones.founded = true;
    this.territoryDirty = true;
    this.recomputeCentroids();
    this.spawnParticles(x, y, '#60A5FA', 18);
    this.addCallout(x, y - 2, 'CAPITAL FOUNDED', '#60A5FA');
    this.setAlert(
      this.isTutorialMode
        ? 'Capital founded! Click or drag into adjacent neutral land to expand.'
        : 'Phase I (Slow Opening) — expand deliberately, plot Corridors, and click Treasury or Towns for Economy.',
      'azure'
    );
    audioEngine.playFoundCapital();
    return true;
  }

  private recomputeRealmCap(realm: Realm): void {
    let towns = 0;
    let granaryBonus = 0;
    for (const s of this.structures) {
      if (s.ownerId === realm.id && (s.type === 'TOWN' || s.type === 'CAPITAL')) {
        towns++;
        if (s.townUpgrade === 'GRANARY') {
          granaryBonus += TOWN_UPGRADES.GRANARY.troopCapBonus;
        }
      }
    }
    let nodeCapBonus = 0;
    for (const node of this.map.resourceNodes) {
      if (this.owner[node.y * this.gridW + node.x] === realm.id) {
        nodeCapBonus += node.troopCapBonus;
      }
    }
    realm.maxTroops = Math.round(
      1100 + realm.tileCount * 15.0 + towns * 650 + granaryBonus + nodeCapBonus
    );
  }

  public computeGrowthRate(
    realm: Realm,
    isDemo = false,
    preEra?: { id: GrowthEra; multiplier: number },
    preSeason?: { growthMult: number },
    preGranaries?: number
  ): { ratePerSec: number; inSweetSpot: boolean } {
    if (!realm.alive || realm.tileCount <= 0) return { ratePerSec: 0, inSweetSpot: false };
    const ratio = Math.max(0, Math.min(1, realm.troops / Math.max(1, realm.maxTroops)));
    const distFromHalf = Math.abs(ratio - 0.5);
    const curve = Math.max(0.38, 1.32 - distFromHalf * distFromHalf * 3.4);
    const inSweetSpot = ratio >= 0.35 && ratio <= 0.65;

    const era = preEra ?? this.getGrowthEraInfo(isDemo);
    const baseIncome =
      (7.2 + Math.sqrt(realm.tileCount) * 3.1 + realm.maxTroops * 0.0042) * curve * era.multiplier;

    const taxGrowthMult = TAX_POLICIES[realm.taxPolicy]?.growthMult ?? 1.0;
    let granaries = preGranaries ?? 0;
    if (preGranaries === undefined) {
      for (const s of this.structures) {
        if (
          s.ownerId === realm.id &&
          (s.type === 'TOWN' || s.type === 'CAPITAL') &&
          s.townUpgrade === 'GRANARY'
        ) {
          granaries++;
        }
      }
    }
    const granaryMult = 1 + Math.min(0.35, granaries * 0.1);
    const season = preSeason ?? this.getCalendarInfo().config;
    const stabilityGrowthMult = this.getStabilityYieldMult(realm.stability);
    const policyGrowthMult = this.hasPolicy(realm, 'feudal_levies') ? 1.18 : 1.0;

    let mult: number;
    if (realm.isPlayer) {
      mult =
        (this.isTutorialMode ? 1.35 : this.diffConfig.playerGrowthBonus) *
        taxGrowthMult *
        granaryMult *
        season.growthMult *
        stabilityGrowthMult *
        policyGrowthMult *
        this.godMode.growthMultiplier;
    } else if (this.isTutorialMode) {
      mult = 0.4;
    } else {
      mult =
        this.diffConfig.aiGrowthMult *
        (realm.isMinor ? 0.68 : 1.0) *
        granaryMult *
        season.growthMult *
        stabilityGrowthMult *
        policyGrowthMult;
    }

    const capTaper = ratio >= 0.995 ? 0 : 1;
    return {
      ratePerSec: baseIncome * mult * capTaper,
      inSweetSpot,
    };
  }

  // --- FIELD REGIMENTS (VANGUARD / CAVALRY / SIEGE), STANCES, MORALE & SUPPLY ---

  public getMaxRegimentsForRealm(realm: Realm): number {
    if (realm.isPlayer && this.godMode.instantCooldowns) return 24;
    return MAX_REGIMENTS_PER_REALM + (this.hasTech(realm, 'standing_armies') ? 2 : 0);
  }

  public canMusterRegiment(
    ownerId: number,
    unitClass: RegimentClass,
    x: number,
    y: number
  ): { ok: boolean; reason?: string } {
    const realm = this.getRealm(ownerId);
    if (!realm || !realm.alive) return { ok: false, reason: 'Realm defeated' };
    if (x < 0 || x >= this.gridW || y < 0 || y >= this.gridH) {
      return { ok: false, reason: 'Out of bounds' };
    }
    const idx = y * this.gridW + x;
    if (this.map.terrain[idx] === TerrainType.Ocean) {
      return { ok: false, reason: 'Cannot muster on Open Sea' };
    }
    if (this.owner[idx] !== ownerId) {
      return { ok: false, reason: 'Must muster inside your own territory' };
    }
    const existingCount = this.regiments.filter((r) => r.ownerId === ownerId).length;
    const maxAllowedRegs = this.getMaxRegimentsForRealm(realm);
    if (existingCount >= maxAllowedRegs) {
      return { ok: false, reason: `Max ${maxAllowedRegs} active Regiments reached` };
    }
    const spec = REGIMENT_SPECS[unitClass];
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (!freeGold && realm.gold < spec.goldCost) {
      return { ok: false, reason: `Needs ${spec.goldCost}g` };
    }
    if (!freeTroops && realm.troops < 145) {
      return { ok: false, reason: 'Needs at least 145 reserve troops' };
    }
    return { ok: true };
  }

  public resolveMusterCell(
    ownerId: number,
    unitClass: RegimentClass,
    x: number,
    y: number
  ): { x: number; y: number; snapped: boolean; ok: boolean; reason?: string } {
    const direct = this.canMusterRegiment(ownerId, unitClass, x, y);
    if (direct.ok) {
      return { x, y, snapped: false, ok: true };
    }

    // Only attempt spatial snapping when the realm itself can afford & muster a regiment
    const realm = this.getRealm(ownerId);
    if (!realm || !realm.alive) return { x, y, snapped: false, ...direct };
    const existingCount = this.regiments.filter((r) => r.ownerId === ownerId).length;
    const maxAllowedRegs = this.getMaxRegimentsForRealm(realm);
    const spec = REGIMENT_SPECS[unitClass];
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (
      existingCount >= maxAllowedRegs ||
      (!freeGold && realm.gold < spec.goldCost) ||
      (!freeTroops && realm.troops < 145)
    ) {
      return { x, y, snapped: false, ...direct };
    }

    let bestX = x;
    let bestY = y;
    let bestDist = 3.0;
    let found = false;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (dx === 0 && dy === 0) continue;
        const d = Math.hypot(dx, dy);
        if (d >= bestDist) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (this.canMusterRegiment(ownerId, unitClass, nx, ny).ok) {
          bestDist = d;
          bestX = nx;
          bestY = ny;
          found = true;
        }
      }
    }
    if (found) {
      return { x: bestX, y: bestY, snapped: true, ok: true };
    }
    return { x, y, snapped: false, ...direct };
  }

  public musterRegiment(
    ownerId: number,
    unitClass: RegimentClass,
    x: number,
    y: number,
    allocationPct: number
  ): Regiment | null {
    const resolved = this.resolveMusterCell(ownerId, unitClass, x, y);
    const realm = this.getRealm(ownerId);
    if (!resolved.ok || !realm) {
      if (realm?.isPlayer && resolved.reason) {
        this.setAlert(resolved.reason, 'crimson');
      }
      return null;
    }
    x = resolved.x;
    y = resolved.y;

    const spec = REGIMENT_SPECS[unitClass];
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    const commit = freeTroops
      ? Math.max(900, Math.min(2400, Math.floor(realm.maxTroops * 0.4)))
      : Math.min(
          2400,
          Math.max(120, Math.floor(realm.troops * Math.max(0.15, Math.min(0.65, allocationPct))))
        );
    if (!freeTroops && realm.troops - commit < 25) {
      if (realm.isPlayer) this.setAlert('Keep at least 25 troops in home reserve.', 'crimson');
      return null;
    }

    if (!freeGold) realm.gold -= spec.goldCost;
    if (!freeTroops) realm.troops -= commit;

    const ordinal = this.regimentSeq++;
    const mod100 = ordinal % 100;
    const mod10 = ordinal % 10;
    const suffix =
      mod100 >= 11 && mod100 <= 13
        ? 'th'
        : mod10 === 1
          ? 'st'
          : mod10 === 2
            ? 'nd'
            : mod10 === 3
              ? 'rd'
              : 'th';
    const shortName =
      unitClass === 'VANGUARD' ? 'Vanguard' : unitClass === 'CAVALRY' ? 'Cavalry' : 'Siege Corps';

    const reg: Regiment = {
      id: this.nextId++,
      ownerId,
      name: `${ordinal}${suffix} ${shortName}`,
      unitClass,
      stance: 'ASSAULT',
      x,
      y,
      targetX: null,
      targetY: null,
      troops: commit,
      maxTroops: Math.max(1800, Math.round(commit * 1.65)),
      morale: 100,
      entrenchProgress: 0,
      supply: 'SUPPLIED',
      supplySourceX: x,
      supplySourceY: y,
      inCombat: false,
      routedTimer: 0,
      captureAccum: 0,
    };

    this.regiments.push(reg);
    if (realm.isPlayer) {
      this.setSelectedRegiments([reg.id]);
      this.milestones.musteredRegiment = true;
      this.spawnParticles(x, y, '#60A5FA', 14);
      this.addCallout(x, y - 2, `${spec.shortTag} MUSTERED (${commit})`, '#93C5FD');
      this.setAlert(
        `${reg.name} mustered! Click to march, or Shift+Click / Shift+Drag to multi-select units.`,
        'azure'
      );
      audioEngine.playBuildStructure('FORT');
    }
    return reg;
  }

  public clearAllSelections(): void {
    this.selectedRegimentIds = [];
    this.selectedRegimentId = null;
    this.selectedGarrisonIds = [];
    this.selectedGarrisonId = null;
    this.selectedPortId = null;
    this.selectedTownId = null;
  }

  public setSelectedRegiments(ids: number[], additive = false): void {
    const valid = ids.filter((id) => this.regiments.some((r) => r.id === id && r.ownerId === 1));
    if (additive) {
      const merged = new Set([...this.selectedRegimentIds, ...valid]);
      this.selectedRegimentIds = Array.from(merged);
    } else {
      this.selectedRegimentIds = Array.from(new Set(valid));
    }
    this.selectedRegimentId = this.selectedRegimentIds[0] ?? null;
    if (this.selectedRegimentIds.length > 0) {
      this.selectedPortId = null;
      this.selectedTownId = null;
      this.selectedGarrisonIds = [];
      this.selectedGarrisonId = null;
    }
  }

  public toggleRegimentSelection(id: number): void {
    if (!this.regiments.some((r) => r.id === id && r.ownerId === 1)) return;
    if (this.selectedRegimentIds.includes(id)) {
      this.selectedRegimentIds = this.selectedRegimentIds.filter((x) => x !== id);
    } else {
      this.selectedRegimentIds = [...this.selectedRegimentIds, id];
    }
    this.selectedRegimentId = this.selectedRegimentIds[0] ?? null;
    if (this.selectedRegimentIds.length > 0) {
      this.selectedPortId = null;
      this.selectedTownId = null;
      this.selectedGarrisonIds = [];
      this.selectedGarrisonId = null;
    }
  }

  public selectAllPlayerRegiments(unitClass?: RegimentClass): number {
    const ids = this.regiments
      .filter((r) => r.ownerId === 1 && (!unitClass || r.unitClass === unitClass))
      .map((r) => r.id);
    this.setSelectedRegiments(ids, false);
    if (ids.length > 0) {
      audioEngine.playUiClick();
    }
    return ids.length;
  }

  public setSelectedGarrisons(ids: number[], additive = false): void {
    const valid = ids.filter((id) =>
      this.structures.some((s) => s.id === id && s.ownerId === 1 && s.type === 'GARRISON')
    );
    if (additive) {
      const merged = new Set([...this.selectedGarrisonIds, ...valid]);
      this.selectedGarrisonIds = Array.from(merged);
    } else {
      this.selectedGarrisonIds = Array.from(new Set(valid));
    }
    this.selectedGarrisonId = this.selectedGarrisonIds[0] ?? null;
    if (this.selectedGarrisonIds.length > 0) {
      this.selectedPortId = null;
      this.selectedTownId = null;
      this.selectedRegimentIds = [];
      this.selectedRegimentId = null;
    }
  }

  public toggleGarrisonSelection(id: number): void {
    if (!this.structures.some((s) => s.id === id && s.ownerId === 1 && s.type === 'GARRISON')) return;
    if (this.selectedGarrisonIds.includes(id)) {
      this.selectedGarrisonIds = this.selectedGarrisonIds.filter((x) => x !== id);
    } else {
      this.selectedGarrisonIds = [...this.selectedGarrisonIds, id];
    }
    this.selectedGarrisonId = this.selectedGarrisonIds[0] ?? null;
    if (this.selectedGarrisonIds.length > 0) {
      this.selectedPortId = null;
      this.selectedTownId = null;
      this.selectedRegimentIds = [];
      this.selectedRegimentId = null;
    }
  }

  public selectTown(id: number | null): void {
    if (id === null) {
      this.selectedTownId = null;
      return;
    }
    const ok = this.structures.some(
      (s) => s.id === id && s.ownerId === 1 && (s.type === 'TOWN' || s.type === 'CAPITAL')
    );
    if (!ok) return;
    this.clearAllSelections();
    this.selectedTownId = id;
  }

  public computeGroupFormationTargets(
    regIds: number[],
    targetX: number,
    targetY: number
  ): Array<{ id: number; x: number; y: number }> {
    const regs = regIds
      .map((id) => this.regiments.find((r) => r.id === id && r.ownerId === 1))
      .filter((r): r is Regiment => r !== undefined);
    if (regs.length === 0) return [];
    const base = this.resolveRegimentMoveTarget(targetX, targetY);
    if (!base) return [];
    if (regs.length === 1) {
      return [{ id: regs[0].id, x: base.x, y: base.y }];
    }

    // Compute average approach vector so regiments deploy in a crisp perpendicular battle line
    const avgX = regs.reduce((s, r) => s + r.x, 0) / regs.length;
    const avgY = regs.reduce((s, r) => s + r.y, 0) / regs.length;
    const dx = base.x - avgX;
    const dy = base.y - avgY;
    const len = Math.hypot(dx, dy);
    const perpX = len > 0.5 ? -dy / len : 1;
    const perpY = len > 0.5 ? dx / len : 0;
    const backX = len > 0.5 ? -dx / len : 0;
    const backY = len > 0.5 ? -dy / len : 1;

    const spacing = 3.6;
    const perRow = Math.min(4, regs.length);
    const results: Array<{ id: number; x: number; y: number }> = [];

    for (let i = 0; i < regs.length; i++) {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const rowCount = Math.min(perRow, regs.length - row * perRow);
      const offsetLateral = (col - (rowCount - 1) * 0.5) * spacing;
      const offsetBack = row * spacing;
      const rawX = base.x + perpX * offsetLateral + backX * offsetBack;
      const rawY = base.y + perpY * offsetLateral + backY * offsetBack;
      const snapped = this.resolveRegimentMoveTarget(rawX, rawY) ?? base;
      results.push({ id: regs[i].id, x: snapped.x, y: snapped.y });
    }
    return results;
  }

  public orderSelectedRegimentsMove(targetX: number, targetY: number): boolean {
    if (this.selectedRegimentIds.length === 0) return false;
    const targets = this.computeGroupFormationTargets(this.selectedRegimentIds, targetX, targetY);
    if (targets.length === 0) {
      this.setAlert(
        'Land Regiments cannot march onto Open Sea — use Coastal Ports for sea crossings.',
        'gold'
      );
      return false;
    }

    let moved = 0;
    for (const t of targets) {
      const reg = this.regiments.find((r) => r.id === t.id);
      if (!reg || reg.routedTimer > 0) continue;
      reg.targetX = t.x;
      reg.targetY = t.y;
      if (reg.stance === 'ENTRENCH') reg.stance = 'ASSAULT';
      reg.entrenchProgress = 0;
      moved++;
    }

    if (moved > 0) {
      const center = this.resolveRegimentMoveTarget(targetX, targetY);
      if (center) {
        this.addCallout(
          center.x,
          center.y - 1.6,
          moved > 1 ? `GROUP MARCH (${moved})` : 'MARCH ORDER',
          '#E5A93C'
        );
      }
      audioEngine.playOrderAttack();
      return true;
    }
    return false;
  }

  public setSelectedRegimentsStance(stance: RegimentStance): boolean {
    if (this.selectedRegimentIds.length === 0) return false;
    let count = 0;
    for (const id of this.selectedRegimentIds) {
      const reg = this.regiments.find((r) => r.id === id && r.ownerId === 1);
      if (!reg) continue;
      reg.stance = stance;
      if (stance === 'ENTRENCH') {
        reg.targetX = null;
        reg.targetY = null;
      } else {
        reg.entrenchProgress = 0;
      }
      count++;
    }
    if (count > 0) {
      const first = this.regiments.find((r) => r.id === this.selectedRegimentIds[0]);
      if (first) {
        this.addCallout(
          first.x,
          first.y - 2,
          stance === 'ENTRENCH'
            ? count > 1
              ? `${count} UNITS DIGGING IN`
              : 'DIGGING IN (+45% DEF)'
            : stance === 'RAID'
              ? count > 1
                ? `${count} UNITS RAIDING`
                : 'SKIRMISH / RAID'
              : count > 1
                ? `${count} UNITS ASSAULT`
                : 'ASSAULT STANCE',
          stance === 'ENTRENCH' ? '#34D399' : '#E5A93C'
        );
      }
      audioEngine.playUiClick();
      return true;
    }
    return false;
  }

  public reinforceSelectedRegiments(allocationPct: number): boolean {
    const ids = [...this.selectedRegimentIds];
    if (ids.length === 0) return false;
    const player = this.getPlayer();
    const totalBudget =
      player && !(this.godMode.infiniteTroops)
        ? Math.floor(player.troops * Math.max(0.08, Math.min(0.85, allocationPct)))
        : undefined;
    const perUnitBudget =
      totalBudget !== undefined ? Math.floor(totalBudget / ids.length) : undefined;
    let reinforced = 0;
    for (const id of ids) {
      if (this.reinforceRegiment(id, allocationPct, perUnitBudget)) reinforced++;
    }
    if (reinforced > 1) {
      this.setAlert(`Reinforced ${reinforced} Field Regiments from reserve.`, 'azure');
    }
    return reinforced > 0;
  }

  public disbandSelectedRegiments(): boolean {
    const ids = [...this.selectedRegimentIds];
    if (ids.length === 0) return false;
    let count = 0;
    for (const id of ids) {
      if (this.disbandRegiment(id)) count++;
    }
    if (count > 1) {
      this.setAlert(`Disbanded ${count} Field Regiments back into home reserve.`, 'azure');
    }
    return count > 0;
  }

  public reinforceSelectedGarrisons(allocationPct: number): boolean {
    const ids = [...this.selectedGarrisonIds];
    if (ids.length === 0) return false;
    const player = this.getPlayer();
    const totalBudget =
      player && !(this.godMode.infiniteTroops)
        ? Math.floor(player.troops * Math.max(0.08, Math.min(0.85, allocationPct)))
        : undefined;
    const perUnitBudget =
      totalBudget !== undefined ? Math.floor(totalBudget / ids.length) : undefined;
    let count = 0;
    for (const id of ids) {
      if (this.reinforceGarrison(id, allocationPct, perUnitBudget)) count++;
    }
    if (count > 1) {
      this.setAlert(`Reinforced ${count} Forward Garrisons.`, 'emerald');
    }
    return count > 0;
  }

  public sortieSelectedGarrisons(): boolean {
    const ids = [...this.selectedGarrisonIds];
    if (ids.length === 0) return false;
    let count = 0;
    for (const id of ids) {
      if (this.launchGarrisonSortie(id)) count++;
    }
    if (count > 1) {
      this.setAlert(`Coordinated sortie launched from ${count} Garrisons!`, 'gold');
    }
    return count > 0;
  }

  public recallSelectedGarrisons(): boolean {
    const ids = [...this.selectedGarrisonIds];
    if (ids.length === 0) return false;
    let count = 0;
    for (const id of ids) {
      if (this.recallGarrison(id)) count++;
    }
    if (count > 1) {
      this.setAlert(`Recalled ${count} Forward Garrisons to reserve.`, 'azure');
    }
    return count > 0;
  }

  public findPlayerRegimentNear(x: number, y: number, radius = 3.8): Regiment | null {
    const player = this.getPlayer();
    if (!player) return null;
    let best: Regiment | null = null;
    let bestD = radius;
    for (const r of this.regiments) {
      if (r.ownerId !== player.id) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d <= bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  public cyclePlayerRegiment(): Regiment | null {
    const mine = this.regiments.filter((r) => r.ownerId === 1);
    if (mine.length === 0) {
      this.setSelectedRegiments([]);
      return null;
    }
    const idx = mine.findIndex((r) => r.id === this.selectedRegimentId);
    const next = mine[(idx + 1) % mine.length];
    this.setSelectedRegiments([next.id]);
    audioEngine.playUiClick();
    return next;
  }

  public resolveRegimentMoveTarget(
    targetX: number,
    targetY: number
  ): { x: number; y: number; snapped: boolean } | null {
    const gx = Math.max(0, Math.min(this.gridW - 1, Math.round(targetX)));
    const gy = Math.max(0, Math.min(this.gridH - 1, Math.round(targetY)));
    if (this.map.terrain[gy * this.gridW + gx] !== TerrainType.Ocean) {
      return { x: gx, y: gy, snapped: false };
    }
    // Snap near smoothed coastlines to nearest walkable land tile within 2.5 cells
    let bestX = -1;
    let bestY = -1;
    let bestD = 2.6;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= bestD) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        if (this.map.terrain[ny * this.gridW + nx] !== TerrainType.Ocean) {
          bestD = d;
          bestX = nx;
          bestY = ny;
        }
      }
    }
    if (bestX >= 0) {
      return { x: bestX, y: bestY, snapped: true };
    }
    return null;
  }

  public orderRegimentMove(regimentId: number, targetX: number, targetY: number): boolean {
    const reg = this.regiments.find((r) => r.id === regimentId);
    if (!reg) return false;
    const resolved = this.resolveRegimentMoveTarget(targetX, targetY);
    if (!resolved) {
      if (reg.ownerId === 1) {
        this.setAlert('Land Regiments cannot march onto Open Sea — use Coastal Ports for sea crossings.', 'gold');
      }
      return false;
    }
    const { x: gx, y: gy } = resolved;
    if (reg.routedTimer > 0) {
      if (reg.ownerId === 1) {
        this.setAlert(`${reg.name} is currently ROUTED and rallying back to friendly ground.`, 'crimson');
      }
      return false;
    }
    reg.targetX = gx;
    reg.targetY = gy;
    if (reg.stance === 'ENTRENCH') {
      reg.stance = 'ASSAULT';
    }
    reg.entrenchProgress = 0;
    if (reg.ownerId === 1) {
      this.addCallout(gx, gy - 1.5, 'MARCH ORDER', '#E5A93C');
      audioEngine.playOrderAttack();
    }
    return true;
  }

  public setRegimentStance(regimentId: number, stance: RegimentStance): boolean {
    const reg = this.regiments.find((r) => r.id === regimentId);
    if (!reg) return false;
    reg.stance = stance;
    if (stance === 'ENTRENCH') {
      reg.targetX = null;
      reg.targetY = null;
      if (reg.ownerId === 1) {
        this.addCallout(reg.x, reg.y - 2, 'DIGGING IN (+45% DEF)', '#34D399');
        audioEngine.playUiClick();
      }
    } else {
      reg.entrenchProgress = 0;
      if (reg.ownerId === 1) {
        this.addCallout(
          reg.x,
          reg.y - 2,
          stance === 'RAID' ? 'SKIRMISH / RAID' : 'ASSAULT STANCE',
          '#E5A93C'
        );
        audioEngine.playUiClick();
      }
    }
    return true;
  }

  public reinforceRegiment(
    regimentId: number,
    allocationPct: number,
    explicitCapTroops?: number
  ): boolean {
    const reg = this.regiments.find((r) => r.id === regimentId);
    if (!reg) return false;
    const owner = this.getRealm(reg.ownerId);
    if (!owner || !owner.alive) return false;
    if (reg.supply === 'CUT_OFF') {
      if (owner.isPlayer) {
        this.setAlert('Cannot reinforce a CUT OFF Regiment — re-open supply or build an Outpost!', 'crimson');
      }
      return false;
    }
    const room = reg.maxTroops - reg.troops;
    if (room < 30) {
      if (owner.isPlayer) this.setAlert(`${reg.name} is already at full strength.`, 'gold');
      return false;
    }
    const freeTroops = owner.isPlayer && this.godMode.infiniteTroops;
    const transfer = freeTroops
      ? room
      : Math.min(
          room,
          explicitCapTroops !== undefined
            ? explicitCapTroops
            : Math.floor(owner.troops * Math.max(0.12, allocationPct))
        );
    if (transfer < 30) {
      if (owner.isPlayer) this.setAlert('Not enough reserve troops to reinforce.', 'crimson');
      return false;
    }
    if (!freeTroops) owner.troops -= transfer;
    reg.troops += transfer;
    reg.morale = Math.min(100, reg.morale + 14);
    if (owner.isPlayer) {
      this.addCallout(reg.x, reg.y - 2, `+${Math.round(transfer)} REINFORCED`, '#60A5FA');
      this.spawnParticles(reg.x, reg.y, '#60A5FA', 10);
      audioEngine.playUiClick();
    }
    return true;
  }

  public disbandRegiment(regimentId: number): boolean {
    const idx = this.regiments.findIndex((r) => r.id === regimentId);
    if (idx < 0) return false;
    const reg = this.regiments[idx];
    const owner = this.getRealm(reg.ownerId);
    if (owner && owner.alive) {
      const recovery = reg.supply === 'CUT_OFF' ? 0.6 : 0.92;
      const returned = Math.floor(reg.troops * recovery);
      owner.troops = Math.min(owner.maxTroops, owner.troops + returned);
      if (owner.isPlayer) {
        this.addCallout(reg.x, reg.y - 2, `DISBANDED +${returned}`, '#94A3B8');
        this.setAlert(`${reg.name} disbanded — ${returned} troops returned to reserve.`, 'azure');
        audioEngine.playUiClick();
      }
    }
    this.regiments.splice(idx, 1);
    this.selectedRegimentIds = this.selectedRegimentIds.filter((id) => id !== regimentId);
    this.selectedRegimentId = this.selectedRegimentIds[0] ?? null;
    return true;
  }

  private findEnemyRegimentsNear(defenderId: number, x: number, y: number, radius = 7.5): Regiment[] {
    return this.regiments.filter(
      (r) =>
        r.ownerId === defenderId &&
        r.troops > 20 &&
        r.routedTimer <= 0 &&
        Math.hypot(r.x - x, r.y - y) <= radius
    );
  }

  private findNearestRetreatTarget(owner: Realm, fromX: number, fromY: number): { x: number; y: number } {
    if (owner.capitalIdx >= 0 && this.owner[owner.capitalIdx] === owner.id) {
      return { x: owner.capitalIdx % this.gridW, y: (owner.capitalIdx / this.gridW) | 0 };
    }
    let bestTown: Structure | null = null;
    let bestD = Infinity;
    for (const s of this.structures) {
      if (s.ownerId !== owner.id || (s.type !== 'TOWN' && s.type !== 'CAPITAL')) continue;
      const d = (s.x - fromX) * (s.x - fromX) + (s.y - fromY) * (s.y - fromY);
      if (d < bestD) {
        bestD = d;
        bestTown = s;
      }
    }
    if (bestTown) return { x: bestTown.x, y: bestTown.y };
    return { x: Math.round(owner.centroidX), y: Math.round(owner.centroidY) };
  }

  private evaluateRegimentSupply(reg: Regiment, hubsByRealm?: Map<number, Structure[]>): void {
    const hubs =
      hubsByRealm?.get(reg.ownerId) ??
      this.structures.filter(
        (s) =>
          s.ownerId === reg.ownerId &&
          (s.type === 'CAPITAL' || s.type === 'TOWN' || s.type === 'OUTPOST')
      );
    if (hubs.length === 0) {
      reg.supply = 'CUT_OFF';
      reg.supplySourceX = null;
      reg.supplySourceY = null;
      return;
    }

    const ownerRealm = this.getRealm(reg.ownerId);
    const techSupplyMult = ownerRealm && this.hasTech(ownerRealm, 'logistics_corps') ? 1.28 : 1.0;
    const resScale = this.gridW / 200;

    // Pick hub maximizing supply reach margin so a farther Outpost never downgrades a closer Granary/Capital
    let bestHub: Structure | null = null;
    let bestDirectRange = SUPPLY_RANGE_DIRECT * resScale * techSupplyMult;
    let bestStretchedRange = SUPPLY_RANGE_STRETCHED * resScale * techSupplyMult;
    let bestRawDist = Infinity;
    let bestMarginScore = Infinity;
    for (const h of hubs) {
      const d = Math.hypot(h.x - reg.x, h.y - reg.y);
      const granBonus = h.townUpgrade === 'GRANARY' ? 8 * resScale : 0;
      const hubDirect = (SUPPLY_RANGE_DIRECT * resScale + granBonus) * techSupplyMult;
      const hubStretched = (SUPPLY_RANGE_STRETCHED * resScale + granBonus) * techSupplyMult;
      const marginScore = d - hubDirect - (h.type === 'OUTPOST' ? 2 * resScale : 0);
      if (marginScore < bestMarginScore) {
        bestMarginScore = marginScore;
        bestHub = h;
        bestRawDist = d;
        bestDirectRange = hubDirect;
        bestStretchedRange = hubStretched;
      }
    }
    if (!bestHub) {
      reg.supply = 'CUT_OFF';
      reg.supplySourceX = null;
      reg.supplySourceY = null;
      return;
    }

    const rawDist = bestRawDist;
    reg.supplySourceX = bestHub.x;
    reg.supplySourceY = bestHub.y;

    // Check if an enemy Cavalry Raider is cutting this regiment's supply line!
    const raidedSupply = this.regiments.some((other) => {
      if (other.ownerId === reg.ownerId || other.unitClass !== 'CAVALRY' || other.routedTimer > 0) {
        return false;
      }
      if (!this.areAtWar(reg.ownerId, other.ownerId)) return false;
      const seg = pointToSegmentDist(other.x, other.y, reg.x, reg.y, bestHub!.x, bestHub!.y);
      return seg.dist < 6.5 && seg.t > 0.1 && seg.t < 0.92;
    });

    // Check if standing on or near friendly land connected to supply
    const gx = Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
    const gy = Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y)));
    let nearFriendlyLand = this.owner[gy * this.gridW + gx] === reg.ownerId;
    if (!nearFriendlyLand) {
      outer: for (let dy = -5; dy <= 5; dy += 2) {
        for (let dx = -5; dx <= 5; dx += 2) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx >= 0 && nx < this.gridW && ny >= 0 && ny < this.gridH) {
            if (this.owner[ny * this.gridW + nx] === reg.ownerId) {
              nearFriendlyLand = true;
              break outer;
            }
          }
        }
      }
    }

    // Encirclement check: sampled line between regiment and hub cut off by non-allied realms
    let hasLandBridge = true;
    if (rawDist > 16 * resScale) {
      let hostileSamples = 0;
      const steps = 6;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sx = Math.round(reg.x + (bestHub.x - reg.x) * t);
        const sy = Math.round(reg.y + (bestHub.y - reg.y) * t);
        if (sx >= 0 && sx < this.gridW && sy >= 0 && sy < this.gridH) {
          const o = this.owner[sy * this.gridW + sx];
          if (o !== reg.ownerId && o !== 0 && !this.areAllied(reg.ownerId, o)) {
            hostileSamples++;
          }
        }
      }
      if (hostileSamples >= 3) hasLandBridge = false;
    }

    if (!hasLandBridge || rawDist > bestStretchedRange + 8 * resScale) {
      reg.supply = 'CUT_OFF';
    } else if (raidedSupply || rawDist > bestDirectRange || !nearFriendlyLand) {
      reg.supply = raidedSupply && rawDist > bestDirectRange ? 'CUT_OFF' : 'STRETCHED';
    } else {
      reg.supply = 'SUPPLIED';
    }
  }

  private updateRegiments(dt: number, isDemo: boolean): void {
    if (this.regiments.length === 0) return;

    this.supplyCheckAccum += dt;
    const doSupplyRefresh = this.supplyCheckAccum >= 0.85;
    if (doSupplyRefresh) this.supplyCheckAccum = 0;

    let hubsByRealm: Map<number, Structure[]> | undefined;
    if (doSupplyRefresh) {
      hubsByRealm = new Map<number, Structure[]>();
      for (const s of this.structures) {
        if (s.type === 'CAPITAL' || s.type === 'TOWN' || s.type === 'OUTPOST') {
          let arr = hubsByRealm.get(s.ownerId);
          if (!arr) {
            arr = [];
            hubsByRealm.set(s.ownerId, arr);
          }
          arr.push(s);
        }
      }
    }

    const resScale = this.gridW / 200;
    const season = this.getCalendarInfo().config;

    // 1. Supply, Morale, Entrenchment, Movement & Caravan Raiding
    for (let i = this.regiments.length - 1; i >= 0; i--) {
      const reg = this.regiments[i];
      const owner = this.getRealm(reg.ownerId);
      if (!owner || !owner.alive || reg.troops <= 12) {
        this.selectedRegimentIds = this.selectedRegimentIds.filter((id) => id !== reg.id);
        this.selectedRegimentId = this.selectedRegimentIds[0] ?? null;
        this.regiments.splice(i, 1);
        continue;
      }

      if (doSupplyRefresh) {
        this.evaluateRegimentSupply(reg, hubsByRealm);
      }

      reg.inCombat = false;
      const spec = REGIMENT_SPECS[reg.unitClass];

      const isGodInvincible = reg.ownerId === 1 && this.godMode.invincibleRegiments;
      const taxCfg = TAX_POLICIES[owner.taxPolicy] ?? TAX_POLICIES.BALANCED;
      const drillMoraleBonus = this.hasPolicy(owner, 'professional_drill') ? 1.18 : 1.0;
      const stabilityMoraleShift = owner.stability >= 80 ? 5 : owner.stability < 30 ? -15 : 0;
      const effMoraleCap = Math.max(55, Math.min(100, taxCfg.moraleCap + stabilityMoraleShift));

      // Supply & Winter Attrition simulation
      if (isGodInvincible) {
        reg.supply = 'SUPPLIED';
        reg.morale = 100;
        reg.routedTimer = 0;
        if (reg.troops < reg.maxTroops) {
          reg.troops = Math.min(reg.maxTroops, reg.troops + 120 * dt);
        }
      } else if (reg.supply === 'SUPPLIED') {
        if (reg.morale > effMoraleCap) {
          reg.morale = Math.max(effMoraleCap, reg.morale - 2.0 * dt);
        } else {
          reg.morale = Math.min(
            effMoraleCap,
            reg.morale + 4.5 * taxCfg.moraleRecoveryMult * drillMoraleBonus * dt
          );
        }
        const gx = Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
        const gy = Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y)));
        if (this.owner[gy * this.gridW + gx] === reg.ownerId && reg.troops < reg.maxTroops && owner.troops > 220) {
          const trickle = Math.min(reg.maxTroops - reg.troops, 2.2 * dt);
          reg.troops += trickle;
          owner.troops = Math.max(0, owner.troops - trickle * 0.5);
        }
      } else if (reg.supply === 'STRETCHED') {
        const stretchCap = Math.min(80, effMoraleCap);
        if (reg.morale > stretchCap) reg.morale = Math.max(stretchCap, reg.morale - 1.5 * dt);
        else reg.morale = Math.min(stretchCap, reg.morale + 1.4 * taxCfg.moraleRecoveryMult * dt);
        if (season.winterAttrition > 0) {
          const winterResist =
            (this.hasTech(owner, 'logistics_corps') ? 0.4 : 1.0) *
            (this.hasPolicy(owner, 'winter_quarters') ? 0.35 : 1.0);
          reg.troops = Math.max(0, reg.troops - Math.max(0.8, reg.troops * 0.008) * winterResist * dt);
          reg.morale = Math.max(18, reg.morale - 1.1 * winterResist * dt);
        }
      } else {
        const winterMult =
          season.winterAttrition > 0
            ? 1 +
              1.15 *
                (this.hasTech(owner, 'logistics_corps') ? 0.4 : 1.0) *
                (this.hasPolicy(owner, 'winter_quarters') ? 0.35 : 1.0)
            : 1.0;
        reg.morale = Math.max(10, reg.morale - 3.8 * winterMult * dt);
        reg.troops = Math.max(0, reg.troops - Math.max(1.2, reg.troops * 0.012) * winterMult * dt);
      }

      // Rout recovery & retreat toward nearest owned Capital/Town
      if (reg.routedTimer > 0) {
        reg.routedTimer = Math.max(0, reg.routedTimer - dt);
        const retreat = this.findNearestRetreatTarget(owner, reg.x, reg.y);
        reg.targetX = retreat.x;
        reg.targetY = retreat.y;
        if (reg.routedTimer <= 0) {
          reg.targetX = null;
          reg.targetY = null;
        }
      }

      // Entrenchment progress when holding position in ENTRENCH stance
      if (reg.stance === 'ENTRENCH' && reg.routedTimer <= 0 && reg.targetX === null) {
        reg.entrenchProgress =
          reg.ownerId === 1 && this.godMode.instantCooldowns
            ? 1
            : Math.min(1, reg.entrenchProgress + dt / 4.0);
      } else {
        reg.entrenchProgress = Math.max(0, reg.entrenchProgress - dt * 0.6);
      }

      // Movement along march order (affected by Season & Iron Stirrups tech!)
      if (reg.targetX !== null && reg.targetY !== null) {
        const dx = reg.targetX - reg.x;
        const dy = reg.targetY - reg.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0.65) {
          reg.x = reg.targetX;
          reg.y = reg.targetY;
          reg.targetX = null;
          reg.targetY = null;
        } else {
          const curIdx =
            Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y))) * this.gridW +
            Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
          const terrain = this.map.terrain[curIdx] as TerrainType;
          const moveCost = TERRAIN_INFO[terrain].moveCost;
          const stanceSpeed = reg.stance === 'RAID' ? 1.18 : 1.0;
          const supplySpeed = reg.supply === 'CUT_OFF' ? 0.72 : reg.supply === 'STRETCHED' ? 0.88 : 1.0;
          const routSpeed = reg.routedTimer > 0 ? 1.3 : 1.0;
          const techSpeed =
            reg.unitClass === 'CAVALRY' && this.hasTech(owner, 'iron_stirrups') ? 1.2 : 1.0;
          const totalStepDist = Math.min(
            dist,
            (spec.speed / moveCost) *
              resScale *
              stanceSpeed *
              supplySpeed *
              routSpeed *
              season.moveMult *
              techSpeed *
              dt
          );
          const dirX = dx / dist;
          const dirY = dy / dist;
          const subSteps = Math.max(1, Math.ceil(totalStepDist / 0.5));
          const subDist = totalStepDist / subSteps;

          for (let ss = 0; ss < subSteps; ss++) {
            const nextX = reg.x + dirX * subDist;
            const nextY = reg.y + dirY * subDist;
            const nIdx =
              Math.max(0, Math.min(this.gridH - 1, Math.round(nextY))) * this.gridW +
              Math.max(0, Math.min(this.gridW - 1, Math.round(nextX)));

            if (this.map.terrain[nIdx] !== TerrainType.Ocean) {
              reg.x = nextX;
              reg.y = nextY;
            } else {
              const altX = reg.x + dirX * subDist;
              const altIdxX =
                Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y))) * this.gridW +
                Math.max(0, Math.min(this.gridW - 1, Math.round(altX)));
              const altY = reg.y + dirY * subDist;
              const altIdxY =
                Math.max(0, Math.min(this.gridH - 1, Math.round(altY))) * this.gridW +
                Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
              if (this.map.terrain[altIdxX] !== TerrainType.Ocean) {
                reg.x = altX;
              } else if (this.map.terrain[altIdxY] !== TerrainType.Ocean) {
                reg.y = altY;
              } else {
                reg.targetX = null;
                reg.targetY = null;
                break;
              }
            }
          }
        }
      }

      // Direct Caravan Raiding by Field Regiments (Cavalry gets +50%!)
      if (reg.routedTimer <= 0) {
        const raidRange = reg.stance === 'RAID' ? 7.2 : 4.5;
        for (let ci = this.caravans.length - 1; ci >= 0; ci--) {
          const c = this.caravans[ci];
          if (c.ownerId === reg.ownerId || !this.areAtWar(reg.ownerId, c.ownerId)) continue;
          if (Math.hypot(c.x - reg.x, c.y - reg.y) <= raidRange) {
            const loot = Math.round(c.goldValue * 1.15 * spec.caravanLootBonus);
            owner.gold += loot;
            owner.caravansRaided++;
            if (!isDemo && owner.isPlayer) {
              this.addCallout(c.x, c.y - 1.5, `RAIDED +${loot}g!`, '#E5A93C');
              this.spawnParticles(c.x, c.y, '#E5A93C', 14);
              this.setAlert(`${reg.name} intercepted an enemy caravan for +${loot}g!`, 'gold');
              audioEngine.playCaravanGold(true);
            }
            this.caravans.splice(ci, 1);
          }
        }
      }
    }

    // 2. Pitched Regiment-vs-Regiment Clashes
    const attackersPerTarget = new Map<number, number>();
    const clashRangeSq = 5.4 * 5.4;
    for (let a = 0; a < this.regiments.length; a++) {
      const ra = this.regiments[a];
      if (ra.routedTimer > 0) continue;
      for (let b = 0; b < this.regiments.length; b++) {
        if (a === b) continue;
        const rb = this.regiments[b];
        if (ra.ownerId === rb.ownerId) continue;
        const ddx = ra.x - rb.x;
        const ddy = ra.y - rb.y;
        if (ddx * ddx + ddy * ddy <= clashRangeSq && this.areAtWar(ra.ownerId, rb.ownerId)) {
          attackersPerTarget.set(rb.id, (attackersPerTarget.get(rb.id) ?? 0) + 1);
        }
      }
    }

    const computeRegimentAttackPower = (self: Regiment, opp: Regiment): number => {
      const sp = REGIMENT_SPECS[self.unitClass];
      const selfOwner = this.getRealm(self.ownerId);
      const idx =
        Math.max(0, Math.min(this.gridH - 1, Math.round(self.y))) * this.gridW +
        Math.max(0, Math.min(this.gridW - 1, Math.round(self.x)));
      const terr = this.map.terrain[idx] as TerrainType;
      const moraleMult = 0.55 + (self.morale / 100) * 0.6;
      const supplyMult =
        self.supply === 'CUT_OFF' ? 0.65 : self.supply === 'STRETCHED' ? 0.9 : 1.0;
      const terrainBonus =
        terr === TerrainType.Plains
          ? 1 + sp.plainsBonus
          : 1 + TERRAIN_INFO[terr].defenseBonus * (self.stance === 'ENTRENCH' ? 1.15 : 0.65);
      const flankedBonus = (attackersPerTarget.get(opp.id) ?? 1) >= 2 ? 1.25 : 1.0;
      const outpostBonus = this.hasFriendlyOutpostNear(self.ownerId, self.x, self.y) ? 1.18 : 1.0;
      const techAtk = selfOwner
        ? (this.hasTech(selfOwner, 'standing_armies') ? 1.12 : 1.0) *
          (this.hasPolicy(selfOwner, 'professional_drill') ? 1.16 : 1.0) *
          (self.unitClass === 'CAVALRY' &&
          terr === TerrainType.Plains &&
          this.hasTech(selfOwner, 'iron_stirrups')
            ? 1.15
            : 1.0)
        : 1.0;
      const classMatchup =
        self.unitClass === 'CAVALRY' && opp.unitClass === 'SIEGE'
          ? 1.4
          : self.unitClass === 'VANGUARD' && opp.unitClass === 'CAVALRY'
            ? 1.18
            : 1.0;
      const routedPenalty = self.routedTimer > 0 ? 0.4 : 1.0;

      return (
        (18 + Math.sqrt(self.troops) * 2.15) *
        sp.attackMult *
        techAtk *
        moraleMult *
        supplyMult *
        terrainBonus *
        flankedBonus *
        outpostBonus *
        classMatchup *
        routedPenalty
      );
    };

    for (let a = 0; a < this.regiments.length; a++) {
      const ra = this.regiments[a];
      if (ra.troops <= 12) continue;
      for (let b = a + 1; b < this.regiments.length; b++) {
        const rb = this.regiments[b];
        if (rb.troops <= 12 || ra.ownerId === rb.ownerId) continue;
        const ddx = ra.x - rb.x;
        const ddy = ra.y - rb.y;
        if (ddx * ddx + ddy * ddy > clashRangeSq) continue;
        if (!this.areAtWar(ra.ownerId, rb.ownerId)) continue;

        ra.inCombat = true;
        rb.inCombat = true;

        const dmgToB = computeRegimentAttackPower(ra, rb) * dt * 0.95;
        const dmgToA = computeRegimentAttackPower(rb, ra) * dt * 0.95;

        const ownerA = this.getRealm(ra.ownerId);
        const ownerB = this.getRealm(rb.ownerId);
        const winterQuartersA =
          ra.entrenchProgress > 0 && ownerA && this.hasPolicy(ownerA, 'winter_quarters') ? 1.18 : 1.0;
        const winterQuartersB =
          rb.entrenchProgress > 0 && ownerB && this.hasPolicy(ownerB, 'winter_quarters') ? 1.18 : 1.0;
        const defA =
          REGIMENT_SPECS[ra.unitClass].defenseMult * (1 + ra.entrenchProgress * 0.45) * winterQuartersA;
        const defB =
          REGIMENT_SPECS[rb.unitClass].defenseMult * (1 + rb.entrenchProgress * 0.45) * winterQuartersB;

        const prevTroopsA = ra.troops;
        const prevTroopsB = rb.troops;
        if (!(ra.ownerId === 1 && this.godMode.invincibleRegiments)) {
          ra.troops = Math.max(0, ra.troops - dmgToA / defA);
        }
        if (!(rb.ownerId === 1 && this.godMode.invincibleRegiments)) {
          rb.troops = Math.max(0, rb.troops - dmgToB / defB);
        }
        const lostA = prevTroopsA - ra.troops;
        const lostB = prevTroopsB - rb.troops;
        if (lostA > 0 || lostB > 0) {
          this.recordWarCasualties(ra.ownerId, rb.ownerId, lostA, lostB, 0);
        }

        const flankShockA = (attackersPerTarget.get(ra.id) ?? 1) >= 2 ? 1.45 : 1.0;
        const flankShockB = (attackersPerTarget.get(rb.id) ?? 1) >= 2 ? 1.45 : 1.0;
        if (!(ra.ownerId === 1 && this.godMode.invincibleRegiments)) {
          ra.morale = Math.max(0, ra.morale - (dmgToA / Math.max(90, ra.troops)) * 22 * flankShockA);
        }
        if (!(rb.ownerId === 1 && this.godMode.invincibleRegiments)) {
          rb.morale = Math.max(0, rb.morale - (dmgToB / Math.max(90, rb.troops)) * 22 * flankShockB);
        }

        if (!isDemo && this.rng.next() < dt * 4.5) {
          this.spawnParticles((ra.x + rb.x) * 0.5, (ra.y + rb.y) * 0.5, '#F59E0B', 3);
        }

        // Check for Morale Rout
        for (let ui = 0; ui < 2; ui++) {
          const unit = ui === 0 ? ra : rb;
          if (unit.morale < 18 && unit.routedTimer <= 0 && unit.troops > 20) {
            unit.routedTimer = 10;
            unit.entrenchProgress = 0;
            if (!isDemo) {
              this.addCallout(unit.x, unit.y - 2.2, 'ROUTED!', '#EF4444');
              if (unit.ownerId === 1) {
                this.setAlert(`${unit.name} broke morale and is routing back toward friendly territory!`, 'crimson');
              }
            }
          }
        }
        if (ra.troops <= 12) break;
      }
    }

    // 3. Tactical Territory Capture & Fort/Garrison Siege Breaching by Regiments
    let anyCapture = false;
    const regCapturePeriod = 0.38 / resScale;
    const touchedDefenders = new Set<number>();
    for (const reg of this.regiments) {
      if (reg.troops <= 25 || reg.routedTimer > 0 || reg.stance === 'ENTRENCH') continue;
      const attacker = this.getRealm(reg.ownerId);
      if (!attacker || !attacker.alive) continue;

      reg.captureAccum += dt;
      if (reg.captureAccum < regCapturePeriod) continue;
      reg.captureAccum = 0;

      const spec = REGIMENT_SPECS[reg.unitClass];
      const cx = Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
      const cy = Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y)));
      const radius = 1;
      let regCaptured = false;

      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius + 1) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const cellIdx = ny * this.gridW + nx;
          if (this.map.terrain[cellIdx] === TerrainType.Ocean) continue;
          const o = this.owner[cellIdx];
          if (o === attacker.id) continue;
          if (o > 0 && !this.areAtWar(attacker.id, o)) continue;

          // Check Fort/Garrison piercing (boosted by Siege Engineering tech!)
          const defInfo = this.getCellDefenseMultiplier(cellIdx, o);
          const extraPierce =
            reg.unitClass === 'SIEGE' && this.hasTech(attacker, 'siege_engineering') ? 0.22 : 0;
          const sciLegacySiege =
            attacker.isPlayer && this.completedLegacies.has('SCIENTIFIC') ? 0.12 : 0;
          const effPierce = Math.min(0.88, spec.fortPierce + extraPierce + sciLegacySiege);
          const effectiveFortPct = defInfo.fortPct * (1 - effPierce);
          const effDefMult =
            (1 + defInfo.terrainPct / 100) *
            (1 + effectiveFortPct / 100) *
            (1 + defInfo.outpostDefPct / 100);

          const supplyMult = reg.supply === 'CUT_OFF' ? 0.65 : reg.supply === 'STRETCHED' ? 0.9 : 1.0;
          const defender = o > 0 ? this.getRealm(o) : undefined;
          const defendingGarrison =
            defender && defender.alive ? this.findDefendingGarrisonForCell(defender.id, nx, ny) : null;
          const garTechScale = defender ? this.getGarrisonTechScale(defender) : 1.0;
          const garBonus = defendingGarrison
            ? 1 + GARRISON_DEFENSE_BONUS * garTechScale * (1 - effPierce)
            : 1.0;
          const regTechAtk =
            (this.hasTech(attacker, 'standing_armies') ? 1.12 : 1.0) *
            (this.hasPolicy(attacker, 'professional_drill') ? 1.16 : 1.0) *
            (reg.unitClass === 'CAVALRY' &&
            this.map.terrain[cellIdx] === TerrainType.Plains &&
            this.hasTech(attacker, 'iron_stirrups')
              ? 1.15
              : 1.0);

          const rawCost =
            !defender || !defender.alive
              ? 12.5 * effDefMult
              : (15.0 + defender.troops / Math.max(28, defender.tileCount)) * effDefMult * garBonus;

          const tileCost = rawCost / (spec.attackMult * regTechAtk * supplyMult);
          const regInvincible = reg.ownerId === 1 && this.godMode.invincibleRegiments;
          if (!regInvincible && reg.troops <= tileCost + 18) continue;

          if (!regInvincible) {
            reg.troops -= tileCost * 0.78;
          }
          if (defender && defender.alive) {
            if (defendingGarrison) {
              const siegeMult = reg.unitClass === 'SIEGE' ? 2.1 : 1.0;
              defendingGarrison.stationedTroops = Math.max(
                0,
                defendingGarrison.stationedTroops - tileCost * 0.75 * siegeMult
              );
            } else {
              defender.troops = Math.max(0, defender.troops - tileCost * 0.6);
            }
            defender.tileCount = Math.max(0, defender.tileCount - 1);
            touchedDefenders.add(defender.id);
          }

          this.owner[cellIdx] = attacker.id;
          attacker.tileCount++;
          anyCapture = true;
          regCaptured = true;
          this.recentConqueredTiles.set(attacker.id, (this.recentConqueredTiles.get(attacker.id) ?? 0) + 1);
          if (defender) {
            this.recordWarCasualties(attacker.id, defender.id, regInvincible ? 0 : tileCost * 0.78, tileCost * 0.6, 1);
          }
          this.handleTileStructureCapture(cellIdx, attacker, isDemo);

          if (defender && defender.tileCount <= 0 && defender.alive) {
            this.handleRealmEliminated(defender, attacker, isDemo);
          }
        }
      }

      if (regCaptured) {
        this.recomputeRealmCap(attacker);
      }
    }

    for (const defId of touchedDefenders) {
      const def = this.getRealm(defId);
      if (def && def.alive) this.recomputeRealmCap(def);
    }

    if (anyCapture) {
      this.territoryDirty = true;
      this.fortAuraDirty = true;
    }
  }

  // --- CORRIDOR MICROMANAGEMENT ---

  public createCorridor(
    ownerId: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number
  ): AssaultCorridor | null {
    const realm = this.getRealm(ownerId);
    if (!realm || !realm.alive) return null;

    const sx = Math.max(0, Math.min(this.gridW - 1, Math.round(startX)));
    const sy = Math.max(0, Math.min(this.gridH - 1, Math.round(startY)));
    const ex = Math.max(0, Math.min(this.gridW - 1, Math.round(endX)));
    const ey = Math.max(0, Math.min(this.gridH - 1, Math.round(endY)));

    const len = Math.hypot(ex - sx, ey - sy);
    if (len < 5) {
      if (realm.isPlayer) {
        this.setAlert('Drag a longer line (at least 5 tiles) to plot an Assault Corridor.', 'gold');
      }
      return null;
    }

    // Require start to be inside or adjacent to owned land
    let nearOwned = false;
    for (let dy = -3; dy <= 3 && !nearOwned; dy++) {
      for (let dx = -3; dx <= 3 && !nearOwned; dx++) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx >= 0 && nx < this.gridW && ny >= 0 && ny < this.gridH) {
          if (this.owner[ny * this.gridW + nx] === ownerId) nearOwned = true;
        }
      }
    }
    if (!nearOwned) {
      if (realm.isPlayer) {
        this.setAlert('Start your Assault Corridor inside your own territory.', 'crimson');
      }
      return null;
    }

    const existingOwned = this.corridors.filter((c) => c.ownerId === ownerId);
    if (existingOwned.length >= MAX_CORRIDORS_PER_REALM) {
      const oldest = existingOwned[0];
      const idx = this.corridors.indexOf(oldest);
      if (idx >= 0) this.corridors.splice(idx, 1);
    }

    const corridor: AssaultCorridor = {
      id: this.nextId++,
      ownerId,
      startX: sx,
      startY: sy,
      endX: ex,
      endY: ey,
      createdAt: this.elapsedSec,
    };
    this.corridors.push(corridor);

    if (realm.isPlayer) {
      this.milestones.drewCorridor = true;
      this.addCallout(ex, ey - 2, 'CORRIDOR +18%', '#E5A93C');
      this.setAlert(
        'Assault Corridor plotted! Attacks along this lane gain +18% punch and channel tightly.',
        'gold'
      );
      audioEngine.playUiClick();
    }
    return corridor;
  }

  public findCorridorNear(
    ownerId: number,
    x: number,
    y: number,
    maxDist = 4.2
  ): AssaultCorridor | null {
    let best: AssaultCorridor | null = null;
    let bestD = maxDist;
    for (let i = this.corridors.length - 1; i >= 0; i--) {
      const c = this.corridors[i];
      if (c.ownerId !== ownerId) continue;
      const { dist } = pointToSegmentDist(x, y, c.startX + 0.5, c.startY + 0.5, c.endX + 0.5, c.endY + 0.5);
      if (dist <= bestD) {
        bestD = dist;
        best = c;
      }
    }
    return best;
  }

  public removeCorridorNear(ownerId: number, x: number, y: number, maxDist = 4.2): boolean {
    const found = this.findCorridorNear(ownerId, x, y, maxDist);
    if (!found) return false;
    const idx = this.corridors.indexOf(found);
    if (idx >= 0) {
      this.corridors.splice(idx, 1);
      if (ownerId === 1) {
        this.setAlert('Assault Corridor cleared.', 'gold');
        audioEngine.playUiClick();
      }
      return true;
    }
    return false;
  }

  public clearPlayerCorridors(): void {
    this.corridors = this.corridors.filter((c) => c.ownerId !== 1);
    this.setAlert('All Assault Corridors cleared.', 'gold');
    audioEngine.playUiClick();
  }

  private findCorridorCovering(ownerId: number, x: number, y: number): AssaultCorridor | null {
    let best: AssaultCorridor | null = null;
    let bestDist = CORRIDOR_WIDTH + 3;
    for (const c of this.corridors) {
      if (c.ownerId !== ownerId) continue;
      const { dist } = pointToSegmentDist(x, y, c.startX, c.startY, c.endX, c.endY);
      if (dist <= bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    return best;
  }

  // --- OUTPOST & GARRISON MICROMANAGEMENT ---

  private hasFriendlyOutpostNear(ownerId: number, x: number, y: number): boolean {
    for (const s of this.structures) {
      if (s.type === 'OUTPOST' && s.ownerId === ownerId) {
        if (Math.hypot(s.x - x, s.y - y) <= OUTPOST_RADIUS) return true;
      }
    }
    return false;
  }

  private findDefendingGarrisonForCell(defenderId: number, x: number, y: number): Structure | null {
    if (defenderId <= 0) return null;
    let best: Structure | null = null;
    let bestDist = GARRISON_RADIUS;
    for (const s of this.structures) {
      if (s.type === 'GARRISON' && s.ownerId === defenderId && s.stationedTroops > 0) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= bestDist) {
          bestDist = d;
          best = s;
        }
      }
    }
    return best;
  }

  public findPlayerGarrisonNear(x: number, y: number, radius = 4.0): Structure | null {
    const player = this.getPlayer();
    if (!player) return null;
    let best: Structure | null = null;
    let bestD = radius;
    for (const s of this.structures) {
      if (s.ownerId === player.id && s.type === 'GARRISON') {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= bestD) {
          bestD = d;
          best = s;
        }
      }
    }
    return best;
  }

  private getGarrisonTechScale(defender: Realm): number {
    return (
      (this.hasTech(defender, 'masonry_bastions') ? 1.22 : 1.0) *
      (this.hasPolicy(defender, 'march_wardens') ? 1.2 : 1.0)
    );
  }

  public reinforceGarrison(
    garrisonId: number,
    allocationPct: number,
    explicitCapTroops?: number
  ): boolean {
    const g = this.structures.find((s) => s.id === garrisonId && s.type === 'GARRISON');
    if (!g) return false;
    const owner = this.getRealm(g.ownerId);
    if (!owner || !owner.alive) return false;

    const room = g.maxStationed - g.stationedTroops;
    if (room < 20) {
      if (owner.isPlayer) this.setAlert('Garrison is already at full capacity.', 'gold');
      return false;
    }

    const freeTroops = owner.isPlayer && this.godMode.infiniteTroops;
    const transfer = freeTroops
      ? room
      : Math.min(
          room,
          explicitCapTroops !== undefined
            ? explicitCapTroops
            : Math.floor(owner.troops * Math.max(0.1, allocationPct))
        );
    if (transfer < 25) {
      if (owner.isPlayer) this.setAlert('Not enough troops in reserve to reinforce.', 'crimson');
      return false;
    }

    if (!freeTroops) owner.troops -= transfer;
    g.stationedTroops += transfer;
    if (owner.isPlayer) {
      this.addCallout(g.x, g.y - 2, `+${Math.round(transfer)} GARRISON`, '#60A5FA');
      this.spawnParticles(g.x, g.y, '#60A5FA', 10);
      audioEngine.playUiClick();
    }
    return true;
  }

  public recallGarrison(garrisonId: number): boolean {
    const idx = this.structures.findIndex((s) => s.id === garrisonId && s.type === 'GARRISON');
    if (idx < 0) return false;
    const g = this.structures[idx];
    const owner = this.getRealm(g.ownerId);
    if (owner && owner.alive) {
      owner.troops = Math.min(owner.maxTroops, owner.troops + g.stationedTroops);
      if (owner.isPlayer) {
        this.addCallout(g.x, g.y - 2, `RECALLED ${Math.floor(g.stationedTroops)}`, '#94A3B8');
        this.setAlert('Garrison regiment recalled back to your main reserve.', 'azure');
        audioEngine.playUiClick();
      }
    }
    this.structures.splice(idx, 1);
    this.selectedGarrisonIds = this.selectedGarrisonIds.filter((id) => id !== garrisonId);
    this.selectedGarrisonId = this.selectedGarrisonIds[0] ?? null;
    return true;
  }

  public launchGarrisonSortie(garrisonId: number, targetX?: number, targetY?: number): boolean {
    const g = this.structures.find((s) => s.id === garrisonId && s.type === 'GARRISON');
    if (!g || g.stationedTroops < 50) return false;
    const owner = this.getRealm(g.ownerId);
    if (!owner || !owner.alive) return false;

    let tx: number = targetX !== undefined ? Math.round(targetX) : -1;
    let ty: number = targetY !== undefined ? Math.round(targetY) : -1;
    if (tx >= 0 && (tx >= this.gridW || ty < 0 || ty >= this.gridH)) return false;

    // Pick closest cell along an actual attackable frontier if no explicit cell was provided
    if (tx < 0 || ty < 0) {
      let bestDist = Infinity;
      const spatial = this.getCachedSpatialData();
      const neutralBorder = spatial.neutralBordersByRealm.get(owner.id) ?? [];
      for (const idx of neutralBorder) {
        const bx = idx % this.gridW;
        const by = (idx / this.gridW) | 0;
        const d = Math.hypot(bx - g.x, by - g.y);
        if (d <= 22 && d < bestDist) {
          bestDist = d;
          tx = bx;
          ty = by;
        }
      }
      const neighbors = spatial.neighborsByRealm.get(owner.id);
      if (neighbors) {
        for (const foeId of neighbors) {
          if (!this.areAtWar(owner.id, foeId)) continue;
          const rivalBorder = spatial.rivalBordersByPair.get(`${owner.id}:${foeId}`) ?? [];
          for (const idx of rivalBorder) {
            const bx = idx % this.gridW;
            const by = (idx / this.gridW) | 0;
            const d = Math.hypot(bx - g.x, by - g.y);
            if (d <= 22 && d < bestDist) {
              bestDist = d;
              tx = bx;
              ty = by;
            }
          }
        }
      }
    }

    if (tx < 0 || ty < 0) {
      if (owner.isPlayer) {
        this.setAlert('No hostile or neutral border within sortie range of this Garrison.', 'gold');
      }
      return false;
    }

    const targetCellIdx = ty * this.gridW + tx;
    if (this.map.terrain[targetCellIdx] === TerrainType.Ocean) return false;

    const targetOwnerId = this.owner[targetCellIdx];
    if (targetOwnerId === owner.id) return false;
    if (targetOwnerId > 0) {
      const check = this.canAttackRealm(owner.id, targetOwnerId);
      if (check.counterAttack) {
        this.escalateCounterAttackToWar(owner.id, targetOwnerId, false);
      } else if (!check.ok) {
        if (owner.isPlayer) {
          this.setAlert('You must be at War with that realm to launch a Garrison sortie.', 'crimson');
        }
        return false;
      }
    }

    const frontier = this.findBorderCells(owner.id, targetOwnerId);
    if (frontier.length === 0) return false;

    const commit = Math.floor(g.stationedTroops * 0.72);
    g.stationedTroops -= commit;

    const corridor = this.findCorridorCovering(owner.id, tx, ty);
    const existing = this.offensives.find(
      (o) => o.attackerId === owner.id && o.targetOwnerId === targetOwnerId
    );
    if (existing) {
      existing.troopsRemaining += commit;
      existing.initialTroops += commit;
      existing.focusX = tx;
      existing.focusY = ty;
      existing.isFocused = true;
      if (corridor) existing.corridorId = corridor.id;
    } else {
      this.offensives.push({
        id: this.nextId++,
        attackerId: owner.id,
        targetOwnerId,
        troopsRemaining: commit,
        initialTroops: commit,
        focusX: tx,
        focusY: ty,
        isFocused: true,
        age: 0,
        frontierCells: frontier,
        corridorId: corridor ? corridor.id : null,
      });
    }

    if (owner.isPlayer) {
      this.addCallout(g.x, g.y - 2, `SORTIE ${commit}`, '#E5A93C');
      this.setAlert(`Garrison launched a focused sortie with ${commit} stationed troops!`, 'gold');
      audioEngine.playOrderAttack();
    }
    return true;
  }

  public getPactBetween(realmA: number, realmB: number): DiplomaticPact | undefined {
    return this.pacts.find(
      (p) =>
        (p.realmA === realmA && p.realmB === realmB) ||
        (p.realmA === realmB && p.realmB === realmA)
    );
  }

  public getAllianceBetween(realmA: number, realmB: number): DiplomaticAlliance | undefined {
    return this.alliances.find(
      (a) =>
        (a.realmA === realmA && a.realmB === realmB) ||
        (a.realmA === realmB && a.realmB === realmA)
    );
  }

  public hasMilitaryAlliance(realmA: number, realmB: number): boolean {
    const al = this.getAllianceBetween(realmA, realmB);
    return al !== undefined && al.status === 'ACTIVE';
  }

  public isSameCoalition(realmA: number, realmB: number): boolean {
    return this.coalitions.some(
      (c) => c.memberRealmIds.includes(realmA) && c.memberRealmIds.includes(realmB)
    );
  }

  public areAllied(realmA: number, realmB: number): boolean {
    const p = this.getPactBetween(realmA, realmB);
    if (p !== undefined && p.status === 'ACTIVE') return true;
    if (this.hasMilitaryAlliance(realmA, realmB)) return true;
    return this.isSameCoalition(realmA, realmB);
  }

  public isPactBlockingAttack(realmA: number, realmB: number): DiplomaticPact | undefined {
    return this.getPactBetween(realmA, realmB);
  }

  public getRelation(fromId: number, toId: number): number {
    if (fromId === toId) return 100;
    return this.relations.get(relationKey(fromId, toId)) ?? 0;
  }

  public setRelation(fromId: number, toId: number, value: number): void {
    if (fromId === toId) return;
    const clamped = Math.max(-100, Math.min(100, value));
    this.relations.set(relationKey(fromId, toId), clamped);
    if (toId === 1) {
      const r = this.getRealm(fromId);
      if (r && !r.isPlayer) r.relationToPlayer = clamped;
    }
  }

  public adjustRelation(fromId: number, toId: number, delta: number): void {
    this.setRelation(fromId, toId, this.getRelation(fromId, toId) + delta);
  }

  private syncRealmLegacyFields(): void {
    for (const r of this.realms) {
      if (r.isPlayer) continue;
      r.relationToPlayer = this.getRelation(r.id, 1);
      r.claimFromPlayerSec = this.getClaimSec(1, r.id);
    }
  }

  private initRelationsForRealm(newRealm: Realm): void {
    const repBias = Math.max(-30, Math.min(25, Math.round(this.playerReputation * 0.35)));
    for (const other of this.realms) {
      if (other.id === newRealm.id || !other.alive) continue;
      if (!newRealm.isPlayer) {
        const baseToOther = PERSONALITY_EQUILIBRIUM[newRealm.personality] + (other.isPlayer ? repBias : 0);
        this.setRelation(newRealm.id, other.id, baseToOther);
      }
      if (!other.isPlayer) {
        const baseToNew = PERSONALITY_EQUILIBRIUM[other.personality] + (newRealm.isPlayer ? repBias : 0);
        this.setRelation(other.id, newRealm.id, baseToNew);
      }
    }
  }

  public getClaimSec(claimerId: number, targetId: number): number {
    return this.claims.get(relationKey(claimerId, targetId)) ?? 0;
  }

  public setClaim(claimerId: number, targetId: number, sec: number): void {
    const k = relationKey(claimerId, targetId);
    if (sec <= 0) this.claims.delete(k);
    else this.claims.set(k, sec);
    if (claimerId === 1) {
      const r = this.getRealm(targetId);
      if (r) r.claimFromPlayerSec = Math.max(0, sec);
    }
  }

  public addGrudge(
    fromRealmId: number,
    againstRealmId: number,
    reason: GrudgeReason,
    severity: number,
    durationSec = 240
  ): void {
    if (fromRealmId === againstRealmId) return;
    const existing = this.grudges.find(
      (g) => g.fromRealmId === fromRealmId && g.againstRealmId === againstRealmId && g.reason === reason
    );
    if (existing) {
      existing.severity = Math.min(60, Math.max(existing.severity, severity) + severity * 0.25);
      existing.remainingSec = Math.max(existing.remainingSec, durationSec);
    } else {
      this.grudges.push({
        fromRealmId,
        againstRealmId,
        reason,
        severity,
        remainingSec: durationSec,
      });
    }
  }

  public getGrudgeNote(fromRealmId: number, againstRealmId: number): string | undefined {
    let top: GrudgeEntry | null = null;
    for (const g of this.grudges) {
      if (g.fromRealmId === fromRealmId && g.againstRealmId === againstRealmId && g.remainingSec > 0) {
        if (!top || g.severity > top.severity) top = g;
      }
    }
    if (!top) return undefined;
    const fromRealm = this.getRealm(fromRealmId);
    const name = fromRealm?.name ?? 'Rival';
    switch (top.reason) {
      case 'CLAIM':
        return `${name} resents your claim`;
      case 'BETRAYAL':
        return `${name} remembers your betrayal`;
      case 'UNPROVOKED_WAR':
        return `${name} condemns your unprovoked war`;
      case 'UNREST':
        return `${name} suspects your agents of inciting unrest`;
      case 'CONQUEST':
        return `${name} fears your rapid conquests`;
      case 'BORDER_MASSING':
        return `${name} guards against border tension`;
    }
  }

  public getIntentNoteForPlayer(realmId: number): string | undefined {
    const mem = this.aiMemory.get(realmId);
    const realm = this.getRealm(realmId);
    if (!realm || !realm.alive) return undefined;
    const pair = this.getPairState(realmId, 1);
    if (pair.state === 'DECLARED' && pair.declaredByRealmId === realmId) {
      return `${realm.name} has declared war (${Math.ceil(pair.countdownSec)}s)`;
    }
    if (pair.state === 'WAR') {
      return `${realm.name} is at war with you`;
    }
    if (this.getClaimSec(realmId, 1) > 0) {
      return `${realm.name} holds a fabricated claim on your crown`;
    }
    if (mem && mem.committedTargetId === 1 && mem.posture === 'PREPARE_WAR') {
      return `${realm.name} masses troops on your border`;
    }
    const coal = this.coalitions.find((c) => c.targetRealmId === 1 && c.memberRealmIds.includes(realmId));
    if (coal) {
      return `${realm.name} rallies in a Coalition against you`;
    }
    return undefined;
  }

  public getPairState(realmA: number, realmB: number): DiplomaticPairState {
    const k = pairKey(realmA, realmB);
    const existing = this.diplomaticPairs.get(k);
    if (existing) return existing;
    const a = Math.min(realmA, realmB);
    const b = Math.max(realmA, realmB);
    const created: DiplomaticPairState = {
      realmA: a,
      realmB: b,
      state: 'PEACE',
      declaredByRealmId: null,
      countdownSec: 0,
      truceRemainingSec: 0,
      truceReason: null,
      warDurationSec: 0,
      warExhaustionA: 0,
      warExhaustionB: 0,
      hadClaimOnDeclare: false,
      peaceOfferFromId: null,
      peaceOfferCooldownSec: 0,
    };
    this.diplomaticPairs.set(k, created);
    return created;
  }

  public areAtWar(realmA: number, realmB: number): boolean {
    if (realmA <= 0 || realmB <= 0 || realmA === realmB) return false;
    if (this.getPactBetween(realmA, realmB) || this.getAllianceBetween(realmA, realmB)) return false;
    if (this.isSameCoalition(realmA, realmB)) return false;
    const pair = this.diplomaticPairs.get(pairKey(realmA, realmB));
    return pair !== undefined && pair.state === 'WAR';
  }

  private recordWarCasualties(
    attackerId: number,
    defenderId: number,
    attackerLost: number,
    defenderLost: number,
    tilesCaptured: number
  ): void {
    if (attackerId <= 0 || defenderId <= 0 || attackerId === defenderId) return;
    const pair = this.getPairState(attackerId, defenderId);
    if (pair.state !== 'WAR') return;
    const atkRealm = this.getRealm(attackerId);
    const defRealm = this.getRealm(defenderId);
    const atkMit =
      (pair.hadClaimOnDeclare && pair.declaredByRealmId === attackerId ? 0.65 : 1.0) *
      (atkRealm && this.hasCivic(atkRealm, 'military_ordinances') ? 0.72 : 1.0);
    const defMit = defRealm && this.hasCivic(defRealm, 'military_ordinances') ? 0.72 : 1.0;

    const atkGain = (attackerLost / 50) * atkMit + tilesCaptured * 0.22 * atkMit;
    const defGain = (defenderLost / 45) * defMit + tilesCaptured * 0.85 * defMit;

    if (pair.realmA === attackerId) {
      pair.warExhaustionA = Math.min(100, pair.warExhaustionA + atkGain);
      pair.warExhaustionB = Math.min(100, pair.warExhaustionB + defGain);
    } else {
      pair.warExhaustionB = Math.min(100, pair.warExhaustionB + atkGain);
      pair.warExhaustionA = Math.min(100, pair.warExhaustionA + defGain);
    }
  }

  private isRealmVisibleToPlayerAlerts(involvedIds: number[]): boolean {
    if (involvedIds.includes(1)) return true;
    const spatial = this.getCachedSpatialData();
    const playerNeighbors = spatial.neighborsByRealm.get(1);
    for (const id of involvedIds) {
      if (id <= 1) continue;
      if (this.hasMilitaryAlliance(1, id)) return true;
      if (this.getPactBetween(1, id)) return true;
      if (playerNeighbors?.has(id)) return true;
    }
    return false;
  }

  public recordDiplomacyEvent(
    category: DiplomacyLogCategory,
    text: string,
    involvedRealmIds: number[],
    alertTone?: 'gold' | 'crimson' | 'emerald' | 'azure',
    isDemo = false
  ): void {
    const cal = this.getCalendarInfo();
    this.diplomacyLog.unshift({
      id: this.diplomacyLogSeq++,
      yearLabel: `${cal.config.shortLabel} ${cal.year}`,
      elapsedSec: this.elapsedSec,
      category,
      text,
      involvedRealmIds,
    });
    if (this.diplomacyLog.length > 60) {
      this.diplomacyLog.length = 60;
    }
    if (!isDemo && alertTone && this.isRealmVisibleToPlayerAlerts(involvedRealmIds)) {
      this.setAlert(text, alertTone);
    }
  }

  public queueDiplomaticDispatch(dispatch: Omit<DiplomaticDispatch, 'uid' | 'yearLabel'>): void {
    // Avoid duplicating pending dispatches of same kind & source realm
    const dup = this.diplomaticDispatchQueue.some(
      (d) =>
        d.kind === dispatch.kind &&
        d.sourceRealmId === dispatch.sourceRealmId &&
        d.targetRealmId === dispatch.targetRealmId
    );
    if (dup) return;
    const cal = this.getCalendarInfo();
    this.diplomaticDispatchQueue.push({
      ...dispatch,
      uid: this.diplomaticDispatchSeq++,
      yearLabel: `${cal.config.label} ${cal.year}`,
    });
  }

  public resolveDiplomaticDispatch(uid: number, choiceId: string): boolean {
    const idx = this.diplomaticDispatchQueue.findIndex((d) => d.uid === uid);
    if (idx < 0) return false;
    const dispatch = this.diplomaticDispatchQueue[idx];
    this.diplomaticDispatchQueue.splice(idx, 1);

    if (dispatch.kind === 'PEACE_OFFER') {
      const pair = this.getPairState(dispatch.sourceRealmId, dispatch.targetRealmId);
      pair.peaceOfferFromId = null;
      if (choiceId === 'accept_peace') {
        return this.signWhitePeace(dispatch.sourceRealmId, dispatch.targetRealmId);
      }
      pair.peaceOfferCooldownSec = 35;
      this.setAlert('Peace offer declined — the war continues.', 'crimson');
      return true;
    }

    if (dispatch.kind === 'PACT_RENEW') {
      const pact = this.getPactBetween(dispatch.sourceRealmId, dispatch.targetRealmId);
      if (choiceId === 'renew_pact' && pact && pact.status === 'ACTIVE') {
        pact.remainingSec = PACT_DURATION_SEC;
        pact.expiryNoticed = false;
        const other = this.getRealm(dispatch.sourceRealmId);
        this.adjustRelation(dispatch.sourceRealmId, 1, 10);
        this.setAlert(`Pact with ${other?.name ?? 'partner'} renewed for 3 minutes!`, 'emerald');
        audioEngine.playPactSigned();
        return true;
      }
      this.setAlert('Pact will expire peacefully on schedule.', 'gold');
      return true;
    }

    // AI_WARNING / COALITION_ALERT / CLAIM_WARNING
    if (choiceId === 'prepare_pact' && dispatch.sourceRealmId > 1) {
      return this.performDiplomacyAction(dispatch.sourceRealmId, 'FORMAL_PACT');
    }
    return true;
  }

  public canAttackRealm(
    attackerId: number,
    targetId: number
  ): {
    ok: boolean;
    counterAttack?: boolean;
    reason?: 'PACT' | 'PACT_BREAKING' | 'ALLIANCE' | 'COALITION' | 'TRUCE' | 'AT_PEACE' | 'WAR_COUNTDOWN';
    remainingSec?: number;
  } {
    if (attackerId === targetId) return { ok: false };
    const pact = this.getPactBetween(attackerId, targetId);
    if (pact) {
      return {
        ok: false,
        reason: pact.status === 'ACTIVE' ? 'PACT' : 'PACT_BREAKING',
        remainingSec: pact.status === 'ACTIVE' ? pact.remainingSec : pact.breakCountdown,
      };
    }
    const alliance = this.getAllianceBetween(attackerId, targetId);
    if (alliance) {
      return {
        ok: false,
        reason: 'ALLIANCE',
        remainingSec: alliance.status === 'BREAKING' ? alliance.breakCountdown : undefined,
      };
    }
    if (this.isSameCoalition(attackerId, targetId)) {
      return { ok: false, reason: 'COALITION' };
    }

    const pair = this.getPairState(attackerId, targetId);
    if (pair.state === 'WAR') return { ok: true };
    if (pair.state === 'DECLARED') {
      if (pair.declaredByRealmId === targetId) {
        return { ok: true, counterAttack: true };
      }
      return { ok: false, reason: 'WAR_COUNTDOWN', remainingSec: pair.countdownSec };
    }
    if (pair.state === 'TRUCE') {
      return { ok: false, reason: 'TRUCE', remainingSec: pair.truceRemainingSec };
    }
    return { ok: false, reason: 'AT_PEACE' };
  }

  public inspectPlayerAttackIntent(
    targetX: number,
    targetY: number,
    dragStart?: { x: number; y: number } | null
  ): {
    status: 'READY' | 'NEEDS_WAR_DECLARATION' | 'BLOCKED' | 'INVALID';
    resolvedX?: number;
    resolvedY?: number;
    targetRealmId?: number;
    targetName?: string;
    countdownSec?: number;
    hasClaim?: boolean;
    isTruceBreak?: boolean;
    truceRemainingSec?: number;
    defendingAllyNames?: string[];
    blockReason?: string;
  } {
    const player = this.getPlayer();
    if (!player || !player.alive) return { status: 'INVALID' };
    const resolved = this.resolveAttackTarget(player.id, targetX, targetY, dragStart);
    if (!resolved) return { status: 'INVALID' };
    const idx = resolved.y * this.gridW + resolved.x;
    const targetOwnerId = this.owner[idx];
    if (targetOwnerId === player.id) return { status: 'INVALID' };
    if (targetOwnerId === 0) {
      return { status: 'READY', resolvedX: resolved.x, resolvedY: resolved.y, targetRealmId: 0 };
    }

    const target = this.getRealm(targetOwnerId);
    if (!target || !target.alive) return { status: 'INVALID' };

    const check = this.canAttackRealm(player.id, targetOwnerId);
    if (check.ok) {
      return {
        status: 'READY',
        resolvedX: resolved.x,
        resolvedY: resolved.y,
        targetRealmId: targetOwnerId,
        targetName: target.name,
      };
    }

    if (check.reason === 'PACT') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `Active Pact with ${target.name}. Break it first (${PACT_BREAK_WARNING_SEC}s warning + ${PACT_END_GRACE_SEC}s grace).`,
      };
    }
    if (check.reason === 'PACT_BREAKING') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `Pact with ${target.name} breaking — ${Math.ceil(check.remainingSec ?? 0)}s left.`,
      };
    }
    if (check.reason === 'ALLIANCE') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `Allied with ${target.name}. Break your Alliance first.`,
      };
    }
    if (check.reason === 'COALITION') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `Cannot attack Coalition partner ${target.name}.`,
      };
    }
    if (check.reason === 'WAR_COUNTDOWN') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `War declared on ${target.name} — hostilities begin in ${Math.ceil(check.remainingSec ?? 0)}s.`,
      };
    }

    const pair = this.getPairState(player.id, targetOwnerId);
    if (check.reason === 'TRUCE' && pair.truceReason === 'PACT_ENDED') {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: `Post-pact truce active with ${target.name} (${Math.ceil(pair.truceRemainingSec)}s remaining).`,
      };
    }

    const frontier = this.findBorderCells(player.id, targetOwnerId);
    if (frontier.length === 0) {
      return {
        status: 'BLOCKED',
        targetRealmId: targetOwnerId,
        targetName: target.name,
        blockReason: 'No land border here. Build a Coastal Port (8) to launch a naval fleet!',
      };
    }

    const defendingAllyNames = this.getDefendingAllyNames(player.id, targetOwnerId, player.isPlayer);

    return {
      status: 'NEEDS_WAR_DECLARATION',
      resolvedX: resolved.x,
      resolvedY: resolved.y,
      targetRealmId: targetOwnerId,
      targetName: target.name,
      countdownSec: this.diffConfig.warDeclareCountdownSec,
      hasClaim: this.getClaimSec(player.id, targetOwnerId) > 0,
      isTruceBreak: check.reason === 'TRUCE',
      truceRemainingSec: check.reason === 'TRUCE' ? pair.truceRemainingSec : 0,
      defendingAllyNames,
    };
  }

  private getDefendingAllyNames(
    attackerId: number,
    targetOwnerId: number,
    attackerIsPlayer: boolean
  ): string[] {
    return this.alliances
      .filter(
        (a) =>
          a.status === 'ACTIVE' &&
          (a.realmA === targetOwnerId || a.realmB === targetOwnerId)
      )
      .map((a) => (a.realmA === targetOwnerId ? a.realmB : a.realmA))
      .filter((allyId) => {
        if (allyId === attackerId) return false;
        if (this.isTutorialMode && attackerIsPlayer) return false;
        const ally = this.getRealm(allyId);
        if (!ally || !ally.alive) return false;
        if (this.getPactBetween(allyId, attackerId) || this.getAllianceBetween(allyId, attackerId)) {
          return false;
        }
        if (this.isSameCoalition(allyId, attackerId)) return false;
        const allyPair = this.getPairState(allyId, attackerId);
        return allyPair.state !== 'WAR' && allyPair.state !== 'TRUCE';
      })
      .map((allyId) => this.getRealm(allyId)?.name)
      .filter((n): n is string => Boolean(n));
  }

  public inspectPlayerDeclareWarTarget(targetRealmId: number): PendingWarConfirmation | null {
    const player = this.getPlayer();
    const target = this.getRealm(targetRealmId);
    if (!player || !player.alive || !target || !target.alive || target.isPlayer) return null;

    const check = this.canAttackRealm(player.id, targetRealmId);
    if (check.ok) {
      this.setAlert(`Already at war with ${target.name}.`, 'gold');
      return null;
    }
    if (check.reason === 'PACT') {
      this.setAlert(`Break your Pact with ${target.name} before declaring war.`, 'crimson');
      return null;
    }
    if (check.reason === 'ALLIANCE') {
      this.setAlert(`Break your Alliance with ${target.name} before declaring war.`, 'crimson');
      return null;
    }
    if (check.reason === 'COALITION') {
      this.setAlert(`Cannot declare war on coalition partner ${target.name}.`, 'crimson');
      return null;
    }
    if (check.reason === 'WAR_COUNTDOWN') {
      this.setAlert(
        `War declared on ${target.name} — hostilities begin in ${Math.ceil(check.remainingSec ?? 0)}s.`,
        'gold'
      );
      return null;
    }

    const pair = this.getPairState(player.id, targetRealmId);
    if (check.reason === 'TRUCE' && pair.truceReason === 'PACT_ENDED') {
      this.setAlert(
        `Post-pact grace truce active with ${target.name} (${Math.ceil(pair.truceRemainingSec)}s remaining).`,
        'crimson'
      );
      return null;
    }

    return {
      targetRealmId,
      targetName: target.name,
      countdownSec: this.diffConfig.warDeclareCountdownSec,
      hasClaim: this.getClaimSec(player.id, targetRealmId) > 0,
      isTruceBreak: check.reason === 'TRUCE',
      truceRemainingSec: check.reason === 'TRUCE' ? pair.truceRemainingSec : 0,
      defendingAllyNames: this.getDefendingAllyNames(player.id, targetRealmId, player.isPlayer),
      queuedOrder: null,
    };
  }

  private escalateCounterAttackToWar(attackerId: number, targetId: number, isDemo = false): void {
    const pair = this.getPairState(attackerId, targetId);
    if (pair.state === 'DECLARED' && pair.declaredByRealmId === targetId) {
      this.onWarActivated(pair, isDemo);
    }
  }

  public declareWar(
    attackerId: number,
    targetId: number,
    queuedOrder?: Omit<QueuedAttackOrder, 'attackerId' | 'targetRealmId'>,
    allowTruceBreak = false,
    isDemo = false,
    skipCountdown = false
  ): boolean {
    const attacker = this.getRealm(attackerId);
    const target = this.getRealm(targetId);
    if (!attacker || !attacker.alive || !target || !target.alive || attackerId === targetId) {
      return false;
    }
    if (this.isTutorialMode && !attacker.isPlayer) return false;
    if (!isDemo && !attacker.isPlayer && target.isPlayer && this.stageElapsedSec < this.diffConfig.earlyGraceSec) {
      return false;
    }
    if (this.getPactBetween(attackerId, targetId) || this.getAllianceBetween(attackerId, targetId)) {
      return false;
    }
    if (this.isSameCoalition(attackerId, targetId)) return false;

    const pair = this.getPairState(attackerId, targetId);
    if (pair.state === 'WAR') return false;
    if (pair.state === 'DECLARED') {
      if (pair.declaredByRealmId === targetId) {
        this.escalateCounterAttackToWar(attackerId, targetId, isDemo);
        return true;
      }
      return false;
    }
    if (pair.state === 'TRUCE') {
      if (pair.truceReason === 'PACT_ENDED') {
        if (attacker.isPlayer) {
          this.setAlert(
            `Cannot attack ${target.name} during the ${Math.ceil(pair.truceRemainingSec)}s post-pact grace period.`,
            'crimson'
          );
        }
        return false;
      }
      if (!allowTruceBreak || !attacker.isPlayer) {
        if (attacker.isPlayer) {
          this.setAlert(
            `Peace truce with ${target.name} lasts ${Math.ceil(pair.truceRemainingSec)}s more.`,
            'gold'
          );
        }
        return false;
      }
    }

    const hadClaim = this.getClaimSec(attackerId, targetId) > 0;
    const isTruceBreak = pair.state === 'TRUCE';
    if (!isDemo && !skipCountdown) {
      if (!hadClaim) {
        for (const r of this.realms) {
          if (r.alive && !r.isPlayer && r.id !== attackerId) {
            this.adjustRelation(r.id, attackerId, -10);
          }
        }
        if (attacker.isPlayer) {
          this.playerReputation = Math.max(-100, this.playerReputation - 10);
        }
      }
      if (isTruceBreak) {
        for (const r of this.realms) {
          if (r.alive && !r.isPlayer && r.id !== attackerId) {
            this.adjustRelation(r.id, attackerId, -15);
          }
        }
        if (attacker.isPlayer) {
          this.playerReputation = Math.max(-100, this.playerReputation - 22);
        }
      }
      this.adjustRelation(targetId, attackerId, -28);
      this.addGrudge(targetId, attackerId, 'UNPROVOKED_WAR', hadClaim ? 12 : 24, 300);
    }

    const countdown = skipCountdown
      ? 0
      : isDemo
        ? 3.5
        : this.diffConfig.warDeclareCountdownSec;

    pair.declaredByRealmId = attackerId;
    pair.hadClaimOnDeclare = hadClaim;
    pair.warDurationSec = 0;
    pair.warExhaustionA = 0;
    pair.warExhaustionB = 0;
    pair.truceRemainingSec = 0;
    pair.truceReason = null;
    pair.peaceOfferFromId = null;
    pair.countdownSec = countdown;
    pair.state = skipCountdown ? 'WAR' : 'DECLARED';
    this.diplomacyBordersDirty = true;

    if (!isDemo && (attacker.isPlayer || target.isPlayer)) {
      const other = attacker.isPlayer ? target : attacker;
      other.tradeCharterSec = 0;
      other.culturalExchangeSec = 0;
    }

    if (!skipCountdown && queuedOrder) {
      this.queuedOrders = this.queuedOrders.filter(
        (q) => !(q.attackerId === attackerId && q.targetRealmId === targetId)
      );
      this.queuedOrders.push({
        attackerId,
        targetRealmId: targetId,
        targetX: queuedOrder.targetX,
        targetY: queuedOrder.targetY,
        allocationPct: queuedOrder.allocationPct,
        isFocused: queuedOrder.isFocused,
      });
    }

    if (attacker.isPlayer) {
      this.milestones.declaredWar = true;
    }

    if (skipCountdown) {
      this.onWarActivated(pair, isDemo, true);
    } else {
      const msg = target.isPlayer
        ? `WAR DECLARED: ${attacker.name} will open hostilities in ${Math.ceil(countdown)}s!`
        : `${attacker.name} declared war on ${target.name} (${Math.ceil(countdown)}s countdown).`;
      this.recordDiplomacyEvent('WAR', msg, [attackerId, targetId], target.isPlayer ? 'crimson' : 'gold', isDemo);
      if (!isDemo && target.isPlayer) {
        this.addCallout(attacker.centroidX, attacker.centroidY, `WAR IN ${Math.ceil(countdown)}s`, '#EF4444');
        audioEngine.playBetrayalHorn();
      } else if (!isDemo && attacker.isPlayer) {
        this.addCallout(target.centroidX, target.centroidY, `WAR DECLARED (${Math.ceil(countdown)}s)`, '#F59E0B');
        audioEngine.playOrderAttack();
      }
    }

    return true;
  }

  private onWarActivated(pair: DiplomaticPairState, isDemo: boolean, suppressDefensiveAllies = false): void {
    const attackerId = pair.declaredByRealmId ?? pair.realmA;
    const defenderId = attackerId === pair.realmA ? pair.realmB : pair.realmA;
    const attacker = this.getRealm(attackerId);
    const defender = this.getRealm(defenderId);

    // Cancel stale declaration if either realm died or a blocking treaty was ratified during countdown
    if (
      !attacker ||
      !attacker.alive ||
      !defender ||
      !defender.alive ||
      this.getPactBetween(pair.realmA, pair.realmB) ||
      this.getAllianceBetween(pair.realmA, pair.realmB) ||
      this.isSameCoalition(pair.realmA, pair.realmB)
    ) {
      pair.state = 'PEACE';
      pair.countdownSec = 0;
      pair.declaredByRealmId = null;
      this.queuedOrders = this.queuedOrders.filter(
        (q) =>
          !(
            (q.attackerId === pair.realmA && q.targetRealmId === pair.realmB) ||
            (q.attackerId === pair.realmB && q.targetRealmId === pair.realmA)
          )
      );
      this.diplomacyBordersDirty = true;
      return;
    }

    pair.state = 'WAR';
    pair.countdownSec = 0;
    this.diplomacyBordersDirty = true;

    if (attacker.isPlayer || defender.isPlayer) {
      const aiSide = attacker.isPlayer ? defender : attacker;
      aiSide.tradeCharterSec = 0;
      aiSide.culturalExchangeSec = 0;
    }

    const msg =
      defender.isPlayer
        ? `${attacker.name}'s war countdown finished — borders are at WAR!`
        : `${attacker.name} and ${defender.name} are now at WAR!`;
    this.recordDiplomacyEvent(
      'WAR',
      msg,
      [attackerId, defenderId],
      defender.isPlayer || attacker.isPlayer ? 'crimson' : 'gold',
      isDemo
    );

    // Execute queued orders awaiting this war activation (re-resolving stale coordinates if ownership shifted)
    for (let i = this.queuedOrders.length - 1; i >= 0; i--) {
      const q = this.queuedOrders[i];
      if (
        (q.attackerId === pair.realmA && q.targetRealmId === pair.realmB) ||
        (q.attackerId === pair.realmB && q.targetRealmId === pair.realmA)
      ) {
        this.queuedOrders.splice(i, 1);
        let tx = q.targetX;
        let ty = q.targetY;
        const idx = ty * this.gridW + tx;
        if (idx < 0 || idx >= this.totalCells || this.owner[idx] !== q.targetRealmId) {
          const border = this.findBorderCells(q.attackerId, q.targetRealmId);
          if (border.length === 0) continue;
          let bestIdx = border[0];
          let bestD = Infinity;
          for (const bIdx of border) {
            const bx = bIdx % this.gridW;
            const by = (bIdx / this.gridW) | 0;
            const d = (bx - tx) * (bx - tx) + (by - ty) * (by - ty);
            if (d < bestD) {
              bestD = d;
              bestIdx = bIdx;
            }
          }
          tx = bestIdx % this.gridW;
          ty = (bestIdx / this.gridW) | 0;
        }
        this.launchAttack(q.attackerId, tx, ty, q.allocationPct, q.isFocused);
      }
    }

    // Defensive alliances auto-join immediately without countdown (single hop, no cascade)
    if (!suppressDefensiveAllies) {
      const activeAllies = this.alliances
        .filter(
          (a) =>
            a.status === 'ACTIVE' &&
            (a.realmA === defenderId || a.realmB === defenderId)
        )
        .map((a) => (a.realmA === defenderId ? a.realmB : a.realmA));

      for (const allyId of activeAllies) {
        if (allyId === attackerId) continue;
        if (this.isTutorialMode && attacker.isPlayer) continue;
        if (
          this.getPactBetween(allyId, attackerId) ||
          this.getAllianceBetween(allyId, attackerId) ||
          this.isSameCoalition(allyId, attackerId)
        ) {
          continue;
        }
        const ally = this.getRealm(allyId);
        if (!ally || !ally.alive) continue;
        const allyPair = this.getPairState(allyId, attackerId);
        if (allyPair.state === 'WAR' || allyPair.state === 'TRUCE') continue;

        allyPair.state = 'WAR';
        allyPair.declaredByRealmId = allyId;
        allyPair.countdownSec = 0;
        allyPair.warDurationSec = 0;
        allyPair.warExhaustionA = 0;
        allyPair.warExhaustionB = 0;
        allyPair.peaceOfferFromId = null;
        allyPair.hadClaimOnDeclare = false;
        this.queuedOrders = this.queuedOrders.filter(
          (q) =>
            !(
              (q.attackerId === allyId && q.targetRealmId === attackerId) ||
              (q.attackerId === attackerId && q.targetRealmId === allyId)
            )
        );
        this.diplomacyBordersDirty = true;

        if (allyId === 1) {
          this.playerReputation = Math.min(100, this.playerReputation + 8);
        }
        this.recordDiplomacyEvent(
          'ALLIANCE',
          `${ally.name} honors defensive alliance with ${defender.name} and enters WAR against ${attacker.name}!`,
          [allyId, defenderId, attackerId],
          allyId === 1 || attackerId === 1 || defenderId === 1 ? 'crimson' : 'azure',
          isDemo
        );
      }
    }
  }

  public signWhitePeace(realmAId: number, realmBId: number, isDemo = false): boolean {
    const a = this.getRealm(realmAId);
    const b = this.getRealm(realmBId);
    const pair = this.getPairState(realmAId, realmBId);
    if (pair.state !== 'WAR' && pair.state !== 'DECLARED') return false;

    for (let i = this.offensives.length - 1; i >= 0; i--) {
      const o = this.offensives[i];
      if (
        (o.attackerId === realmAId && o.targetOwnerId === realmBId) ||
        (o.attackerId === realmBId && o.targetOwnerId === realmAId)
      ) {
        const atk = this.getRealm(o.attackerId);
        if (atk && atk.alive) {
          atk.troops = Math.min(atk.maxTroops, atk.troops + o.troopsRemaining);
        }
        this.offensives.splice(i, 1);
      }
    }

    this.queuedOrders = this.queuedOrders.filter(
      (q) =>
        !(
          (q.attackerId === realmAId && q.targetRealmId === realmBId) ||
          (q.attackerId === realmBId && q.targetRealmId === realmAId)
        )
    );

    this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
      (d) =>
        !(
          d.kind === 'PEACE_OFFER' &&
          ((d.sourceRealmId === realmAId && d.targetRealmId === realmBId) ||
            (d.sourceRealmId === realmBId && d.targetRealmId === realmAId))
        )
    );

    pair.state = 'TRUCE';
    pair.truceRemainingSec = PEACE_TRUCE_SEC;
    pair.truceReason = 'PEACE';
    pair.declaredByRealmId = null;
    pair.hadClaimOnDeclare = false;
    pair.countdownSec = 0;
    pair.warDurationSec = 0;
    pair.warExhaustionA = 0;
    pair.warExhaustionB = 0;
    pair.peaceOfferFromId = null;
    pair.peaceOfferCooldownSec = 25;
    this.diplomacyBordersDirty = true;

    if (realmAId === 1 || realmBId === 1) {
      this.milestones.suedForPeace = true;
    }

    // Separate peace removes a coalition member from any coalition targeting the other side
    for (let ci = this.coalitions.length - 1; ci >= 0; ci--) {
      const c = this.coalitions[ci];
      if (c.targetRealmId === realmAId && c.memberRealmIds.includes(realmBId)) {
        c.memberRealmIds = c.memberRealmIds.filter((m) => m !== realmBId);
      } else if (c.targetRealmId === realmBId && c.memberRealmIds.includes(realmAId)) {
        c.memberRealmIds = c.memberRealmIds.filter((m) => m !== realmAId);
      }
      if (c.memberRealmIds.length < 2) {
        this.coalitions.splice(ci, 1);
      } else if (!c.memberRealmIds.includes(c.leaderRealmId)) {
        c.leaderRealmId = c.memberRealmIds[0];
      }
    }

    if (a && b) {
      this.recordDiplomacyEvent(
        'PEACE',
        `${a.name} and ${b.name} signed a White Peace (${PEACE_TRUCE_SEC}s truce).`,
        [realmAId, realmBId],
        'emerald',
        isDemo
      );
      if (!isDemo && (a.isPlayer || b.isPlayer)) {
        audioEngine.playPactSigned();
      }
    }
    return true;
  }

  public formAlliance(proposerId: number, targetId: number, isDemo = false): boolean {
    const proposer = this.getRealm(proposerId);
    const target = this.getRealm(targetId);
    if (!proposer || !proposer.alive || !target || !target.alive || proposerId === targetId) {
      return false;
    }
    if (this.getAllianceBetween(proposerId, targetId)) return false;
    const pair = this.getPairState(proposerId, targetId);
    if (pair.state === 'WAR' || pair.state === 'DECLARED') return false;

    const propCount = this.alliances.filter(
      (a) => a.realmA === proposerId || a.realmB === proposerId
    ).length;
    const targetCount = this.alliances.filter(
      (a) => a.realmA === targetId || a.realmB === targetId
    ).length;
    if (propCount >= MAX_PLAYER_ALLIANCES || targetCount >= MAX_PLAYER_ALLIANCES) {
      if (proposer.isPlayer) {
        this.setAlert(
          propCount >= MAX_PLAYER_ALLIANCES
            ? `Maximum ${MAX_PLAYER_ALLIANCES} military alliances allowed.`
            : `${target.name} already holds ${MAX_PLAYER_ALLIANCES} military alliances.`,
          'gold'
        );
      }
      return false;
    }

    // Remove any existing pact & pact-renew dispatch since an Alliance supersedes it with non-aggression
    this.pacts = this.pacts.filter(
      (p) =>
        !(
          (p.realmA === proposerId && p.realmB === targetId) ||
          (p.realmA === targetId && p.realmB === proposerId)
        )
    );
    this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
      (d) =>
        !(
          d.kind === 'PACT_RENEW' &&
          ((d.sourceRealmId === proposerId && d.targetRealmId === targetId) ||
            (d.sourceRealmId === targetId && d.targetRealmId === proposerId))
        )
    );

    this.alliances.push({
      id: this.nextId++,
      realmA: Math.min(proposerId, targetId),
      realmB: Math.max(proposerId, targetId),
      status: 'ACTIVE',
      breakCountdown: 0,
      brokenByRealmId: null,
      formedAtSec: this.elapsedSec,
    });
    this.adjustRelation(targetId, proposerId, 18);
    if (proposerId === 1 || targetId === 1) {
      const playerSide = 1;
      const aiSide = proposerId === 1 ? targetId : proposerId;
      this.setRelation(playerSide, aiSide, Math.max(this.getRelation(playerSide, aiSide), ALLIANCE_MIN_RELATION));
    } else {
      this.adjustRelation(proposerId, targetId, 18);
    }
    this.territoryDirty = true;
    this.diplomacyBordersDirty = true;

    this.recordDiplomacyEvent(
      'ALLIANCE',
      `${proposer.name} and ${target.name} forged a Military Alliance!`,
      [proposerId, targetId],
      'emerald',
      isDemo
    );
    if (!isDemo && (proposer.isPlayer || target.isPlayer)) {
      audioEngine.playPactSigned();
    }
    return true;
  }

  public breakAllianceById(allianceId: number, breakerId = 1, isDemo = false): boolean {
    const al = this.alliances.find((a) => a.id === allianceId);
    if (!al || al.status !== 'ACTIVE') return false;
    if (al.realmA !== breakerId && al.realmB !== breakerId) return false;
    al.status = 'BREAKING';
    al.breakCountdown = ALLIANCE_BREAK_WARNING_SEC;
    al.brokenByRealmId = breakerId;
    const otherId = al.realmA === breakerId ? al.realmB : al.realmA;
    const breaker = this.getRealm(breakerId);
    const other = this.getRealm(otherId);
    this.territoryDirty = true;
    this.diplomacyBordersDirty = true;

    if (!isDemo) {
      for (const r of this.realms) {
        if (r.alive && !r.isPlayer && r.id !== breakerId) {
          this.adjustRelation(r.id, breakerId, -18);
        }
      }
      this.addGrudge(otherId, breakerId, 'BETRAYAL', 32, 300);
      if (breakerId === 1) {
        this.playerReputation = Math.max(-100, this.playerReputation - 20);
      }
      this.recordDiplomacyEvent(
        'ALLIANCE',
        `${breaker?.name ?? 'Realm'} is breaking their Alliance with ${other?.name ?? 'ally'} (${ALLIANCE_BREAK_WARNING_SEC}s notice)!`,
        [breakerId, otherId],
        'crimson',
        isDemo
      );
      if (breakerId === 1 || otherId === 1) audioEngine.playBetrayalHorn();
    }
    return true;
  }

  public callAllyToOffensiveWar(playerId: number, allyId: number, enemyId: number): boolean {
    const player = this.getPlayer();
    const ally = this.getRealm(allyId);
    const enemy = this.getRealm(enemyId);
    if (!player || !ally || !enemy || !ally.alive || !enemy.alive || allyId === enemyId) return false;
    if (!this.hasMilitaryAlliance(playerId, allyId)) {
      this.setAlert(`No active Military Alliance with ${ally.name}.`, 'crimson');
      return false;
    }
    if (!this.areAtWar(playerId, enemyId)) {
      this.setAlert(`You must already be at war with ${enemy.name} to call allies.`, 'crimson');
      return false;
    }
    const allyPair = this.getPairState(allyId, enemyId);
    if (allyPair.state === 'WAR' || allyPair.state === 'DECLARED' || allyPair.state === 'TRUCE') {
      this.setAlert(`${ally.name} is already committed or bound by truce with ${enemy.name}.`, 'gold');
      return false;
    }
    if (
      this.getPactBetween(allyId, enemyId) ||
      this.getAllianceBetween(allyId, enemyId) ||
      this.isSameCoalition(allyId, enemyId)
    ) {
      this.setAlert(`${ally.name} holds a treaty protecting ${enemy.name}.`, 'gold');
      return false;
    }

    const cost = DIPLOMACY_ACTION_COSTS.CALL_ALLY_OFFENSIVE;
    const freeInf = this.godMode.infiniteGold;
    if (!freeInf && player.influence < cost) {
      this.setAlert(`Calling an ally to offense costs ${cost} Influence.`, 'crimson');
      return false;
    }

    const snap = this.buildAiSnapshot(false);
    const allySnap = snap.realmsById.get(allyId);
    const enemySnap = snap.realmsById.get(enemyId);
    if (!allySnap || !enemySnap) return false;

    if (!shouldJoinOffensiveWar(snap, allySnap, enemySnap, this.godMode.forceAcceptPacts)) {
      this.setAlert(`${ally.name} declined to join the offensive against ${enemy.name}.`, 'crimson');
      return false;
    }

    // Allies joining an offensive MUST declare with normal countdown; deduct Influence only after success
    const ok = this.declareWar(allyId, enemyId, undefined, false, false, false);
    if (ok) {
      if (!freeInf) player.influence -= cost;
      this.setAlert(`${ally.name} answered your Call to Arms against ${enemy.name}!`, 'emerald');
      audioEngine.playOrderAttack();
    } else {
      this.setAlert(`${ally.name} cannot declare war on ${enemy.name} right now.`, 'gold');
    }
    return ok;
  }

  private updateDiplomaticPairs(dt: number, isDemo: boolean): void {
    for (const pair of this.diplomaticPairs.values()) {
      if (pair.peaceOfferCooldownSec > 0) {
        pair.peaceOfferCooldownSec = Math.max(0, pair.peaceOfferCooldownSec - dt);
      }

      if (pair.state === 'DECLARED') {
        pair.countdownSec -= dt;
        if (pair.countdownSec <= 0) {
          this.onWarActivated(pair, isDemo);
        }
      } else if (pair.state === 'TRUCE') {
        pair.truceRemainingSec -= dt;
        if (pair.truceRemainingSec <= 0) {
          pair.state = 'PEACE';
          pair.truceRemainingSec = 0;
          pair.truceReason = null;
          pair.declaredByRealmId = null;
          pair.hadClaimOnDeclare = false;
          this.diplomacyBordersDirty = true;
        }
      } else if (pair.state === 'WAR') {
        pair.warDurationSec += dt;
        const realmA = this.getRealm(pair.realmA);
        const realmB = this.getRealm(pair.realmB);
        if (!realmA || !realmA.alive || !realmB || !realmB.alive) {
          pair.state = 'PEACE';
          pair.declaredByRealmId = null;
          pair.hadClaimOnDeclare = false;
          this.diplomacyBordersDirty = true;
          continue;
        }
        const mitA =
          (pair.hadClaimOnDeclare && pair.declaredByRealmId === pair.realmA ? 0.65 : 1.0) *
          (this.hasCivic(realmA, 'military_ordinances') ? 0.72 : 1.0);
        const mitB =
          (pair.hadClaimOnDeclare && pair.declaredByRealmId === pair.realmB ? 0.65 : 1.0) *
          (this.hasCivic(realmB, 'military_ordinances') ? 0.72 : 1.0);
        pair.warExhaustionA = Math.min(100, pair.warExhaustionA + 0.26 * mitA * dt);
        pair.warExhaustionB = Math.min(100, pair.warExhaustionB + 0.26 * mitB * dt);
      }
    }
  }

  private updateAlliances(dt: number, isDemo: boolean): void {
    for (let i = this.alliances.length - 1; i >= 0; i--) {
      const al = this.alliances[i];
      const ra = this.getRealm(al.realmA);
      const rb = this.getRealm(al.realmB);
      if (!ra || !ra.alive || !rb || !rb.alive) {
        this.alliances.splice(i, 1);
        this.territoryDirty = true;
        this.diplomacyBordersDirty = true;
        continue;
      }
      if (al.status === 'ACTIVE') {
        // Check AI's opinion when player is involved so former war/claim modifiers on 1:ai never shatter alliances
        const minRel =
          al.realmA === 1
            ? this.getRelation(al.realmB, 1)
            : al.realmB === 1
              ? this.getRelation(al.realmA, 1)
              : Math.min(this.getRelation(al.realmA, al.realmB), this.getRelation(al.realmB, al.realmA));
        if (minRel < ALLIANCE_BREAK_RELATION) {
          al.status = 'BREAKING';
          al.breakCountdown = ALLIANCE_BREAK_WARNING_SEC;
          al.brokenByRealmId =
            al.realmA === 1
              ? al.realmB
              : al.realmB === 1
                ? al.realmA
                : this.getRelation(al.realmA, al.realmB) < this.getRelation(al.realmB, al.realmA)
                  ? al.realmA
                  : al.realmB;
          this.territoryDirty = true;
          this.diplomacyBordersDirty = true;
          this.recordDiplomacyEvent(
            'ALLIANCE',
            `Alliance between ${ra.name} and ${rb.name} is fracturing (${ALLIANCE_BREAK_WARNING_SEC}s notice)!`,
            [al.realmA, al.realmB],
            'crimson',
            isDemo
          );
        }
      } else {
        al.breakCountdown -= dt;
        if (al.breakCountdown <= 0) {
          const pair = this.getPairState(al.realmA, al.realmB);
          pair.state = 'TRUCE';
          pair.truceRemainingSec = PACT_END_GRACE_SEC;
          pair.truceReason = 'PACT_ENDED';
          this.alliances.splice(i, 1);
          this.territoryDirty = true;
          this.diplomacyBordersDirty = true;
          this.recordDiplomacyEvent(
            'ALLIANCE',
            `Alliance between ${ra.name} and ${rb.name} has dissolved (${PACT_END_GRACE_SEC}s grace truce).`,
            [al.realmA, al.realmB],
            'gold',
            isDemo
          );
        }
      }
    }
  }

  private updateCoalitions(isDemo: boolean): void {
    const snap = this.buildAiSnapshot(isDemo);

    // 1. Dissolve or prune existing coalitions
    for (let i = this.coalitions.length - 1; i >= 0; i--) {
      const c = this.coalitions[i];
      const target = this.getRealm(c.targetRealmId);
      const threat = snap.threatScores.get(c.targetRealmId) ?? 0;
      c.threatScore = threat;

      c.memberRealmIds = c.memberRealmIds.filter((mid) => {
        const m = this.getRealm(mid);
        if (!m || !m.alive || mid === c.targetRealmId) return false;
        if (this.getPactBetween(mid, c.targetRealmId) || this.getAllianceBetween(mid, c.targetRealmId)) {
          return false;
        }
        return true;
      });

      if (!target || !target.alive || threat < 32 || c.memberRealmIds.length < 2) {
        this.coalitions.splice(i, 1);
        this.coalitionCooldownUntil.set(c.targetRealmId, this.elapsedSec + 75);
        this.recordDiplomacyEvent(
          'COALITION',
          `Coalition against ${target?.name ?? 'rival'} has disbanded.`,
          [c.targetRealmId, ...c.memberRealmIds],
          'gold',
          isDemo
        );
      } else if (!c.memberRealmIds.includes(c.leaderRealmId)) {
        c.leaderRealmId = c.memberRealmIds[0];
      }
    }

    // 2. Join or form coalitions against high-threat realms
    for (const target of snap.realms) {
      if (!target.alive) continue;
      if (target.isPlayer && this.isTutorialMode) continue;
      const threat = snap.threatScores.get(target.id) ?? 0;
      if (threat < 52) continue;

      const existing = this.coalitions.find((c) => c.targetRealmId === target.id);
      if (existing) {
        if (existing.memberRealmIds.length < 6) {
          for (const cand of snap.realms) {
            if (existing.memberRealmIds.length >= 6) break;
            if (cand.isPlayer || !cand.alive || existing.memberRealmIds.includes(cand.id)) continue;
            const fightsExisting = existing.memberRealmIds.some((mId) => {
              const p = this.getPairState(cand.id, mId);
              return p.state === 'WAR' || p.state === 'DECLARED';
            });
            if (fightsExisting) continue;
            if (computeCoalitionFearScore(snap, cand, target) >= 24) {
              existing.memberRealmIds.push(cand.id);
            }
          }
        }
        continue;
      }

      if (this.elapsedSec < (this.coalitionCooldownUntil.get(target.id) ?? 0)) {
        continue;
      }

      const fearful: Array<{ id: number; score: number; isDiplomat: boolean }> = [];
      for (const cand of snap.realms) {
        if (cand.isPlayer || !cand.alive || cand.id === target.id) continue;
        const fScore = computeCoalitionFearScore(snap, cand, target);
        if (fScore >= 18) {
          fearful.push({ id: cand.id, score: fScore, isDiplomat: cand.personality === 'Diplomat' });
        }
      }
      if (fearful.length >= 2) {
        fearful.sort((a, b) => {
          if (a.isDiplomat !== b.isDiplomat) return a.isDiplomat ? -1 : 1;
          return b.score - a.score;
        });
        const memberIds: number[] = [];
        for (const f of fearful) {
          if (memberIds.length >= 6) break;
          const fightsMember = memberIds.some((mId) => {
            const p = this.getPairState(f.id, mId);
            return p.state === 'WAR' || p.state === 'DECLARED';
          });
          if (!fightsMember) memberIds.push(f.id);
        }
        if (memberIds.length < 2) continue;
        const leader = this.getRealm(memberIds[0]);
        const newCoal: Coalition = {
          id: this.nextId++,
          targetRealmId: target.id,
          leaderRealmId: memberIds[0],
          memberRealmIds: memberIds,
          formedAtSec: this.elapsedSec,
          threatScore: threat,
          announced: true,
        };
        this.coalitions.push(newCoal);
        const memberNames = memberIds
          .map((id) => this.getRealm(id)?.name)
          .filter((n): n is string => Boolean(n))
          .join(', ');
        this.recordDiplomacyEvent(
          'COALITION',
          `COALITION FORMED: ${memberNames} banded together against ${target.name}!`,
          [target.id, ...memberIds],
          target.isPlayer ? 'crimson' : 'gold',
          isDemo
        );
        if (!isDemo && target.isPlayer) {
          this.queueDiplomaticDispatch({
            kind: 'COALITION_ALERT',
            sourceRealmId: memberIds[0],
            targetRealmId: 1,
            title: 'Grand Coalition Formed Against You',
            subtitle: `${leader?.name ?? 'Rivals'} Rally Neighboring Realms`,
            body: `${memberNames} have formed a defensive coalition in response to your growing realm threat. Each member must still declare war separately before attacking.`,
            choices: [
              { id: 'acknowledge', label: 'Acknowledge Dispatch', effectText: 'Stay alert on threatened borders' },
            ],
          });
          audioEngine.playBetrayalHorn();
        }
      }
    }
  }

  public recomputeFortAura(): void {
    this.fortOwnerMask.fill(0);
    this.outpostOwnerMask.fill(0);
    this.mintOwnerMask.fill(0);
    const fortR2 = FORT_RADIUS * FORT_RADIUS;
    const fortCeil = Math.ceil(FORT_RADIUS);
    const outpostR2 = OUTPOST_RADIUS * OUTPOST_RADIUS;
    const outpostCeil = Math.ceil(OUTPOST_RADIUS);
    const mintR2 = 36; // radius 6
    const mintCeil = 6;

    for (const s of this.structures) {
      if (s.type === 'FORT') {
        for (let dy = -fortCeil; dy <= fortCeil; dy++) {
          for (let dx = -fortCeil; dx <= fortCeil; dx++) {
            if (dx * dx + dy * dy > fortR2) continue;
            const nx = s.x + dx;
            const ny = s.y + dy;
            if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
            const idx = ny * this.gridW + nx;
            if (this.owner[idx] === s.ownerId) {
              this.fortOwnerMask[idx] = s.ownerId;
            }
          }
        }
      } else if (s.type === 'OUTPOST') {
        for (let dy = -outpostCeil; dy <= outpostCeil; dy++) {
          for (let dx = -outpostCeil; dx <= outpostCeil; dx++) {
            if (dx * dx + dy * dy > outpostR2) continue;
            const nx = s.x + dx;
            const ny = s.y + dy;
            if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
            const idx = ny * this.gridW + nx;
            if (this.owner[idx] === s.ownerId) {
              this.outpostOwnerMask[idx] = s.ownerId;
            }
          }
        }
      } else if ((s.type === 'TOWN' || s.type === 'CAPITAL') && s.townUpgrade === 'MINT') {
        for (let dy = -mintCeil; dy <= mintCeil; dy++) {
          for (let dx = -mintCeil; dx <= mintCeil; dx++) {
            if (dx * dx + dy * dy > mintR2) continue;
            const nx = s.x + dx;
            const ny = s.y + dy;
            if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
            const idx = ny * this.gridW + nx;
            if (this.owner[idx] === s.ownerId) {
              this.mintOwnerMask[idx] = s.ownerId;
            }
          }
        }
      }
    }
    this.fortAuraDirty = false;
  }

  public getCellDefenseMultiplier(
    idx: number,
    defenderId: number,
    preSeason?: { winterDefenseBonus: number },
    preDefender?: Realm,
    preFortScale?: number
  ): {
    total: number;
    terrainPct: number;
    fortPct: number;
    outpostDefPct: number;
  } {
    if (this.fortAuraDirty) {
      this.recomputeFortAura();
    }
    const terrain = this.map.terrain[idx] as TerrainType;
    const season = preSeason ?? this.getCalendarInfo().config;
    const winterTerrainExtra =
      season.winterDefenseBonus > 0 &&
      (terrain === TerrainType.Highlands || terrain === TerrainType.Forest)
        ? season.winterDefenseBonus
        : 0;
    const terrainBonus = (TERRAIN_INFO[terrain]?.defenseBonus ?? 0) + winterTerrainExtra;

    let fortBonus = 0;
    if (defenderId > 0 && this.fortOwnerMask[idx] === defenderId) {
      let fortScale = preFortScale;
      if (fortScale === undefined) {
        const defender = preDefender ?? this.getRealm(defenderId);
        fortScale = defender
          ? (this.hasTech(defender, 'masonry_bastions') ? 1.22 : 1.0) *
            (this.hasPolicy(defender, 'march_wardens') ? 1.2 : 1.0) *
            (defender.isPlayer && this.completedLegacies.has('SCIENTIFIC') ? 1.15 : 1.0)
          : 1.0;
      }
      fortBonus = FORT_DEFENSE_BONUS * fortScale;
    }

    const outpostBonus =
      defenderId > 0 && this.outpostOwnerMask[idx] === defenderId ? OUTPOST_DEFENSE_BONUS : 0;
    const mintBonus = defenderId > 0 && this.mintOwnerMask[idx] === defenderId ? 0.2 : 0;

    return {
      total: (1 + terrainBonus) * (1 + fortBonus) * (1 + outpostBonus) * (1 + mintBonus),
      terrainPct: Math.round(terrainBonus * 100),
      fortPct: Math.round((fortBonus + mintBonus) * 100),
      outpostDefPct: Math.round(outpostBonus * 100),
    };
  }

  public evaluateBattleOdds(
    targetX: number,
    targetY: number,
    allocationPct: number
  ): BattleOddsPreview | null {
    const player = this.getPlayer();
    if (!player || !player.alive) return null;
    if (targetX < 0 || targetX >= this.gridW || targetY < 0 || targetY >= this.gridH) return null;

    const idx = targetY * this.gridW + targetX;
    const terrain = this.map.terrain[idx] as TerrainType;
    if (terrain === TerrainType.Ocean) return null;

    const targetOwnerId = this.owner[idx];
    if (targetOwnerId === player.id) return null;

    let borderContactCount = 0;
    let avgTerrainBonus = 0;
    let maxFortPct = 0;
    const sampleRadius = 14;

    const season = this.getCalendarInfo().config;
    const targetRealm = targetOwnerId > 0 ? this.getRealm(targetOwnerId) : undefined;

    for (let dy = -sampleRadius; dy <= sampleRadius; dy++) {
      for (let dx = -sampleRadius; dx <= sampleRadius; dx++) {
        const nx = targetX + dx;
        const ny = targetY + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        const nIdx = ny * this.gridW + nx;
        if (this.owner[nIdx] !== targetOwnerId) continue;

        const touchesPlayer =
          (nx > 0 && this.owner[nIdx - 1] === player.id) ||
          (nx < this.gridW - 1 && this.owner[nIdx + 1] === player.id) ||
          (ny > 0 && this.owner[nIdx - this.gridW] === player.id) ||
          (ny < this.gridH - 1 && this.owner[nIdx + this.gridW] === player.id);
        if (touchesPlayer) {
          borderContactCount++;
          const def = this.getCellDefenseMultiplier(nIdx, targetOwnerId, season, targetRealm);
          avgTerrainBonus += def.terrainPct;
          if (def.fortPct > maxFortPct) maxFortPct = def.fortPct;
        }
      }
    }

    if (borderContactCount === 0) {
      const spatial = this.getCachedSpatialData();
      const canTouchTarget =
        targetOwnerId === 0
          ? (spatial.neutralBordersByRealm.get(player.id)?.length ?? 0) > 0
          : Boolean(spatial.neighborsByRealm.get(player.id)?.has(targetOwnerId));
      if (!canTouchTarget) return null;

      const knownBorder =
        targetOwnerId === 0
          ? spatial.neutralBordersByRealm.get(player.id)
          : spatial.rivalBordersByPair.get(`${player.id}:${targetOwnerId}`);
      if (knownBorder && knownBorder.length > 0) {
        const sampleLen = Math.min(28, knownBorder.length);
        for (let k = 0; k < sampleLen; k++) {
          const cellIdx = knownBorder[k];
          borderContactCount++;
          const def = this.getCellDefenseMultiplier(cellIdx, targetOwnerId, season, targetRealm);
          avgTerrainBonus += def.terrainPct;
          if (def.fortPct > maxFortPct) maxFortPct = def.fortPct;
        }
      }
    }

    if (borderContactCount === 0) return null;

    const committedTroops = Math.max(10, Math.floor(player.troops * allocationPct));
    const cellDef = this.getCellDefenseMultiplier(idx, targetOwnerId, season, targetRealm);
    const terrainPct =
      borderContactCount > 0
        ? Math.round((avgTerrainBonus / borderContactCount + cellDef.terrainPct) * 0.5)
        : cellDef.terrainPct;
    const fortPct = Math.max(maxFortPct, cellDef.fortPct);
    const totalDefenseMult =
      (1 + terrainPct / 100) * (1 + fortPct / 100) * (1 + cellDef.outpostDefPct / 100);

    // Check attacker micro bonuses matching processOffensives (Corridor + Outpost + Claim + Legacy + Stability)
    let attackerCorridorBonusPct = 0;
    const corridor = this.findCorridorCovering(player.id, targetX, targetY);
    if (corridor) {
      const { dist } = pointToSegmentDist(
        targetX,
        targetY,
        corridor.startX,
        corridor.startY,
        corridor.endX,
        corridor.endY
      );
      if (dist <= CORRIDOR_WIDTH) {
        attackerCorridorBonusPct = Math.round(CORRIDOR_ATTACK_BONUS * 100);
      }
    }
    const attackerOutpostBonusPct = this.hasFriendlyOutpostNear(player.id, targetX, targetY)
      ? Math.round(OUTPOST_ATTACK_BONUS * 100)
      : 0;
    const claimAtkMult = targetOwnerId > 0 && this.getClaimSec(player.id, targetOwnerId) > 0 ? 1.1 : 1.0;
    const legAtkMult = this.completedLegacies.has('MILITARY') ? 1.12 : 1.0;
    const stabAtkMult = player.stability < 45 ? (player.stability < 25 ? 0.8 : 0.9) : 1.0;
    const attackerPunchMult =
      (1 + attackerCorridorBonusPct / 100) *
      (1 + attackerOutpostBonusPct / 100) *
      claimAtkMult *
      legAtkMult *
      stabAtkMult;

    const canRaidCaravan = this.caravans.some(
      (c) =>
        c.ownerId !== player.id &&
        this.areAtWar(player.id, c.ownerId) &&
        Math.hypot(c.x - targetX, c.y - targetY) < 9
    );

    if (targetOwnerId === 0) {
      return {
        valid: true,
        targetX,
        targetY,
        targetOwnerId: 0,
        targetName: 'Unclaimed Frontier',
        committedTroops,
        defenderLocalStrength: Math.round(16.5 * totalDefenseMult),
        terrain,
        terrainLabel: TERRAIN_INFO[terrain].label,
        terrainDefensePct: terrainPct,
        fortDefensePct: 0,
        garrisonTroopsBlocking: 0,
        enemyRegimentTroops: 0,
        attackerCorridorBonusPct,
        attackerOutpostBonusPct,
        totalDefenseMult,
        verdict: 'UNCLAIMED',
        estimatedRatioText: `~${Math.max(4, Math.round((committedTroops * attackerPunchMult) / (16.5 * totalDefenseMult)))} tiles`,
        borderContactCount,
        canRaidCaravan: false,
      };
    }

    const defender = this.getRealm(targetOwnerId);
    if (!defender) return null;

    if (this.phase === 'PLAYING' && !this.milestones.checkedOddsOrPact) {
      this.milestones.checkedOddsOrPact = true;
    }

    const alliance = this.getAllianceBetween(player.id, defender.id);
    if (alliance) {
      return {
        valid: true,
        targetX,
        targetY,
        targetOwnerId: defender.id,
        targetName: defender.name,
        committedTroops,
        defenderLocalStrength: Math.round(defender.troops),
        terrain,
        terrainLabel: TERRAIN_INFO[terrain].label,
        terrainDefensePct: terrainPct,
        fortDefensePct: fortPct,
        garrisonTroopsBlocking: 0,
        enemyRegimentTroops: 0,
        attackerCorridorBonusPct,
        attackerOutpostBonusPct,
        totalDefenseMult,
        verdict: 'ALLIANCE',
        estimatedRatioText:
          alliance.status === 'ACTIVE'
            ? 'Allied Realm'
            : `Breaking ${Math.ceil(alliance.breakCountdown)}s`,
        borderContactCount,
        canRaidCaravan: false,
        isAllied: true,
        pactWarningText:
          alliance.status === 'ACTIVE'
            ? 'Military Ally — mutual defense & trade'
            : `Alliance breaking — ${Math.ceil(alliance.breakCountdown)}s notice`,
      };
    }

    const pact = this.isPactBlockingAttack(player.id, defender.id);
    if (pact) {
      return {
        valid: true,
        targetX,
        targetY,
        targetOwnerId: defender.id,
        targetName: defender.name,
        committedTroops,
        defenderLocalStrength: Math.round(defender.troops),
        terrain,
        terrainLabel: TERRAIN_INFO[terrain].label,
        terrainDefensePct: terrainPct,
        fortDefensePct: fortPct,
        garrisonTroopsBlocking: 0,
        enemyRegimentTroops: 0,
        attackerCorridorBonusPct,
        attackerOutpostBonusPct,
        totalDefenseMult,
        verdict: pact.status === 'ACTIVE' ? 'ALLY_PACT' : 'PACT_BREAKING',
        estimatedRatioText:
          pact.status === 'ACTIVE'
            ? `Pact ${Math.ceil(pact.remainingSec)}s`
            : `Ends in ${Math.ceil(pact.breakCountdown)}s`,
        borderContactCount,
        canRaidCaravan: false,
        pactWarningText:
          pact.status === 'ACTIVE'
            ? `Active Pact — select Pact (9) to break (${PACT_BREAK_WARNING_SEC}s warning)`
            : `Pact breaking — ${PACT_END_GRACE_SEC}s grace truce follows (${Math.ceil(pact.breakCountdown)}s left)`,
      };
    }

    if (targetOwnerId > 0) {
      const check = this.canAttackRealm(player.id, targetOwnerId);
      if (!check.ok && !check.counterAttack) {
        if (check.reason === 'AT_PEACE' || check.reason === 'TRUCE') {
          const pair = this.getPairState(player.id, targetOwnerId);
          return {
            valid: true,
            targetX,
            targetY,
            targetOwnerId: defender.id,
            targetName: defender.name,
            committedTroops,
            defenderLocalStrength: Math.round(defender.troops),
            terrain,
            terrainLabel: TERRAIN_INFO[terrain].label,
            terrainDefensePct: terrainPct,
            fortDefensePct: fortPct,
            garrisonTroopsBlocking: 0,
            enemyRegimentTroops: 0,
            attackerCorridorBonusPct,
            attackerOutpostBonusPct,
            totalDefenseMult,
            verdict: check.reason === 'TRUCE' ? 'TRUCE' : 'PEACE_CONFIRM',
            estimatedRatioText:
              check.reason === 'TRUCE'
                ? `Truce ${Math.ceil(pair.truceRemainingSec)}s`
                : `War Declare ${this.diffConfig.warDeclareCountdownSec}s`,
            borderContactCount,
            canRaidCaravan: false,
            diplomaticState: pair.state,
            truceRemainingSec: pair.truceRemainingSec,
            hasClaim: this.getClaimSec(player.id, defender.id) > 0,
            aiIntentNote: this.getIntentNoteForPlayer(defender.id),
            grudgeNote: this.getGrudgeNote(defender.id, player.id),
            pactWarningText:
              check.reason === 'TRUCE'
                ? pair.truceReason === 'PACT_ENDED'
                  ? `Post-pact truce active (${Math.ceil(pair.truceRemainingSec)}s)`
                  : `Peace truce active (${Math.ceil(pair.truceRemainingSec)}s)`
                : `At Peace — click/drag to declare war (${this.diffConfig.warDeclareCountdownSec}s countdown)`,
          };
        }
        if (check.reason === 'COALITION') {
          return {
            valid: true,
            targetX,
            targetY,
            targetOwnerId: defender.id,
            targetName: defender.name,
            committedTroops,
            defenderLocalStrength: Math.round(defender.troops),
            terrain,
            terrainLabel: TERRAIN_INFO[terrain].label,
            terrainDefensePct: terrainPct,
            fortDefensePct: fortPct,
            garrisonTroopsBlocking: 0,
            enemyRegimentTroops: 0,
            attackerCorridorBonusPct,
            attackerOutpostBonusPct,
            totalDefenseMult,
            verdict: 'COALITION',
            estimatedRatioText: 'Coalition Partner',
            borderContactCount,
            canRaidCaravan: false,
            isAllied: true,
            pactWarningText: 'Shared Coalition partner — cannot attack while united.',
          };
        }
        if (check.reason === 'WAR_COUNTDOWN') {
          const pair = this.getPairState(player.id, defender.id);
          return {
            valid: true,
            targetX,
            targetY,
            targetOwnerId: defender.id,
            targetName: defender.name,
            committedTroops,
            defenderLocalStrength: Math.round(defender.troops),
            terrain,
            terrainLabel: TERRAIN_INFO[terrain].label,
            terrainDefensePct: terrainPct,
            fortDefensePct: fortPct,
            garrisonTroopsBlocking: 0,
            enemyRegimentTroops: 0,
            attackerCorridorBonusPct,
            attackerOutpostBonusPct,
            totalDefenseMult,
            verdict: 'WAR_DECLARED',
            estimatedRatioText: `War in ${Math.ceil(pair.countdownSec)}s`,
            borderContactCount,
            canRaidCaravan: false,
            diplomaticState: 'DECLARED',
            warDeclareCountdownSec: pair.countdownSec,
            hasClaim: this.getClaimSec(player.id, defender.id) > 0,
            aiIntentNote: this.getIntentNoteForPlayer(defender.id),
            grudgeNote: this.getGrudgeNote(defender.id, player.id),
            pactWarningText: `War declared — hostilities open in ${Math.ceil(pair.countdownSec)}s`,
          };
        }
      }
    }

    const blockingGarrison = this.findDefendingGarrisonForCell(defender.id, targetX, targetY);
    const garrisonTroopsBlocking = blockingGarrison ? Math.floor(blockingGarrison.stationedTroops) : 0;

    const enemyRegs = this.findEnemyRegimentsNear(defender.id, targetX, targetY, 5.0);
    const leadReg = enemyRegs.length > 0 ? enemyRegs[0] : null;
    const enemyRegimentTroops = Math.floor(enemyRegs.reduce((sum, r) => sum + r.troops, 0));

    const garScale = this.getGarrisonTechScale(defender);
    const garMult = blockingGarrison ? 1 + GARRISON_DEFENSE_BONUS * garScale : 1.0;
    const regMult = leadReg
      ? REGIMENT_SPECS[leadReg.unitClass].defenseMult * (1 + leadReg.entrenchProgress * 0.45)
      : 1.0;
    const defenderFrontShare = Math.min(0.82, 0.32 + borderContactCount * 0.013);
    const defenderEffective = Math.max(
      45,
      (defender.troops * defenderFrontShare +
        garrisonTroopsBlocking * garMult +
        enemyRegimentTroops * regMult) *
        totalDefenseMult
    );
    const effectiveAttack = committedTroops * attackerPunchMult;
    const ratio = effectiveAttack / defenderEffective;

    let verdict: OddsVerdict;
    if (ratio >= 1.65) verdict = 'DECISIVE';
    else if (ratio >= 1.1) verdict = 'FAVORED';
    else if (ratio >= 0.78) verdict = 'EVEN';
    else if (ratio >= 0.45) verdict = 'RISKY';
    else verdict = 'SUICIDAL';

    return {
      valid: true,
      targetX,
      targetY,
      targetOwnerId: defender.id,
      targetName: defender.name,
      committedTroops,
      defenderLocalStrength: Math.round(defenderEffective),
      terrain,
      terrainLabel: TERRAIN_INFO[terrain].label,
      terrainDefensePct: terrainPct,
      fortDefensePct: fortPct,
      garrisonTroopsBlocking,
      enemyRegimentTroops,
      attackerCorridorBonusPct,
      attackerOutpostBonusPct,
      totalDefenseMult,
      verdict,
      estimatedRatioText: `${ratio.toFixed(2)} : 1`,
      borderContactCount,
      canRaidCaravan,
      diplomaticState: this.getPairState(player.id, defender.id).state,
      hasClaim: this.getClaimSec(player.id, defender.id) > 0,
      aiIntentNote: this.getIntentNoteForPlayer(defender.id),
      grudgeNote: this.getGrudgeNote(defender.id, player.id),
    };
  }

  public resolveAttackTarget(
    attackerId: number,
    targetX: number,
    targetY: number,
    dragStart?: { x: number; y: number } | null
  ): { x: number; y: number; snapped: boolean } | null {
    const inBounds = (x: number, y: number) => x >= 0 && x < this.gridW && y >= 0 && y < this.gridH;

    // 1. Exact tile is already valid non-player land
    if (inBounds(targetX, targetY)) {
      const idx = targetY * this.gridW + targetX;
      if (this.map.terrain[idx] !== TerrainType.Ocean && this.owner[idx] !== attackerId) {
        return { x: targetX, y: targetY, snapped: false };
      }
    }

    // 2. If dragging an attack arrow that overshot into Ocean or back into own land,
    // walk back along the spearhead segment to find the hostile/neutral land it pierced.
    if (dragStart) {
      const dx = targetX - dragStart.x;
      const dy = targetY - dragStart.y;
      const len = Math.hypot(dx, dy);
      if (len >= 1) {
        const steps = Math.ceil(len * 2);
        for (let s = 1; s <= steps; s++) {
          const t = 1 - s / steps;
          const sx = Math.round(dragStart.x + dx * t);
          const sy = Math.round(dragStart.y + dy * t);
          if (!inBounds(sx, sy)) continue;
          const idx = sy * this.gridW + sx;
          if (this.map.terrain[idx] !== TerrainType.Ocean && this.owner[idx] !== attackerId) {
            return { x: sx, y: sy, snapped: true };
          }
        }
      }
    }

    // 3. Smoothed border / coastline forgiveness: snap within 2 cells ONLY if the cursor
    // landed on Ocean OR on an attacker border cell right next to a valid target.
    if (inBounds(targetX, targetY)) {
      const cursorIdx = targetY * this.gridW + targetX;
      const onOcean = this.map.terrain[cursorIdx] === TerrainType.Ocean;
      const maxR = onOcean ? 2.2 : 1.5;
      let bestX = -1;
      let bestY = -1;
      let bestD = maxR + 0.01;
      const rCeil = Math.ceil(maxR);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          if (dx === 0 && dy === 0) continue;
          const d = Math.hypot(dx, dy);
          if (d >= bestD) continue;
          const nx = targetX + dx;
          const ny = targetY + dy;
          if (!inBounds(nx, ny)) continue;
          const nIdx = ny * this.gridW + nx;
          if (this.map.terrain[nIdx] === TerrainType.Ocean) continue;
          if (this.owner[nIdx] === attackerId) continue;
          bestD = d;
          bestX = nx;
          bestY = ny;
        }
      }
      if (bestX >= 0) {
        return { x: bestX, y: bestY, snapped: true };
      }
    }

    return null;
  }

  public launchAttack(
    attackerId: number,
    targetX: number,
    targetY: number,
    allocationPct: number,
    isFocused: boolean,
    dragStart?: { x: number; y: number } | null
  ): boolean {
    const attacker = this.getRealm(attackerId);
    if (!attacker || !attacker.alive) return false;

    const resolved = this.resolveAttackTarget(attackerId, targetX, targetY, dragStart);
    if (!resolved) return false;
    targetX = resolved.x;
    targetY = resolved.y;

    const idx = targetY * this.gridW + targetX;
    if (this.map.terrain[idx] === TerrainType.Ocean) return false;
    const targetOwnerId = this.owner[idx];
    if (targetOwnerId === attackerId) return false;

    if (targetOwnerId > 0) {
      const check = this.canAttackRealm(attackerId, targetOwnerId);
      if (check.counterAttack) {
        this.escalateCounterAttackToWar(attackerId, targetOwnerId, false);
      } else if (!check.ok) {
        if (attacker.isPlayer) {
          if (check.reason === 'PACT') {
            this.setAlert(
              `Active Pact! Press 9 (Pact) and click them to begin the ${PACT_BREAK_WARNING_SEC}s break notice.`,
              'crimson'
            );
          } else if (check.reason === 'PACT_BREAKING') {
            this.setAlert(
              `Pact breaking — ${Math.ceil(check.remainingSec ?? 0)}s notice + ${PACT_END_GRACE_SEC}s grace remaining.`,
              'crimson'
            );
          } else if (check.reason === 'ALLIANCE') {
            this.setAlert('Allied realm — break your Alliance in the Council first.', 'crimson');
          } else if (check.reason === 'COALITION') {
            this.setAlert('Coalition partner — cannot attack united Coalition members.', 'crimson');
          } else if (check.reason === 'WAR_COUNTDOWN') {
            this.setAlert(
              `War declared — hostilities unlock in ${Math.ceil(check.remainingSec ?? 0)}s.`,
              'gold'
            );
          } else if (check.reason === 'TRUCE') {
            this.setAlert(
              `Truce active (${Math.ceil(check.remainingSec ?? 0)}s remaining).`,
              'gold'
            );
          } else if (check.reason === 'AT_PEACE') {
            this.setAlert('At peace — declare war first before ordering an attack.', 'gold');
          }
        }
        return false;
      }
    }

    const frontier = this.findBorderCells(attackerId, targetOwnerId);
    if (frontier.length === 0) {
      if (attacker.isPlayer) {
        this.setAlert(
          'No land border here. Build a Coastal Port (8) to launch a naval fleet!',
          'azure'
        );
      }
      return false;
    }

    const commit = Math.floor(attacker.troops * Math.max(0.08, Math.min(0.85, allocationPct)));
    if (commit < 15) return false;

    attacker.troops -= commit;

    const corridor = this.findCorridorCovering(attackerId, targetX, targetY);

    const existing = this.offensives.find(
      (o) => o.attackerId === attackerId && o.targetOwnerId === targetOwnerId
    );
    if (existing) {
      existing.troopsRemaining += commit;
      existing.initialTroops += commit;
      existing.focusX = targetX;
      existing.focusY = targetY;
      existing.isFocused = isFocused || existing.isFocused || corridor !== null;
      if (corridor) existing.corridorId = corridor.id;
    } else {
      this.offensives.push({
        id: this.nextId++,
        attackerId,
        targetOwnerId,
        troopsRemaining: commit,
        initialTroops: commit,
        focusX: targetX,
        focusY: targetY,
        isFocused: isFocused || corridor !== null,
        age: 0,
        frontierCells: frontier,
        corridorId: corridor ? corridor.id : null,
      });
    }

    if (attacker.isPlayer) {
      this.milestones.expanded = true;
      if (targetOwnerId > 0) {
        const defender = this.getRealm(targetOwnerId);
        if (defender) {
          this.adjustRelation(targetOwnerId, attackerId, -12);
          defender.tradeCharterSec = 0;
          defender.culturalExchangeSec = 0;
        }
      }
      audioEngine.playOrderAttack();
    } else if (targetOwnerId === 1) {
      this.adjustRelation(attackerId, 1, -10);
      attacker.tradeCharterSec = 0;
      attacker.culturalExchangeSec = 0;
    } else if (targetOwnerId > 1) {
      this.adjustRelation(targetOwnerId, attackerId, -10);
    }
    return true;
  }

  public findBorderCells(attackerId: number, targetOwnerId: number): number[] {
    const result: number[] = [];
    for (let y = 0; y < this.gridH; y++) {
      const row = y * this.gridW;
      for (let x = 0; x < this.gridW; x++) {
        const idx = row + x;
        if (this.owner[idx] !== targetOwnerId) continue;
        if (this.map.terrain[idx] === TerrainType.Ocean) continue;
        if (
          (x > 0 && this.owner[idx - 1] === attackerId) ||
          (x < this.gridW - 1 && this.owner[idx + 1] === attackerId) ||
          (y > 0 && this.owner[idx - this.gridW] === attackerId) ||
          (y < this.gridH - 1 && this.owner[idx + this.gridW] === attackerId)
        ) {
          result.push(idx);
        }
      }
    }
    return result;
  }

  public canPlaceStructure(
    ownerId: number,
    type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST',
    x: number,
    y: number
  ): { ok: boolean; reason?: string } {
    const realm = this.getRealm(ownerId);
    if (!realm || !realm.alive) return { ok: false, reason: 'Realm inactive' };
    if (x < 0 || x >= this.gridW || y < 0 || y >= this.gridH) return { ok: false, reason: 'Out of map' };

    const idx = y * this.gridW + x;
    if (this.owner[idx] !== ownerId) return { ok: false, reason: 'Must place on your territory' };
    if (this.map.terrain[idx] === TerrainType.Ocean) {
      return { ok: false, reason: 'Cannot build on sea' };
    }

    const cost = this.getEffectiveStructureCost(realm, type);
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (!freeGold && realm.gold < cost) return { ok: false, reason: `Needs ${cost}g` };

    if (type === 'GARRISON' && !freeTroops && realm.troops < 90) {
      return { ok: false, reason: 'Needs at least 90 reserve troops to station' };
    }

    if (type === 'PORT' && this.map.isCoast[idx] !== 1) {
      return { ok: false, reason: 'Ports must be placed on a glowing shoreline tile' };
    }

    const minSpacing =
      type === 'TOWN' ? 5.5 : type === 'FORT' ? 5.0 : type === 'OUTPOST' ? 4.0 : 4.5;
    for (const s of this.structures) {
      if (s.ownerId === ownerId && Math.hypot(s.x - x, s.y - y) < minSpacing) {
        return { ok: false, reason: 'Too close to an existing structure' };
      }
    }

    return { ok: true };
  }

  public resolveStructureCell(
    ownerId: number,
    type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST',
    x: number,
    y: number
  ): { x: number; y: number; snapped: boolean; ok: boolean; reason?: string } {
    const direct = this.canPlaceStructure(ownerId, type, x, y);
    if (direct.ok) {
      return { x, y, snapped: false, ok: true };
    }

    const realm = this.getRealm(ownerId);
    if (!realm || !realm.alive) return { x, y, snapped: false, ...direct };
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (!freeGold && realm.gold < this.getEffectiveStructureCost(realm, type)) {
      return { x, y, snapped: false, ...direct };
    }
    if (type === 'GARRISON' && !freeTroops && realm.troops < 90) {
      return { x, y, snapped: false, ...direct };
    }

    const maxR = type === 'PORT' ? 3.5 : 2.2;
    const rCeil = Math.ceil(maxR);
    let bestX = x;
    let bestY = y;
    let bestD = maxR + 0.01;
    let found = false;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx === 0 && dy === 0) continue;
        const d = Math.hypot(dx, dy);
        if (d >= bestD) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (this.canPlaceStructure(ownerId, type, nx, ny).ok) {
          bestD = d;
          bestX = nx;
          bestY = ny;
          found = true;
        }
      }
    }
    if (found) {
      return { x: bestX, y: bestY, snapped: true, ok: true };
    }
    return { x, y, snapped: false, ...direct };
  }

  public buildStructure(
    ownerId: number,
    type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST',
    x: number,
    y: number,
    allocationPct = 0.35
  ): Structure | null {
    const resolved = this.resolveStructureCell(ownerId, type, x, y);
    if (!resolved.ok) {
      const r = this.getRealm(ownerId);
      if (r?.isPlayer && resolved.reason) {
        this.setAlert(resolved.reason, 'crimson');
      }
      return null;
    }
    x = resolved.x;
    y = resolved.y;

    const realm = this.getRealm(ownerId)!;
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (!freeGold) {
      realm.gold -= this.getEffectiveStructureCost(realm, type);
    }

    let stationed = 0;
    if (type === 'GARRISON') {
      stationed = freeTroops
        ? 1400
        : Math.min(
            1400,
            Math.max(80, Math.floor(realm.troops * Math.max(0.15, Math.min(0.65, allocationPct))))
          );
      if (!freeTroops) {
        realm.troops = Math.max(0, realm.troops - stationed);
      }
    }

    const s = this.addStructure(type, ownerId, x, y, stationed);
    this.recomputeRealmCap(realm);

    if (type === 'FORT') realm.fortsBuilt++;

    if (realm.isPlayer) {
      if (type === 'TOWN') {
        this.milestones.builtTown = true;
        this.addCallout(x, y - 2, 'TOWN FOUNDED', '#E5A93C');
        this.setAlert('Town founded! Gold caravans will now travel between your towns.', 'gold');
        audioEngine.playBuildStructure('TOWN');
      } else if (type === 'FORT') {
        this.milestones.builtFortOrPort = true;
        this.addCallout(x, y - 2, 'FORT +65% DEF', '#60A5FA');
        this.setAlert('Border Fort constructed — nearby tiles gain +65% defense.', 'azure');
        audioEngine.playBuildStructure('FORT');
      } else if (type === 'PORT') {
        this.milestones.builtFortOrPort = true;
        this.clearAllSelections();
        this.selectedPortId = s.id;
        this.addCallout(x, y - 2, 'PORT BUILT', '#38BDF8');
        this.setAlert(
          'Port built & selected! Click any distant shore to set a Naval Rally Waypoint. Ports also dispatch Sea Trade Convoys.',
          'azure'
        );
        audioEngine.playBuildStructure('PORT');
      } else if (type === 'GARRISON') {
        this.milestones.builtGarrisonOrOutpost = true;
        this.setSelectedGarrisons([s.id]);
        this.addCallout(x, y - 2, `GARRISON ${stationed}`, '#34D399');
        this.setAlert(
          `Forward Garrison stationed (${stationed} troops, +35% entrenched). Click it to Reinforce, Sortie, or Recall.`,
          'emerald'
        );
        audioEngine.playBuildStructure('FORT');
      } else if (type === 'OUTPOST') {
        this.milestones.builtGarrisonOrOutpost = true;
        this.addCallout(x, y - 2, 'OUTPOST 2m (+25% ATK)', '#F59E0B');
        this.setAlert(
          'Temporary Outpost deployed (2m) — forward Supply Depot +25% attack surge and +20% cover!',
          'gold'
        );
        audioEngine.playBuildStructure('TOWN');
      }
      this.spawnParticles(
        x,
        y,
        type === 'PORT' ? '#38BDF8' : type === 'GARRISON' ? '#34D399' : '#E5A93C',
        14
      );
    }
    return s;
  }

  public findPlayerPortNear(x: number, y: number, radius = 3.8): Structure | null {
    const player = this.getPlayer();
    if (!player) return null;
    let best: Structure | null = null;
    let bestD = radius;
    for (const s of this.structures) {
      if (s.ownerId === player.id && s.type === 'PORT') {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= bestD) {
          bestD = d;
          best = s;
        }
      }
    }
    return best;
  }

  public setPortRallyWaypoint(portId: number, targetX: number, targetY: number): boolean {
    const port = this.structures.find((s) => s.id === portId && s.type === 'PORT');
    if (!port) return false;

    let bestX = -1;
    let bestY = -1;
    let bestD = 999;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = targetX + dx;
        const ny = targetY + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        const idx = ny * this.gridW + nx;
        if (this.map.isCoast[idx] === 1 && this.owner[idx] !== port.ownerId) {
          const d = Math.hypot(dx, dy);
          if (d < bestD) {
            bestD = d;
            bestX = nx;
            bestY = ny;
          }
        }
      }
    }

    if (bestX === -1) {
      const owner = this.getRealm(port.ownerId);
      if (owner?.isPlayer) {
        this.setAlert('Click an enemy or neutral shoreline to pin the Naval Rally Waypoint.', 'azure');
      }
      return false;
    }

    if (Math.hypot(bestX - port.x, bestY - port.y) < 6) {
      const owner = this.getRealm(port.ownerId);
      if (owner?.isPlayer) {
        this.setAlert('Pick a distant shore across water for your Naval Rally Waypoint.', 'azure');
      }
      return false;
    }

    port.rallyX = bestX;
    port.rallyY = bestY;
    const owner = this.getRealm(port.ownerId);
    if (owner?.isPlayer) {
      this.milestones.builtFortOrPort = true;
      this.addCallout(bestX, bestY - 2, 'RALLY SET', '#38BDF8');
      this.setAlert(
        'Naval Rally Waypoint pinned! Press Launch Fleet (F) or click the waypoint to sail.',
        'azure'
      );
      audioEngine.playUiClick();
    }
    return true;
  }

  public launchFleetFromPort(portId: number, allocationPct: number): boolean {
    const port = this.structures.find((s) => s.id === portId && s.type === 'PORT');
    if (!port || port.rallyX === null || port.rallyY === null) return false;
    if (port.fleetCooldown > 0) return false;

    const owner = this.getRealm(port.ownerId);
    if (!owner || !owner.alive) return false;

    const targetIdx = port.rallyY * this.gridW + port.rallyX;
    const targetOwnerId = this.owner[targetIdx];
    if (targetOwnerId === owner.id) {
      if (owner.isPlayer) {
        this.setAlert(
          'Target rally lies inside your own territory — set a hostile or neutral shore.',
          'gold'
        );
      }
      return false;
    }
    if (targetOwnerId > 0) {
      const check = this.canAttackRealm(owner.id, targetOwnerId);
      if (check.counterAttack) {
        this.escalateCounterAttackToWar(owner.id, targetOwnerId, false);
      } else if (!check.ok) {
        if (owner.isPlayer) {
          const targetRealm = this.getRealm(targetOwnerId);
          this.setAlert(
            `Declare War on ${targetRealm?.name ?? 'that realm'} before invading their coast!`,
            'crimson'
          );
        }
        return false;
      }
    }

    const freeGold = owner.isPlayer && this.godMode.infiniteGold;
    const freeTroops = owner.isPlayer && this.godMode.infiniteTroops;
    const instantCd = owner.isPlayer && this.godMode.instantCooldowns;

    if (!freeGold && owner.gold < STRUCTURE_COSTS.FLEET) {
      if (owner.isPlayer) {
        this.setAlert(`Launching a fleet costs ${STRUCTURE_COSTS.FLEET}g.`, 'crimson');
      }
      return false;
    }

    const commit = freeTroops
      ? Math.max(450, Math.floor(owner.maxTroops * 0.25))
      : Math.floor(owner.troops * Math.max(0.12, Math.min(0.75, allocationPct)));
    if (!freeTroops && commit < 55) {
      if (owner.isPlayer) {
        this.setAlert('Need at least 55 troops allocated to launch an invasion fleet.', 'crimson');
      }
      return false;
    }

    if (!freeGold) owner.gold -= STRUCTURE_COSTS.FLEET;
    if (!freeTroops) owner.troops -= commit;
    owner.fleetsLaunched++;
    port.fleetCooldown = instantCd ? 0 : 4.5;

    const dist = Math.hypot(port.rallyX - port.x, port.rallyY - port.y);
    const navalSpeedMult = this.hasTech(owner, 'cartography_carracks') ? 1.3 : 1.0;
    const duration = Math.max(2.6, Math.min(15.0, (dist * 0.16) / navalSpeedMult));

    this.fleets.push({
      id: this.nextId++,
      ownerId: owner.id,
      fromPortId: port.id,
      startX: port.x,
      startY: port.y,
      targetX: port.rallyX,
      targetY: port.rallyY,
      x: port.x,
      y: port.y,
      progress: 0,
      duration,
      troops: commit,
    });

    if (owner.isPlayer) {
      this.milestones.builtFortOrPort = true;
      this.spawnParticles(port.x, port.y, '#38BDF8', 12);
      this.addCallout(port.x, port.y - 2, `FLEET ${commit}`, '#38BDF8');
      this.setAlert(`Fleet dispatched (${commit} troops · ETA ${duration.toFixed(1)}s).`, 'azure');
      audioEngine.playFleetLaunch();
    }
    return true;
  }

  public resolveDiplomacyTarget(
    playerId: number,
    targetX: number,
    targetY: number
  ): { x: number; y: number; ownerId: number } | null {
    const inBounds = (x: number, y: number) => x >= 0 && x < this.gridW && y >= 0 && y < this.gridH;
    if (inBounds(targetX, targetY)) {
      const o = this.owner[targetY * this.gridW + targetX];
      if (o > 0 && o !== playerId) return { x: targetX, y: targetY, ownerId: o };
    }
    let bestX = -1;
    let bestY = -1;
    let bestO = 0;
    let bestD = 3.1;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dy);
        if (d >= bestD) continue;
        const nx = targetX + dx;
        const ny = targetY + dy;
        if (!inBounds(nx, ny)) continue;
        const o = this.owner[ny * this.gridW + nx];
        if (o > 0 && o !== playerId) {
          bestD = d;
          bestX = nx;
          bestY = ny;
          bestO = o;
        }
      }
    }
    if (bestO > 0) return { x: bestX, y: bestY, ownerId: bestO };
    return null;
  }

  public interactDiplomacy(playerId: number, targetX: number, targetY: number): boolean {
    const player = this.getRealm(playerId);
    if (!player || !player.alive) return false;

    const resolved = this.resolveDiplomacyTarget(playerId, targetX, targetY);
    if (!resolved) {
      this.setAlert('Click a rival kingdom in Pact mode (9) to propose or break a truce.', 'gold');
      return false;
    }

    const targetOwnerId = resolved.ownerId;
    const target = this.getRealm(targetOwnerId);
    if (!target || !target.alive) return false;

    this.milestones.checkedOddsOrPact = true;
    const existing = this.getPactBetween(playerId, targetOwnerId);

    if (existing) {
      if (existing.status === 'ACTIVE') {
        this.breakPactById(existing.id, playerId);
        return true;
      } else {
        this.setAlert(
          `Pact with ${target.name} is already breaking (${Math.ceil(existing.breakCountdown)}s left).`,
          'crimson'
        );
        return false;
      }
    }

    if (this.getAllianceBetween(playerId, targetOwnerId)) {
      this.setAlert(`Allied with ${target.name} — manage Alliances inside Statecraft Council → Diplomacy.`, 'azure');
      return false;
    }

    const pair = this.getPairState(playerId, targetOwnerId);
    if (pair.state === 'WAR' || pair.state === 'DECLARED') {
      this.setAlert(
        pair.state === 'DECLARED'
          ? `War Declaration countdown active with ${target.name} — cannot sign a Pact now.`
          : `Currently at war with ${target.name} — Sue for Peace in the Council first.`,
        'gold'
      );
      return false;
    }

    const playerPactCount = this.pacts.filter(
      (p) => p.realmA === playerId || p.realmB === playerId
    ).length;
    if (playerPactCount >= MAX_PLAYER_PACTS) {
      this.setAlert(`Maximum ${MAX_PLAYER_PACTS} active pacts allowed at once.`, 'gold');
      return false;
    }

    const accept = shouldAcceptPact(
      {
        id: player.id,
        name: player.name,
        isPlayer: player.isPlayer,
        isMinor: player.isMinor,
        personality: player.personality,
        troops: player.troops,
        maxTroops: player.maxTroops,
        gold: player.gold,
        influence: player.influence,
        tileCount: player.tileCount,
        capitalIdx: player.capitalIdx,
        centroidX: player.centroidX,
        centroidY: player.centroidY,
        alive: player.alive,
        caravanIncomePerMin: player.caravanIncomePerMin,
        seaTradeIncomePerMin: player.seaTradeIncomePerMin,
        stability: player.stability,
        recentConqueredTiles: 0,
      },
      {
        id: target.id,
        name: target.name,
        isPlayer: target.isPlayer,
        isMinor: target.isMinor,
        personality: target.personality,
        troops: target.troops,
        maxTroops: target.maxTroops,
        gold: target.gold,
        influence: target.influence,
        tileCount: target.tileCount,
        capitalIdx: target.capitalIdx,
        centroidX: target.centroidX,
        centroidY: target.centroidY,
        alive: target.alive,
        caravanIncomePerMin: target.caravanIncomePerMin,
        seaTradeIncomePerMin: target.seaTradeIncomePerMin,
        stability: target.stability,
        recentConqueredTiles: 0,
      },
      this.getRelation(target.id, playerId),
      this.isTutorialMode,
      this.godMode.forceAcceptPacts
    );

    if (accept.ok) {
      this.createPact(playerId, targetOwnerId);
      this.territoryDirty = true;
      this.addCallout(target.centroidX, target.centroidY, 'PACT SIGNED (3m)', '#22C55E');
      this.setAlert(
        `${target.name} accepted a 3-minute Pact! Allied caravans now earn +40% gold.`,
        'emerald'
      );
      audioEngine.playPactSigned();
      return true;
    } else {
      this.addCallout(target.centroidX, target.centroidY, 'PACT DECLINED', '#EF4444');
      this.setAlert(accept.reason ?? `${target.name} declined.`, 'crimson');
      audioEngine.playUiClick();
      return false;
    }
  }

  public breakPactById(pactId: number, breakerId = 1, isDemo = false): void {
    const pact = this.pacts.find((p) => p.id === pactId);
    if (!pact || pact.status !== 'ACTIVE') return;
    pact.status = 'BREAKING';
    pact.breakCountdown = PACT_BREAK_WARNING_SEC;
    pact.brokenByRealmId = breakerId;
    this.territoryDirty = true;
    this.diplomacyBordersDirty = true;
    this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
      (d) =>
        !(
          d.kind === 'PACT_RENEW' &&
          ((d.sourceRealmId === pact.realmA && d.targetRealmId === pact.realmB) ||
            (d.sourceRealmId === pact.realmB && d.targetRealmId === pact.realmA))
        )
    );
    const otherId = pact.realmA === breakerId ? pact.realmB : pact.realmA;
    const breaker = this.getRealm(breakerId);
    const other = this.getRealm(otherId);

    if (!isDemo) {
      for (const r of this.realms) {
        if (r.alive && !r.isPlayer && r.id !== breakerId) {
          this.adjustRelation(r.id, breakerId, -18);
        }
      }
      this.addGrudge(otherId, breakerId, 'BETRAYAL', 30, 300);
      if (breakerId === 1) {
        this.playerReputation = Math.max(-100, this.playerReputation - 18);
      }
      if (other) {
        this.addCallout(
          other.centroidX,
          other.centroidY,
          `PACT BREAKING (${PACT_BREAK_WARNING_SEC}s)`,
          '#EF4444'
        );
      }
      this.recordDiplomacyEvent(
        'PACT',
        `${breaker?.name ?? 'Realm'} is breaking their Pact with ${other?.name ?? 'partner'} (${PACT_BREAK_WARNING_SEC}s warning + ${PACT_END_GRACE_SEC}s grace).`,
        [breakerId, otherId],
        'crimson',
        isDemo
      );
      if (breakerId === 1 || otherId === 1) audioEngine.playBetrayalHorn();
    }
  }

  private createPact(realmA: number, realmB: number, isDemo = false): void {
    this.offensives = this.offensives.filter(
      (o) =>
        !(
          (o.attackerId === realmA && o.targetOwnerId === realmB) ||
          (o.attackerId === realmB && o.targetOwnerId === realmA)
        )
    );
    this.pacts.push({
      id: this.nextId++,
      realmA,
      realmB,
      status: 'ACTIVE',
      remainingSec: PACT_DURATION_SEC,
      breakCountdown: 0,
      brokenByRealmId: null,
      expiryNoticed: false,
    });
    this.adjustRelation(realmA, realmB, 22);
    this.adjustRelation(realmB, realmA, 22);
    this.diplomacyBordersDirty = true;
    const ra = this.getRealm(realmA);
    const rb = this.getRealm(realmB);
    if (ra && rb) {
      this.recordDiplomacyEvent(
        'PACT',
        `${ra.name} and ${rb.name} signed a 3-minute Non-Aggression Pact.`,
        [realmA, realmB],
        realmA === 1 || realmB === 1 ? 'emerald' : undefined,
        isDemo
      );
    }
  }

  // --- ROYAL ECONOMY, TAX POLICY, TOWN UPGRADES & FISCAL DECREES ---

  public computeRealmEconomyBreakdown(
    realm: Realm,
    preSeason?: SeasonConfig,
    preStats?: {
      nodeGoldSum: number;
      controlledNodesCount: number;
      marketCount: number;
      granaryCount: number;
      mintCount: number;
      regUpkeepBase: number;
    }
  ): {
    taxGoldPerSec: number;
    nodeGoldPerSec: number;
    townGoldPerSec: number;
    upkeepPerSec: number;
    debtPerSec: number;
    netGoldPerSec: number;
    controlledNodesCount: number;
    marketCount: number;
    granaryCount: number;
    mintCount: number;
  } {
    const policy = TAX_POLICIES[realm.taxPolicy];
    const season = preSeason ?? this.getCalendarInfo().config;
    const stabilityTaxMult = this.getStabilityYieldMult(realm.stability);
    const feudalPenalty = this.hasPolicy(realm, 'feudal_levies') ? 0.9 : 1.0;
    const econLegacyMult = realm.isPlayer && this.completedLegacies.has('ECONOMIC') ? 1.2 : 1.0;
    const taxGoldPerSec =
      (1.45 + realm.tileCount * 0.0058) *
      policy.goldMult *
      season.taxMult *
      stabilityTaxMult *
      feudalPenalty *
      econLegacyMult;

    let nodeGoldPerSec = 0;
    let controlledNodesCount = 0;
    if (preStats) {
      nodeGoldPerSec = preStats.nodeGoldSum * econLegacyMult;
      controlledNodesCount = preStats.controlledNodesCount;
    } else {
      for (const node of this.map.resourceNodes) {
        if (this.owner[node.y * this.gridW + node.x] === realm.id) {
          nodeGoldPerSec += node.goldPerSec * econLegacyMult;
          controlledNodesCount++;
        }
      }
    }

    const merchantTownBoost = this.hasPolicy(realm, 'merchant_charters') ? 1.15 : 1.0;
    let marketCount = 0;
    let granaryCount = 0;
    let mintCount = 0;
    if (preStats) {
      marketCount = preStats.marketCount;
      granaryCount = preStats.granaryCount;
      mintCount = preStats.mintCount;
    } else {
      for (const s of this.structures) {
        if (s.ownerId !== realm.id) continue;
        if (s.type !== 'TOWN' && s.type !== 'CAPITAL') continue;
        if (s.townUpgrade === 'MARKET') marketCount++;
        else if (s.townUpgrade === 'GRANARY') granaryCount++;
        else if (s.townUpgrade === 'MINT') mintCount++;
      }
    }
    const townGoldPerSec =
      marketCount * TOWN_UPGRADES.MARKET.goldPerSec * merchantTownBoost * econLegacyMult +
      granaryCount * TOWN_UPGRADES.GRANARY.goldPerSec +
      mintCount * TOWN_UPGRADES.MINT.goldPerSec * merchantTownBoost * econLegacyMult;

    const freeGold = realm.isPlayer && this.godMode.infiniteGold;
    const upkeepMult =
      (this.hasTech(realm, 'standing_armies') ? 0.75 : 1.0) *
      (this.hasPolicy(realm, 'professional_drill') ? 1.15 : 1.0);
    let upkeepPerSec = 0;
    if (!freeGold) {
      if (preStats) {
        upkeepPerSec = preStats.regUpkeepBase * upkeepMult;
      } else {
        for (const reg of this.regiments) {
          if (reg.ownerId === realm.id) {
            upkeepPerSec += REGIMENT_UPKEEP_PER_SEC[reg.unitClass] * upkeepMult;
          }
        }
      }
    }

    const debtPerSec =
      !freeGold && realm.warBondDebtSec > 0 ? WAR_BOND_DEBT_PER_SEC * realm.warBondStacks : 0;

    const netGoldPerSec =
      taxGoldPerSec + nodeGoldPerSec + townGoldPerSec - upkeepPerSec - debtPerSec;

    return {
      taxGoldPerSec,
      nodeGoldPerSec,
      townGoldPerSec,
      upkeepPerSec,
      debtPerSec,
      netGoldPerSec,
      controlledNodesCount,
      marketCount,
      granaryCount,
      mintCount,
    };
  }

  public setPlayerTaxPolicy(policy: TaxPolicy): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    if (player.taxPolicy === policy) return false;
    player.taxPolicy = policy;
    const spec = TAX_POLICIES[policy];
    this.setAlert(`Royal Tax Decree: ${spec.label} (${spec.summary}).`, 'gold');
    audioEngine.playUiClick();
    return true;
  }

  public upgradeTown(structureId: number, upgrade: Exclude<TownUpgrade, 'NONE'>): boolean {
    const s = this.structures.find(
      (st) => st.id === structureId && (st.type === 'TOWN' || st.type === 'CAPITAL')
    );
    if (!s || s.townUpgrade !== 'NONE') return false;
    const realm = this.getRealm(s.ownerId);
    if (!realm || !realm.alive) return false;

    const spec = TOWN_UPGRADES[upgrade];
    const freeGold = realm.isPlayer && this.godMode.infiniteGold;
    if (!freeGold && realm.gold < spec.cost) {
      if (realm.isPlayer) {
        this.setAlert(`${spec.label} requires ${spec.cost}g.`, 'crimson');
      }
      return false;
    }

    if (!freeGold) realm.gold -= spec.cost;
    s.townUpgrade = upgrade;
    if (upgrade === 'MINT') {
      this.fortAuraDirty = true;
    }
    this.recomputeRealmCap(realm);

    if (realm.isPlayer) {
      const color =
        upgrade === 'MARKET' ? '#F59E0B' : upgrade === 'GRANARY' ? '#34D399' : '#FCD34D';
      this.spawnParticles(s.x, s.y, color, 16);
      this.addCallout(s.x, s.y - 2.2, `${spec.shortTag} BUILT`, color);
      this.setAlert(`${spec.label} commissioned — ${spec.summary}`, 'gold');
      audioEngine.playBuildStructure('TOWN');
    }
    return true;
  }

  public issueWarBond(): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    if (player.warBondStacks >= WAR_BOND_MAX_STACKS) {
      this.setAlert(
        `Maximum ${WAR_BOND_MAX_STACKS} active War Bonds already issued (${Math.ceil(player.warBondDebtSec)}s remaining).`,
        'crimson'
      );
      return false;
    }
    player.gold += WAR_BOND_GRANT;
    player.warBondStacks++;
    player.warBondDebtSec =
      player.warBondStacks === 1
        ? WAR_BOND_DURATION_SEC
        : Math.max(WAR_BOND_DURATION_SEC * 0.6, Math.round((player.warBondDebtSec + WAR_BOND_DURATION_SEC) * 0.5));
    this.spawnParticles(player.centroidX, player.centroidY, '#E5A93C', 14);
    this.addCallout(player.centroidX, player.centroidY - 2, `+${WAR_BOND_GRANT}g BOND`, '#E5A93C');
    this.setAlert(
      `War Bond issued (+${WAR_BOND_GRANT}g treasury; -${WAR_BOND_DEBT_PER_SEC * player.warBondStacks}g/s debt for ${WAR_BOND_DURATION_SEC}s).`,
      'gold'
    );
    audioEngine.playCaravanGold(false);
    return true;
  }

  public levyMercenaries(): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    const freeGold = this.godMode.infiniteGold;
    if (!freeGold && player.gold < MERCENARY_LEVY_COST) {
      this.setAlert(`Raising a Royal Levy requires ${MERCENARY_LEVY_COST}g.`, 'crimson');
      return false;
    }
    if (player.troops >= player.maxTroops - 20) {
      this.setAlert('Troop reserves are already at full capacity.', 'gold');
      return false;
    }
    if (!freeGold) player.gold -= MERCENARY_LEVY_COST;
    const added = Math.min(MERCENARY_LEVY_TROOPS, Math.floor(player.maxTroops - player.troops));
    player.troops += added;
    this.spawnParticles(player.centroidX, player.centroidY, '#60A5FA', 14);
    this.addCallout(player.centroidX, player.centroidY - 2, `+${added} LEVY`, '#60A5FA');
    this.setAlert(`Royal Levy raised: +${added} reserve troops marched to your banner.`, 'azure');
    audioEngine.playBuildStructure('FORT');
    return true;
  }

  public step(rawDt: number): void {
    const clampedDt = Math.min(rawDt, 0.05);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - clampedDt);
      if (this.shakeTime === 0) this.shakeMagnitude = 0;
    }
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - clampedDt);
      return;
    }

    if (this.vaultPulseTimer > 0) {
      this.vaultPulseTimer = Math.max(0, this.vaultPulseTimer - clampedDt);
    }

    this.updateVisualFx(clampedDt);

    if (this.phase === 'TITLE_MENU') {
      this.stepSimulation(clampedDt * 1.35, true);
      return;
    }
    if (this.phase !== 'PLAYING') return;

    this.stepSimulation(clampedDt * this.simSpeed, false);
  }

  private stepSimulation(dt: number, isDemo: boolean): void {
    this.elapsedSec += dt;
    this.stageElapsedSec += dt;
    if (this.fortAuraDirty) {
      this.recomputeFortAura();
    }
    const era = this.getGrowthEraInfo(isDemo);
    const season = this.getCalendarInfo().config;

    this.simNodeGoldSum.fill(0);
    this.simNodeCount.fill(0);
    this.simMarketCount.fill(0);
    this.simGranaryCount.fill(0);
    this.simMintCount.fill(0);
    this.simRegUpkeepBase.fill(0);

    for (const node of this.map.resourceNodes) {
      const nOwner = this.owner[node.y * this.gridW + node.x];
      if (nOwner > 0 && nOwner < 256) {
        this.simNodeGoldSum[nOwner] += node.goldPerSec;
        this.simNodeCount[nOwner]++;
      }
    }
    for (const s of this.structures) {
      if (s.ownerId > 0 && s.ownerId < 256 && (s.type === 'TOWN' || s.type === 'CAPITAL')) {
        if (s.townUpgrade === 'MARKET') this.simMarketCount[s.ownerId]++;
        else if (s.townUpgrade === 'GRANARY') this.simGranaryCount[s.ownerId]++;
        else if (s.townUpgrade === 'MINT') this.simMintCount[s.ownerId]++;
      }
    }
    for (const reg of this.regiments) {
      if (reg.ownerId > 0 && reg.ownerId < 256) {
        this.simRegUpkeepBase[reg.ownerId] += REGIMENT_UPKEEP_PER_SEC[reg.unitClass];
      }
    }

    for (const r of this.realms) {
      if (!r.alive) continue;
      if (r.tileCount <= 0) {
        this.handleRealmEliminated(r, this.getPlayer() ?? r, isDemo);
        continue;
      }
      const rid = r.id;
      const validBucket = rid > 0 && rid < 256;
      const { ratePerSec } = this.computeGrowthRate(
        r,
        isDemo,
        era,
        season,
        validBucket ? this.simGranaryCount[rid] : undefined
      );
      if (r.troops < r.maxTroops) {
        r.troops = Math.min(r.maxTroops, r.troops + ratePerSec * dt);
      }
      const econ = this.computeRealmEconomyBreakdown(
        r,
        season,
        validBucket
          ? {
              nodeGoldSum: this.simNodeGoldSum[rid],
              controlledNodesCount: this.simNodeCount[rid],
              marketCount: this.simMarketCount[rid],
              granaryCount: this.simGranaryCount[rid],
              mintCount: this.simMintCount[rid],
              regUpkeepBase: this.simRegUpkeepBase[rid],
            }
          : undefined
      );
      r.nodeGoldPerSec = econ.nodeGoldPerSec;
      r.gold = Math.max(0, r.gold + econ.netGoldPerSec * dt);
      if (r.warBondDebtSec > 0) {
        r.warBondDebtSec = Math.max(0, r.warBondDebtSec - dt);
        if (r.warBondDebtSec === 0) {
          r.warBondStacks = 0;
          if (!isDemo && r.isPlayer) {
            this.setAlert('Royal War Bonds fully repaid!', 'emerald');
          }
        }
      }
      if (r.expandCooldown > 0) r.expandCooldown -= dt;

      if (!isDemo && r.isPlayer) {
        if (this.godMode.infiniteGold && r.gold < 9999) r.gold = 9999;
        if (this.godMode.infiniteTroops && r.troops < r.maxTroops) r.troops = r.maxTroops;
        if (this.godMode.instantCooldowns) r.expandCooldown = 0;
      }

      const landPct = (r.tileCount / Math.max(1, this.map.totalLandTiles)) * 100;
      if (landPct > r.peakLandPct) r.peakLandPct = landPct;
    }

    // Track economic resource landmark ownership transfers
    for (const node of this.map.resourceNodes) {
      const currOwner = this.owner[node.y * this.gridW + node.x];
      const prevOwner = this.resourceNodeOwners.get(node.id) ?? 0;
      if (currOwner !== prevOwner) {
        this.resourceNodeOwners.set(node.id, currOwner);
        if (prevOwner > 0) {
          const prevR = this.getRealm(prevOwner);
          if (prevR) this.recomputeRealmCap(prevR);
        }
        if (currOwner > 0) {
          const currR = this.getRealm(currOwner);
          if (currR) this.recomputeRealmCap(currR);
          if (!isDemo && currOwner === 1) {
            this.spawnParticles(node.x, node.y, '#FCD34D', 18);
            this.addCallout(
              node.x,
              node.y - 2,
              `${node.name.toUpperCase()} (+${node.goldPerSec}g/s)`,
              '#FCD34D'
            );
            this.setAlert(
              `Secured ${node.name}: +${node.goldPerSec}g/s treasury & +${node.troopCapBonus} troop cap!`,
              'gold'
            );
            audioEngine.playCaravanGold(false);
          }
        }
      }
    }

    if (!isDemo && this.godMode.instantCooldowns) {
      for (const s of this.structures) {
        if (s.ownerId === 1 && s.type === 'PORT') s.fleetCooldown = 0;
      }
    }

    // Pace frontline marching tempo for a rich 30+ minute grand-scale war,
    // scaled proportionally on higher-resolution Stage III (280x175) & Stage IV (360x210) grids
    const resTempo = Math.sqrt(this.totalCells / 25000);
    const baseTickStep = era.id === 'OPENING' ? 0.21 : era.id === 'ENDGAME' ? 0.115 : 0.165;
    const tickStep = baseTickStep / resTempo;
    this.offensiveStepAccum += dt;
    let offensiveSteps = 0;
    while (this.offensiveStepAccum >= tickStep && offensiveSteps < 4) {
      this.offensiveStepAccum -= tickStep;
      this.processOffensives(isDemo);
      offensiveSteps++;
    }
    if (this.offensiveStepAccum > tickStep * 2) {
      this.offensiveStepAccum = tickStep;
    }

    this.updateGrandSimulation(dt, isDemo);
    this.updateRegiments(dt, isDemo);
    this.updateStructures(dt, isDemo);
    if (this.fortAuraDirty) {
      this.recomputeFortAura();
    }
    this.updateCaravans(dt, isDemo);
    this.updateSeaConvoys(dt, isDemo);
    this.updateFleets(dt, isDemo);
    this.updatePacts(dt, isDemo);
    this.updateAlliances(dt, isDemo);
    this.updateDiplomaticPairs(dt, isDemo);
    this.aiDiplomacyTimer += dt;
    if (this.aiDiplomacyTimer >= 4.0) {
      this.aiDiplomacyTimer = 0;
      this.updateCoalitions(isDemo);
    }
    if (isDemo || !this.godMode.freezeAi) {
      const t0 = performance.now();
      this.updateAi(dt, isDemo);
      this.lastAiTickMs = performance.now() - t0;
    } else {
      this.lastAiTickMs = 0;
    }

    this.centroidTimer += dt;
    if (this.centroidTimer >= 0.65) {
      this.centroidTimer = 0;
      this.recomputeCentroids();
      if (!isDemo) {
        if (this.phase === 'PLAYING') {
          this.checkVictoryOrDefeat();
        }
      } else {
        const alive = this.realms.filter((r) => r.alive);
        const top = alive.reduce((a, b) => (a.tileCount > b.tileCount ? a : b), alive[0]);
        if (alive.length <= 2 || (top && top.tileCount / this.map.totalLandTiles > 0.7)) {
          this.startTitleDemo(this.mapId);
        }
      }
    }
  }

  private processOffensives(isDemo: boolean): void {
    let anyCapture = false;
    const era = this.getGrowthEraInfo(isDemo);
    const eraCap = era.id === 'OPENING' ? 3 : era.id === 'ENDGAME' ? 9 : 5;
    const season = this.getCalendarInfo().config;
    const cacheFresh =
      !this.territoryDirty && this.spatialCache.isFresh(this.elapsedSec, 0.25)
        ? this.spatialCache.getCached()
        : null;

    for (let oi = this.offensives.length - 1; oi >= 0; oi--) {
      const off = this.offensives[oi];
      off.age += 0.075;
      const attacker = this.getRealm(off.attackerId);
      if (!attacker || !attacker.alive || off.troopsRemaining < 7) {
        if (attacker && attacker.alive && off.troopsRemaining > 0) {
          attacker.troops = Math.min(attacker.maxTroops, attacker.troops + off.troopsRemaining);
        }
        this.offensives.splice(oi, 1);
        continue;
      }

      if (off.targetOwnerId > 0 && !this.areAtWar(off.attackerId, off.targetOwnerId)) {
        attacker.troops = Math.min(attacker.maxTroops, attacker.troops + off.troopsRemaining);
        this.offensives.splice(oi, 1);
        continue;
      }

      let frontier: number[];
      if (!anyCapture && cacheFresh) {
        if (off.targetOwnerId === 0) {
          frontier = cacheFresh.neutralBordersByRealm.get(off.attackerId) ?? [];
        } else {
          const cachedPair = cacheFresh.rivalBordersByPair.get(
            `${off.attackerId}:${off.targetOwnerId}`
          );
          frontier = !cachedPair
            ? []
            : cachedPair.length < 480
              ? cachedPair
              : this.findBorderCells(off.attackerId, off.targetOwnerId);
        }
      } else {
        frontier = this.findBorderCells(off.attackerId, off.targetOwnerId);
      }

      off.frontierCells = frontier;
      if (frontier.length === 0) {
        attacker.troops = Math.min(attacker.maxTroops, attacker.troops + off.troopsRemaining);
        this.offensives.splice(oi, 1);
        continue;
      }

      const activeCorridor =
        off.corridorId !== null
          ? this.corridors.find((c) => c.id === off.corridorId && c.ownerId === off.attackerId) ??
            null
          : null;

      const defender = off.targetOwnerId > 0 ? this.getRealm(off.targetOwnerId) : undefined;
      const fortScale = defender
        ? (this.hasTech(defender, 'masonry_bastions') ? 1.22 : 1.0) *
          (this.hasPolicy(defender, 'march_wardens') ? 1.2 : 1.0) *
          (defender.isPlayer && this.completedLegacies.has('SCIENTIFIC') ? 1.15 : 1.0)
        : 1.0;

      const corridorSpeedBoost = activeCorridor ? 1.28 : 1.0;
      const maxCapturesPerTick = Math.min(
        frontier.length,
        Math.max(1, Math.min(eraCap, Math.ceil((off.troopsRemaining / 95) * corridorSpeedBoost)))
      );

      // Partial top-K selection (k <= 9) avoids full O(N log N) sorting and object allocations
      const k = maxCapturesPerTick;
      const bestIdx = new Int32Array(k);
      const bestScore = new Float64Array(k);
      bestScore.fill(Infinity);
      let worstPos = 0;
      let worstScore = Infinity;

      for (let fi = 0; fi < frontier.length; fi++) {
        const idx = frontier[fi];
        const x = idx % this.gridW;
        const y = (idx / this.gridW) | 0;
        const def = this.getCellDefenseMultiplier(
          idx,
          off.targetOwnerId,
          season,
          defender,
          fortScale
        ).total;
        const jitter = this.rng.next() * 3.8;

        let score: number;
        if (activeCorridor) {
          const seg = pointToSegmentDist(
            x,
            y,
            activeCorridor.startX,
            activeCorridor.startY,
            activeCorridor.endX,
            activeCorridor.endY
          );
          const distToTip = Math.hypot(x - activeCorridor.endX, y - activeCorridor.endY);
          score = seg.dist * 2.6 + distToTip * 0.55 + def * 2.2 + jitter;
        } else {
          const dist = Math.hypot(x - off.focusX, y - off.focusY);
          score = off.isFocused
            ? dist * 1.45 + def * 3.5 + jitter
            : dist * 0.22 + def * 2.5 + jitter;
        }

        if (score < worstScore) {
          bestIdx[worstPos] = idx;
          bestScore[worstPos] = score;
          worstPos = 0;
          worstScore = bestScore[0];
          for (let j = 1; j < k; j++) {
            if (bestScore[j] > worstScore) {
              worstScore = bestScore[j];
              worstPos = j;
            }
          }
        }
      }

      for (let i = 1; i < k; i++) {
        const ti = bestIdx[i];
        const ts = bestScore[i];
        let j = i - 1;
        while (j >= 0 && bestScore[j] > ts) {
          bestIdx[j + 1] = bestIdx[j];
          bestScore[j + 1] = bestScore[j];
          j--;
        }
        bestIdx[j + 1] = ti;
        bestScore[j + 1] = ts;
      }

      let capturedCount = 0;
      for (let i = 0; i < k; i++) {
        const cellIdx = bestIdx[i];
        const cx = cellIdx % this.gridW;
        const cy = (cellIdx / this.gridW) | 0;
        const defInfo = this.getCellDefenseMultiplier(
          cellIdx,
          off.targetOwnerId,
          season,
          defender,
          fortScale
        );

        // Attacker micro multipliers: Corridor (+18%) & Temporary Outpost (+25%)
        let atkMult = 1.0;
        if (activeCorridor) {
          const { dist } = pointToSegmentDist(
            cx,
            cy,
            activeCorridor.startX,
            activeCorridor.startY,
            activeCorridor.endX,
            activeCorridor.endY
          );
          if (dist <= CORRIDOR_WIDTH) atkMult *= 1 + CORRIDOR_ATTACK_BONUS;
        }
        const nearFriendlyOutpost = this.outpostOwnerMask[cellIdx] === attacker.id;
        if (nearFriendlyOutpost) {
          atkMult *= 1 + OUTPOST_ATTACK_BONUS;
        }
        if (attacker.isPlayer && defender && defender.claimFromPlayerSec > 0) {
          atkMult *= 1.1; // Fabricated Casus Belli War Support bonus
        }
        if (attacker.isPlayer && this.completedLegacies.has('MILITARY')) {
          atkMult *= 1.12;
        }
        if (attacker.stability < 45) {
          atkMult *= attacker.stability < 25 ? 0.8 : 0.9;
        }

        // Check defending Forward Garrison OR nearby defending Field Regiment interception!
        const defendingGarrison =
          defender && defender.alive
            ? this.findDefendingGarrisonForCell(defender.id, cx, cy)
            : null;
        const defendingRegs =
          defender && defender.alive
            ? this.findEnemyRegimentsNear(defender.id, cx, cy, 5.0)
            : [];
        const defendingReg = defendingRegs.length > 0 ? defendingRegs[0] : null;

        const garrisonEntrenchMult = defendingGarrison ? 1 + GARRISON_DEFENSE_BONUS : 1.0;
        const regDefenseMult = defendingReg
          ? REGIMENT_SPECS[defendingReg.unitClass].defenseMult *
            (1 + defendingReg.entrenchProgress * 0.45)
          : 1.0;

        let baseCost: number;
        if (!defender || !defender.alive) {
          baseCost = 16.5 * defInfo.total;
        } else {
          const defenderDensity = defender.troops / Math.max(26, defender.tileCount);
          const localRegimentDensity =
            (defendingGarrison ? Math.min(28, defendingGarrison.stationedTroops / 24) : 0) +
            (defendingReg ? Math.min(34, defendingReg.troops / 22) : 0);
          baseCost =
            (18.5 + defenderDensity * 1.65 + localRegimentDensity) *
            defInfo.total *
            garrisonEntrenchMult *
            regDefenseMult;
        }

        const effectiveCost = baseCost / atkMult;

        if (off.troopsRemaining < effectiveCost) {
          if (defendingReg) {
            defendingReg.troops = Math.max(0, defendingReg.troops - off.troopsRemaining * 0.45);
          } else if (defendingGarrison) {
            defendingGarrison.stationedTroops = Math.max(
              0,
              defendingGarrison.stationedTroops - off.troopsRemaining * 0.55
            );
          } else if (defender && defender.alive) {
            defender.troops = Math.max(0, defender.troops - off.troopsRemaining * 0.65);
          }
          off.troopsRemaining = 0;
          break;
        }

        // Spend troops (with 8% field-straggler recovery when supported by a Temporary Outpost!)
        const actualAttackerLoss =
          attacker.isPlayer && this.godMode.infiniteTroops
            ? 0
            : nearFriendlyOutpost
              ? effectiveCost * 0.92
              : effectiveCost;
        off.troopsRemaining -= actualAttackerLoss;

        let defenderLoss = 0;
        if (defender && defender.alive) {
          const rawDefenderLoss =
            effectiveCost * (0.8 / (defInfo.total * garrisonEntrenchMult * regDefenseMult));
          if (defendingReg) {
            const nextRegTroops = Math.max(0, defendingReg.troops - rawDefenderLoss * 0.85);
            defenderLoss = defendingReg.troops - nextRegTroops;
            defendingReg.troops = nextRegTroops;
            defendingReg.morale = Math.max(10, defendingReg.morale - 1.2);
          } else if (defendingGarrison) {
            const absorbed = Math.min(defendingGarrison.stationedTroops, rawDefenderLoss);
            defenderLoss = absorbed;
            defendingGarrison.stationedTroops -= absorbed;
            if (defendingGarrison.stationedTroops <= 1) {
              defendingGarrison.stationedTroops = 0;
              if (!isDemo) {
                this.addCallout(
                  defendingGarrison.x,
                  defendingGarrison.y - 2,
                  'GARRISON DEPLETED',
                  '#F97316'
                );
              }
            }
          } else {
            const nextDefTroops = Math.max(0, defender.troops - rawDefenderLoss);
            defenderLoss = defender.troops - nextDefTroops;
            defender.troops = nextDefTroops;
          }
          defender.tileCount = Math.max(0, defender.tileCount - 1);
        }

        this.owner[cellIdx] = attacker.id;
        attacker.tileCount++;
        capturedCount++;
        anyCapture = true;
        this.recentConqueredTiles.set(attacker.id, (this.recentConqueredTiles.get(attacker.id) ?? 0) + 1);
        if (defender) {
          this.recordWarCasualties(attacker.id, defender.id, actualAttackerLoss, defenderLoss, 1);
        }

        this.handleTileStructureCapture(cellIdx, attacker, isDemo);
      }

      if (capturedCount > 0) {
        this.recomputeRealmCap(attacker);
        if (defender) {
          this.recomputeRealmCap(defender);
          if (defender.tileCount <= 0 && defender.alive) {
            this.handleRealmEliminated(defender, attacker, isDemo);
          }
        }
        if (!isDemo && attacker.isPlayer) {
          audioEngine.playCaptureTick();
        }
      }
    }

    if (anyCapture) {
      this.territoryDirty = true;
      this.unreachableCaravanPairs.clear();
      this.spatialCache.invalidate();
    }
  }

  private handleTileStructureCapture(cellIdx: number, attacker: Realm, isDemo: boolean): void {
    let auraDirty = false;
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      if (s.idx === cellIdx && s.ownerId !== attacker.id) {
        const x = s.x;
        const y = s.y;
        const prevOwner = this.getRealm(s.ownerId);

        if (s.type === 'FORT') {
          auraDirty = true;
          this.structures.splice(i, 1);
          if (!isDemo) {
            this.spawnParticles(x, y, '#F97316', 16);
            this.addCallout(x, y - 2, 'FORT BREACHED', '#F97316');
            this.triggerShake(4.2, 0.22);
            this.hitstopTimer = 0.036;
          }
        } else if (s.type === 'GARRISON' || s.type === 'OUTPOST') {
          if (s.type === 'OUTPOST') auraDirty = true;
          this.selectedGarrisonIds = this.selectedGarrisonIds.filter((id) => id !== s.id);
          if (this.selectedGarrisonId === s.id) {
            this.selectedGarrisonId =
              this.selectedGarrisonIds.length > 0
                ? this.selectedGarrisonIds[this.selectedGarrisonIds.length - 1]
                : null;
          }
          this.structures.splice(i, 1);
          if (!isDemo) {
            this.spawnParticles(x, y, '#F97316', 14);
            this.addCallout(
              x,
              y - 2,
              s.type === 'GARRISON' ? 'GARRISON OVERRUN' : 'OUTPOST RAZED',
              '#F97316'
            );
            this.triggerShake(3.2, 0.18);
          }
        } else if (s.type === 'CAPITAL') {
          if (s.townUpgrade === 'MINT') auraDirty = true;
          const loot = Math.min(180, Math.max(55, Math.round((prevOwner?.gold ?? 80) * 0.45)));
          attacker.gold += loot;
          if (prevOwner) prevOwner.gold = Math.max(0, prevOwner.gold - loot);
          s.ownerId = attacker.id;
          s.type = 'TOWN';
          if (this.selectedTownId === s.id && !attacker.isPlayer) this.selectedTownId = null;

          // Relocate the defender's capital to a remaining owned town or tile
          if (prevOwner && prevOwner.alive && prevOwner.capitalIdx === cellIdx) {
            let bestTown: Structure | null = null;
            let bestDist = Infinity;
            for (const cand of this.structures) {
              if (cand.id === s.id || cand.ownerId !== prevOwner.id) continue;
              if (cand.type === 'TOWN' || cand.type === 'PORT') {
                const d = (cand.x - x) * (cand.x - x) + (cand.y - y) * (cand.y - y);
                if (cand.type === 'TOWN' && (!bestTown || bestTown.type !== 'TOWN' || d < bestDist)) {
                  bestTown = cand;
                  bestDist = d;
                } else if (!bestTown || (bestTown.type !== 'TOWN' && d < bestDist)) {
                  bestTown = cand;
                  bestDist = d;
                }
              }
            }
            if (bestTown) {
              bestTown.type = 'CAPITAL';
              prevOwner.capitalIdx = bestTown.idx;
              this.recomputeRealmCap(prevOwner);
            } else {
              let fallbackIdx = -1;
              for (let ci = 0; ci < this.totalCells; ci++) {
                if (this.owner[ci] === prevOwner.id) {
                  fallbackIdx = ci;
                  break;
                }
              }
              prevOwner.capitalIdx = fallbackIdx;
            }
          }

          if (!isDemo) {
            this.spawnParticles(x, y, '#E5A93C', 22);
            this.addCallout(x, y - 2, `CAPITAL LOOT +${loot}g`, '#E5A93C');
            this.triggerShake(5.5, 0.28);
            this.hitstopTimer = 0.045;
            if (attacker.isPlayer) audioEngine.playCaravanGold(true);
          }
        } else {
          if (s.townUpgrade === 'MINT') auraDirty = true;
          s.ownerId = attacker.id;
          s.rallyX = null;
          s.rallyY = null;
          if (this.selectedPortId === s.id && !attacker.isPlayer) {
            this.selectedPortId = null;
          }
          if (this.selectedTownId === s.id && !attacker.isPlayer) {
            this.selectedTownId = null;
          }
          if (!isDemo && attacker.isPlayer) {
            this.addCallout(x, y - 2, `${s.type} CAPTURED`, '#60A5FA');
          }
        }
      }
    }
    if (auraDirty) {
      this.fortAuraDirty = true;
    }
  }

  private handleRealmEliminated(defeated: Realm, conqueror: Realm, isDemo: boolean): void {
    defeated.alive = false;
    this.pacts = this.pacts.filter((p) => p.realmA !== defeated.id && p.realmB !== defeated.id);
    this.alliances = this.alliances.filter((a) => a.realmA !== defeated.id && a.realmB !== defeated.id);
    for (let i = this.coalitions.length - 1; i >= 0; i--) {
      const c = this.coalitions[i];
      if (c.targetRealmId === defeated.id) {
        this.coalitions.splice(i, 1);
      } else {
        c.memberRealmIds = c.memberRealmIds.filter((m) => m !== defeated.id);
        if (c.memberRealmIds.length < 2) this.coalitions.splice(i, 1);
      }
    }
    for (const [k, pair] of this.diplomaticPairs) {
      if (pair.realmA === defeated.id || pair.realmB === defeated.id) {
        this.diplomaticPairs.delete(k);
      }
    }
    this.queuedOrders = this.queuedOrders.filter(
      (q) => q.attackerId !== defeated.id && q.targetRealmId !== defeated.id
    );
    this.grudges = this.grudges.filter(
      (g) => g.fromRealmId !== defeated.id && g.againstRealmId !== defeated.id
    );
    this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
      (d) => d.sourceRealmId !== defeated.id && d.targetRealmId !== defeated.id
    );
    this.aiMemory.delete(defeated.id);
    this.recentConqueredTiles.delete(defeated.id);
    this.corridors = this.corridors.filter((c) => c.ownerId !== defeated.id);
    this.regiments = this.regiments.filter((r) => r.ownerId !== defeated.id);
    this.fleets = this.fleets.filter((f) => f.ownerId !== defeated.id);
    this.caravans = this.caravans.filter((c) => c.ownerId !== defeated.id && c.partnerOwnerId !== defeated.id);
    this.seaConvoys = this.seaConvoys.filter((c) => c.ownerId !== defeated.id && c.partnerOwnerId !== defeated.id);

    for (let i = this.offensives.length - 1; i >= 0; i--) {
      const off = this.offensives[i];
      if (off.attackerId === defeated.id || off.targetOwnerId === defeated.id) {
        if (off.attackerId !== defeated.id) {
          const atk = this.getRealm(off.attackerId);
          if (atk && atk.alive && off.troopsRemaining > 0) {
            atk.troops = Math.min(atk.maxTroops, atk.troops + off.troopsRemaining);
          }
        }
        this.offensives.splice(i, 1);
      }
    }

    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      if (s.ownerId === defeated.id) {
        if (s.type === 'FORT' || s.type === 'OUTPOST' || s.townUpgrade === 'MINT') {
          this.fortAuraDirty = true;
        }
        if (this.selectedPortId === s.id) this.selectedPortId = null;
        if (this.selectedTownId === s.id) this.selectedTownId = null;
        this.selectedGarrisonIds = this.selectedGarrisonIds.filter((id) => id !== s.id);
        if (this.selectedGarrisonId === s.id) {
          this.selectedGarrisonId =
            this.selectedGarrisonIds.length > 0
              ? this.selectedGarrisonIds[this.selectedGarrisonIds.length - 1]
              : null;
        }
        this.structures.splice(i, 1);
      }
    }

    this.diplomacyBordersDirty = true;
    this.territoryDirty = true;
    this.unreachableCaravanPairs.clear();
    this.spatialCache.invalidate();

    if (!isDemo) {
      if (conqueror.isPlayer && !defeated.isPlayer) {
        this.setAlert(`${defeated.name} has fallen to your Crown!`, 'gold');
        audioEngine.playCaravanGold(true);
      } else if (defeated.isPlayer) {
        this.phase = 'GAME_OVER';
        audioEngine.playDefeat();
      }
    }
  }

  private updateStructures(dt: number, isDemo: boolean): void {
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      if (s.fleetCooldown > 0) {
        s.fleetCooldown = Math.max(0, s.fleetCooldown - dt);
      }
      if (s.type === 'OUTPOST' && s.remainingSec !== null) {
        s.remainingSec -= dt;
        if (s.remainingSec <= 0) {
          if (!isDemo && s.ownerId === 1) {
            this.addCallout(s.x, s.y - 2, 'OUTPOST PACKED', '#94A3B8');
          }
          this.structures.splice(i, 1);
          this.fortAuraDirty = true;
          continue;
        }
      }
      if (s.type === 'TOWN' || s.type === 'CAPITAL') {
        s.caravanTimer -= dt;
        if (s.caravanTimer <= 0) {
          s.caravanTimer =
            s.townUpgrade === 'MARKET'
              ? 7.8 + this.rng.next() * 3.8
              : 11.5 + this.rng.next() * 5.5;
          this.trySpawnCaravan(s);
        }
      }
      if (s.type === 'PORT') {
        s.seaTradeTimer -= dt;
        if (s.seaTradeTimer <= 0) {
          s.seaTradeTimer = 13.5 + this.rng.next() * 5.5;
          this.trySpawnSeaConvoy(s);
        }
      }
    }
  }

  private trySpawnCaravan(origin: Structure): void {
    let realmCaravans = 0;
    for (const c of this.caravans) {
      if (c.ownerId === origin.ownerId) realmCaravans++;
    }
    if (realmCaravans >= 6) return;

    const originRealm = this.getRealm(origin.ownerId);
    const resScale = Math.sqrt(this.totalCells / 25000);
    const minDist = 5 * resScale;
    const maxDist = 65 * resScale;

    const scored: Array<{ s: Structure; pairCacheKey: number; score: number }> = [];
    for (const s of this.structures) {
      if (s.id === origin.id) continue;
      if (s.type !== 'TOWN' && s.type !== 'CAPITAL') continue;
      const sameOwner = s.ownerId === origin.ownerId;
      const allied = !sameOwner && this.canTradeWith(origin.ownerId, s.ownerId);
      if (!sameOwner && !allied) continue;
      const dist = Math.hypot(s.x - origin.x, s.y - origin.y);
      if (dist < minDist || dist > maxDist) continue;
      const pairCacheKey =
        origin.id < s.id ? origin.id * 1048576 + s.id : s.id * 1048576 + origin.id;
      if (this.unreachableCaravanPairs.has(pairCacheKey)) continue;
      scored.push({ s, pairCacheKey, score: dist + (sameOwner ? 0 : -16) });
    }

    if (scored.length === 0) return;
    scored.sort((a, b) => a.score - b.score);

    let dest: Structure | null = null;
    let path: number[] | null = null;
    const attempts = Math.min(4, scored.length);
    for (let i = 0; i < attempts; i++) {
      const cand = scored[i];
      const p = this.findLandPath(origin.idx, cand.s.idx, origin.ownerId, cand.s.ownerId);
      if (p && p.length >= 4) {
        dest = cand.s;
        path = p;
        break;
      }
      this.unreachableCaravanPairs.add(cand.pairCacheKey);
    }
    if (!dest || !path) return;

    const season = this.getCalendarInfo().config;
    const isAlliedTrade = dest.ownerId !== origin.ownerId;
    const marketBoost = origin.townUpgrade === 'MARKET' || dest.townUpgrade === 'MARKET' ? 1.45 : 1;
    const policyTradeBoost =
      (originRealm && this.hasPolicy(originRealm, 'merchant_charters') ? 1.3 : 1.0) *
      (isAlliedTrade && originRealm && this.hasPolicy(originRealm, 'diplomatic_corps') ? 1.25 : 1.0) *
      (originRealm?.isPlayer && this.completedLegacies.has('ECONOMIC') ? 1.2 : 1.0);
    const baseGold = Math.round((24 + path.length * 0.65) * marketBoost * season.taxMult * policyTradeBoost);
    const goldValue = isAlliedTrade ? Math.round(baseGold * 1.42) : baseGold;

    this.caravans.push({
      id: this.nextId++,
      ownerId: origin.ownerId,
      partnerOwnerId: dest.ownerId,
      fromTownId: origin.id,
      toTownId: dest.id,
      path,
      pathIndex: 0,
      progress: 0,
      x: origin.x,
      y: origin.y,
      goldValue,
      isAlliedTrade,
      speed: 3.8,
    });
  }

  private trySpawnSeaConvoy(origin: Structure): void {
    let active = 0;
    for (const c of this.seaConvoys) {
      if (c.ownerId === origin.ownerId) active++;
    }
    if (active >= 4) return;

    const originRealm = this.getRealm(origin.ownerId);
    const resScale = Math.sqrt(this.totalCells / 25000);
    const minDist = 8 * resScale;
    const maxDist = 135 * resScale;

    const scored: Array<{ s: Structure; dist: number; score: number }> = [];
    for (const s of this.structures) {
      if (s.id === origin.id || s.type !== 'PORT') continue;
      const sameOwner = s.ownerId === origin.ownerId;
      const allied = !sameOwner && this.canTradeWith(origin.ownerId, s.ownerId);
      if (!sameOwner && !allied) continue;
      const dist = Math.hypot(s.x - origin.x, s.y - origin.y);
      if (dist < minDist || dist > maxDist) continue;
      scored.push({ s, dist, score: dist + (sameOwner ? 0 : -22) });
    }
    if (scored.length === 0) return;

    scored.sort((a, b) => a.score - b.score);

    const dest = scored[0].s;
    const dist = scored[0].dist;
    const season = this.getCalendarInfo().config;
    const isAlliedTrade = dest.ownerId !== origin.ownerId;
    const techTradeBoost = originRealm && this.hasTech(originRealm, 'cartography_carracks') ? 1.35 : 1.0;
    const techSpeedBoost = originRealm && this.hasTech(originRealm, 'cartography_carracks') ? 1.3 : 1.0;
    const policyTradeBoost =
      (originRealm && this.hasPolicy(originRealm, 'merchant_charters') ? 1.3 : 1.0) *
      (isAlliedTrade && originRealm && this.hasPolicy(originRealm, 'diplomatic_corps') ? 1.25 : 1.0) *
      (originRealm?.isPlayer && this.completedLegacies.has('ECONOMIC') ? 1.2 : 1.0);
    const goldValue = Math.round(
      (34 + dist * 0.44) *
        (isAlliedTrade ? 1.38 : 1) *
        season.taxMult *
        techTradeBoost *
        policyTradeBoost
    );
    const duration = Math.max(5.5, Math.min(24, (dist * 0.21) / techSpeedBoost));

    this.seaConvoys.push({
      id: this.nextId++,
      ownerId: origin.ownerId,
      partnerOwnerId: dest.ownerId,
      fromPortId: origin.id,
      toPortId: dest.id,
      startX: origin.x,
      startY: origin.y,
      targetX: dest.x,
      targetY: dest.y,
      x: origin.x,
      y: origin.y,
      progress: 0,
      duration,
      goldValue,
      isAlliedTrade,
    });
  }

  private findLandPath(
    startIdx: number,
    goalIdx: number,
    ownerA: number,
    ownerB: number
  ): number[] | null {
    this.bfsStamp++;
    if (this.bfsStamp > 1000000) {
      this.caravanPathVisited.fill(0);
      this.bfsStamp = 1;
    }
    const stamp = this.bfsStamp;
    let head = 0;
    let tail = 0;
    this.caravanPathQueue[tail++] = startIdx;
    this.caravanPathVisited[startIdx] = stamp;
    this.caravanPathPrev[startIdx] = -1;

    let explored = 0;
    let found = false;
    const maxExplored = Math.round(4200 * Math.sqrt(this.totalCells / 25000));

    while (head < tail && explored < maxExplored) {
      const curr = this.caravanPathQueue[head++];
      explored++;
      if (curr === goalIdx) {
        found = true;
        break;
      }
      const cx = curr % this.gridW;
      const cy = (curr / this.gridW) | 0;

      for (let d = 0; d < 4; d++) {
        const nx = cx + DIRS_4[d][0];
        const ny = cy + DIRS_4[d][1];
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        const nIdx = ny * this.gridW + nx;
        if (this.caravanPathVisited[nIdx] === stamp) continue;
        if (this.map.terrain[nIdx] === TerrainType.Ocean) continue;
        const tileOwner = this.owner[nIdx];
        if (tileOwner !== ownerA && tileOwner !== ownerB) continue;

        this.caravanPathVisited[nIdx] = stamp;
        this.caravanPathPrev[nIdx] = curr;
        this.caravanPathQueue[tail++] = nIdx;
      }
    }

    if (!found) return null;

    const rev: number[] = [];
    let cur = goalIdx;
    while (cur !== -1) {
      rev.push(cur);
      cur = this.caravanPathPrev[cur];
    }
    rev.reverse();
    return rev;
  }

  private updateCaravans(dt: number, isDemo: boolean): void {
    for (const r of this.realms) r.caravanIncomePerMin = 0;

    for (let i = this.caravans.length - 1; i >= 0; i--) {
      const c = this.caravans[i];
      const owner = this.getRealm(c.ownerId);
      if (!owner || !owner.alive) {
        this.caravans.splice(i, 1);
        continue;
      }
      owner.caravanIncomePerMin += Math.round(
        (c.goldValue / Math.max(3, c.path.length / c.speed)) * 60
      );

      c.progress += c.speed * dt;
      while (c.progress >= 1 && c.pathIndex < c.path.length - 1) {
        c.progress -= 1;
        c.pathIndex++;
      }

      const currIdx = c.path[c.pathIndex];
      const nextIdx = c.path[Math.min(c.path.length - 1, c.pathIndex + 1)];
      const cx = currIdx % this.gridW;
      const cy = (currIdx / this.gridW) | 0;
      const nx = nextIdx % this.gridW;
      const ny = (nextIdx / this.gridW) | 0;
      c.x = cx + (nx - cx) * c.progress;
      c.y = cy + (ny - cy) * c.progress;

      const cellOwner = this.owner[currIdx];
      if (
        cellOwner > 0 &&
        cellOwner !== c.ownerId &&
        cellOwner !== c.partnerOwnerId &&
        this.areAtWar(cellOwner, c.ownerId)
      ) {
        const raider = this.getRealm(cellOwner);
        if (raider && raider.alive) {
          raider.gold += c.goldValue;
          raider.caravansRaided++;
          if (!isDemo) {
            this.spawnParticles(c.x, c.y, '#E5A93C', 14);
            if (raider.isPlayer) {
              this.addCallout(c.x, c.y - 1.5, `+${c.goldValue}g RAID!`, '#E5A93C');
              this.setAlert(
                `Caravan intercepted! Plundered +${c.goldValue}g from ${owner.name}.`,
                'gold'
              );
              audioEngine.playCaravanGold(true);
            } else if (owner.isPlayer) {
              this.addCallout(c.x, c.y - 1.5, 'CARAVAN RAIDED!', '#EF4444');
              this.setAlert(
                `${raider.name} raided your caravan (-${c.goldValue}g lost)!`,
                'crimson'
              );
              audioEngine.playUiClick();
            }
          }
        }
        this.caravans.splice(i, 1);
        continue;
      }

      if (c.pathIndex >= c.path.length - 1) {
        owner.gold += c.goldValue;
        if (c.isAlliedTrade) {
          const partner = this.getRealm(c.partnerOwnerId);
          if (partner && partner.alive) {
            partner.gold += Math.round(c.goldValue * 0.6);
          }
        }
        if (!isDemo && owner.isPlayer) {
          this.addCallout(c.x, c.y - 1.5, `+${c.goldValue}g`, '#E5A93C');
          audioEngine.playCaravanGold(false);
        }
        this.caravans.splice(i, 1);
      }
    }
  }

  private updateSeaConvoys(dt: number, isDemo: boolean): void {
    for (const r of this.realms) r.seaTradeIncomePerMin = 0;

    for (let i = this.seaConvoys.length - 1; i >= 0; i--) {
      const c = this.seaConvoys[i];
      const owner = this.getRealm(c.ownerId);
      if (!owner || !owner.alive) {
        this.seaConvoys.splice(i, 1);
        continue;
      }

      owner.seaTradeIncomePerMin += Math.round((c.goldValue / Math.max(4, c.duration)) * 60);
      c.progress += dt / c.duration;

      const t = Math.min(1, c.progress);
      const dx = c.targetX - c.startX;
      const dy = c.targetY - c.startY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const arcLift = Math.sin(t * Math.PI) * Math.min(9, len * 0.14);
      const perpX = -dy / len;
      const perpY = dx / len;
      c.x = c.startX + dx * t + perpX * arcLift;
      c.y = c.startY + dy * t + perpY * arcLift;

      // Enemy fleets can intercept & plunder sea convoys mid-voyage!
      let raided = false;
      for (const f of this.fleets) {
        if (
          f.ownerId !== c.ownerId &&
          f.ownerId !== c.partnerOwnerId &&
          this.areAtWar(f.ownerId, c.ownerId) &&
          Math.hypot(f.x - c.x, f.y - c.y) <= 5.0
        ) {
          const raider = this.getRealm(f.ownerId);
          if (raider && raider.alive) {
            raider.gold += c.goldValue;
            raider.caravansRaided++;
            if (!isDemo) {
              this.spawnParticles(c.x, c.y, '#38BDF8', 14);
              if (raider.isPlayer) {
                this.addCallout(c.x, c.y - 1.5, `+${c.goldValue}g SEA RAID!`, '#E5A93C');
                this.setAlert(
                  `Fleet intercepted ${owner.name}'s merchant ship (+${c.goldValue}g)!`,
                  'gold'
                );
                audioEngine.playCaravanGold(true);
              } else if (owner.isPlayer) {
                this.addCallout(c.x, c.y - 1.5, 'CONVOY SUNK!', '#EF4444');
                this.setAlert(
                  `${raider.name}'s fleet plundered your merchant convoy (-${c.goldValue}g).`,
                  'crimson'
                );
              }
            }
          }
          raided = true;
          break;
        }
      }
      if (raided) {
        this.seaConvoys.splice(i, 1);
        continue;
      }

      if (c.progress >= 1) {
        owner.gold += c.goldValue;
        if (c.isAlliedTrade) {
          const partner = this.getRealm(c.partnerOwnerId);
          if (partner && partner.alive) {
            partner.gold += Math.round(c.goldValue * 0.6);
          }
        }
        if (!isDemo && owner.isPlayer) {
          this.addCallout(c.x, c.y - 1.5, `+${c.goldValue}g SEA`, '#38BDF8');
          audioEngine.playCaravanGold(false);
        }
        this.seaConvoys.splice(i, 1);
      }
    }
  }

  private updateFleets(dt: number, isDemo: boolean): void {
    for (let i = this.fleets.length - 1; i >= 0; i--) {
      const f = this.fleets[i];
      f.progress += dt / f.duration;

      const t = Math.min(1, f.progress);
      const dx = f.targetX - f.startX;
      const dy = f.targetY - f.startY;
      const arcLift = Math.sin(t * Math.PI) * Math.min(7.5, Math.hypot(dx, dy) * 0.12);
      const len = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / len;
      const perpY = dx / len;

      f.x = f.startX + dx * t + perpX * arcLift;
      f.y = f.startY + dy * t + perpY * arcLift;

      if (f.progress >= 1) {
        this.resolveFleetLanding(f, isDemo);
        this.fleets.splice(i, 1);
      }
    }
  }

  private resolveFleetLanding(f: Fleet, isDemo: boolean): void {
    const owner = this.getRealm(f.ownerId);
    if (!owner || !owner.alive) return;

    const targetIdx = f.targetY * this.gridW + f.targetX;
    const defenderId = this.owner[targetIdx];

    if (
      defenderId > 0 &&
      defenderId !== owner.id &&
      !this.areAtWar(owner.id, defenderId)
    ) {
      owner.troops = Math.min(owner.maxTroops, owner.troops + f.troops);
      return;
    }

    const defender =
      defenderId > 0 && defenderId !== owner.id ? this.getRealm(defenderId) : undefined;
    const season = this.getCalendarInfo().config;
    const affectedDefenders = new Set<number>();
    let remaining = f.troops;
    let landedTiles = 0;

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 5) continue;
        const nx = f.targetX + dx;
        const ny = f.targetY + dy;
        if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
        const idx = ny * this.gridW + nx;
        if (this.map.terrain[idx] === TerrainType.Ocean) continue;
        const prev = this.owner[idx];
        if (prev === owner.id) continue;
        if (prev > 0 && !this.areAtWar(owner.id, prev)) continue;

        const defInfo = this.getCellDefenseMultiplier(idx, prev, season);
        const tileCost = (prev === 0 ? 11 : 22) * defInfo.total;
        if (remaining < tileCost) continue;
        remaining -= tileCost;

        if (prev > 0) {
          affectedDefenders.add(prev);
          const prevRealm = this.getRealm(prev);
          if (prevRealm) {
            prevRealm.tileCount = Math.max(0, prevRealm.tileCount - 1);
            prevRealm.troops = Math.max(0, prevRealm.troops - tileCost * 0.65);
          }
          this.recordWarCasualties(owner.id, prev, tileCost, tileCost * 0.65, 1);
        }
        this.owner[idx] = owner.id;
        owner.tileCount++;
        landedTiles++;
        this.recentConqueredTiles.set(owner.id, (this.recentConqueredTiles.get(owner.id) ?? 0) + 1);
        this.handleTileStructureCapture(idx, owner, isDemo);
      }
    }

    if (landedTiles > 0) {
      this.territoryDirty = true;
      this.unreachableCaravanPairs.clear();
      this.spatialCache.invalidate();
      this.recomputeRealmCap(owner);
      for (const defId of affectedDefenders) {
        const defRealm = this.getRealm(defId);
        if (defRealm) {
          this.recomputeRealmCap(defRealm);
          if (defRealm.tileCount <= 0 && defRealm.alive) {
            this.handleRealmEliminated(defRealm, owner, isDemo);
          }
        }
      }
      if (remaining > 20) {
        this.offensives.push({
          id: this.nextId++,
          attackerId: owner.id,
          targetOwnerId: defenderId === owner.id ? 0 : defenderId,
          troopsRemaining: remaining,
          initialTroops: remaining,
          focusX: f.targetX,
          focusY: f.targetY,
          isFocused: true,
          age: 0,
          frontierCells: [],
          corridorId: null,
        });
      }
      if (!isDemo) {
        this.spawnParticles(f.targetX, f.targetY, '#38BDF8', 16);
        if (owner.isPlayer) {
          this.addCallout(f.targetX, f.targetY - 2, 'BEACHHEAD LANDED', '#38BDF8');
          this.triggerShake(3.2, 0.18);
          audioEngine.playOrderAttack();
        } else if (defender?.isPlayer) {
          this.addCallout(f.targetX, f.targetY - 2, 'COASTAL INVASION!', '#EF4444');
          this.setAlert(`${owner.name} landed a naval fleet on your shore!`, 'crimson');
          this.triggerShake(4.2, 0.24);
          audioEngine.playBetrayalHorn();
        }
      }
    } else if (owner.alive && remaining > 0) {
      owner.troops = Math.min(owner.maxTroops, owner.troops + Math.round(remaining * 0.6));
    }
  }

  private updatePacts(dt: number, isDemo: boolean): void {
    for (let i = this.pacts.length - 1; i >= 0; i--) {
      const p = this.pacts[i];
      const otherId = p.realmA === 1 ? p.realmB : p.realmA;
      const involvesPlayer = p.realmA === 1 || p.realmB === 1;
      const ra = this.getRealm(p.realmA);
      const rb = this.getRealm(p.realmB);

      if (p.status === 'ACTIVE') {
        p.remainingSec -= dt;
        if (p.remainingSec <= PACT_EXPIRY_NOTICE_SEC && p.remainingSec > 0 && !p.expiryNoticed) {
          p.expiryNoticed = true;
          if (!isDemo && involvesPlayer) {
            const other = this.getRealm(otherId);
            this.setAlert(
              `Pact with ${other?.name ?? 'partner'} expires in ${Math.ceil(p.remainingSec)}s — renew or let it lapse.`,
              'gold'
            );
            this.queueDiplomaticDispatch({
              kind: 'PACT_RENEW',
              sourceRealmId: otherId,
              targetRealmId: 1,
              title: `Pact Expiring with ${other?.name ?? 'Partner'}`,
              subtitle: `Non-Aggression Pact · ${Math.ceil(p.remainingSec)}s Remaining`,
              body: `Your Non-Aggression Pact with ${other?.name ?? 'this realm'} will soon expire peacefully, followed by a ${PACT_END_GRACE_SEC}s grace period. Would you like to renew it?`,
              choices: [
                { id: 'renew_pact', label: 'Renew Pact (3m)', effectText: 'Extend Pact · +10 Relations' },
                { id: 'let_expire', label: 'Let Pact Lapse', effectText: `${PACT_END_GRACE_SEC}s grace after expiry` },
              ],
            });
          }
        }
        if (p.remainingSec <= 0) {
          const pair = this.getPairState(p.realmA, p.realmB);
          pair.state = 'TRUCE';
          pair.truceRemainingSec = PACT_END_GRACE_SEC;
          pair.truceReason = 'PACT_ENDED';
          if (involvesPlayer) {
            this.playerReputation = Math.min(100, this.playerReputation + 6);
            this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
              (d) => !(d.kind === 'PACT_RENEW' && d.sourceRealmId === otherId)
            );
          }
          this.pacts.splice(i, 1);
          this.diplomacyBordersDirty = true;
          if (ra && rb) {
            this.recordDiplomacyEvent(
              'PACT',
              `Pact between ${ra.name} and ${rb.name} expired peacefully (${PACT_END_GRACE_SEC}s grace truce).`,
              [p.realmA, p.realmB],
              involvesPlayer ? 'gold' : undefined,
              isDemo
            );
          }
        }
      } else {
        p.breakCountdown -= dt;
        if (p.breakCountdown <= 0) {
          const pair = this.getPairState(p.realmA, p.realmB);
          pair.state = 'TRUCE';
          pair.truceRemainingSec = PACT_END_GRACE_SEC;
          pair.truceReason = 'PACT_ENDED';
          if (involvesPlayer) {
            this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
              (d) => !(d.kind === 'PACT_RENEW' && d.sourceRealmId === otherId)
            );
          }
          this.pacts.splice(i, 1);
          this.diplomacyBordersDirty = true;
          if (ra && rb) {
            this.recordDiplomacyEvent(
              'PACT',
              `Broken Pact between ${ra.name} and ${rb.name} ended (${PACT_END_GRACE_SEC}s post-pact grace).`,
              [p.realmA, p.realmB],
              involvesPlayer ? 'crimson' : undefined,
              isDemo
            );
          }
          if (!isDemo && involvesPlayer) {
            audioEngine.playOrderAttack();
          }
        }
      }
    }
  }

  public getCachedSpatialData(): WorldSpatialCacheData {
    if (!this.territoryDirty && this.spatialCache.isFresh(this.elapsedSec, 0.35)) {
      const cached = this.spatialCache.getCached();
      if (cached) return cached;
    }
    const realmSnapshots: AiRealmSnapshot[] = this.realms.map((r) => ({
      id: r.id,
      name: r.name,
      isPlayer: r.isPlayer,
      isMinor: r.isMinor,
      personality: r.personality,
      troops: r.troops,
      maxTroops: r.maxTroops,
      gold: r.gold,
      influence: r.influence,
      tileCount: r.tileCount,
      capitalIdx: r.capitalIdx,
      centroidX: r.centroidX,
      centroidY: r.centroidY,
      alive: r.alive,
      caravanIncomePerMin: r.caravanIncomePerMin,
      seaTradeIncomePerMin: r.seaTradeIncomePerMin,
      stability: r.stability,
      recentConqueredTiles: this.recentConqueredTiles.get(r.id) ?? 0,
    }));
    return this.spatialCache.getOrRebuild({
      elapsedSec: this.elapsedSec,
      gridW: this.gridW,
      gridH: this.gridH,
      totalLandTiles: this.map.totalLandTiles,
      owner: this.owner,
      terrain: this.map.terrain,
      isCoast: this.map.isCoast,
      fortOwnerMask: this.fortOwnerMask,
      realms: realmSnapshots,
    });
  }

  private buildAiSnapshot(isDemo: boolean): AiWorldSnapshot {
    const era = this.getGrowthEraInfo(isDemo);
    const inGracePeriod =
      !isDemo && (this.isTutorialMode || this.stageElapsedSec < this.diffConfig.earlyGraceSec);
    const realmSnapshots: AiRealmSnapshot[] = [];
    const realmsById = new Map<number, AiRealmSnapshot>();
    for (const r of this.realms) {
      const snap: AiRealmSnapshot = {
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        isMinor: r.isMinor,
        personality: r.personality,
        troops: r.troops,
        maxTroops: r.maxTroops,
        gold: r.gold,
        influence: r.influence,
        tileCount: r.tileCount,
        capitalIdx: r.capitalIdx,
        centroidX: r.centroidX,
        centroidY: r.centroidY,
        alive: r.alive,
        caravanIncomePerMin: r.caravanIncomePerMin,
        seaTradeIncomePerMin: r.seaTradeIncomePerMin,
        stability: r.stability,
        recentConqueredTiles: this.recentConqueredTiles.get(r.id) ?? 0,
      };
      realmSnapshots.push(snap);
      realmsById.set(r.id, snap);
    }

    const spatial = this.spatialCache.getOrRebuild({
      elapsedSec: this.elapsedSec,
      gridW: this.gridW,
      gridH: this.gridH,
      totalLandTiles: this.map.totalLandTiles,
      owner: this.owner,
      terrain: this.map.terrain,
      isCoast: this.map.isCoast,
      fortOwnerMask: this.fortOwnerMask,
      realms: realmSnapshots,
    });

    const hostileToPlayerIds = new Set<number>();
    for (const off of this.offensives) {
      if (off.targetOwnerId === 1) {
        hostileToPlayerIds.add(off.attackerId);
      }
    }
    for (const pair of this.diplomaticPairs.values()) {
      if (pair.state === 'WAR' || pair.state === 'DECLARED') {
        if (pair.realmA === 1) hostileToPlayerIds.add(pair.realmB);
        else if (pair.realmB === 1) hostileToPlayerIds.add(pair.realmA);
      }
    }

    return {
      gridW: this.gridW,
      gridH: this.gridH,
      totalLandTiles: this.map.totalLandTiles,
      elapsedSec: this.elapsedSec,
      isDemo,
      isTutorialMode: this.isTutorialMode,
      eraId: era.id,
      diffConfig: this.diffConfig,
      inGracePeriod,
      realms: realmSnapshots,
      realmsById,
      structures: this.structures,
      regiments: this.regiments,
      offensives: this.offensives,
      pacts: this.pacts,
      alliances: this.alliances,
      coalitions: this.coalitions,
      diplomaticPairs: this.diplomaticPairs,
      relations: this.relations,
      claims: this.claims,
      grudges: this.grudges,
      resourceNodes: this.map.resourceNodes,
      terrain: this.map.terrain,
      isCoast: this.map.isCoast,
      owner: this.owner,
      fortOwnerMask: this.fortOwnerMask,
      neighborsByRealm: spatial.neighborsByRealm,
      neutralBordersByRealm: spatial.neutralBordersByRealm,
      rivalBordersByPair: spatial.rivalBordersByPair,
      ownBorderCellsByRealm: spatial.ownBorderCellsByRealm,
      pairDefenseSummary: spatial.pairDefenseSummary,
      threatScores: spatial.threatScores,
      hostileToPlayerIds,
      memories: this.aiMemory,
    };
  }

  private applyAiAction(
    realm: Realm,
    action: AiIntentAction,
    isDemo: boolean,
    snapshot: AiWorldSnapshot
  ): void {
    switch (action.type) {
      case 'MUSTER_REGIMENT':
        this.musterRegiment(realm.id, action.unitClass, action.x, action.y, action.allocationPct);
        break;
      case 'BUILD_STRUCTURE':
        this.buildStructure(
          realm.id,
          action.structureType,
          action.x,
          action.y,
          action.allocationPct ?? 0.35
        );
        break;
      case 'LAUNCH_FLEET': {
        const port = this.structures.find((s) => s.id === action.portId && s.ownerId === realm.id);
        if (port && port.fleetCooldown <= 0) {
          port.rallyX = action.targetX;
          port.rallyY = action.targetY;
          this.launchFleetFromPort(port.id, action.allocationPct);
        }
        break;
      }
      case 'ORDER_REGIMENT': {
        const reg = this.regiments.find((rg) => rg.id === action.regimentId && rg.ownerId === realm.id);
        if (reg) {
          if (action.stance) reg.stance = action.stance;
          this.orderRegimentMove(reg.id, action.targetX, action.targetY);
        }
        break;
      }
      case 'ENTRENCH_REGIMENT': {
        const reg = this.regiments.find((rg) => rg.id === action.regimentId && rg.ownerId === realm.id);
        if (reg && reg.stance !== 'ENTRENCH') {
          this.setRegimentStance(reg.id, 'ENTRENCH');
        }
        break;
      }
      case 'BREAK_PACT': {
        this.breakPactById(action.pactId, realm.id, isDemo);
        break;
      }
      case 'RENEW_PACT': {
        const pact = this.pacts.find((p) => p.id === action.pactId && p.status === 'ACTIVE');
        if (pact) {
          pact.remainingSec = PACT_DURATION_SEC;
          pact.expiryNoticed = false;
          const other = this.getRealm(action.targetRealmId);
          if (other) {
            this.recordDiplomacyEvent(
              'PACT',
              `${realm.name} and ${other.name} renewed their Non-Aggression Pact.`,
              [realm.id, other.id],
              other.isPlayer ? 'emerald' : undefined,
              isDemo
            );
          }
        }
        break;
      }
      case 'PROPOSE_PACT': {
        const other = this.getRealm(action.targetRealmId);
        if (!other || !other.alive || other.isPlayer) break;
        if (this.getPactBetween(realm.id, other.id) || this.getAllianceBetween(realm.id, other.id)) break;
        const pairState = this.getPairState(realm.id, other.id).state;
        if (pairState === 'WAR' || pairState === 'DECLARED') break;
        const countA = this.pacts.filter((p) => p.realmA === realm.id || p.realmB === realm.id).length;
        const countB = this.pacts.filter((p) => p.realmA === other.id || p.realmB === other.id).length;
        if (countA >= MAX_PLAYER_PACTS || countB >= MAX_PLAYER_PACTS) break;
        const rSnap = snapshot.realmsById.get(realm.id);
        const oSnap = snapshot.realmsById.get(other.id);
        if (!rSnap || !oSnap) break;
        const acc = shouldAcceptPact(
          rSnap,
          oSnap,
          this.getRelation(other.id, realm.id),
          this.isTutorialMode,
          false
        );
        if (acc.ok) {
          this.createPact(realm.id, other.id, isDemo);
          this.diplomacyBordersDirty = true;
        }
        break;
      }
      case 'PROPOSE_ALLIANCE': {
        const other = this.getRealm(action.targetRealmId);
        if (!other || !other.alive || other.isPlayer) break;
        if (this.getAllianceBetween(realm.id, other.id)) break;
        const pairState = this.getPairState(realm.id, other.id).state;
        if (pairState === 'WAR' || pairState === 'DECLARED') break;
        const rSnap = snapshot.realmsById.get(realm.id);
        const oSnap = snapshot.realmsById.get(other.id);
        if (!rSnap || !oSnap) break;
        const threatHigh = (snapshot.threatScores.get(1) ?? 0) >= 42 ||
          snapshot.realms.some((x) => x.alive && x.id !== realm.id && x.id !== other.id && (snapshot.threatScores.get(x.id) ?? 0) >= 48);
        const acc = shouldAcceptAlliance(
          rSnap,
          oSnap,
          this.getRelation(other.id, realm.id),
          threatHigh,
          false
        );
        if (acc.ok) {
          this.formAlliance(realm.id, other.id, isDemo);
        }
        break;
      }
      case 'BREAK_ALLIANCE': {
        this.breakAllianceById(action.allianceId, realm.id, isDemo);
        break;
      }
      case 'FABRICATE_CLAIM': {
        const target = this.getRealm(action.targetRealmId);
        if (!target || !target.alive) break;
        const cost = DIPLOMACY_ACTION_COSTS.FABRICATE_CLAIM;
        if (realm.influence < cost) break;
        realm.influence -= cost;
        this.setClaim(realm.id, target.id, 180);
        this.adjustRelation(target.id, realm.id, -20);
        this.addGrudge(target.id, realm.id, 'CLAIM', 20, 220);
        this.recordDiplomacyEvent(
          'CLAIM',
          `${realm.name} fabricated a Casus Belli claim against ${target.name}!`,
          [realm.id, target.id],
          target.isPlayer ? 'crimson' : undefined,
          isDemo
        );
        if (!isDemo && target.isPlayer) {
          this.queueDiplomaticDispatch({
            kind: 'CLAIM_WARNING',
            sourceRealmId: realm.id,
            targetRealmId: 1,
            title: `${realm.name} Fabricated a Claim`,
            subtitle: `${realm.personality} Intent · Early Warning`,
            body: `Envoys report ${realm.name} is pressing territorial claims along your border. Expect a war declaration unless relations improve or you secure a Pact.`,
            choices: [
              { id: 'prepare_pact', label: 'Offer Formal Pact (55 Inf)', effectText: 'Block hostilities if accepted' },
              { id: 'dismiss', label: 'Prepare Defenses', effectText: 'Fortify the threatened front' },
            ],
          });
        }
        break;
      }
      case 'DECLARE_WAR': {
        const queued =
          action.focusX !== undefined && action.focusY !== undefined
            ? {
                targetX: action.focusX,
                targetY: action.focusY,
                allocationPct: 0.25,
                isFocused: true,
              }
            : undefined;
        const ok = this.declareWar(realm.id, action.targetRealmId, queued, false, isDemo, false);
        if (ok && action.targetRealmId === 1) {
          snapshot.hostileToPlayerIds.add(realm.id);
        }
        break;
      }
      case 'OFFER_PEACE': {
        const target = this.getRealm(action.targetRealmId);
        if (!target || !target.alive) break;
        const pair = this.getPairState(realm.id, target.id);
        if (pair.state !== 'WAR' || pair.peaceOfferCooldownSec > 0) break;
        if (target.isPlayer) {
          if (isDemo) {
            this.signWhitePeace(realm.id, target.id, true);
          } else {
            pair.peaceOfferFromId = realm.id;
            pair.peaceOfferCooldownSec = 35;
            this.queueDiplomaticDispatch({
              kind: 'PEACE_OFFER',
              sourceRealmId: realm.id,
              targetRealmId: 1,
              title: `${realm.name} Offers White Peace`,
              subtitle: `War Exhaustion · ${Math.ceil(pair.warDurationSec)}s Campaign`,
              body: `${realm.name} seeks an honorable White Peace. Borders will freeze where your armies stand under a ${PEACE_TRUCE_SEC}s truce.`,
              choices: [
                { id: 'accept_peace', label: 'Sign White Peace', effectText: `${PEACE_TRUCE_SEC}s truce · status quo borders` },
                { id: 'refuse_peace', label: 'Press the War', effectText: 'Decline peace offer' },
              ],
            });
          }
        } else {
          const targetSnap = snapshot.realmsById.get(target.id);
          if (!targetSnap) break;
          const targetExh = pair.realmA === target.id ? pair.warExhaustionA : pair.warExhaustionB;
          const myExh = pair.realmA === realm.id ? pair.warExhaustionA : pair.warExhaustionB;
          const oppRatio = realm.troops / Math.max(90, target.troops);
          if (shouldAcceptPeace(targetSnap, targetExh, myExh, oppRatio, false) || targetExh >= 34) {
            this.signWhitePeace(realm.id, target.id, isDemo);
          } else {
            pair.peaceOfferCooldownSec = 25;
          }
        }
        break;
      }
      case 'ORGANIZE_COALITION': {
        this.updateCoalitions(isDemo);
        break;
      }
      case 'LAUNCH_ATTACK': {
        const ok = this.launchAttack(
          realm.id,
          action.targetX,
          action.targetY,
          action.allocationPct,
          action.isFocused
        );
        if (ok && action.targetOwnerId === 1) {
          snapshot.hostileToPlayerIds.add(realm.id);
        }
        break;
      }
      case 'UPDATE_MEMORY': {
        const prev = this.aiMemory.get(realm.id);
        this.aiMemory.set(realm.id, action.memory);
        if (
          !isDemo &&
          action.memory.committedTargetId === 1 &&
          action.memory.posture === 'PREPARE_WAR' &&
          (!prev || prev.lastWarnedTargetId !== 1 || this.elapsedSec - prev.lastWarningAtSec > 75)
        ) {
          action.memory.lastWarnedTargetId = 1;
          action.memory.lastWarningAtSec = this.elapsedSec;
          this.setAlert(`${realm.name} is massing forces near your border.`, 'crimson');
        }
        break;
      }
      default:
        break;
    }
  }

  private updateAi(dt: number, isDemo: boolean): void {
    const era = this.getGrowthEraInfo(isDemo);
    let snapshot: AiWorldSnapshot | null = null;

    for (const r of this.realms) {
      if (r.isPlayer || !r.alive) continue;
      r.aiThinkTimer -= dt;
      if (r.aiThinkTimer > 0) continue;

      const paceFactor = era.id === 'OPENING' ? 1.85 : era.id === 'ENDGAME' ? 1.05 : 1.55;
      const baseInterval = (this.isTutorialMode ? 4.8 : this.diffConfig.aiThinkInterval) * paceFactor;
      r.aiThinkTimer = baseInterval * (0.8 + this.rng.next() * 0.5) * (r.isMinor ? 1.35 : 1);

      if (!snapshot) {
        snapshot = this.buildAiSnapshot(isDemo);
      }
      const realmSnap = snapshot.realmsById.get(r.id);
      if (!realmSnap) continue;

      const actions = evaluateAiTurn(snapshot, realmSnap, this.rng);
      for (const action of actions) {
        this.applyAiAction(r, action, isDemo, snapshot);
      }
    }
  }

  private recomputeCentroids(): void {
    this.centroidSumX.fill(0);
    this.centroidSumY.fill(0);
    this.centroidCount.fill(0);

    for (let y = 0; y < this.gridH; y++) {
      const row = y * this.gridW;
      for (let x = 0; x < this.gridW; x++) {
        const o = this.owner[row + x];
        if (o > 0 && o < 256) {
          this.centroidSumX[o] += x;
          this.centroidSumY[o] += y;
          this.centroidCount[o]++;
        }
      }
    }

    for (const r of this.realms) {
      if (r.id < 256 && this.centroidCount[r.id] > 0) {
        r.tileCount = this.centroidCount[r.id];
        r.centroidX = this.centroidSumX[r.id] / r.tileCount;
        r.centroidY = this.centroidSumY[r.id] / r.tileCount;
      } else {
        r.tileCount = 0;
        if (!r.isPlayer && r.alive) {
          this.handleRealmEliminated(r, this.getPlayer() ?? r, this.phase === 'TITLE_MENU');
        } else {
          r.alive = false;
        }
      }
    }
  }

  private checkVictoryOrDefeat(): void {
    const player = this.getPlayer();
    if (!player) return;

    if (!player.alive || player.tileCount <= 0) {
      this.phase = 'GAME_OVER';
      this.victoryReason = null;
      audioEngine.playDefeat();
      return;
    }

    const landPct = (player.tileCount / Math.max(1, this.map.totalLandTiles)) * 100;
    const rivalsAlive = this.realms.filter((r) => !r.isPlayer && r.alive).length;
    if (landPct >= VICTORY_LAND_PCT || rivalsAlive === 0) {
      this.phase = 'VICTORY';
      this.victoryReason =
        rivalsAlive === 0
          ? 'Uncontested Continental Hegemony'
          : `Military Domination (${landPct.toFixed(1)}% Theater Control)`;
      audioEngine.playVictory();
      return;
    }

    // Civilization VII-inspired Grand Legacy Victory: 3 of 4 Legacy Paths + 45%+ territory!
    const legacies = this.computeLegacyPaths(player);
    const doneCount = legacies.filter((l) => l.completed).length;
    if (doneCount >= 3 && landPct >= 45) {
      this.phase = 'VICTORY';
      this.victoryReason = `Grand Imperial Legacy (${doneCount}/4 Legacy Paths & ${landPct.toFixed(1)}% Territory)`;
      audioEngine.playVictory();
    }
  }

  private addCallout(x: number, y: number, text: string, color: string): void {
    this.callouts.push({
      id: this.nextId++,
      x,
      y,
      text,
      color,
      age: 0,
      duration: 1.55,
    });
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + this.rng.next() * 0.5;
      const speed = 2.8 + this.rng.next() * 7.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: 1.6 + this.rng.next() * 2.2,
        age: 0,
        maxAge: 0.45 + this.rng.next() * 0.35,
      });
    }
  }

  private updateVisualFx(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += dt;
      c.y -= dt * 2.4;
      if (c.age >= c.duration) this.callouts.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      if (p.age >= p.maxAge) this.particles.splice(i, 1);
    }
  }

  public getHudSnapshot(): HudSnapshot {
    const player = this.getPlayer();
    const totalLand = Math.max(1, this.map.totalLandTiles);
    const aliveRealms = this.realms
      .filter((r) => r.alive)
      .sort((a, b) => b.tileCount - a.tileCount);
    const top = aliveRealms[0] ?? null;
    const growthEra = this.getGrowthEraInfo(this.phase === 'TITLE_MENU');

    let playerSnap: HudSnapshot['player'] = null;
    let playerEcon: ReturnType<GameEngine['computeRealmEconomyBreakdown']> | undefined;
    if (player) {
      const season = this.getCalendarInfo().config;
      const growth = this.computeGrowthRate(player, false, growthEra, season);
      const econ = this.computeRealmEconomyBreakdown(player, season);
      playerEcon = econ;
      let townCount = 0;
      let fortCount = 0;
      let portCount = 0;
      let outpostCount = 0;
      const playerGarrisons: Structure[] = [];
      let stationedSum = 0;
      for (const s of this.structures) {
        if (s.ownerId !== player.id) continue;
        if (s.type === 'TOWN' || s.type === 'CAPITAL') townCount++;
        else if (s.type === 'FORT') fortCount++;
        else if (s.type === 'PORT') portCount++;
        else if (s.type === 'GARRISON') {
          playerGarrisons.push(s);
          stationedSum += s.stationedTroops;
        } else if (s.type === 'OUTPOST') outpostCount++;
      }
      const playerRegs: Regiment[] = [];
      let fieldedSum = 0;
      let cutOffRegiments = 0;
      for (const r of this.regiments) {
        if (r.ownerId !== player.id) continue;
        playerRegs.push(r);
        fieldedSum += r.troops;
        if (r.supply === 'CUT_OFF') cutOffRegiments++;
      }
      let corridorCount = 0;
      for (const c of this.corridors) {
        if (c.ownerId === player.id) corridorCount++;
      }
      const stationedTotal = Math.floor(stationedSum);
      const fieldedTroops = Math.floor(fieldedSum);

      playerSnap = {
        id: player.id,
        name: player.name,
        troops: Math.floor(player.troops),
        fieldedTroops,
        stationedTotal,
        maxTroops: player.maxTroops,
        troopRatio: player.troops / Math.max(1, player.maxTroops),
        growthRatePerSec: growth.ratePerSec,
        inSweetSpot: growth.inSweetSpot,
        gold: Math.floor(player.gold),
        caravanIncomePerMin: player.caravanIncomePerMin,
        seaTradeIncomePerMin: player.seaTradeIncomePerMin,
        taxPolicy: player.taxPolicy,
        taxGoldPerSec: econ.taxGoldPerSec,
        nodeGoldPerSec: econ.nodeGoldPerSec,
        townGoldPerSec: econ.townGoldPerSec,
        upkeepPerSec: econ.upkeepPerSec,
        debtPerSec: econ.debtPerSec,
        netGoldPerSec: econ.netGoldPerSec,
        warBondDebtSec: player.warBondDebtSec,
        warBondStacks: player.warBondStacks,
        controlledNodesCount: econ.controlledNodesCount,
        totalNodesCount: this.map.resourceNodes.length,
        marketCount: econ.marketCount,
        granaryCount: econ.granaryCount,
        mintCount: econ.mintCount,
        landPct: (player.tileCount / totalLand) * 100,
        townCount,
        fortCount,
        portCount,
        garrisonCount: playerGarrisons.length,
        outpostCount,
        corridorCount,
        regimentCount: playerRegs.length,
        maxRegiments: this.getMaxRegimentsForRealm(player),
        cutOffRegiments,
        alive: player.alive,
        caravansRaided: player.caravansRaided,
        fortsBuilt: player.fortsBuilt,
        fleetsLaunched: player.fleetsLaunched,
        peakLandPct: player.peakLandPct,
        ...this.getPlayerSimulationHudFields(player),
      };
    }

    const cal = this.getCalendarInfo();
    const legacyPaths = player ? this.computeLegacyPaths(player, playerEcon) : [];
    const completedLegacyCount = legacyPaths.filter((l) => l.completed).length;
    const diplomacy = player ? this.buildDiplomaticLedger(player, totalLand) : [];
    const effectiveCosts: HudSnapshot['effectiveCosts'] = {
      TOWN: player ? this.getEffectiveStructureCost(player, 'TOWN') : STRUCTURE_COSTS.TOWN,
      FORT: player ? this.getEffectiveStructureCost(player, 'FORT') : STRUCTURE_COSTS.FORT,
      PORT: player ? this.getEffectiveStructureCost(player, 'PORT') : STRUCTURE_COSTS.PORT,
      FLEET: STRUCTURE_COSTS.FLEET,
      GARRISON: player ? this.getEffectiveStructureCost(player, 'GARRISON') : STRUCTURE_COSTS.GARRISON,
      OUTPOST: player ? this.getEffectiveStructureCost(player, 'OUTPOST') : STRUCTURE_COSTS.OUTPOST,
    };
    const godModeFlags: HudSnapshot['godModeFlags'] = {
      infiniteGold: this.godMode.infiniteGold,
      infiniteTroops: this.godMode.infiniteTroops,
      instantCooldowns: this.godMode.instantCooldowns,
      forceAcceptPacts: this.godMode.forceAcceptPacts,
    };

    const playerPacts = this.pacts
      .filter((p) => p.realmA === 1 || p.realmB === 1)
      .map((p) => {
        const otherId = p.realmA === 1 ? p.realmB : p.realmA;
        const other = this.getRealm(otherId);
        return {
          id: p.id,
          otherId,
          otherName: other?.name ?? 'Realm',
          otherColor: other?.color.border ?? '#94A3B8',
          status: p.status,
          remainingSec: p.remainingSec,
          breakCountdown: p.breakCountdown,
          brokenByOther: p.brokenByRealmId !== null && p.brokenByRealmId !== 1,
          expiringSoon: p.status === 'ACTIVE' && p.remainingSec <= PACT_EXPIRY_NOTICE_SEC,
        };
      });

    const playerAlliances = this.alliances
      .filter((a) => a.realmA === 1 || a.realmB === 1)
      .map((a) => {
        const otherId = a.realmA === 1 ? a.realmB : a.realmA;
        const other = this.getRealm(otherId);
        return {
          id: a.id,
          otherId,
          otherName: other?.name ?? 'Realm',
          otherColor: other?.color.border ?? '#94A3B8',
          status: a.status,
          breakCountdown: a.breakCountdown,
          brokenByOther: a.brokenByRealmId !== null && a.brokenByRealmId !== 1,
        };
      });

    const playerWars: HudSnapshot['wars'] = [];
    for (const pair of this.diplomaticPairs.values()) {
      if (pair.state !== 'WAR' && pair.state !== 'DECLARED') continue;
      if (pair.realmA !== 1 && pair.realmB !== 1) continue;
      const otherId = pair.realmA === 1 ? pair.realmB : pair.realmA;
      const other = this.getRealm(otherId);
      if (!other || !other.alive) continue;
      playerWars.push({
        otherId,
        otherName: other.name,
        otherColor: other.color.border,
        state: pair.state,
        declaredByPlayer: pair.declaredByRealmId === 1,
        countdownSec: pair.countdownSec,
        warExhaustion: Math.round(pair.realmA === 1 ? pair.warExhaustionA : pair.warExhaustionB),
        enemyWarExhaustion: Math.round(pair.realmA === 1 ? pair.warExhaustionB : pair.warExhaustionA),
        warDurationSec: pair.warDurationSec,
      });
    }

    const coalitionSnaps = this.coalitions.map((c) => ({
      id: c.id,
      targetRealmId: c.targetRealmId,
      targetName: this.getRealm(c.targetRealmId)?.name ?? 'Empire',
      memberIds: [...c.memberRealmIds],
      memberNames: c.memberRealmIds
        .map((id) => this.getRealm(id)?.name)
        .filter((n): n is string => Boolean(n)),
      threatScore: Math.round(c.threatScore),
    }));

    const selectedPortStruct =
      this.selectedPortId !== null
        ? this.structures.find(
            (s) => s.id === this.selectedPortId && s.ownerId === 1 && s.type === 'PORT'
          ) ?? null
        : null;

    const selectedTownStruct =
      this.selectedTownId !== null
        ? this.structures.find(
            (s) =>
              s.id === this.selectedTownId &&
              s.ownerId === 1 &&
              (s.type === 'TOWN' || s.type === 'CAPITAL')
          ) ?? null
        : null;

    const selectedGarrisonStructs = this.selectedGarrisonIds
      .map((id) => this.structures.find((s) => s.id === id && s.ownerId === 1 && s.type === 'GARRISON'))
      .filter((s): s is Structure => s !== undefined);

    const selectedGarrisonStruct =
      selectedGarrisonStructs.length > 0
        ? selectedGarrisonStructs[selectedGarrisonStructs.length - 1]
        : null;

    const selectedRegList = this.selectedRegimentIds
      .map((id) => this.regiments.find((r) => r.id === id && r.ownerId === 1))
      .filter((r): r is Regiment => r !== undefined);

    const selectedReg =
      selectedRegList.length > 0 ? selectedRegList[selectedRegList.length - 1] : null;

    const mapMeta = getMapMeta(this.mapId);
    const expansionMeta = mapMeta.expandsTo ? getMapMeta(mapMeta.expandsTo) : null;

    return {
      phase: this.phase,
      mapId: this.mapId,
      mapName: mapMeta.name,
      campaignStage: this.campaignStage,
      gridW: this.gridW,
      gridH: this.gridH,
      expansionTarget: expansionMeta
        ? {
            id: expansionMeta.id,
            name: expansionMeta.name,
            subtitle: expansionMeta.subtitle,
            preview: mapMeta.expansionPreview ?? expansionMeta.tagline,
            nextStage: expansionMeta.stage,
          }
        : null,
      isTutorialMode: this.isTutorialMode,
      elapsedSec: this.elapsedSec,
      totalLandTiles: totalLand,
      victoryTargetPct: VICTORY_LAND_PCT,
      growthEra,
      player: playerSnap,
      calendar: {
        year: cal.year,
        season: cal.season,
        seasonLabel: cal.config.label,
        seasonShort: cal.config.shortLabel,
        seasonAccent: cal.config.accent,
        seasonProgress: cal.seasonProgress,
        seasonSummary: cal.config.summary,
      },
      legacyPaths,
      completedLegacyCount,
      diplomacy,
      playerReputation: Math.round(this.playerReputation),
      pactsCount: playerPacts.length,
      alliancesCount: playerAlliances.length,
      diplomacyLog: this.diplomacyLog.slice(0, 30),
      diplomaticDispatch: this.diplomaticDispatchQueue[0] ?? null,
      activeEvent: this.activeEvent,
      victoryReason: this.victoryReason,
      crownLeader: top
        ? {
            id: top.id,
            name: top.name,
            color: top.color.border,
            landPct: (top.tileCount / totalLand) * 100,
            isPlayer: top.isPlayer,
          }
        : null,
      standings: aliveRealms.slice(0, 6).map((r) => {
        const pact = this.getPactBetween(1, r.id);
        const alliance = this.getAllianceBetween(1, r.id);
        const pair = !r.isPlayer ? this.getPairState(1, r.id) : undefined;
        return {
          id: r.id,
          name: r.name,
          color: r.color.border,
          landPct: (r.tileCount / totalLand) * 100,
          troops: Math.floor(r.troops),
          isPlayer: r.isPlayer,
          hasPactWithPlayer: pact !== undefined && pact.status === 'ACTIVE',
          pactBreaking: pact !== undefined && pact.status === 'BREAKING',
          hasAllianceWithPlayer: alliance !== undefined && alliance.status === 'ACTIVE',
          atWarWithPlayer: pair?.state === 'WAR',
          declaringOnPlayer: pair?.state === 'DECLARED',
        };
      }),
      pacts: playerPacts,
      alliances: playerAlliances,
      wars: playerWars,
      coalitions: coalitionSnaps,
      selectedPort: selectedPortStruct
        ? {
            id: selectedPortStruct.id,
            x: selectedPortStruct.x,
            y: selectedPortStruct.y,
            hasRally: selectedPortStruct.rallyX !== null,
            rallyX: selectedPortStruct.rallyX,
            rallyY: selectedPortStruct.rallyY,
            fleetCooldown: selectedPortStruct.fleetCooldown,
          }
        : null,
      selectedTown: selectedTownStruct
        ? {
            id: selectedTownStruct.id,
            type: selectedTownStruct.type === 'CAPITAL' ? 'CAPITAL' : 'TOWN',
            upgrade: selectedTownStruct.townUpgrade,
            x: selectedTownStruct.x,
            y: selectedTownStruct.y,
          }
        : null,
      selectedGarrison: selectedGarrisonStruct
        ? {
            id: selectedGarrisonStruct.id,
            x: selectedGarrisonStruct.x,
            y: selectedGarrisonStruct.y,
            stationedTroops: Math.floor(selectedGarrisonStruct.stationedTroops),
            maxStationed: selectedGarrisonStruct.maxStationed,
          }
        : null,
      selectedGarrisons: selectedGarrisonStructs.map((g) => ({
        id: g.id,
        x: g.x,
        y: g.y,
        stationedTroops: Math.floor(g.stationedTroops),
        maxStationed: g.maxStationed,
      })),
      selectedRegiment: selectedReg
        ? {
            id: selectedReg.id,
            name: selectedReg.name,
            unitClass: selectedReg.unitClass,
            stance: selectedReg.stance,
            troops: Math.floor(selectedReg.troops),
            maxTroops: selectedReg.maxTroops,
            morale: Math.round(selectedReg.morale),
            entrenchProgress: selectedReg.entrenchProgress,
            supply: selectedReg.supply,
            inCombat: selectedReg.inCombat,
            routed: selectedReg.routedTimer > 0,
            hasTarget: selectedReg.targetX !== null,
          }
        : null,
      selectedRegiments: selectedRegList.map((r) => ({
        id: r.id,
        name: r.name,
        unitClass: r.unitClass,
        stance: r.stance,
        troops: Math.floor(r.troops),
        maxTroops: r.maxTroops,
        morale: Math.round(r.morale),
        supply: r.supply,
      })),
      milestones: { ...this.milestones },
      recentAlert: this.recentAlert,
      aliveRealmsCount: aliveRealms.length,
      godModeFlags,
      effectiveCosts,
    };
  }

  // --- SOVEREIGN VAULT (GOD / ADMIN / DEBUG ACTIONS) ---

  public godTriggerVaultCeremony(): void {
    this.vaultPulseTimer = 1.65;
    this.triggerShake(7.5, 0.42);
    const player = this.getPlayer();
    const cx = player ? player.centroidX : this.gridW * 0.5;
    const cy = player ? player.centroidY : this.gridH * 0.5;
    this.spawnParticles(cx, cy, '#E5A93C', 32);
    this.spawnParticles(cx, cy, '#FDE68A', 22);
    this.addCallout(cx, Math.max(8, cy - 4), 'SOVEREIGN VAULT UNSEALED', '#FDE68A');
  }

  public godAddGold(realmId: number, amount: number): void {
    const realm = this.getRealm(realmId);
    if (!realm || !realm.alive) return;
    realm.gold = Math.max(0, realm.gold + amount);
    this.addCallout(realm.centroidX, realm.centroidY - 2, `+${amount}g`, '#E5A93C');
    this.spawnParticles(realm.centroidX, realm.centroidY, '#E5A93C', 10);
  }

  public godAddTroops(realmId: number, amount: number, fillToCap = false): void {
    const realm = this.getRealm(realmId);
    if (!realm || !realm.alive) return;
    if (fillToCap) {
      realm.troops = realm.maxTroops;
      this.addCallout(realm.centroidX, realm.centroidY - 2, 'MAX TROOPS', '#60A5FA');
    } else {
      realm.maxTroops = Math.max(realm.maxTroops, Math.ceil(realm.troops + amount));
      realm.troops = Math.max(0, realm.troops + amount);
      this.addCallout(realm.centroidX, realm.centroidY - 2, `+${amount} TROOPS`, '#60A5FA');
    }
    this.spawnParticles(realm.centroidX, realm.centroidY, '#60A5FA', 10);
  }

  public godHealAllPlayerRegiments(): void {
    let count = 0;
    for (const reg of this.regiments) {
      if (reg.ownerId === 1) {
        reg.troops = reg.maxTroops;
        reg.morale = 100;
        reg.routedTimer = 0;
        reg.supply = 'SUPPLIED';
        reg.entrenchProgress = reg.stance === 'ENTRENCH' ? 1 : reg.entrenchProgress;
        this.spawnParticles(reg.x, reg.y, '#34D399', 8);
        count++;
      }
    }
    if (count > 0) {
      this.setAlert(`Restored ${count} player Regiment(s) to full strength and 100% morale.`, 'emerald');
    } else {
      this.setAlert('No active player Regiments to restore.', 'gold');
    }
  }

  public godApplyBrush(gx: number, gy: number, isDragStroke = false): boolean {
    const brush = this.godMode.brush;
    if (brush === 'NONE') return false;
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return false;

    if (brush === 'ANNEX' || brush === 'NEUTRALIZE') {
      const targetId = brush === 'ANNEX' ? this.godMode.brushRealmId : 0;
      const targetRealm = targetId > 0 ? this.getRealm(targetId) : undefined;
      if (targetId > 0 && (!targetRealm || !targetRealm.alive)) return false;

      const r = Math.max(1, Math.min(18, this.godMode.brushRadius));
      const rSq = r * r + 0.5;
      let changed = 0;
      const touchedRealms = new Set<number>();
      if (targetRealm) touchedRealms.add(targetRealm.id);

      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > rSq) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const idx = ny * this.gridW + nx;
          if (this.map.terrain[idx] === TerrainType.Ocean) continue;
          const prev = this.owner[idx];
          if (prev === targetId) continue;

          if (prev > 0) {
            const prevRealm = this.getRealm(prev);
            if (prevRealm) {
              prevRealm.tileCount = Math.max(0, prevRealm.tileCount - 1);
              touchedRealms.add(prevRealm.id);
            }
          }
          this.owner[idx] = targetId;
          if (targetRealm) {
            targetRealm.tileCount++;
            this.handleTileStructureCapture(idx, targetRealm, false);
          } else {
            // Remove structures on neutralized tile
            for (let si = this.structures.length - 1; si >= 0; si--) {
              if (this.structures[si].x === nx && this.structures[si].y === ny) {
                this.structures.splice(si, 1);
              }
            }
          }
          changed++;
        }
      }

      if (changed > 0) {
        this.territoryDirty = true;
        this.fortAuraDirty = true;
        this.spatialCache.invalidate();
        this.unreachableCaravanPairs.clear();
        if (!isDragStroke) {
          this.recomputeFortAura();
        }
        for (const rid of touchedRealms) {
          const rm = this.getRealm(rid);
          if (rm) {
            this.recomputeRealmCap(rm);
            if (rm.tileCount <= 0 && rm.alive && !rm.isPlayer) {
              this.handleRealmEliminated(rm, targetRealm ?? this.getPlayer() ?? rm, false);
            }
          }
        }
        if (!isDragStroke) {
          this.recomputeCentroids();
          this.spawnParticles(gx, gy, targetRealm ? targetRealm.color.border : '#94A3B8', 12);
          audioEngine.playCaptureTick();
        }
      }
      return changed > 0;
    }

    if (brush === 'SMITE') {
      if (isDragStroke) return false;
      const blastR = Math.max(6, this.godMode.brushRadius + 2);
      const blastSq = blastR * blastR;
      const touched = new Set<number>();

      // Destroy non-player regiments inside blast
      let killedRegs = 0;
      for (let i = this.regiments.length - 1; i >= 0; i--) {
        const reg = this.regiments[i];
        if (reg.ownerId === 1) continue;
        if (Math.hypot(reg.x - gx, reg.y - gy) <= blastR + 2) {
          this.selectedRegimentIds = this.selectedRegimentIds.filter((id) => id !== reg.id);
          if (this.selectedRegimentId === reg.id) {
            this.selectedRegimentId =
              this.selectedRegimentIds.length > 0
                ? this.selectedRegimentIds[this.selectedRegimentIds.length - 1]
                : null;
          }
          this.spawnParticles(reg.x, reg.y, '#EF4444', 10);
          this.regiments.splice(i, 1);
          killedRegs++;
        }
      }

      // Destroy non-player, non-capital structures inside blast
      for (let i = this.structures.length - 1; i >= 0; i--) {
        const s = this.structures[i];
        if (s.ownerId === 1) continue;
        if (Math.hypot(s.x - gx, s.y - gy) <= blastR && s.type !== 'CAPITAL') {
          this.structures.splice(i, 1);
        }
      }

      // Scorch non-player tiles back to neutral
      for (let dy = -blastR; dy <= blastR; dy++) {
        for (let dx = -blastR; dx <= blastR; dx++) {
          if (dx * dx + dy * dy > blastSq) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const idx = ny * this.gridW + nx;
          if (this.map.terrain[idx] === TerrainType.Ocean) continue;
          const prev = this.owner[idx];
          if (prev > 0 && prev !== 1) {
            const rm = this.getRealm(prev);
            if (rm) {
              rm.tileCount = Math.max(0, rm.tileCount - 1);
              rm.troops = Math.max(0, rm.troops - 28);
              touched.add(rm.id);
            }
            this.owner[idx] = 0;
          }
        }
      }

      this.territoryDirty = true;
      this.recomputeFortAura();
      const player = this.getPlayer();
      for (const rid of touched) {
        const rm = this.getRealm(rid);
        if (rm) {
          this.recomputeRealmCap(rm);
          if (rm.tileCount <= 0 && rm.alive && player) {
            this.handleRealmEliminated(rm, player, false);
          }
        }
      }
      this.recomputeCentroids();
      this.triggerShake(9.5, 0.36);
      this.spawnParticles(gx, gy, '#F97316', 28);
      this.spawnParticles(gx, gy, '#FDE047', 18);
      this.addCallout(
        gx,
        Math.max(4, gy - 3),
        killedRegs > 0 ? `DIVINE SMITE · -${killedRegs} REG` : 'DIVINE SMITE',
        '#FBBF24'
      );
      audioEngine.playDivineSmite();
      return true;
    }

    if (brush === 'SPAWN_REGIMENT') {
      if (isDragStroke) return false;
      const idx = gy * this.gridW + gx;
      if (this.map.terrain[idx] === TerrainType.Ocean) return false;
      const realm = this.getRealm(this.godMode.brushRealmId);
      if (!realm || !realm.alive) return false;

      const unitClass = this.godMode.brushUnitClass;
      const ordinal = this.regimentSeq++;
      const suffix = ordinal === 1 ? 'st' : ordinal === 2 ? 'nd' : ordinal === 3 ? 'rd' : 'th';
      const label =
        unitClass === 'VANGUARD' ? 'Imperial Guard' : unitClass === 'CAVALRY' ? 'Lancers' : 'Siege Battery';
      const reg: Regiment = {
        id: this.nextId++,
        ownerId: realm.id,
        name: `${ordinal}${suffix} ${label}`,
        unitClass,
        stance: 'ASSAULT',
        x: gx,
        y: gy,
        targetX: null,
        targetY: null,
        troops: 2500,
        maxTroops: 3000,
        morale: 100,
        entrenchProgress: 0,
        supply: 'SUPPLIED',
        supplySourceX: gx,
        supplySourceY: gy,
        inCombat: false,
        routedTimer: 0,
        captureAccum: 0,
      };
      this.regiments.push(reg);
      if (realm.isPlayer) this.setSelectedRegiments([reg.id]);
      this.spawnParticles(gx, gy, '#E5A93C', 18);
      this.addCallout(gx, gy - 2, `CONJURED ${reg.name.toUpperCase()}`, '#FDE68A');
      audioEngine.playBuildStructure('FORT');
      return true;
    }

    if (brush === 'INSTANT_CITADEL') {
      if (isDragStroke) return false;
      const idx = gy * this.gridW + gx;
      if (this.map.terrain[idx] === TerrainType.Ocean) return false;
      const realm = this.getRealm(this.godMode.brushRealmId);
      if (!realm || !realm.alive) return false;

      const touchedDefenders = new Set<number>();
      // Claim a small 3-tile plinth for the citadel if not owned
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy > 5) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const cIdx = ny * this.gridW + nx;
          if (this.map.terrain[cIdx] === TerrainType.Ocean) continue;
          const prev = this.owner[cIdx];
          if (prev !== realm.id) {
            if (prev > 0) {
              const pr = this.getRealm(prev);
              if (pr) {
                pr.tileCount = Math.max(0, pr.tileCount - 1);
                touchedDefenders.add(pr.id);
              }
            }
            this.owner[cIdx] = realm.id;
            realm.tileCount++;
            this.handleTileStructureCapture(cIdx, realm, false);
          }
        }
      }

      this.addStructure('FORT', realm.id, gx, gy, 0);
      const gx2 = Math.min(this.gridW - 1, gx + 2);
      const gIdx = gy * this.gridW + gx2;
      if (this.map.terrain[gIdx] !== TerrainType.Ocean && this.owner[gIdx] === realm.id) {
        this.addStructure('GARRISON', realm.id, gx2, gy, 1800);
      }
      this.territoryDirty = true;
      this.spatialCache.invalidate();
      this.recomputeFortAura();
      this.recomputeRealmCap(realm);
      for (const did of touchedDefenders) {
        const defR = this.getRealm(did);
        if (defR) {
          this.recomputeRealmCap(defR);
          if (defR.tileCount <= 0 && defR.alive) {
            this.handleRealmEliminated(defR, realm, false);
          }
        }
      }
      this.recomputeCentroids();
      this.spawnParticles(gx, gy, '#60A5FA', 20);
      this.addCallout(gx, gy - 2, 'CITADEL CONJURED', '#93C5FD');
      audioEngine.playBuildStructure('FORT');
      return true;
    }

    return false;
  }

  public godAnnexRealm(targetRealmId: number): void {
    const player = this.getPlayer();
    const target = this.getRealm(targetRealmId);
    if (!player || !player.alive || !target || !target.alive || target.isPlayer) return;

    for (let i = 0; i < this.totalCells; i++) {
      if (this.owner[i] === target.id) {
        this.owner[i] = player.id;
        player.tileCount++;
      }
    }
    target.tileCount = 0;
    for (const s of this.structures) {
      if (s.ownerId === target.id) {
        s.ownerId = player.id;
        if (s.type === 'CAPITAL') s.type = 'TOWN';
      }
    }
    this.regiments = this.regiments.filter((r) => r.ownerId !== target.id);
    this.handleRealmEliminated(target, player, false);
    this.territoryDirty = true;
    this.recomputeFortAura();
    this.recomputeRealmCap(player);
    this.recomputeCentroids();
    this.triggerShake(6, 0.3);
    this.setAlert(`Annexed the entire realm of ${target.name} by Imperial Decree.`, 'gold');
  }

  public godEliminateRealm(targetRealmId: number): void {
    const target = this.getRealm(targetRealmId);
    if (!target || !target.alive || target.isPlayer) return;

    for (let i = 0; i < this.totalCells; i++) {
      if (this.owner[i] === target.id) {
        this.owner[i] = 0;
      }
    }
    target.tileCount = 0;
    target.troops = 0;
    this.handleRealmEliminated(target, this.getPlayer() ?? target, false);
    this.recomputeFortAura();
    this.recomputeCentroids();
    this.syncRealmLegacyFields();
    this.addCallout(target.centroidX, target.centroidY, `${target.name} ERASED`, '#EF4444');
    this.setAlert(`Dissolved ${target.name} back into unclaimed wilderness.`, 'crimson');
  }

  public godForcePact(targetRealmId: number): void {
    const player = this.getPlayer();
    const target = this.getRealm(targetRealmId);
    if (!player || !target || !target.alive || target.isPlayer) return;
    if (this.areAtWar(player.id, target.id)) {
      this.signWhitePeace(player.id, target.id);
    }
    const pair = this.getPairState(player.id, target.id);
    pair.state = 'PEACE';
    pair.truceRemainingSec = 0;
    const existing = this.getPactBetween(player.id, target.id);
    if (existing) {
      existing.status = 'ACTIVE';
      existing.remainingSec = PACT_DURATION_SEC;
      existing.breakCountdown = 0;
      existing.brokenByRealmId = null;
      existing.expiryNoticed = false;
    } else {
      this.createPact(player.id, target.id);
    }
    this.territoryDirty = true;
    this.setAlert(`Imperial Treaty imposed upon ${target.name}.`, 'emerald');
    audioEngine.playPactSigned();
  }

  public godBreakAllPacts(): void {
    this.pacts = [];
    this.alliances = [];
    this.coalitions = [];
    this.coalitionCooldownUntil.clear();
    for (const pair of this.diplomaticPairs.values()) {
      if (pair.state === 'TRUCE') {
        pair.state = 'PEACE';
        pair.truceRemainingSec = 0;
        pair.truceReason = null;
      }
    }
    this.diplomacyBordersDirty = true;
    this.setAlert('All diplomatic pacts & alliances across the atlas have been dissolved.', 'crimson');
    audioEngine.playBetrayalHorn();
  }

  public godWorldPeace(): void {
    const player = this.getPlayer();
    if (!player) return;
    this.offensives = [];
    this.queuedOrders = [];
    for (const pair of this.diplomaticPairs.values()) {
      if (pair.state === 'WAR' || pair.state === 'DECLARED') {
        pair.state = 'PEACE';
        pair.countdownSec = 0;
        pair.warDurationSec = 0;
        pair.warExhaustionA = 0;
        pair.warExhaustionB = 0;
      }
    }
    for (const r of this.realms) {
      if (r.alive && !r.isPlayer) {
        const existing = this.getPactBetween(player.id, r.id);
        if (!existing) this.createPact(player.id, r.id);
        else {
          existing.status = 'ACTIVE';
          existing.remainingSec = PACT_DURATION_SEC;
          existing.breakCountdown = 0;
          existing.expiryNoticed = false;
        }
      }
    }
    this.diplomacyBordersDirty = true;
    this.setAlert('Pax Imperialis declared — all realms bound in truce with your Crown.', 'emerald');
    audioEngine.playPactSigned();
  }

  public godTriggerTotalWar(): void {
    this.pacts = [];
    this.alliances = [];
    this.diplomacyBordersDirty = true;
    const alive = this.realms.filter((r) => r.alive);
    for (const r of alive) {
      if (r.isPlayer) continue;
      const others = alive.filter((o) => o.id !== r.id);
      if (others.length === 0) continue;
      const foe = others[Math.floor(this.rng.next() * others.length)];
      this.declareWar(r.id, foe.id, undefined, true, false, true);
      this.launchAttack(
        r.id,
        Math.round(foe.centroidX),
        Math.round(foe.centroidY),
        0.35,
        false
      );
    }
    this.triggerShake(5.5, 0.28);
    this.setAlert('Total War unleashed — every pact shattered and all AI realms mobilized!', 'crimson');
    audioEngine.playBetrayalHorn();
  }

  public godTriggerVictory(): void {
    if (this.phase !== 'PLAYING') return;
    this.phase = 'VICTORY';
    this.triggerShake(6, 0.3);
    audioEngine.playVictory();
  }

  public getDebugMetrics(): {
    aliveRealms: number;
    regiments: number;
    structures: number;
    offensives: number;
    caravans: number;
    fleets: number;
    pacts: number;
  } {
    return {
      aliveRealms: this.realms.filter((r) => r.alive).length,
      regiments: this.regiments.length,
      structures: this.structures.length,
      offensives: this.offensives.length,
      caravans: this.caravans.length,
      fleets: this.fleets.length,
      pacts: this.pacts.length,
    };
  }

  // =========================================================================
  // GRAND-STRATEGY SIMULATION LAYER (Seasons, Stability, Tech/Civics, Policies,
  // Influence Diplomacy, Legacy Paths & Historical Narrative Dispatches)
  // =========================================================================

  public getCalendarInfo(): {
    year: number;
    season: SeasonId;
    config: SeasonConfig;
    seasonProgress: number;
    totalSeasonIdx: number;
  } {
    const totalSeasonIdx = Math.floor(this.elapsedSec / SEASON_DURATION_SEC);
    const year = START_YEAR + Math.floor(totalSeasonIdx / 4);
    const season = SEASON_ORDER[totalSeasonIdx % 4];
    const seasonProgress = (this.elapsedSec % SEASON_DURATION_SEC) / SEASON_DURATION_SEC;
    return {
      year,
      season,
      config: SEASONS[season],
      seasonProgress,
      totalSeasonIdx,
    };
  }

  public hasTech(realm: Realm, id: TechId): boolean {
    return realm.completedTechs.includes(id);
  }

  public hasCivic(realm: Realm, id: CivicId): boolean {
    return realm.completedCivics.includes(id);
  }

  public hasPolicy(realm: Realm, id: PolicyId): boolean {
    return realm.activePolicies.includes(id);
  }

  public getEffectiveStructureCost(
    realm: Realm,
    type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST'
  ): number {
    let cost = STRUCTURE_COSTS[type];
    if ((type === 'FORT' || type === 'GARRISON') && this.hasPolicy(realm, 'march_wardens')) {
      cost = Math.round(cost * 0.8);
    }
    return cost;
  }

  public getSettlementStats(realm: Realm): { count: number; limit: number; over: number } {
    const count = this.structures.filter(
      (s) =>
        s.ownerId === realm.id &&
        (s.type === 'CAPITAL' || s.type === 'TOWN' || s.type === 'PORT')
    ).length;

    let limit = 4; // Base Civ VII-style starting Settlement Limit
    if (this.hasTech(realm, 'masonry_bastions')) limit += 1;
    for (const cid of realm.completedCivics) {
      const def = CIVIC_MAP[cid];
      if (def) limit += def.settlementLimitBonus;
    }
    if (this.hasPolicy(realm, 'crown_administration')) limit += 2;
    if (realm.isPlayer && this.completedLegacies.has('DIPLOMATIC')) limit += 2;

    return { count, limit, over: Math.max(0, count - limit) };
  }

  public getPolicySlotCount(realm: Realm): number {
    let slots = 2;
    for (const cid of realm.completedCivics) {
      const def = CIVIC_MAP[cid];
      if (def) slots += def.policySlotBonus;
    }
    return Math.min(4, slots);
  }

  public getUnlockedPolicies(realm: Realm): PolicyId[] {
    const unlocked: PolicyId[] = [];
    for (const p of SOCIAL_POLICIES) {
      if (p.unlockedByDefault) {
        unlocked.push(p.id);
      } else {
        const civic = CIVIC_TREE.find((c) => c.unlocksPolicy === p.id);
        if (civic && realm.completedCivics.includes(civic.id)) {
          unlocked.push(p.id);
        }
      }
    }
    return unlocked;
  }

  public getStabilityYieldMult(stability: number): number {
    if (stability >= 80) return 1.12; // Golden Harmony
    if (stability >= 45) return 1.0; // Steady Realm
    if (stability >= 25) return 0.84; // Domestic Unrest
    return 0.65; // Rebellion Crisis
  }

  public getStabilityTier(stability: number): 'GOLDEN' | 'STEADY' | 'UNREST' | 'CRISIS' {
    if (stability >= 80) return 'GOLDEN';
    if (stability >= 45) return 'STEADY';
    if (stability >= 25) return 'UNREST';
    return 'CRISIS';
  }

  public canTradeWith(realmA: number, realmB: number): boolean {
    if (realmA === realmB) return true;
    const alliance = this.getAllianceBetween(realmA, realmB);
    if (alliance && alliance.status === 'ACTIVE') return true;
    const pact = this.getPactBetween(realmA, realmB);
    if (pact && pact.status === 'ACTIVE') return true;
    if (realmA === 1 || realmB === 1) {
      const other = this.getRealm(realmA === 1 ? realmB : realmA);
      if (other && other.tradeCharterSec > 0) return true;
    }
    return false;
  }

  private computeRealmSimYields(realm: Realm): {
    sciencePerSec: number;
    culturePerSec: number;
    influencePerSec: number;
    stabilityDeltaPerSec: number;
  } {
    let townCount = 0;
    let fortCount = 0;
    let portCount = 0;
    let marketCount = 0;
    let mintCount = 0;
    let granaryCount = 0;

    for (const s of this.structures) {
      if (s.ownerId !== realm.id) continue;
      if (s.type === 'TOWN' || s.type === 'CAPITAL') {
        townCount++;
        if (s.townUpgrade === 'MARKET') marketCount++;
        else if (s.townUpgrade === 'MINT') mintCount++;
        else if (s.townUpgrade === 'GRANARY') granaryCount++;
      } else if (s.type === 'FORT') {
        fortCount++;
      } else if (s.type === 'PORT') {
        portCount++;
      }
    }

    let controlledNodes = 0;
    for (const node of this.map.resourceNodes) {
      if (this.owner[node.y * this.gridW + node.x] === realm.id) {
        controlledNodes++;
      }
    }

    const surveyorMult = this.hasPolicy(realm, 'imperial_surveyors') ? 1.3 : 1.0;
    const sciLegacyMult = realm.isPlayer && this.completedLegacies.has('SCIENTIFIC') ? 1.2 : 1.0;
    const stabilityMult = this.getStabilityYieldMult(realm.stability);

    // Active Cultural Exchange bonus (for player)
    let exchangeBonus = 0;
    if (realm.isPlayer) {
      for (const r of this.realms) {
        if (r.alive && !r.isPlayer && r.culturalExchangeSec > 0) {
          exchangeBonus += 0.55;
        }
      }
    }

    const rawScience =
      0.7 +
      townCount * 0.28 +
      portCount * 0.18 +
      mintCount * 0.25 +
      controlledNodes * 0.35 +
      Math.sqrt(Math.max(1, realm.tileCount)) * 0.04;

    const rawCulture =
      0.65 +
      townCount * 0.3 +
      marketCount * 0.24 +
      granaryCount * 0.16 +
      fortCount * 0.1 +
      controlledNodes * 0.22;

    const sciencePerSec = (rawScience * surveyorMult + exchangeBonus) * sciLegacyMult * stabilityMult;
    const culturePerSec = (rawCulture * surveyorMult + exchangeBonus) * sciLegacyMult * stabilityMult;

    let influencePerSec = 0.65 + townCount * 0.14 + controlledNodes * 0.12;
    if (this.hasCivic(realm, 'royal_chancery')) influencePerSec *= 1.35;
    if (this.hasPolicy(realm, 'diplomatic_corps')) influencePerSec *= 1.35;
    if (realm.isPlayer && this.completedLegacies.has('DIPLOMATIC')) influencePerSec += 0.5;

    // Stability drift calculation
    const settlement = this.getSettlementStats(realm);
    let stabilityDelta = 0.18; // Baseline civic equilibrium

    if (realm.taxPolicy === 'LOW') stabilityDelta += 0.35;
    else if (realm.taxPolicy === 'WAR_TAX') stabilityDelta -= 0.45;

    if (settlement.over > 0) {
      stabilityDelta -= settlement.over * 0.52;
    }

    // Active offensive fronts create War Weariness (reduced by Ordinances of War or Casus Belli Claim)
    let warFrontWeight = 0;
    for (const off of this.offensives) {
      if (off.attackerId === realm.id && off.targetOwnerId > 0) {
        const target = this.getRealm(off.targetOwnerId);
        const hasClaim = realm.isPlayer && target && target.claimFromPlayerSec > 0;
        warFrontWeight += hasClaim ? 0.5 : 1.0;
      }
    }
    const wearinessMitigation = this.hasCivic(realm, 'military_ordinances') ? 0.7 : 1.0;
    stabilityDelta -= warFrontWeight * 0.36 * wearinessMitigation;

    if (realm.warBondStacks > 0) {
      stabilityDelta -= realm.warBondStacks * 0.18;
    }
    if (this.hasPolicy(realm, 'crown_administration')) stabilityDelta += 0.45;
    if (this.hasCivic(realm, 'sovereign_code')) stabilityDelta += 0.4;
    if (realm.isPlayer && this.completedLegacies.has('DIPLOMATIC')) stabilityDelta += 0.5;

    // Gentle mean reversion when comfortable so players stay around 70-88% unless pushing extremes
    if (realm.stability > 88 && stabilityDelta > 0) {
      stabilityDelta *= 0.35;
    }

    return {
      sciencePerSec,
      culturePerSec,
      influencePerSec,
      stabilityDeltaPerSec: stabilityDelta,
    };
  }

  private getNextAvailableTech(realm: Realm): TechId | null {
    for (const t of TECH_TREE) {
      if (realm.completedTechs.includes(t.id)) continue;
      if (t.prereq && !realm.completedTechs.includes(t.prereq)) continue;
      return t.id;
    }
    return null;
  }

  private getNextAvailableCivic(realm: Realm): CivicId | null {
    for (const c of CIVIC_TREE) {
      if (realm.completedCivics.includes(c.id)) continue;
      if (c.prereq && !realm.completedCivics.includes(c.prereq)) continue;
      return c.id;
    }
    return null;
  }

  private updateGrandSimulation(dt: number, isDemo: boolean): void {
    const cal = this.getCalendarInfo();
    if (!isDemo && cal.totalSeasonIdx !== this.lastSeasonIdx) {
      this.lastSeasonIdx = cal.totalSeasonIdx;
      const tone =
        cal.season === 'WINTER'
          ? 'azure'
          : cal.season === 'AUTUMN'
            ? 'gold'
            : cal.season === 'SPRING'
              ? 'emerald'
              : 'gold';
      this.setAlert(`${cal.config.label} ${cal.year} — ${cal.config.summary}`, tone);
    }

    const player = this.getPlayer();

    for (const r of this.realms) {
      if (!r.alive) continue;

      const yields = this.computeRealmSimYields(r);

      // Update stability
      r.stability = Math.max(0, Math.min(100, r.stability + yields.stabilityDeltaPerSec * dt));

      // Severe crisis attrition: if stability < 25%, slight desertion pressure
      if (!isDemo && r.stability < 25) {
        const desertion = Math.max(0.5, r.troops * 0.008) * dt;
        r.troops = Math.max(0, r.troops - desertion);
      }

      // Accumulate Influence
      r.influence = Math.min(300, r.influence + yields.influencePerSec * dt);

      // Science & Technology progression
      if (!r.activeTechId) {
        r.activeTechId = this.getNextAvailableTech(r);
      }
      if (r.activeTechId) {
        const tech = TECH_MAP[r.activeTechId];
        r.techProgress += yields.sciencePerSec * dt;
        r.science += yields.sciencePerSec * dt;
        if (tech && r.techProgress >= tech.cost) {
          r.techProgress = Math.max(0, r.techProgress - tech.cost);
          if (!r.completedTechs.includes(tech.id)) {
            r.completedTechs.push(tech.id);
          }
          if (r.isPlayer && !isDemo) {
            this.setAlert(`Technology Researched: ${tech.name} (${tech.effectSummary})`, 'azure');
            this.addCallout(r.centroidX, Math.max(4, r.centroidY - 3), `TECH: ${tech.name.toUpperCase()}`, '#38BDF8');
            audioEngine.playPactSigned();
          }
          r.activeTechId = this.getNextAvailableTech(r);
        }
      }

      // Culture & Civic progression
      if (!r.activeCivicId) {
        r.activeCivicId = this.getNextAvailableCivic(r);
      }
      if (r.activeCivicId) {
        const civic = CIVIC_MAP[r.activeCivicId];
        r.civicProgress += yields.culturePerSec * dt;
        r.culture += yields.culturePerSec * dt;
        if (civic && r.civicProgress >= civic.cost) {
          r.civicProgress = Math.max(0, r.civicProgress - civic.cost);
          if (!r.completedCivics.includes(civic.id)) {
            r.completedCivics.push(civic.id);
          }
          if (r.isPlayer && !isDemo) {
            this.setAlert(`Civic Adopted: ${civic.name} (${civic.effectSummary})`, 'gold');
            this.addCallout(r.centroidX, Math.max(4, r.centroidY - 4), `CIVIC: ${civic.name.toUpperCase()}`, '#C084FC');
            audioEngine.playPactSigned();
          } else if (!r.isPlayer) {
            // AI automatically slots unlocked policies if it has open slots
            const maxSlots = this.getPolicySlotCount(r);
            if (r.activePolicies.length < maxSlots && !r.activePolicies.includes(civic.unlocksPolicy)) {
              r.activePolicies.push(civic.unlocksPolicy);
            }
          }
          r.activeCivicId = this.getNextAvailableCivic(r);
        }
      }

      // Decay diplomatic timers & recent conquest heat
      if (this.recentConqueredTiles.has(r.id)) {
        const cur = this.recentConqueredTiles.get(r.id)!;
        const next = Math.max(0, cur - Math.max(0.5, cur * 0.012) * dt);
        if (next <= 0.1) this.recentConqueredTiles.delete(r.id);
        else this.recentConqueredTiles.set(r.id, next);
      }
      if (!r.isPlayer) {
        if (r.tradeCharterSec > 0) r.tradeCharterSec = Math.max(0, r.tradeCharterSec - dt);
        if (r.claimFromPlayerSec > 0) r.claimFromPlayerSec = Math.max(0, r.claimFromPlayerSec - dt);
        if (r.culturalExchangeSec > 0) r.culturalExchangeSec = Math.max(0, r.culturalExchangeSec - dt);
      }
    }

    // Decay claims & grudges
    for (const [k, rem] of this.claims) {
      const next = rem - dt;
      if (next <= 0) this.claims.delete(k);
      else this.claims.set(k, next);
    }
    for (let i = this.grudges.length - 1; i >= 0; i--) {
      this.grudges[i].remainingSec -= dt;
      if (this.grudges[i].remainingSec <= 0) this.grudges.splice(i, 1);
    }

    // Drift N×N relations gently toward personality equilibrium + diplomatic modifiers (throttled to 4Hz)
    this.relationDriftAccum += dt;
    if (this.relationDriftAccum >= 0.25) {
      const rdt = this.relationDriftAccum;
      this.relationDriftAccum = 0;
      for (const r of this.realms) {
        if (!r.alive || r.isPlayer) continue;
        const baseEq = PERSONALITY_EQUILIBRIUM[r.personality];
        for (const other of this.realms) {
          if (!other.alive || other.id === r.id) continue;
          let targetRel = baseEq;
          if (this.getPactBetween(r.id, other.id)) targetRel += 38;
          if (this.hasMilitaryAlliance(r.id, other.id)) targetRel += 48;
          if (other.isPlayer) {
            if (r.tradeCharterSec > 0) targetRel += 18;
            if (r.culturalExchangeSec > 0) targetRel += 16;
            targetRel += Math.max(-18, Math.min(18, this.playerReputation * 0.25));
          }
          if (this.getClaimSec(other.id, r.id) > 0) targetRel -= 35;
          if (this.areAtWar(r.id, other.id)) targetRel -= 45;

          const cur = this.getRelation(r.id, other.id);
          const diff = targetRel - cur;
          this.setRelation(r.id, other.id, cur + diff * 0.012 * rdt);
        }
      }
      this.syncRealmLegacyFields();
    }

    // Track Legacy Path completions & unlock permanent Golden Age bonuses for the player
    if (!isDemo && player && player.alive) {
      this.legacyCheckAccum += dt;
      if (this.legacyCheckAccum >= 0.25) {
        this.legacyCheckAccum = 0;
        const statuses = this.computeLegacyPaths(player);
        for (const st of statuses) {
          if (st.completed && !this.completedLegacies.has(st.id)) {
            this.completedLegacies.add(st.id);
            this.setAlert(`Legacy Path Completed: ${st.title} — Permanent Bonus: ${st.bonusLabel}`, 'gold');
            this.addCallout(
              player.centroidX,
              Math.max(4, player.centroidY - 5),
              `LEGACY: ${st.title.toUpperCase()}`,
              st.accent
            );
            audioEngine.playPactSigned();
          }
        }
      }

      // Periodic Historical Narrative Dispatches (Civilization VII-style choices)
      if (!this.activeEvent && !this.isTutorialMode) {
        this.nextEventTimer -= dt;
        if (this.nextEventTimer <= 0) {
          this.triggerNextNarrativeEvent(cal.config.label, cal.year);
          this.nextEventTimer = 78 + this.rng.next() * 28;
        }
      }
    }
  }

  private triggerNextNarrativeEvent(seasonLabel: string, year: number): void {
    const unused = NARRATIVE_EVENTS.filter((e) => !this.usedEventIds.has(e.id));
    const pool = unused.length > 0 ? unused : NARRATIVE_EVENTS;
    if (unused.length === 0) this.usedEventIds.clear();
    const chosen = pool[Math.floor(this.rng.next() * pool.length)];
    this.usedEventIds.add(chosen.id);
    this.activeEvent = {
      uid: this.eventSeq++,
      templateId: chosen.id,
      title: chosen.title,
      subtitle: chosen.subtitle,
      body: chosen.body,
      yearLabel: `${seasonLabel} ${year}`,
      choices: chosen.choices,
    };
    audioEngine.playUiClick();
  }

  public computeLegacyPaths(
    player: Realm,
    preEcon?: ReturnType<GameEngine['computeRealmEconomyBreakdown']>
  ): LegacyPathStatus[] {
    const totalLand = Math.max(1, this.map.totalLandTiles);
    const landPct = (player.tileCount / totalLand) * 100;
    const regCount = this.regiments.filter((r) => r.ownerId === player.id).length;
    const econ = preEcon ?? this.computeRealmEconomyBreakdown(player);
    const specializedTowns = econ.marketCount + econ.granaryCount + econ.mintCount;
    const hasDiplomaticPartner =
      this.pacts.some((p) => (p.realmA === player.id || p.realmB === player.id) && p.status === 'ACTIVE') ||
      this.alliances.some((a) => (a.realmA === player.id || a.realmB === player.id) && a.status === 'ACTIVE') ||
      this.realms.some((r) => r.alive && !r.isPlayer && r.tradeCharterSec > 0);

    const milProgress = this.completedLegacies.has('MILITARY')
      ? 100
      : Math.min(100, Math.round((Math.min(1, landPct / 35) * 0.7 + Math.min(1, regCount / 3) * 0.3) * 100));

    const econProgressA =
      (Math.min(1, econ.controlledNodesCount / 3) * 0.5 + Math.min(1, specializedTowns / 3) * 0.5) * 100;
    const econProgressB = Math.min(1, Math.max(0, econ.netGoldPerSec) / 24) * 100;
    const econProgress = this.completedLegacies.has('ECONOMIC')
      ? 100
      : Math.min(100, Math.round(Math.max(econProgressA, econProgressB)));

    const sciProgress = this.completedLegacies.has('SCIENTIFIC')
      ? 100
      : Math.min(100, Math.round((player.completedTechs.length / 4) * 100));

    const dipProgress = this.completedLegacies.has('DIPLOMATIC')
      ? 100
      : Math.min(
          100,
          Math.round(
            (Math.min(1, player.completedCivics.length / 4) * 0.55 +
              Math.min(1, player.stability / 70) * 0.25 +
              (hasDiplomaticPartner ? 0.2 : 0)) *
              100
          )
        );

    const defs: Array<{ id: LegacyPathId; progress: number; done: boolean }> = [
      {
        id: 'MILITARY',
        progress: milProgress,
        done: this.completedLegacies.has('MILITARY') || (landPct >= 35 && regCount >= 3),
      },
      {
        id: 'ECONOMIC',
        progress: econProgress,
        done:
          this.completedLegacies.has('ECONOMIC') ||
          (econ.controlledNodesCount >= 3 && specializedTowns >= 3) ||
          econ.netGoldPerSec >= 24,
      },
      {
        id: 'SCIENTIFIC',
        progress: sciProgress,
        done: this.completedLegacies.has('SCIENTIFIC') || player.completedTechs.length >= 4,
      },
      {
        id: 'DIPLOMATIC',
        progress: dipProgress,
        done:
          this.completedLegacies.has('DIPLOMATIC') ||
          (player.completedCivics.length >= 4 && player.stability >= 70 && hasDiplomaticPartner),
      },
    ];

    return defs.map((d) => {
      const meta = LEGACY_PATH_META[d.id];
      return {
        id: d.id,
        title: meta.title,
        subtitle: meta.subtitle,
        bonusLabel: meta.bonusLabel,
        accent: meta.accent,
        progressPct: d.done ? 100 : d.progress,
        completed: d.done,
      };
    });
  }

  private getRelationLabel(rel: number, hasAgreement: boolean): DiplomaticLedgerEntry['relationLabel'] {
    if (hasAgreement || rel >= 55) return 'Allied';
    if (rel >= 20) return 'Cordial';
    if (rel >= -15) return 'Neutral';
    if (rel >= -45) return 'Wary';
    return 'Hostile';
  }

  public buildDiplomaticLedger(player: Realm, totalLand: number): DiplomaticLedgerEntry[] {
    const spatial = this.getCachedSpatialData();
    const playerNeighbors = spatial.neighborsByRealm.get(player.id);
    const entries: DiplomaticLedgerEntry[] = [];
    const playerCoalition = this.coalitions.find((c) => c.memberRealmIds.includes(player.id));
    const activeWarEnemyIds: number[] = [];
    for (const dp of this.diplomaticPairs.values()) {
      if (dp.state !== 'WAR') continue;
      if (dp.realmA === player.id) activeWarEnemyIds.push(dp.realmB);
      else if (dp.realmB === player.id) activeWarEnemyIds.push(dp.realmA);
    }

    for (const r of this.realms) {
      if (!r.alive || r.isPlayer) continue;
      const pact = this.getPactBetween(player.id, r.id);
      const alliance = this.getAllianceBetween(player.id, r.id);
      const pair = this.getPairState(player.id, r.id);
      const bordersPlayer = Boolean(playerNeighbors?.has(r.id));
      const rel = Math.round(this.getRelation(r.id, player.id));
      const warExh = pair.realmA === 1 ? pair.warExhaustionB : pair.warExhaustionA;
      const callableWarEnemyIds: number[] = [];
      if (alliance && alliance.status === 'ACTIVE') {
        for (const enemyId of activeWarEnemyIds) {
          if (enemyId === r.id) continue;
          if (this.getPactBetween(r.id, enemyId) || this.getAllianceBetween(r.id, enemyId)) continue;
          if (this.isSameCoalition(r.id, enemyId)) continue;
          const ePair = this.diplomaticPairs.get(pairKey(r.id, enemyId));
          if (ePair && (ePair.state === 'WAR' || ePair.state === 'DECLARED' || ePair.state === 'TRUCE')) {
            continue;
          }
          callableWarEnemyIds.push(enemyId);
        }
      }
      entries.push({
        realmId: r.id,
        name: r.name,
        color: r.color.border,
        personality: r.personality,
        landPct: (r.tileCount / Math.max(1, totalLand)) * 100,
        troops: Math.floor(r.troops),
        stability: Math.round(r.stability),
        relation: rel,
        relationLabel: this.getRelationLabel(
          rel,
          pact?.status === 'ACTIVE' || alliance?.status === 'ACTIVE'
        ),
        hasPact: Boolean(pact && pact.status === 'ACTIVE'),
        pactBreaking: Boolean(pact && pact.status === 'BREAKING'),
        hasAlliance: Boolean(alliance && alliance.status === 'ACTIVE'),
        allianceBreaking: Boolean(alliance && alliance.status === 'BREAKING'),
        hasTradeCharter: r.tradeCharterSec > 0,
        hasClaim: this.getClaimSec(player.id, r.id) > 0,
        hasClaimOnPlayer: this.getClaimSec(r.id, player.id) > 0,
        bordersPlayer,
        diplomaticState: pair.state,
        declaredById: pair.declaredByRealmId,
        declareCountdownSec: pair.countdownSec,
        truceRemainingSec: pair.truceRemainingSec,
        truceReason: pair.truceReason,
        warExhaustion: Math.round(warExh),
        inCoalitionAgainstPlayer: this.coalitions.some(
          (c) => c.targetRealmId === 1 && c.memberRealmIds.includes(r.id)
        ),
        inSameCoalition: Boolean(playerCoalition && playerCoalition.memberRealmIds.includes(r.id)),
        callableWarEnemyIds,
        intentNote: this.getIntentNoteForPlayer(r.id),
        grudgeNote: this.getGrudgeNote(r.id, player.id),
      });
    }
    entries.sort((a, b) => {
      const aWar = a.diplomaticState === 'WAR' || a.diplomaticState === 'DECLARED' ? 1 : 0;
      const bWar = b.diplomaticState === 'WAR' || b.diplomaticState === 'DECLARED' ? 1 : 0;
      if (aWar !== bWar) return bWar - aWar;
      if (a.bordersPlayer !== b.bordersPlayer) return a.bordersPlayer ? -1 : 1;
      return b.landPct - a.landPct;
    });
    return entries;
  }

  private getPlayerSimulationHudFields(player: Realm) {
    const yields = this.computeRealmSimYields(player);
    const settlement = this.getSettlementStats(player);
    const activeTech = player.activeTechId ? TECH_MAP[player.activeTechId] : null;
    const activeCivic = player.activeCivicId ? CIVIC_MAP[player.activeCivicId] : null;
    return {
      stability: Math.round(player.stability),
      stabilityDeltaPerSec: yields.stabilityDeltaPerSec,
      stabilityTier: this.getStabilityTier(player.stability),
      settlementCount: settlement.count,
      settlementLimit: settlement.limit,
      overSettlementCap: settlement.over,
      sciencePerSec: yields.sciencePerSec,
      culturePerSec: yields.culturePerSec,
      influence: Math.floor(player.influence),
      influencePerSec: yields.influencePerSec,
      activeTechId: player.activeTechId,
      techProgress: player.techProgress,
      techCost: activeTech?.cost ?? 0,
      completedTechs: [...player.completedTechs],
      activeCivicId: player.activeCivicId,
      civicProgress: player.civicProgress,
      civicCost: activeCivic?.cost ?? 0,
      completedCivics: [...player.completedCivics],
      activePolicies: [...player.activePolicies],
      policySlots: this.getPolicySlotCount(player),
      unlockedPolicies: this.getUnlockedPolicies(player),
    };
  }

  public setActiveTech(techId: TechId): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    const tech = TECH_MAP[techId];
    if (!tech) return false;
    if (player.completedTechs.includes(techId)) return false;
    if (tech.prereq && !player.completedTechs.includes(tech.prereq)) {
      this.setAlert(`Requires ${TECH_MAP[tech.prereq].name} first.`, 'crimson');
      return false;
    }
    if (player.activeTechId !== techId) {
      player.activeTechId = techId;
      player.techProgress = Math.min(player.techProgress, tech.cost * 0.45);
      audioEngine.playUiClick();
    }
    return true;
  }

  public setActiveCivic(civicId: CivicId): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    const civic = CIVIC_MAP[civicId];
    if (!civic) return false;
    if (player.completedCivics.includes(civicId)) return false;
    if (civic.prereq && !player.completedCivics.includes(civic.prereq)) {
      this.setAlert(`Requires ${CIVIC_MAP[civic.prereq].name} first.`, 'crimson');
      return false;
    }
    if (player.activeCivicId !== civicId) {
      player.activeCivicId = civicId;
      player.civicProgress = Math.min(player.civicProgress, civic.cost * 0.45);
      audioEngine.playUiClick();
    }
    return true;
  }

  public toggleSocialPolicy(policyId: PolicyId): boolean {
    const player = this.getPlayer();
    if (!player || !player.alive) return false;
    const unlocked = this.getUnlockedPolicies(player);
    if (!unlocked.includes(policyId)) return false;

    const idx = player.activePolicies.indexOf(policyId);
    if (idx >= 0) {
      player.activePolicies.splice(idx, 1);
      audioEngine.playUiClick();
      return true;
    }

    const maxSlots = this.getPolicySlotCount(player);
    if (player.activePolicies.length >= maxSlots) {
      this.setAlert(`All ${maxSlots} Policy Slots are full — unslot a card first.`, 'crimson');
      return false;
    }

    player.activePolicies.push(policyId);
    const def = POLICY_MAP[policyId];
    this.setAlert(`Policy Enacted: ${def.name} (${def.summary})`, 'gold');
    audioEngine.playUiClick();
    return true;
  }

  public performDiplomacyAction(targetRealmId: number, action: DiplomacyActionType): boolean {
    const player = this.getPlayer();
    const target = this.getRealm(targetRealmId);
    if (!player || !player.alive || !target || !target.alive || target.isPlayer) return false;

    const cost = DIPLOMACY_ACTION_COSTS[action];
    const freeInf = this.godMode.infiniteGold;
    if (!freeInf && player.influence < cost) {
      this.setAlert(`Need ${cost} Diplomatic Influence (have ${Math.floor(player.influence)}).`, 'crimson');
      return false;
    }

    if (action === 'CULTURAL_EXCHANGE') {
      const pairState = this.getPairState(player.id, target.id).state;
      if (pairState === 'WAR' || pairState === 'DECLARED') {
        this.setAlert(`Cannot conduct Cultural Exchange with ${target.name} during wartime.`, 'crimson');
        return false;
      }
      if (!freeInf) player.influence -= cost;
      target.culturalExchangeSec = 140;
      this.adjustRelation(target.id, player.id, 22);
      this.setAlert(`Cultural Exchange signed with ${target.name} (+0.55 Sci/Cul/s & +22 Relations).`, 'azure');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'TRADE_CHARTER') {
      const pairState = this.getPairState(player.id, target.id).state;
      if (pairState === 'WAR' || pairState === 'DECLARED') {
        this.setAlert(`Cannot open a Trade Charter with ${target.name} during wartime.`, 'crimson');
        return false;
      }
      if (this.getRelation(target.id, player.id) < -35 && !this.godMode.forceAcceptPacts) {
        this.setAlert(`${target.name} is too hostile for a Trade Charter (need Relations ≥ -35).`, 'crimson');
        return false;
      }
      if (!freeInf) player.influence -= cost;
      target.tradeCharterSec = 180;
      this.adjustRelation(target.id, player.id, 14);
      this.setAlert(`Royal Trade Charter opened with ${target.name} — Caravans & Sea Convoys active!`, 'gold');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'FORMAL_PACT') {
      const pairState = this.getPairState(player.id, target.id).state;
      if (pairState === 'WAR' || pairState === 'DECLARED') {
        this.setAlert(
          pairState === 'WAR'
            ? `Currently at war with ${target.name} — Sue for Peace first.`
            : `Cannot sign a Pact while a war declaration is active with ${target.name}.`,
          'crimson'
        );
        return false;
      }
      if (this.getAllianceBetween(player.id, target.id)) {
        this.setAlert(`Already bound by a Military Alliance with ${target.name}.`, 'azure');
        return false;
      }
      const existing = this.getPactBetween(player.id, target.id);
      if (existing) {
        this.setAlert(
          existing.status === 'ACTIVE'
            ? `Already bound by an active Pact with ${target.name}.`
            : `Existing Pact with ${target.name} is currently breaking.`,
          'azure'
        );
        return false;
      }
      const playerPactCount = this.pacts.filter(
        (p) => p.realmA === player.id || p.realmB === player.id
      ).length;
      if (playerPactCount >= MAX_PLAYER_PACTS) {
        this.setAlert(`Maximum ${MAX_PLAYER_PACTS} active pacts allowed at once.`, 'gold');
        return false;
      }
      if (this.getRelation(target.id, player.id) < -20 && !this.godMode.forceAcceptPacts) {
        this.setAlert(`${target.name} refuses a Pact — improve relations above -20 first.`, 'crimson');
        return false;
      }
      if (!freeInf) player.influence -= cost;
      this.createPact(player.id, target.id);
      this.milestones.checkedOddsOrPact = true;
      this.diplomacyBordersDirty = true;
      this.setAlert(`Formal Non-Aggression Pact ratified with ${target.name}!`, 'emerald');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'RENEW_PACT') {
      const existing = this.getPactBetween(player.id, target.id);
      if (!existing || existing.status !== 'ACTIVE') return false;
      if (existing.remainingSec > PACT_EXPIRY_NOTICE_SEC) {
        this.setAlert(
          `Pact with ${target.name} can be renewed once within ${PACT_EXPIRY_NOTICE_SEC}s of expiry.`,
          'gold'
        );
        return false;
      }
      existing.remainingSec = PACT_DURATION_SEC;
      existing.expiryNoticed = false;
      this.diplomaticDispatchQueue = this.diplomaticDispatchQueue.filter(
        (d) => !(d.kind === 'PACT_RENEW' && d.sourceRealmId === target.id)
      );
      this.adjustRelation(target.id, player.id, 10);
      this.diplomacyBordersDirty = true;
      this.setAlert(`Pact with ${target.name} renewed for 3 minutes (+10 Relations)!`, 'emerald');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'FABRICATE_CLAIM') {
      if (!freeInf) player.influence -= cost;
      this.setClaim(player.id, target.id, 180);
      this.adjustRelation(target.id, player.id, -20);
      this.addGrudge(target.id, player.id, 'CLAIM', 22, 220);
      this.setAlert(
        `Casus Belli fabricated against ${target.name} (+10% assault force, waives claimless war penalty).`,
        'gold'
      );
      audioEngine.playOrderAttack();
      return true;
    }

    if (action === 'INCITE_UNREST') {
      if (!freeInf) player.influence -= cost;
      target.stability = Math.max(5, target.stability - 24);
      this.adjustRelation(target.id, player.id, -28);
      this.addGrudge(target.id, player.id, 'UNREST', 24, 240);
      this.addCallout(target.centroidX, Math.max(4, target.centroidY - 3), 'UNREST INCITED -24', '#F87171');
      this.setAlert(`Agents incited provincial unrest in ${target.name} (Stability now ${Math.round(target.stability)}%).`, 'crimson');
      audioEngine.playBetrayalHorn();
      return true;
    }

    if (action === 'DECLARE_WAR') {
      return this.declareWar(player.id, target.id, undefined, true, false, false);
    }

    if (action === 'SUE_FOR_PEACE') {
      const pair = this.getPairState(player.id, target.id);
      if (pair.state !== 'WAR' && pair.state !== 'DECLARED') {
        this.setAlert(`Not currently at war with ${target.name}.`, 'gold');
        return false;
      }
      if (pair.state === 'DECLARED' && !this.godMode.forceAcceptPacts) {
        this.setAlert(`War countdown hasn't opened yet — wait for hostilities or fight first.`, 'gold');
        return false;
      }
      const aiExh = pair.realmA === target.id ? pair.warExhaustionA : pair.warExhaustionB;
      const playerExh = pair.realmA === 1 ? pair.warExhaustionA : pair.warExhaustionB;
      const playerStrengthRatio = player.troops / Math.max(90, target.troops);
      const targetSnap: AiRealmSnapshot = {
        id: target.id,
        name: target.name,
        isPlayer: target.isPlayer,
        isMinor: target.isMinor,
        personality: target.personality,
        troops: target.troops,
        maxTroops: target.maxTroops,
        gold: target.gold,
        influence: target.influence,
        tileCount: target.tileCount,
        capitalIdx: target.capitalIdx,
        centroidX: target.centroidX,
        centroidY: target.centroidY,
        alive: target.alive,
        caravanIncomePerMin: target.caravanIncomePerMin,
        seaTradeIncomePerMin: target.seaTradeIncomePerMin,
        stability: target.stability,
        recentConqueredTiles: this.recentConqueredTiles.get(target.id) ?? 0,
      };
      if (
        this.isTutorialMode ||
        shouldAcceptPeace(targetSnap, aiExh, playerExh, playerStrengthRatio, this.godMode.forceAcceptPacts)
      ) {
        return this.signWhitePeace(player.id, target.id);
      }
      this.setAlert(
        `${target.name} refuses peace yet (their War Exhaustion: ${Math.round(aiExh)}%). Keep holding or inflicting losses!`,
        'crimson'
      );
      return false;
    }

    if (action === 'FORM_ALLIANCE') {
      const pairState = this.getPairState(player.id, target.id).state;
      if (pairState === 'WAR' || pairState === 'DECLARED') {
        this.setAlert(`Cannot ally with ${target.name} while war or war countdown is active.`, 'crimson');
        return false;
      }
      const existing = this.getAllianceBetween(player.id, target.id);
      if (existing) {
        this.setAlert(`Already allied with ${target.name}.`, 'azure');
        return false;
      }
      const allyCount = this.alliances.filter((a) => a.realmA === 1 || a.realmB === 1).length;
      if (allyCount >= MAX_PLAYER_ALLIANCES) {
        this.setAlert(`Maximum ${MAX_PLAYER_ALLIANCES} military alliances allowed at once.`, 'gold');
        return false;
      }
      const rel = this.getRelation(target.id, player.id);
      if (rel < ALLIANCE_MIN_RELATION && !this.godMode.forceAcceptPacts) {
        this.setAlert(`${target.name} requires Relations ≥ +${ALLIANCE_MIN_RELATION} for a Military Alliance.`, 'crimson');
        return false;
      }
      const playerSnap: AiRealmSnapshot = {
        id: player.id,
        name: player.name,
        isPlayer: player.isPlayer,
        isMinor: player.isMinor,
        personality: player.personality,
        troops: player.troops,
        maxTroops: player.maxTroops,
        gold: player.gold,
        influence: player.influence,
        tileCount: player.tileCount,
        capitalIdx: player.capitalIdx,
        centroidX: player.centroidX,
        centroidY: player.centroidY,
        alive: player.alive,
        caravanIncomePerMin: player.caravanIncomePerMin,
        seaTradeIncomePerMin: player.seaTradeIncomePerMin,
        stability: player.stability,
        recentConqueredTiles: this.recentConqueredTiles.get(player.id) ?? 0,
      };
      const targetSnap: AiRealmSnapshot = {
        ...playerSnap,
        id: target.id,
        name: target.name,
        isPlayer: target.isPlayer,
        isMinor: target.isMinor,
        personality: target.personality,
        troops: target.troops,
        maxTroops: target.maxTroops,
        tileCount: target.tileCount,
        recentConqueredTiles: this.recentConqueredTiles.get(target.id) ?? 0,
      };
      const sharesCommonEnemy = this.realms.some(
        (other) =>
          other.alive &&
          other.id !== player.id &&
          other.id !== target.id &&
          (this.areAtWar(player.id, other.id) ||
            this.getPairState(player.id, other.id).state === 'DECLARED') &&
          (this.areAtWar(target.id, other.id) ||
            this.getPairState(target.id, other.id).state === 'DECLARED')
      );
      const threatPresent =
        sharesCommonEnemy ||
        this.coalitions.length > 0 ||
        (this.getCachedSpatialData().threatScores.get(target.id) ?? 0) > 25;
      const acc = shouldAcceptAlliance(playerSnap, targetSnap, rel, threatPresent, this.godMode.forceAcceptPacts);
      if (!acc.ok) {
        this.setAlert(acc.reason ?? `${target.name} declined the Alliance.`, 'crimson');
        return false;
      }
      const formed = this.formAlliance(player.id, target.id);
      if (formed && !freeInf) {
        player.influence -= cost;
      }
      return formed;
    }

    if (action === 'BREAK_ALLIANCE') {
      const al = this.getAllianceBetween(player.id, target.id);
      if (!al || al.status !== 'ACTIVE') return false;
      return this.breakAllianceById(al.id, player.id);
    }

    if (action === 'CALL_ALLY_OFFENSIVE') {
      // Find first eligible active enemy at war with player that ally can actually join against
      for (const pair of this.diplomaticPairs.values()) {
        if (pair.state !== 'WAR') continue;
        if (pair.realmA !== 1 && pair.realmB !== 1) continue;
        const enemyId = pair.realmA === 1 ? pair.realmB : pair.realmA;
        if (enemyId === target.id) continue;
        if (this.getPactBetween(target.id, enemyId) || this.getAllianceBetween(target.id, enemyId)) continue;
        if (this.isSameCoalition(target.id, enemyId)) continue;
        const allyEnemyPair = this.diplomaticPairs.get(pairKey(target.id, enemyId));
        if (
          allyEnemyPair &&
          (allyEnemyPair.state === 'WAR' ||
            allyEnemyPair.state === 'DECLARED' ||
            allyEnemyPair.state === 'TRUCE')
        ) {
          continue;
        }
        return this.callAllyToOffensiveWar(1, target.id, enemyId);
      }
      this.setAlert('No eligible war enemy to call your ally against.', 'gold');
      return false;
    }

    return false;
  }

  public resolveNarrativeEvent(choiceId: string): boolean {
    const player = this.getPlayer();
    if (!this.activeEvent || !player || !player.alive) return false;
    const choice = this.activeEvent.choices.find((c) => c.id === choiceId);
    if (!choice) return false;

    if (choice.goldDelta && choice.goldDelta < 0 && !this.godMode.infiniteGold) {
      const needGold = -choice.goldDelta;
      if (player.gold < needGold) {
        this.setAlert(`Need ${needGold}g in treasury for "${choice.label}".`, 'crimson');
        return false;
      }
    }

    if (choice.goldDelta) {
      player.gold = Math.max(0, player.gold + choice.goldDelta);
    }
    if (choice.troopsDelta) {
      player.troops = Math.max(0, Math.min(player.maxTroops, player.troops + choice.troopsDelta));
    }
    if (choice.stabilityDelta) {
      player.stability = Math.max(0, Math.min(100, player.stability + choice.stabilityDelta));
    }
    if (choice.scienceDelta && player.activeTechId) {
      player.techProgress += choice.scienceDelta;
      player.science += choice.scienceDelta;
    }
    if (choice.cultureDelta && player.activeCivicId) {
      player.civicProgress += choice.cultureDelta;
      player.culture += choice.cultureDelta;
    }
    if (choice.influenceDelta) {
      player.influence = Math.max(0, Math.min(300, player.influence + choice.influenceDelta));
    }
    if (choice.moraleDelta) {
      for (const reg of this.regiments) {
        if (reg.ownerId === player.id) {
          reg.morale = Math.max(0, Math.min(100, reg.morale + choice.moraleDelta));
        }
      }
    }
    if (choice.allRelationsDelta) {
      for (const r of this.realms) {
        if (r.alive && !r.isPlayer) {
          this.adjustRelation(r.id, 1, choice.allRelationsDelta);
        }
      }
    }

    this.setAlert(`Royal Decree: ${choice.label} (${choice.effectText})`, 'gold');
    this.activeEvent = null;
    audioEngine.playPactSigned();
    return true;
  }

  // =========================================================================
  // STAGE II GRAND CONTINENTAL ATLAS EXPANSION & CAMPAIGN SAVE/LOAD
  // =========================================================================

  public expandIntoContinentalTheater(): boolean {
    const currentMeta = getMapMeta(this.mapId);
    if (!currentMeta.expandsTo) return false;
    const prevPlayer = this.getPlayer();
    if (!prevPlayer) return false;

    const targetMapId = currentMeta.expandsTo;
    const targetMeta = getMapMeta(targetMapId);
    const originId = this.mapId;

    // Carry over Imperial Dynasty state seamlessly into the Grand Continental Atlas
    const carriedTechs = [...prevPlayer.completedTechs];
    const carriedCivics = [...prevPlayer.completedCivics];
    const carriedPolicies = [...prevPlayer.activePolicies];
    const carriedActiveTech = prevPlayer.activeTechId;
    const carriedTechProg = prevPlayer.techProgress;
    const carriedActiveCivic = prevPlayer.activeCivicId;
    const carriedCivicProg = prevPlayer.civicProgress;
    const carriedGold = Math.max(360, Math.min(950, Math.round(prevPlayer.gold * 0.75 + 220)));
    const carriedInfluence = Math.max(65, Math.min(220, Math.round(prevPlayer.influence + 35)));
    const carriedStability = Math.max(78, Math.min(94, Math.round(prevPlayer.stability + 12)));
    const carriedTaxPolicy = prevPlayer.taxPolicy;
    const carriedElapsed = this.elapsedSec;
    const carriedConquered = Array.from(new Set<MapId>([...this.conqueredTheaters, originId]));
    const carriedName = prevPlayer.name;
    const carriedReputation = this.playerReputation;
    const carriedCompletedLegacies = new Set(this.completedLegacies);

    // Reset world cleanly onto the expanded theater (automatically adopts Stage III 280x175 or Stage IV 360x210!)
    this.resetWorld(targetMapId, this.difficultyId, false);
    this.playerReputation = carriedReputation;
    this.completedLegacies = carriedCompletedLegacies;
    this.campaignStage = targetMeta.stage;
    this.originMapId = originId;
    this.conqueredTheaters = carriedConquered;
    this.elapsedSec = carriedElapsed;
    this.stageElapsedSec = 0;
    this.lastSeasonIdx = this.getCalendarInfo().totalSeasonIdx;
    this.phase = 'PLAYING';

    // 1. Collect all land cells belonging to the unified conquered homeland
    const homelandCells: number[] = [];
    for (let y = 0; y < this.gridH; y++) {
      for (let x = 0; x < this.gridW; x++) {
        const idx = y * this.gridW + x;
        if (this.map.terrain[idx] === TerrainType.Ocean) continue;
        if (isGridCellInHomeland(originId, x, y, this.map.bounds, this.gridW, this.gridH)) {
          homelandCells.push(idx);
        }
      }
    }

    // Fallback safety if polygon yielded too few cells (should never happen)
    if (homelandCells.length < 15) {
      const originBounds = currentMeta.bounds;
      const midLon = (originBounds.lonMin + originBounds.lonMax) * 0.5;
      const midLat = (originBounds.latMin + originBounds.latMax) * 0.5;
      const gx = Math.max(
        4,
        Math.min(
          this.gridW - 5,
          Math.round(((midLon - this.map.bounds.lonMin) / (this.map.bounds.lonMax - this.map.bounds.lonMin)) * this.gridW)
        )
      );
      const gy = Math.max(
        4,
        Math.min(
          this.gridH - 5,
          Math.round(((this.map.bounds.latMax - midLat) / (this.map.bounds.latMax - this.map.bounds.latMin)) * this.gridH)
        )
      );
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx >= 0 && nx < this.gridW && ny >= 0 && ny < this.gridH) {
            const idx = ny * this.gridW + nx;
            if (this.map.terrain[idx] !== TerrainType.Ocean) homelandCells.push(idx);
          }
        }
      }
    }

    // Compute geographic centroid of unified homeland to place Imperial Capital
    let sumX = 0;
    let sumY = 0;
    for (const idx of homelandCells) {
      sumX += idx % this.gridW;
      sumY += (idx / this.gridW) | 0;
    }
    const avgX = sumX / Math.max(1, homelandCells.length);
    const avgY = sumY / Math.max(1, homelandCells.length);

    let capitalIdx = homelandCells[0] ?? Math.floor(this.totalCells / 2);
    let bestCapDist = Infinity;
    for (const idx of homelandCells) {
      const cx = idx % this.gridW;
      const cy = (idx / this.gridW) | 0;
      const d = Math.hypot(cx - avgX, cy - avgY);
      if (d < bestCapDist) {
        bestCapDist = d;
        capitalIdx = idx;
      }
    }

    const capX = capitalIdx % this.gridW;
    const capY = (capitalIdx / this.gridW) | 0;

    // Create unified Player Empire
    const player: Realm = {
      id: 1,
      name: carriedName,
      isPlayer: true,
      isMinor: false,
      personality: 'Expansionist',
      color: PLAYER_COLOR,
      troops: 1450,
      maxTroops: 3200,
      gold: carriedGold,
      caravanIncomePerMin: 0,
      seaTradeIncomePerMin: 0,
      taxPolicy: carriedTaxPolicy,
      warBondDebtSec: 0,
      warBondStacks: 0,
      nodeGoldPerSec: 0,
      tileCount: 0,
      capitalIdx,
      centroidX: capX,
      centroidY: capY,
      alive: true,
      aiThinkTimer: 0,
      expandCooldown: 0,
      caravansRaided: 0,
      fortsBuilt: 0,
      fleetsLaunched: 0,
      peakLandPct: 0,
      stability: carriedStability,
      science: 0,
      culture: 0,
      influence: carriedInfluence,
      activeTechId: carriedActiveTech,
      techProgress: carriedTechProg,
      completedTechs: carriedTechs,
      activeCivicId: carriedActiveCivic,
      civicProgress: carriedCivicProg,
      completedCivics: carriedCivics,
      activePolicies: carriedPolicies,
      relationToPlayer: 100,
      tradeCharterSec: 0,
      claimFromPlayerSec: 0,
      culturalExchangeSec: 0,
    };

    for (const idx of homelandCells) {
      if (this.owner[idx] === 0) {
        this.owner[idx] = 1;
        player.tileCount++;
      }
    }
    this.realms.push(player);
    this.addStructure('CAPITAL', 1, capX, capY);
    this.initRelationsForRealm(player);

    // Place 2-3 strategic Coastal Ports on the unified homeland shoreline so naval invasions work immediately!
    const resScale = this.gridW / 200;
    const targetPortCount = targetMeta.stage >= 3 ? 3 : 2;
    const minPortSpacing = 5.5 * resScale;
    const coastCandidates: number[] = [];
    for (const idx of homelandCells) {
      const cx = idx % this.gridW;
      const cy = (idx / this.gridW) | 0;
      if (Math.hypot(cx - capX, cy - capY) < 2.2 * resScale) continue;
      if (this.map.isCoast[idx] === 1) {
        coastCandidates.push(idx);
      }
    }
    if (coastCandidates.length > 0) {
      coastCandidates.sort((a, b) => (b % this.gridW) - (a % this.gridW));
      const placedPorts: Array<[number, number]> = [];
      for (const idx of coastCandidates) {
        if (placedPorts.length >= targetPortCount) break;
        const px = idx % this.gridW;
        const py = (idx / this.gridW) | 0;
        if (placedPorts.every(([ex, ey]) => Math.hypot(px - ex, py - ey) >= minPortSpacing)) {
          this.addStructure('PORT', 1, px, py);
          placedPorts.push([px, py]);
        }
      }
    }

    // Place 1-2 starter Market Hub Towns inside unified homeland if space allows
    const targetTownCount = targetMeta.stage >= 3 ? 2 : 1;
    let townsPlaced = 0;
    const townStep = Math.max(1, Math.floor(homelandCells.length / 45));
    for (let i = 0; i < homelandCells.length && townsPlaced < targetTownCount; i += townStep) {
      const idx = homelandCells[i];
      const tx = idx % this.gridW;
      const ty = (idx / this.gridW) | 0;
      if (this.structures.every((s) => Math.hypot(s.x - tx, s.y - ty) >= 4.2 * resScale)) {
        const town = this.addStructure('TOWN', 1, tx, ty);
        town.townUpgrade = 'MARKET';
        townsPlaced++;
      }
    }

    this.recomputeRealmCap(player);
    player.troops = Math.min(player.maxTroops, Math.max(1500, Math.round(player.maxTroops * 0.46)));
    player.peakLandPct = (player.tileCount / Math.max(1, this.map.totalLandTiles)) * 100;

    // 2. Spawn fresh rival empires across the newly revealed expanse!
    this.spawnAiRealms(targetMeta.aiCount, targetMeta.minorCount, false);

    // Give major rivals proportionate territories & tech readiness for the new stage
    for (const r of this.realms) {
      if (r.isPlayer) continue;
      const cx = r.capitalIdx % this.gridW;
      const cy = (r.capitalIdx / this.gridW) | 0;
      this.claimInitialPatch(r, cx, cy, (r.isMinor ? 2.4 : 3.6) * resScale);
      r.troops = Math.min(r.maxTroops, Math.round(r.maxTroops * (r.isMinor ? 0.35 : 0.44)));
      r.gold = r.isMinor ? 160 : 280;
      if (!r.isMinor && carriedTechs.length >= 2) {
        r.completedTechs = [TECH_TREE[0].id];
        r.completedCivics = [CIVIC_TREE[0].id];
      }
      if (!r.activeTechId) r.activeTechId = this.getNextAvailableTech(r);
      if (!r.activeCivicId) r.activeCivicId = this.getNextAvailableCivic(r);
    }

    this.rebuildRealmIndex();
    this.resourceNodeOwners.clear();
    for (const node of this.map.resourceNodes) {
      this.resourceNodeOwners.set(node.id, this.owner[node.y * this.gridW + node.x]);
    }
    this.diplomacyBordersDirty = true;
    this.fortAuraDirty = true;
    this.territoryDirty = true;
    this.recomputeFortAura();
    this.recomputeCentroids();
    this.syncRealmLegacyFields();
    this.triggerShake(6.5, 0.32);
    this.setAlert(
      `Stage ${targetMeta.stage} Atlas Expanded! Unified ${currentMeta.name} now enters ${targetMeta.name} (${this.gridW}×${this.gridH})!`,
      'gold'
    );
    audioEngine.playVictory();
    return true;
  }

  public exportSaveData(
    slotId: string,
    slotName: string,
    isAutoSave: boolean
  ): CampaignSaveData {
    // Run-length encode ownership grid (25,000 bytes -> ~2-4 KB compact JSON!)
    const ownerRle: number[] = [];
    let curVal = this.owner[0];
    let runLen = 1;
    for (let i = 1; i < this.totalCells; i++) {
      const v = this.owner[i];
      if (v === curVal) {
        runLen++;
      } else {
        ownerRle.push(curVal, runLen);
        curVal = v;
        runLen = 1;
      }
    }
    ownerRle.push(curVal, runLen);

    const player = this.getPlayer();
    const currentLandPct = player
      ? (player.tileCount / Math.max(1, this.map.totalLandTiles)) * 100
      : 0;
    if (player) {
      player.peakLandPct = Math.max(player.peakLandPct, currentLandPct);
    }

    return {
      version: 2,
      slotId,
      slotName,
      isAutoSave,
      savedAt: Date.now(),
      mapId: this.mapId,
      difficultyId: this.difficultyId,
      isTutorialMode: this.isTutorialMode,
      phase: this.phase === 'PAUSED' ? 'PLAYING' : this.phase,
      elapsedSec: this.elapsedSec,
      stageElapsedSec: this.stageElapsedSec,
      simSpeed: this.simSpeed,
      campaignStage: this.campaignStage,
      originMapId: this.originMapId,
      conqueredTheaters: [...this.conqueredTheaters],
      gridW: this.gridW,
      gridH: this.gridH,
      nextId: this.nextId,
      regimentSeq: this.regimentSeq,
      ownerRle,
      realms: JSON.parse(JSON.stringify(this.realms)) as Realm[],
      structures: JSON.parse(JSON.stringify(this.structures)) as Structure[],
      regiments: JSON.parse(JSON.stringify(this.regiments)) as Regiment[],
      corridors: JSON.parse(JSON.stringify(this.corridors)) as AssaultCorridor[],
      offensives: this.offensives.map((o) => ({
        ...o,
        frontierCells: [],
      })),
      pacts: JSON.parse(JSON.stringify(this.pacts)) as DiplomaticPact[],
      fleets: JSON.parse(JSON.stringify(this.fleets)) as Fleet[],
      activeEvent: this.activeEvent ? JSON.parse(JSON.stringify(this.activeEvent)) : null,
      victoryReason: this.victoryReason,
      lastSeasonIdx: this.lastSeasonIdx,
      nextEventTimer: this.nextEventTimer,
      usedEventIds: Array.from(this.usedEventIds),
      completedLegacies: Array.from(this.completedLegacies),
      milestones: { ...this.milestones },
      diplomaticPairs: Array.from(this.diplomaticPairs.values()).map((p) => ({ ...p })),
      relations: Array.from(this.relations.entries()),
      claims: Array.from(this.claims.entries()),
      grudges: JSON.parse(JSON.stringify(this.grudges)) as GrudgeEntry[],
      alliances: JSON.parse(JSON.stringify(this.alliances)) as DiplomaticAlliance[],
      coalitions: JSON.parse(JSON.stringify(this.coalitions)) as Coalition[],
      aiMemory: Array.from(this.aiMemory.entries()).map(([k, v]) => [k, { ...v }]),
      playerReputation: this.playerReputation,
      diplomacyLog: JSON.parse(JSON.stringify(this.diplomacyLog)) as DiplomacyLogEntry[],
      queuedOrders: JSON.parse(JSON.stringify(this.queuedOrders)) as QueuedAttackOrder[],
      diplomaticDispatchQueue: JSON.parse(
        JSON.stringify(this.diplomaticDispatchQueue)
      ) as DiplomaticDispatch[],
      recentConqueredTiles: Array.from(this.recentConqueredTiles.entries()),
      coalitionCooldownUntil: Array.from(this.coalitionCooldownUntil.entries()),
      currentLandPct,
    };
  }

  public importSaveData(rawSave: CampaignSaveData): boolean {
    if (
      !rawSave ||
      (rawSave.version !== 1 && rawSave.version !== 2) ||
      !Array.isArray(rawSave.ownerRle) ||
      rawSave.ownerRle.length === 0 ||
      rawSave.ownerRle.length % 2 !== 0
    ) {
      return false;
    }
    const mapMeta = ALL_MAPS.find((m) => m.id === rawSave.mapId);
    if (!mapMeta) return false;
    if (rawSave.gridW !== mapMeta.gridW || rawSave.gridH !== mapMeta.gridH) return false;
    if (!Array.isArray(rawSave.realms) || rawSave.realms.length === 0) return false;

    const expectedCells = mapMeta.gridW * mapMeta.gridH;
    let rleTotal = 0;
    for (let i = 0; i < rawSave.ownerRle.length; i += 2) {
      const len = rawSave.ownerRle[i + 1];
      if (!Number.isFinite(len) || len <= 0) return false;
      rleTotal += len;
    }
    if (rleTotal !== expectedCells) return false;

    const save = migrateSaveData(rawSave);

    this.resetWorld(save.mapId, save.difficultyId, save.isTutorialMode);

    // Decode RLE ownership grid
    this.owner.fill(0);
    let cursor = 0;
    for (let i = 0; i + 1 < save.ownerRle.length && cursor < this.totalCells; i += 2) {
      const val = save.ownerRle[i];
      const len = save.ownerRle[i + 1];
      const end = Math.min(this.totalCells, cursor + len);
      this.owner.fill(val, cursor, end);
      cursor = end;
    }

    this.phase = save.phase === 'TITLE_MENU' ? 'PLAYING' : save.phase;
    this.elapsedSec = save.elapsedSec;
    this.stageElapsedSec = save.stageElapsedSec ?? save.elapsedSec ?? 0;
    this.simSpeed = save.simSpeed || 1;
    this.campaignStage = save.campaignStage || 1;
    this.originMapId = save.originMapId ?? null;
    this.conqueredTheaters = Array.isArray(save.conqueredTheaters) ? [...save.conqueredTheaters] : [];
    this.nextId = save.nextId || 100;
    this.regimentSeq = save.regimentSeq || 1;

    this.realms = JSON.parse(JSON.stringify(save.realms)) as Realm[];
    this.structures = Array.isArray(save.structures)
      ? (JSON.parse(JSON.stringify(save.structures)) as Structure[])
      : [];
    this.regiments = Array.isArray(save.regiments)
      ? (JSON.parse(JSON.stringify(save.regiments)) as Regiment[])
      : [];
    this.corridors = Array.isArray(save.corridors)
      ? (JSON.parse(JSON.stringify(save.corridors)) as AssaultCorridor[])
      : [];
    this.offensives = Array.isArray(save.offensives)
      ? (JSON.parse(JSON.stringify(save.offensives)) as Offensive[])
      : [];
    this.pacts = Array.isArray(save.pacts)
      ? (JSON.parse(JSON.stringify(save.pacts)) as DiplomaticPact[])
      : [];
    this.fleets = Array.isArray(save.fleets)
      ? (JSON.parse(JSON.stringify(save.fleets)) as Fleet[])
      : [];
    this.activeEvent = save.activeEvent ? JSON.parse(JSON.stringify(save.activeEvent)) : null;
    this.victoryReason = save.victoryReason ?? null;
    this.lastSeasonIdx = save.lastSeasonIdx ?? this.getCalendarInfo().totalSeasonIdx;
    this.nextEventTimer = save.nextEventTimer ?? 55;
    this.usedEventIds = new Set(save.usedEventIds ?? []);
    this.completedLegacies = new Set(save.completedLegacies ?? []);
    this.milestones = { ...this.milestones, ...(save.milestones ?? {}) };

    this.playerReputation = save.playerReputation ?? 0;
    this.diplomaticPairs.clear();
    for (const pair of save.diplomaticPairs ?? []) {
      this.diplomaticPairs.set(pairKey(pair.realmA, pair.realmB), { ...pair });
    }
    this.relations = new Map(save.relations ?? []);
    this.claims = new Map(save.claims ?? []);
    this.grudges = JSON.parse(JSON.stringify(save.grudges ?? [])) as GrudgeEntry[];
    this.alliances = JSON.parse(JSON.stringify(save.alliances ?? [])) as DiplomaticAlliance[];
    this.coalitions = JSON.parse(JSON.stringify(save.coalitions ?? [])) as Coalition[];
    this.aiMemory = new Map(
      (save.aiMemory ?? []).map(([k, v]) => [k, { ...v } as AiRealmMemory])
    );
    this.diplomacyLog = JSON.parse(JSON.stringify(save.diplomacyLog ?? [])) as DiplomacyLogEntry[];
    this.queuedOrders = JSON.parse(JSON.stringify(save.queuedOrders ?? [])) as QueuedAttackOrder[];
    this.diplomaticDispatchQueue = JSON.parse(
      JSON.stringify(save.diplomaticDispatchQueue ?? [])
    ) as DiplomaticDispatch[];
    this.recentConqueredTiles = new Map(save.recentConqueredTiles ?? []);
    this.coalitionCooldownUntil = new Map(save.coalitionCooldownUntil ?? []);

    this.rebuildRealmIndex();
    this.resourceNodeOwners.clear();
    for (const node of this.map.resourceNodes) {
      this.resourceNodeOwners.set(node.id, this.owner[node.y * this.gridW + node.x]);
    }
    let maxEntityId = this.nextId;
    for (const s of this.structures) if (s.id >= maxEntityId) maxEntityId = s.id + 1;
    for (const r of this.regiments) if (r.id >= maxEntityId) maxEntityId = r.id + 1;
    for (const c of this.corridors) if (c.id >= maxEntityId) maxEntityId = c.id + 1;
    for (const o of this.offensives) if (o.id >= maxEntityId) maxEntityId = o.id + 1;
    for (const p of this.pacts) if (p.id >= maxEntityId) maxEntityId = p.id + 1;
    for (const a of this.alliances) if (a.id >= maxEntityId) maxEntityId = a.id + 1;
    for (const co of this.coalitions) if (co.id >= maxEntityId) maxEntityId = co.id + 1;
    for (const f of this.fleets) if (f.id >= maxEntityId) maxEntityId = f.id + 1;
    this.nextId = maxEntityId;
    this.regimentSeq = Math.max(this.regimentSeq, this.regiments.length + 1);
    for (const l of this.diplomacyLog) {
      if (l.id >= this.diplomacyLogSeq) this.diplomacyLogSeq = l.id + 1;
    }
    for (const d of this.diplomaticDispatchQueue) {
      if (d.uid >= this.diplomaticDispatchSeq) this.diplomaticDispatchSeq = d.uid + 1;
    }
    if (this.activeEvent && this.activeEvent.uid >= this.eventSeq) {
      this.eventSeq = this.activeEvent.uid + 1;
    }

    this.syncRealmLegacyFields();

    // Rebuild cached derived fields cleanly
    this.spatialCache.invalidate();
    this.unreachableCaravanPairs.clear();
    this.fortAuraDirty = true;
    this.diplomacyBordersDirty = true;
    this.territoryDirty = true;
    this.recomputeFortAura();
    for (const r of this.realms) {
      if (r.alive) this.recomputeRealmCap(r);
    }
    this.recomputeCentroids();
    this.setAlert(`Campaign Restored: ${getMapMeta(this.mapId).name} (${save.slotName})`, 'gold');
    return true;
  }
}
