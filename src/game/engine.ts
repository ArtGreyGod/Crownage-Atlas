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
import { GeneratedMap, generateRegionalMap, isGridCellInHomeland } from './maps';
import {
  ActiveNarrativeEvent,
  AI_COLORS,
  AIPersonality,
  AssaultCorridor,
  BattleOddsPreview,
  CampaignSaveData,
  CampaignStage,
  Caravan,
  CivicId,
  CORRIDOR_ATTACK_BONUS,
  CORRIDOR_WIDTH,
  DEFAULT_GOD_MODE,
  DIFFICULTIES,
  DifficultyConfig,
  DifficultyId,
  DiplomacyActionType,
  DiplomaticLedgerEntry,
  DiplomaticPact,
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
  HudSnapshot,
  LegacyPathId,
  LegacyPathStatus,
  MapId,
  MAX_CORRIDORS_PER_REALM,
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
  Particle,
  PLAYER_COLOR,
  PolicyId,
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
  public map: GeneratedMap;
  public mapId: MapId = 'iberian_strait';
  public difficultyId: DifficultyId = 'lord';
  public diffConfig: DifficultyConfig = DIFFICULTIES[1];
  public phase: GamePhase = 'TITLE_MENU';
  public isTutorialMode = false;

  // Dynamic per-stage grid dimensions (200x125 Stage I-II, 280x175 Stage III, 360x210 Stage IV World)
  public gridW = GRID_W;
  public gridH = GRID_H;
  public totalCells = GRID_W * GRID_H;

  // Grid ownership & cached fort aura
  public owner: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public fortOwnerMask: Uint8Array = new Uint8Array(GRID_W * GRID_H);
  public territoryDirty = true;

  public realms: Realm[] = [];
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

  constructor(mapId: MapId = 'iberian_strait', difficultyId: DifficultyId = 'lord') {
    this.mapId = mapId;
    this.difficultyId = difficultyId;
    this.diffConfig = DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[1];
    this.map = generateRegionalMap(mapId);
    this.startTitleDemo(mapId);
  }

  public getPlayer(): Realm | undefined {
    return this.realms.find((r) => r.isPlayer);
  }

  public getRealm(id: number): Realm | undefined {
    return this.realms.find((r) => r.id === id);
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
      this.caravanPathVisited = new Int32Array(this.totalCells);
      this.caravanPathPrev = new Int32Array(this.totalCells);
      this.caravanPathQueue = new Int32Array(this.totalCells);
      this.bfsStamp = 1;
    } else {
      this.owner.fill(0);
      this.fortOwnerMask.fill(0);
    }
    this.territoryDirty = true;

    this.realms = [];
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

    this.milestones = {
      founded: false,
      expanded: false,
      musteredRegiment: false,
      drewCorridor: false,
      builtGarrisonOrOutpost: false,
      builtTown: false,
      builtFortOrPort: false,
      checkedOddsOrPact: false,
    };
  }

  public startTitleDemo(mapId: MapId): void {
    this.resetWorld(mapId, this.difficultyId, false);
    this.phase = 'TITLE_MENU';
    const meta = getMapMeta(mapId);
    this.spawnAiRealms(meta.aiCount + 1, 2, false);
    for (let i = 0; i < 42; i++) {
      this.stepSimulation(0.22, true);
    }
  }

  public startNewMatch(mapId: MapId, difficultyId: DifficultyId): void {
    this.resetWorld(mapId, difficultyId, false);
    this.conqueredTheaters = [];
    this.phase = 'FOUNDING';
    const meta = getMapMeta(mapId);
    this.spawnAiRealms(meta.aiCount, meta.minorCount, true);
    this.recomputeCentroids();
  }

  public startTutorial(mapId: MapId = 'iberian_strait'): void {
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

    // Phase III: Endgame Surge (22:00+ or dominant empire >= 52% land)
    if (this.elapsedSec >= 1320 || topLandPct >= 52) {
      const timeProgress = Math.max(0, (this.elapsedSec - 1320) / 600);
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
    if (this.elapsedSec < 240 && topLandPct < 16) {
      const t = Math.max(0, Math.min(1, this.elapsedSec / 240));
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
    const midT = Math.max(0, Math.min(1, (this.elapsedSec - 240) / 1080));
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
      const candidate = landCells[(Math.random() * landCells.length) | 0];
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
    const totalNeeded = majorCount + minorCount + (reservePlayerSpace ? 2 : 0);
    const spots = this.pickSpawnSpots(totalNeeded, 18);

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

      const realm: Realm = {
        id,
        name: namePool[i % namePool.length],
        isPlayer: false,
        isMinor,
        personality: this.isTutorialMode ? 'Diplomat' : personalities[i % personalities.length],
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
        aiThinkTimer: 1.6 + Math.random() * 1.8,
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
          personalities[i % personalities.length] === 'Diplomat'
            ? 15
            : personalities[i % personalities.length] === 'Expansionist'
              ? -12
              : 0,
        tradeCharterSec: 0,
        claimFromPlayerSec: 0,
        culturalExchangeSec: 0,
      };
      this.realms.push(realm);
      this.claimInitialPatch(realm, sx, sy, isMinor ? 1.8 : 2.3);
      this.addStructure('CAPITAL', realm.id, sx, sy);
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
      caravanTimer: 3.2 + Math.random() * 3.5,
      townUpgrade: 'NONE',
      rallyX: null,
      rallyY: null,
      fleetCooldown: 0,
      seaTradeTimer: 4.5 + Math.random() * 4.0,
      stationedTroops,
      maxStationed: type === 'GARRISON' ? 1800 : 0,
      remainingSec: isOutpost ? outpostDur : null,
      maxDurationSec: isOutpost ? outpostDur : null,
    };
    this.structures.push(structure);
    if (type === 'FORT') {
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
    this.claimInitialPatch(player, x, y, 2.6);
    this.addStructure('CAPITAL', player.id, x, y);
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
    isDemo = false
  ): { ratePerSec: number; inSweetSpot: boolean } {
    if (!realm.alive || realm.tileCount <= 0) return { ratePerSec: 0, inSweetSpot: false };
    const ratio = Math.max(0, Math.min(1, realm.troops / Math.max(1, realm.maxTroops)));
    const distFromHalf = Math.abs(ratio - 0.5);
    const curve = Math.max(0.38, 1.32 - distFromHalf * distFromHalf * 3.4);
    const inSweetSpot = ratio >= 0.35 && ratio <= 0.65;

    const era = this.getGrowthEraInfo(isDemo);
    const baseIncome =
      (7.2 + Math.sqrt(realm.tileCount) * 3.1 + realm.maxTroops * 0.0042) * curve * era.multiplier;

    const taxGrowthMult = TAX_POLICIES[realm.taxPolicy]?.growthMult ?? 1.0;
    const granaries = this.structures.filter(
      (s) =>
        s.ownerId === realm.id &&
        (s.type === 'TOWN' || s.type === 'CAPITAL') &&
        s.townUpgrade === 'GRANARY'
    ).length;
    const granaryMult = 1 + Math.min(0.35, granaries * 0.1);
    const season = this.getCalendarInfo().config;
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
        stabilityGrowthMult;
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
    if (!freeTroops && realm.troops < 130) {
      return { ok: false, reason: 'Needs at least 130 reserve troops' };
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
    const maxAllowedRegs =
      ownerId === 1 && this.godMode.instantCooldowns ? 24 : MAX_REGIMENTS_PER_REALM;
    const spec = REGIMENT_SPECS[unitClass];
    const freeGold = ownerId === 1 && this.godMode.infiniteGold;
    const freeTroops = ownerId === 1 && this.godMode.infiniteTroops;
    if (
      existingCount >= maxAllowedRegs ||
      (!freeGold && realm.gold < spec.goldCost) ||
      (!freeTroops && realm.troops < 130)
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
    const suffix = ordinal === 1 ? 'st' : ordinal === 2 ? 'nd' : ordinal === 3 ? 'rd' : 'th';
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
    const share = Math.max(0.08, allocationPct / Math.max(1, ids.length));
    let reinforced = 0;
    for (const id of ids) {
      if (this.reinforceRegiment(id, share)) reinforced++;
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
    const share = Math.max(0.08, allocationPct / Math.max(1, ids.length));
    let count = 0;
    for (const id of ids) {
      if (this.reinforceGarrison(id, share)) count++;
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

  public reinforceRegiment(regimentId: number, allocationPct: number): boolean {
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
    const transfer = Math.min(room, Math.floor(owner.troops * Math.max(0.12, allocationPct)));
    if (transfer < 30) {
      if (owner.isPlayer) this.setAlert('Not enough reserve troops to reinforce.', 'crimson');
      return false;
    }
    owner.troops -= transfer;
    reg.troops += transfer;
    reg.morale = Math.min(100, reg.morale + 14);
    if (owner.isPlayer) {
      this.addCallout(reg.x, reg.y - 2, `+${transfer} REINFORCED`, '#60A5FA');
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

  private evaluateRegimentSupply(reg: Regiment): void {
    const hubs = this.structures.filter(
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

    let bestHub: Structure | null = null;
    let bestDist = Infinity;
    for (const h of hubs) {
      const d = Math.hypot(h.x - reg.x, h.y - reg.y);
      // Forward Outposts count as priority local supply depots
      const effD = h.type === 'OUTPOST' ? d * 0.72 : d;
      if (effD < bestDist) {
        bestDist = effD;
        bestHub = h;
      }
    }
    if (!bestHub) {
      reg.supply = 'CUT_OFF';
      reg.supplySourceX = null;
      reg.supplySourceY = null;
      return;
    }

    const rawDist = Math.hypot(bestHub.x - reg.x, bestHub.y - reg.y);
    reg.supplySourceX = bestHub.x;
    reg.supplySourceY = bestHub.y;

    // Check if an enemy Cavalry Raider is cutting this regiment's supply line!
    const raidedSupply = this.regiments.some((other) => {
      if (other.ownerId === reg.ownerId || other.unitClass !== 'CAVALRY' || other.routedTimer > 0) {
        return false;
      }
      if (this.isPactBlockingAttack(reg.ownerId, other.ownerId)) return false;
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

    // Check contiguous friendly land path from nearest friendly cell if far from hub
    let hasLandBridge = nearFriendlyLand;
    if (nearFriendlyLand && rawDist > 16) {
      // Sample midpoint along supply line for quick encirclement detection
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

    const ownerRealm = this.getRealm(reg.ownerId);
    const techSupplyMult = ownerRealm && this.hasTech(ownerRealm, 'logistics_corps') ? 1.28 : 1.0;
    const granaryRangeBonus = bestHub.townUpgrade === 'GRANARY' ? 8 : 0;
    const directRange = (SUPPLY_RANGE_DIRECT + granaryRangeBonus) * techSupplyMult;
    const stretchedRange = (SUPPLY_RANGE_STRETCHED + granaryRangeBonus) * techSupplyMult;

    if (!hasLandBridge || rawDist > stretchedRange + 8) {
      reg.supply = 'CUT_OFF';
    } else if (raidedSupply || rawDist > directRange || !nearFriendlyLand) {
      reg.supply = raidedSupply && rawDist > directRange ? 'CUT_OFF' : 'STRETCHED';
    } else {
      reg.supply = 'SUPPLIED';
    }
  }

  private updateRegiments(dt: number, isDemo: boolean): void {
    if (this.regiments.length === 0) return;

    this.supplyCheckAccum += dt;
    const doSupplyRefresh = this.supplyCheckAccum >= 0.85;
    if (doSupplyRefresh) this.supplyCheckAccum = 0;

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
        this.evaluateRegimentSupply(reg);
      }

      reg.inCombat = false;
      const spec = REGIMENT_SPECS[reg.unitClass];

      const isGodInvincible = reg.ownerId === 1 && this.godMode.invincibleRegiments;
      const taxCfg = TAX_POLICIES[owner.taxPolicy] ?? TAX_POLICIES.BALANCED;
      const season = this.getCalendarInfo().config;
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
        // Deep Winter attrition on overextended armies!
        if (season.winterAttrition > 0) {
          const winterResist =
            (this.hasTech(owner, 'logistics_corps') ? 0.4 : 1.0) *
            (this.hasPolicy(owner, 'winter_quarters') ? 0.35 : 1.0);
          reg.troops = Math.max(0, reg.troops - Math.max(0.8, reg.troops * 0.008) * winterResist * dt);
          reg.morale = Math.max(18, reg.morale - 1.1 * winterResist * dt);
        }
      } else {
        // CUT OFF: morale drains + harsher winter attrition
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

      // Rout recovery & retreat toward capital
      if (reg.routedTimer > 0) {
        reg.routedTimer = Math.max(0, reg.routedTimer - dt);
        const capX = owner.capitalIdx % this.gridW;
        const capY = (owner.capitalIdx / this.gridW) | 0;
        reg.targetX = capX;
        reg.targetY = capY;
        if (reg.morale >= 38 && reg.routedTimer <= 0) {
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
          const resScale = this.gridW / 200;
          const stepDist = Math.min(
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

          const nextX = reg.x + (dx / dist) * stepDist;
          const nextY = reg.y + (dy / dist) * stepDist;
          const nIdx =
            Math.max(0, Math.min(this.gridH - 1, Math.round(nextY))) * this.gridW +
            Math.max(0, Math.min(this.gridW - 1, Math.round(nextX)));

          if (this.map.terrain[nIdx] !== TerrainType.Ocean) {
            reg.x = nextX;
            reg.y = nextY;
          } else {
            // Try sliding laterally around coast
            const altX = reg.x + (dx / dist) * stepDist;
            const altIdxX =
              Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y))) * this.gridW +
              Math.max(0, Math.min(this.gridW - 1, Math.round(altX)));
            const altY = reg.y + (dy / dist) * stepDist;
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
            }
          }
        }
      }

      // Direct Caravan Raiding by Field Regiments (Cavalry gets +50%!)
      if (reg.routedTimer <= 0) {
        const raidRange = reg.stance === 'RAID' ? 7.2 : 4.5;
        for (let ci = this.caravans.length - 1; ci >= 0; ci--) {
          const c = this.caravans[ci];
          if (c.ownerId === reg.ownerId || this.areAllied(reg.ownerId, c.ownerId)) continue;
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
    for (let a = 0; a < this.regiments.length; a++) {
      const ra = this.regiments[a];
      if (ra.routedTimer > 0) continue;
      for (let b = 0; b < this.regiments.length; b++) {
        if (a === b) continue;
        const rb = this.regiments[b];
        if (ra.ownerId === rb.ownerId) continue;
        if (this.isPactBlockingAttack(ra.ownerId, rb.ownerId)) continue;
        if (Math.hypot(ra.x - rb.x, ra.y - rb.y) <= 5.4) {
          attackersPerTarget.set(rb.id, (attackersPerTarget.get(rb.id) ?? 0) + 1);
        }
      }
    }

    for (let a = 0; a < this.regiments.length; a++) {
      const ra = this.regiments[a];
      if (ra.troops <= 12) continue;
      for (let b = a + 1; b < this.regiments.length; b++) {
        const rb = this.regiments[b];
        if (rb.troops <= 12 || ra.ownerId === rb.ownerId) continue;
        if (this.isPactBlockingAttack(ra.ownerId, rb.ownerId)) continue;
        const dist = Math.hypot(ra.x - rb.x, ra.y - rb.y);
        if (dist > 5.4) continue;

        ra.inCombat = true;
        rb.inCombat = true;

        const computeCombatPower = (self: Regiment, opp: Regiment): number => {
          const sp = REGIMENT_SPECS[self.unitClass];
          const idx =
            Math.max(0, Math.min(this.gridH - 1, Math.round(self.y))) * this.gridW +
            Math.max(0, Math.min(this.gridW - 1, Math.round(self.x)));
          const terr = this.map.terrain[idx] as TerrainType;
          const moraleMult = 0.55 + (self.morale / 100) * 0.6;
          const supplyMult =
            self.supply === 'CUT_OFF' ? 0.65 : self.supply === 'STRETCHED' ? 0.9 : 1.0;
          const entrenchMult = 1 + self.entrenchProgress * 0.45;
          const terrainBonus =
            terr === TerrainType.Plains
              ? 1 + sp.plainsBonus
              : 1 + TERRAIN_INFO[terr].defenseBonus * (self.stance === 'ENTRENCH' ? 1.15 : 0.65);
          const flankedBonus = (attackersPerTarget.get(opp.id) ?? 1) >= 2 ? 1.25 : 1.0;
          const outpostBonus = this.hasFriendlyOutpostNear(self.ownerId, self.x, self.y) ? 1.18 : 1.0;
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
            entrenchMult *
            moraleMult *
            supplyMult *
            terrainBonus *
            flankedBonus *
            outpostBonus *
            classMatchup *
            routedPenalty
          );
        };

        const dmgToB = computeCombatPower(ra, rb) * dt * 0.95;
        const dmgToA = computeCombatPower(rb, ra) * dt * 0.95;

        const defA = REGIMENT_SPECS[ra.unitClass].defenseMult * (1 + ra.entrenchProgress * 0.45);
        const defB = REGIMENT_SPECS[rb.unitClass].defenseMult * (1 + rb.entrenchProgress * 0.45);

        if (!(ra.ownerId === 1 && this.godMode.invincibleRegiments)) {
          ra.troops = Math.max(0, ra.troops - dmgToA / defA);
        }
        if (!(rb.ownerId === 1 && this.godMode.invincibleRegiments)) {
          rb.troops = Math.max(0, rb.troops - dmgToB / defB);
        }

        const flankShockA = (attackersPerTarget.get(ra.id) ?? 1) >= 2 ? 1.45 : 1.0;
        const flankShockB = (attackersPerTarget.get(rb.id) ?? 1) >= 2 ? 1.45 : 1.0;
        if (!(ra.ownerId === 1 && this.godMode.invincibleRegiments)) {
          ra.morale = Math.max(0, ra.morale - (dmgToA / Math.max(90, ra.troops)) * 22 * flankShockA);
        }
        if (!(rb.ownerId === 1 && this.godMode.invincibleRegiments)) {
          rb.morale = Math.max(0, rb.morale - (dmgToB / Math.max(90, rb.troops)) * 22 * flankShockB);
        }

        if (!isDemo && Math.random() < dt * 4.5) {
          this.spawnParticles((ra.x + rb.x) * 0.5, (ra.y + rb.y) * 0.5, '#F59E0B', 3);
        }

        // Check for Morale Rout!
        for (const unit of [ra, rb]) {
          if (unit.morale < 18 && unit.routedTimer <= 0 && unit.troops > 20) {
            unit.routedTimer = 10;
            unit.entrenchProgress = 0;
            if (!isDemo) {
              this.addCallout(unit.x, unit.y - 2.2, 'ROUTED!', '#EF4444');
              if (unit.ownerId === 1) {
                this.setAlert(`${unit.name} broke morale and is routing back toward your Capital!`, 'crimson');
              }
            }
          }
        }
      }
    }

    // 3. Tactical Territory Capture & Fort/Garrison Siege Breaching by Regiments
    let anyCapture = false;
    for (const reg of this.regiments) {
      if (reg.troops <= 25 || reg.routedTimer > 0 || reg.stance === 'ENTRENCH') continue;
      const attacker = this.getRealm(reg.ownerId);
      if (!attacker || !attacker.alive) continue;

      reg.captureAccum += dt;
      if (reg.captureAccum < 0.38) continue;
      reg.captureAccum = 0;

      const spec = REGIMENT_SPECS[reg.unitClass];
      const cx = Math.max(0, Math.min(this.gridW - 1, Math.round(reg.x)));
      const cy = Math.max(0, Math.min(this.gridH - 1, Math.round(reg.y)));
      const radius = 1;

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
          if (o > 0 && this.isPactBlockingAttack(attacker.id, o)) continue;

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
          const garBonus = defendingGarrison ? 1 + GARRISON_DEFENSE_BONUS * (1 - effPierce) : 1.0;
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
          }

          this.owner[cellIdx] = attacker.id;
          attacker.tileCount++;
          anyCapture = true;
          this.handleTileStructureCapture(cellIdx, attacker, isDemo);

          if (defender && defender.tileCount <= 0 && defender.alive) {
            this.handleRealmEliminated(defender, attacker, isDemo);
          }
        }
      }

      this.recomputeRealmCap(attacker);
    }

    if (anyCapture) {
      this.territoryDirty = true;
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

  public reinforceGarrison(garrisonId: number, allocationPct: number): boolean {
    const g = this.structures.find((s) => s.id === garrisonId && s.type === 'GARRISON');
    if (!g) return false;
    const owner = this.getRealm(g.ownerId);
    if (!owner || !owner.alive) return false;

    const room = g.maxStationed - g.stationedTroops;
    if (room < 20) {
      if (owner.isPlayer) this.setAlert('Garrison is already at full capacity.', 'gold');
      return false;
    }

    const transfer = Math.min(room, Math.floor(owner.troops * Math.max(0.1, allocationPct)));
    if (transfer < 25) {
      if (owner.isPlayer) this.setAlert('Not enough troops in reserve to reinforce.', 'crimson');
      return false;
    }

    owner.troops -= transfer;
    g.stationedTroops += transfer;
    if (owner.isPlayer) {
      this.addCallout(g.x, g.y - 2, `+${transfer} GARRISON`, '#60A5FA');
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
    this.selectedGarrisonId =
      this.selectedGarrisonIds.length > 0
        ? this.selectedGarrisonIds[this.selectedGarrisonIds.length - 1]
        : null;
    return true;
  }

  public launchGarrisonSortie(garrisonId: number, targetX?: number, targetY?: number): boolean {
    const g = this.structures.find((s) => s.id === garrisonId && s.type === 'GARRISON');
    if (!g || g.stationedTroops < 50) return false;
    const owner = this.getRealm(g.ownerId);
    if (!owner || !owner.alive) return false;

    let tx: number = targetX ?? -1;
    let ty: number = targetY ?? -1;

    // If no explicit click target, automatically target the closest enemy or neutral border cell around the garrison
    if (tx < 0 || ty < 0) {
      let bestDist = 20;
      for (let dy = -18; dy <= 18; dy += 2) {
        for (let dx = -18; dx <= 18; dx += 2) {
          const nx: number = g.x + dx;
          const ny: number = g.y + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const cellIdx = ny * this.gridW + nx;
          if (this.map.terrain[cellIdx] === TerrainType.Ocean) continue;
          const o = this.owner[cellIdx];
          if (o === owner.id) continue;
          if (o > 0 && this.isPactBlockingAttack(owner.id, o)) continue;
          const d = Math.hypot(dx, dy);
          if (d < bestDist) {
            bestDist = d;
            tx = nx;
            ty = ny;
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

    const targetOwnerId = this.owner[ty * this.gridW + tx];
    if (targetOwnerId === owner.id) return false;
    if (targetOwnerId > 0 && this.isPactBlockingAttack(owner.id, targetOwnerId)) {
      if (owner.isPlayer) this.setAlert('Target realm is protected by an active Pact.', 'crimson');
      return false;
    }

    const frontier = this.findBorderCells(owner.id, targetOwnerId);
    if (frontier.length === 0) return false;

    const commit = Math.floor(g.stationedTroops * 0.72);
    g.stationedTroops -= commit;

    const corridor = this.findCorridorCovering(owner.id, tx, ty);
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

  public areAllied(realmA: number, realmB: number): boolean {
    const p = this.getPactBetween(realmA, realmB);
    return p !== undefined && p.status === 'ACTIVE';
  }

  public isPactBlockingAttack(realmA: number, realmB: number): DiplomaticPact | undefined {
    return this.getPactBetween(realmA, realmB);
  }

  public recomputeFortAura(): void {
    this.fortOwnerMask.fill(0);
    const r2 = FORT_RADIUS * FORT_RADIUS;
    for (const s of this.structures) {
      if (s.type !== 'FORT') continue;
      for (let dy = -FORT_RADIUS; dy <= FORT_RADIUS; dy++) {
        for (let dx = -FORT_RADIUS; dx <= FORT_RADIUS; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const nx = s.x + dx;
          const ny = s.y + dy;
          if (nx < 0 || nx >= this.gridW || ny < 0 || ny >= this.gridH) continue;
          const idx = ny * this.gridW + nx;
          if (this.owner[idx] === s.ownerId) {
            this.fortOwnerMask[idx] = s.ownerId;
          }
        }
      }
    }
  }

  public getCellDefenseMultiplier(
    idx: number,
    defenderId: number
  ): {
    total: number;
    terrainPct: number;
    fortPct: number;
    outpostDefPct: number;
  } {
    const terrain = this.map.terrain[idx] as TerrainType;
    const season = this.getCalendarInfo().config;
    const winterTerrainExtra =
      season.winterDefenseBonus > 0 &&
      (terrain === TerrainType.Highlands || terrain === TerrainType.Forest)
        ? season.winterDefenseBonus
        : 0;
    const terrainBonus = (TERRAIN_INFO[terrain]?.defenseBonus ?? 0) + winterTerrainExtra;

    const defender = defenderId > 0 ? this.getRealm(defenderId) : undefined;
    const fortScale =
      defender
        ? (this.hasTech(defender, 'masonry_bastions') ? 1.22 : 1.0) *
          (this.hasPolicy(defender, 'march_wardens') ? 1.2 : 1.0) *
          (defender.isPlayer && this.completedLegacies.has('SCIENTIFIC') ? 1.15 : 1.0)
        : 1.0;
    const fortBonus =
      defenderId > 0 && this.fortOwnerMask[idx] === defenderId ? FORT_DEFENSE_BONUS * fortScale : 0;
    const x = idx % this.gridW;
    const y = (idx / this.gridW) | 0;
    const outpostBonus =
      defenderId > 0 && this.hasFriendlyOutpostNear(defenderId, x, y) ? OUTPOST_DEFENSE_BONUS : 0;
    let mintBonus = 0;
    if (defenderId > 0) {
      for (const s of this.structures) {
        if (
          s.ownerId === defenderId &&
          (s.type === 'TOWN' || s.type === 'CAPITAL') &&
          s.townUpgrade === 'MINT' &&
          Math.hypot(s.x - x, s.y - y) <= 6
        ) {
          mintBonus = 0.2;
          break;
        }
      }
    }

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

    for (let dy = -sampleRadius; dy <= sampleRadius; dy++) {
      for (let dx = -sampleRadius; dx <= sampleRadius; dx++) {
        const nx = targetX + dx;
        const ny = targetY + dy;
        if (nx <= 0 || nx >= this.gridW - 1 || ny <= 0 || ny >= this.gridH - 1) continue;
        const nIdx = ny * this.gridW + nx;
        if (this.owner[nIdx] !== targetOwnerId) continue;

        let touchesPlayer = false;
        for (let d = 0; d < 4; d++) {
          const adjIdx = (ny + DIRS_4[d][1]) * this.gridW + (nx + DIRS_4[d][0]);
          if (this.owner[adjIdx] === player.id) {
            touchesPlayer = true;
            break;
          }
        }
        if (touchesPlayer) {
          borderContactCount++;
          const def = this.getCellDefenseMultiplier(nIdx, targetOwnerId);
          avgTerrainBonus += def.terrainPct;
          if (def.fortPct > maxFortPct) maxFortPct = def.fortPct;
        }
      }
    }

    if (borderContactCount === 0) {
      for (let i = 0; i < this.totalCells; i++) {
        if (this.owner[i] !== targetOwnerId) continue;
        const x = i % this.gridW;
        const y = (i / this.gridW) | 0;
        if (
          (x > 0 && this.owner[i - 1] === player.id) ||
          (x < this.gridW - 1 && this.owner[i + 1] === player.id) ||
          (y > 0 && this.owner[i - this.gridW] === player.id) ||
          (y < this.gridH - 1 && this.owner[i + this.gridW] === player.id)
        ) {
          borderContactCount++;
          const def = this.getCellDefenseMultiplier(i, targetOwnerId);
          avgTerrainBonus += def.terrainPct;
          if (def.fortPct > maxFortPct) maxFortPct = def.fortPct;
          if (borderContactCount >= 28) break;
        }
      }
    }

    if (borderContactCount === 0) return null;

    const committedTroops = Math.max(10, Math.floor(player.troops * allocationPct));
    const cellDef = this.getCellDefenseMultiplier(idx, targetOwnerId);
    const terrainPct =
      borderContactCount > 0
        ? Math.round((avgTerrainBonus / borderContactCount + cellDef.terrainPct) * 0.5)
        : cellDef.terrainPct;
    const fortPct = Math.max(maxFortPct, cellDef.fortPct);
    const totalDefenseMult =
      (1 + terrainPct / 100) * (1 + fortPct / 100) * (1 + cellDef.outpostDefPct / 100);

    // Check attacker micro bonuses (Corridor + Outpost)
    const corridor = this.findCorridorCovering(player.id, targetX, targetY);
    const attackerCorridorBonusPct = corridor ? Math.round(CORRIDOR_ATTACK_BONUS * 100) : 0;
    const attackerOutpostBonusPct = this.hasFriendlyOutpostNear(player.id, targetX, targetY)
      ? Math.round(OUTPOST_ATTACK_BONUS * 100)
      : 0;
    const attackerPunchMult =
      (1 + attackerCorridorBonusPct / 100) * (1 + attackerOutpostBonusPct / 100);

    const canRaidCaravan = this.caravans.some(
      (c) =>
        c.ownerId !== player.id &&
        !this.areAllied(player.id, c.ownerId) &&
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
        defenderLocalStrength: Math.round(12.5 * totalDefenseMult),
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
        estimatedRatioText: `~${Math.max(4, Math.round((committedTroops * attackerPunchMult) / (12.5 * totalDefenseMult)))} tiles`,
        borderContactCount,
        canRaidCaravan: false,
      };
    }

    const defender = this.getRealm(targetOwnerId);
    if (!defender) return null;

    if (this.phase === 'PLAYING' && !this.milestones.checkedOddsOrPact) {
      this.milestones.checkedOddsOrPact = true;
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
            ? `Truce ${Math.ceil(pact.remainingSec)}s`
            : `Hostile in ${Math.ceil(pact.breakCountdown)}s`,
        borderContactCount,
        canRaidCaravan: false,
        pactWarningText:
          pact.status === 'ACTIVE'
            ? 'Active Pact — select Pact (9) to break with 12s warning'
            : `Betrayal notice active — border opens in ${Math.ceil(pact.breakCountdown)}s`,
      };
    }

    const blockingGarrison = this.findDefendingGarrisonForCell(defender.id, targetX, targetY);
    const garrisonTroopsBlocking = blockingGarrison ? Math.floor(blockingGarrison.stationedTroops) : 0;

    const enemyRegs = this.findEnemyRegimentsNear(defender.id, targetX, targetY, 10);
    const enemyRegimentTroops = Math.floor(enemyRegs.reduce((sum, r) => sum + r.troops, 0));

    const defenderFrontShare = Math.min(0.82, 0.32 + borderContactCount * 0.013);
    const defenderEffective = Math.max(
      45,
      (defender.troops * defenderFrontShare +
        garrisonTroopsBlocking * (1 + GARRISON_DEFENSE_BONUS) +
        enemyRegimentTroops * 1.25) *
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
      const pact = this.isPactBlockingAttack(attackerId, targetOwnerId);
      if (pact) {
        if (attacker.isPlayer) {
          this.setAlert(
            pact.status === 'ACTIVE'
              ? `Active Pact! Press 9 (Pact) and click them to begin the ${PACT_BREAK_WARNING_SEC}s break notice.`
              : `Pact breaking — hostilities unlock in ${Math.ceil(pact.breakCountdown)}s.`,
            'crimson'
          );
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
          defender.relationToPlayer = Math.max(-100, defender.relationToPlayer - 16);
          defender.tradeCharterSec = 0;
          defender.culturalExchangeSec = 0;
        }
      }
      audioEngine.playOrderAttack();
    } else if (targetOwnerId === 1) {
      attacker.relationToPlayer = Math.max(-100, attacker.relationToPlayer - 14);
      attacker.tradeCharterSec = 0;
      attacker.culturalExchangeSec = 0;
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
    if (targetOwnerId > 0 && targetOwnerId !== owner.id) {
      const pact = this.isPactBlockingAttack(owner.id, targetOwnerId);
      if (pact) {
        if (owner.isPlayer) {
          this.setAlert('Target coast is protected by an active Pact!', 'crimson');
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
        existing.status = 'BREAKING';
        existing.breakCountdown = PACT_BREAK_WARNING_SEC;
        existing.brokenByRealmId = playerId;
        this.territoryDirty = true;
        this.addCallout(
          target.centroidX,
          target.centroidY,
          `PACT BREAKING (${PACT_BREAK_WARNING_SEC}s)`,
          '#EF4444'
        );
        this.setAlert(
          `Pact break issued to ${target.name}. Borders unlock in ${PACT_BREAK_WARNING_SEC}s.`,
          'crimson'
        );
        audioEngine.playBetrayalHorn();
        return true;
      } else {
        this.setAlert(
          `Pact with ${target.name} is already breaking (${Math.ceil(existing.breakCountdown)}s left).`,
          'crimson'
        );
        return false;
      }
    }

    const playerPactCount = this.pacts.filter(
      (p) => p.realmA === playerId || p.realmB === playerId
    ).length;
    if (playerPactCount >= 3) {
      this.setAlert('Maximum 3 active pacts allowed at once.', 'gold');
      return false;
    }

    const strengthRatio = player.troops / Math.max(100, target.troops);
    const acceptThreshold = this.isTutorialMode
      ? 0.1
      : target.personality === 'Diplomat'
        ? 0.3
        : target.personality === 'Fortifier'
          ? 0.48
          : 0.65;

    if (
      this.godMode.forceAcceptPacts ||
      strengthRatio >= acceptThreshold ||
      target.isMinor
    ) {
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
      this.setAlert(
        `${target.name} declined — they outnumber your army. Build troops or forts first.`,
        'crimson'
      );
      audioEngine.playUiClick();
      return false;
    }
  }

  public breakPactById(pactId: number): void {
    const pact = this.pacts.find((p) => p.id === pactId);
    if (!pact || pact.status !== 'ACTIVE') return;
    pact.status = 'BREAKING';
    pact.breakCountdown = PACT_BREAK_WARNING_SEC;
    pact.brokenByRealmId = 1;
    this.territoryDirty = true;
    const otherId = pact.realmA === 1 ? pact.realmB : pact.realmA;
    const other = this.getRealm(otherId);
    if (other) {
      this.addCallout(
        other.centroidX,
        other.centroidY,
        `PACT BREAKING (${PACT_BREAK_WARNING_SEC}s)`,
        '#EF4444'
      );
      this.setAlert(
        `Betrayal notice sent to ${other.name} — ${PACT_BREAK_WARNING_SEC}s until border opens.`,
        'crimson'
      );
    }
    audioEngine.playBetrayalHorn();
  }

  private createPact(realmA: number, realmB: number): void {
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
    });
    if (realmA === 1 || realmB === 1) {
      const other = this.getRealm(realmA === 1 ? realmB : realmA);
      if (other) {
        other.relationToPlayer = Math.min(100, other.relationToPlayer + 22);
      }
    }
  }

  // --- ROYAL ECONOMY, TAX POLICY, TOWN UPGRADES & FISCAL DECREES ---

  public computeRealmEconomyBreakdown(realm: Realm): {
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
    const season = this.getCalendarInfo().config;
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
    for (const node of this.map.resourceNodes) {
      if (this.owner[node.y * this.gridW + node.x] === realm.id) {
        nodeGoldPerSec += node.goldPerSec * econLegacyMult;
        controlledNodesCount++;
      }
    }

    let townGoldPerSec = 0;
    let marketCount = 0;
    let granaryCount = 0;
    let mintCount = 0;
    const merchantTownBoost = this.hasPolicy(realm, 'merchant_charters') ? 1.15 : 1.0;
    for (const s of this.structures) {
      if (s.ownerId !== realm.id) continue;
      if (s.type !== 'TOWN' && s.type !== 'CAPITAL') continue;
      if (s.townUpgrade === 'MARKET') {
        marketCount++;
        townGoldPerSec += TOWN_UPGRADES.MARKET.goldPerSec * merchantTownBoost * econLegacyMult;
      } else if (s.townUpgrade === 'GRANARY') {
        granaryCount++;
        townGoldPerSec += TOWN_UPGRADES.GRANARY.goldPerSec;
      } else if (s.townUpgrade === 'MINT') {
        mintCount++;
        townGoldPerSec += TOWN_UPGRADES.MINT.goldPerSec * merchantTownBoost * econLegacyMult;
      }
    }

    const freeGold = realm.isPlayer && this.godMode.infiniteGold;
    const upkeepMult =
      (this.hasTech(realm, 'standing_armies') ? 0.75 : 1.0) *
      (this.hasPolicy(realm, 'professional_drill') ? 1.15 : 1.0);
    let upkeepPerSec = 0;
    if (!freeGold) {
      for (const reg of this.regiments) {
        if (reg.ownerId === realm.id) {
          upkeepPerSec += REGIMENT_UPKEEP_PER_SEC[reg.unitClass] * upkeepMult;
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
    player.warBondDebtSec = WAR_BOND_DURATION_SEC;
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
    const era = this.getGrowthEraInfo(isDemo);

    for (const r of this.realms) {
      if (!r.alive) continue;
      if (r.tileCount <= 0) {
        r.alive = false;
        continue;
      }
      const { ratePerSec } = this.computeGrowthRate(r, isDemo);
      r.troops = Math.min(r.maxTroops, r.troops + ratePerSec * dt);
      const econ = this.computeRealmEconomyBreakdown(r);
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
        if (this.godMode.infiniteTroops) r.troops = r.maxTroops;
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
    this.updateCaravans(dt, isDemo);
    this.updateSeaConvoys(dt, isDemo);
    this.updateFleets(dt, isDemo);
    this.updatePacts(dt, isDemo);
    if (isDemo || !this.godMode.freezeAi) {
      this.updateAi(dt, isDemo);
    }

    this.centroidTimer += dt;
    if (this.centroidTimer >= 0.65) {
      this.centroidTimer = 0;
      this.recomputeCentroids();
      if (!isDemo) {
        this.checkVictoryOrDefeat();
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

      if (off.targetOwnerId > 0 && this.isPactBlockingAttack(off.attackerId, off.targetOwnerId)) {
        attacker.troops = Math.min(attacker.maxTroops, attacker.troops + off.troopsRemaining);
        this.offensives.splice(oi, 1);
        continue;
      }

      const frontier = this.findBorderCells(off.attackerId, off.targetOwnerId);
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

      // Score frontier cells: Corridor channels aggressively along the plotted corridor spine!
      const scored = frontier.map((idx) => {
        const x = idx % this.gridW;
        const y = (idx / this.gridW) | 0;
        const def = this.getCellDefenseMultiplier(idx, off.targetOwnerId).total;
        const jitter = Math.random() * 3.8;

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
          // Strong lane-channeling along corridor axis!
          score = seg.dist * 2.6 + distToTip * 0.55 + def * 2.2 + jitter;
        } else {
          const dist = Math.hypot(x - off.focusX, y - off.focusY);
          score = off.isFocused
            ? dist * 1.45 + def * 3.5 + jitter
            : dist * 0.22 + def * 2.5 + jitter;
        }
        return { idx, score };
      });
      scored.sort((a, b) => a.score - b.score);

      const defender = off.targetOwnerId > 0 ? this.getRealm(off.targetOwnerId) : undefined;
      const era = this.getGrowthEraInfo(isDemo);
      const eraCap = era.id === 'OPENING' ? 3 : era.id === 'ENDGAME' ? 9 : 5;
      const corridorSpeedBoost = activeCorridor ? 1.28 : 1.0;
      const maxCapturesPerTick = Math.min(
        scored.length,
        Math.max(1, Math.min(eraCap, Math.ceil((off.troopsRemaining / 95) * corridorSpeedBoost)))
      );

      let capturedCount = 0;
      for (let i = 0; i < maxCapturesPerTick; i++) {
        const cellIdx = scored[i].idx;
        const cx = cellIdx % this.gridW;
        const cy = (cellIdx / this.gridW) | 0;
        const defInfo = this.getCellDefenseMultiplier(cellIdx, off.targetOwnerId);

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
        const nearFriendlyOutpost = this.hasFriendlyOutpostNear(attacker.id, cx, cy);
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
        if (!(attacker.isPlayer && this.godMode.infiniteTroops)) {
          const netSpent = nearFriendlyOutpost ? effectiveCost * 0.92 : effectiveCost;
          off.troopsRemaining -= netSpent;
        }

        if (defender && defender.alive) {
          const defenderLoss =
            effectiveCost * (0.8 / (defInfo.total * garrisonEntrenchMult * regDefenseMult));
          if (defendingReg) {
            defendingReg.troops = Math.max(0, defendingReg.troops - defenderLoss * 0.85);
            defendingReg.morale = Math.max(10, defendingReg.morale - 1.2);
          } else if (defendingGarrison) {
            const absorbed = Math.min(defendingGarrison.stationedTroops, defenderLoss);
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
            defender.troops = Math.max(0, defender.troops - defenderLoss);
          }
          defender.tileCount = Math.max(0, defender.tileCount - 1);
        }

        this.owner[cellIdx] = attacker.id;
        attacker.tileCount++;
        capturedCount++;
        anyCapture = true;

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
    }
  }

  private handleTileStructureCapture(cellIdx: number, attacker: Realm, isDemo: boolean): void {
    let fortRemoved = false;
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      if (s.idx === cellIdx && s.ownerId !== attacker.id) {
        const x = s.x;
        const y = s.y;
        const prevOwner = this.getRealm(s.ownerId);

        if (s.type === 'FORT') {
          fortRemoved = true;
          this.structures.splice(i, 1);
          if (!isDemo) {
            this.spawnParticles(x, y, '#F97316', 16);
            this.addCallout(x, y - 2, 'FORT BREACHED', '#F97316');
            this.triggerShake(4.2, 0.22);
            this.hitstopTimer = 0.036;
          }
        } else if (s.type === 'GARRISON' || s.type === 'OUTPOST') {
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
          const loot = Math.min(180, Math.max(55, Math.round((prevOwner?.gold ?? 80) * 0.45)));
          attacker.gold += loot;
          if (prevOwner) prevOwner.gold = Math.max(0, prevOwner.gold - loot);
          s.ownerId = attacker.id;
          s.type = 'TOWN';
          if (this.selectedTownId === s.id && !attacker.isPlayer) this.selectedTownId = null;
          if (!isDemo) {
            this.spawnParticles(x, y, '#E5A93C', 22);
            this.addCallout(x, y - 2, `CAPITAL LOOT +${loot}g`, '#E5A93C');
            this.triggerShake(5.5, 0.28);
            this.hitstopTimer = 0.045;
            if (attacker.isPlayer) audioEngine.playCaravanGold(true);
          }
        } else {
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
    if (fortRemoved) {
      this.recomputeFortAura();
    }
  }

  private handleRealmEliminated(defeated: Realm, conqueror: Realm, isDemo: boolean): void {
    defeated.alive = false;
    this.pacts = this.pacts.filter((p) => p.realmA !== defeated.id && p.realmB !== defeated.id);
    this.corridors = this.corridors.filter((c) => c.ownerId !== defeated.id);
    this.regiments = this.regiments.filter((r) => r.ownerId !== defeated.id);
    if (!isDemo) {
      if (conqueror.isPlayer) {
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
          continue;
        }
      }
      if (s.type === 'TOWN' || s.type === 'CAPITAL') {
        s.caravanTimer -= dt;
        if (s.caravanTimer <= 0) {
          s.caravanTimer =
            s.townUpgrade === 'MARKET'
              ? 7.8 + Math.random() * 3.8
              : 11.5 + Math.random() * 5.5;
          this.trySpawnCaravan(s);
        }
      }
      if (s.type === 'PORT') {
        s.seaTradeTimer -= dt;
        if (s.seaTradeTimer <= 0) {
          s.seaTradeTimer = 13.5 + Math.random() * 5.5;
          this.trySpawnSeaConvoy(s);
        }
      }
    }
  }

  private trySpawnCaravan(origin: Structure): void {
    const realmCaravans = this.caravans.filter((c) => c.ownerId === origin.ownerId).length;
    if (realmCaravans >= 6) return;

    const originRealm = this.getRealm(origin.ownerId);
    const candidates = this.structures.filter((s) => {
      if (s.id === origin.id) return false;
      if (s.type !== 'TOWN' && s.type !== 'CAPITAL') return false;
      const sameOwner = s.ownerId === origin.ownerId;
      const allied = !sameOwner && this.canTradeWith(origin.ownerId, s.ownerId);
      if (!sameOwner && !allied) return false;
      const dist = Math.hypot(s.x - origin.x, s.y - origin.y);
      return dist >= 5 && dist <= 65;
    });

    if (candidates.length === 0) return;

    candidates.sort((a, b) => {
      const aAllied = a.ownerId !== origin.ownerId ? -16 : 0;
      const bAllied = b.ownerId !== origin.ownerId ? -16 : 0;
      const da = Math.hypot(a.x - origin.x, a.y - origin.y) + aAllied;
      const db = Math.hypot(b.x - origin.x, b.y - origin.y) + bAllied;
      return da - db;
    });

    const dest = candidates[0];
    const path = this.findLandPath(origin.idx, dest.idx, origin.ownerId, dest.ownerId);
    if (!path || path.length < 4) return;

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
    const active = this.seaConvoys.filter((c) => c.ownerId === origin.ownerId).length;
    if (active >= 4) return;

    const originRealm = this.getRealm(origin.ownerId);
    const candidates = this.structures.filter((s) => {
      if (s.id === origin.id || s.type !== 'PORT') return false;
      const sameOwner = s.ownerId === origin.ownerId;
      const allied = !sameOwner && this.canTradeWith(origin.ownerId, s.ownerId);
      if (!sameOwner && !allied) return false;
      const dist = Math.hypot(s.x - origin.x, s.y - origin.y);
      return dist >= 8 && dist <= 135;
    });
    if (candidates.length === 0) return;

    candidates.sort((a, b) => {
      const aAllied = a.ownerId !== origin.ownerId ? -22 : 0;
      const bAllied = b.ownerId !== origin.ownerId ? -22 : 0;
      return (
        Math.hypot(a.x - origin.x, a.y - origin.y) +
        aAllied -
        (Math.hypot(b.x - origin.x, b.y - origin.y) + bAllied)
      );
    });

    const dest = candidates[0];
    const dist = Math.hypot(dest.x - origin.x, dest.y - origin.y);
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

    while (head < tail && explored < 4200) {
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
        !this.areAllied(cellOwner, c.ownerId)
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
          !this.areAllied(f.ownerId, c.ownerId) &&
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
      this.isPactBlockingAttack(owner.id, defenderId)
    ) {
      owner.troops = Math.min(owner.maxTroops, owner.troops + f.troops);
      return;
    }

    const defender =
      defenderId > 0 && defenderId !== owner.id ? this.getRealm(defenderId) : undefined;
    const defInfo = this.getCellDefenseMultiplier(targetIdx, defenderId);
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
        if (prev > 0 && this.isPactBlockingAttack(owner.id, prev)) continue;

        const tileCost = (prev === 0 ? 11 : 22) * defInfo.total;
        if (remaining < tileCost) continue;
        remaining -= tileCost;

        if (prev > 0) {
          const prevRealm = this.getRealm(prev);
          if (prevRealm) {
            prevRealm.tileCount = Math.max(0, prevRealm.tileCount - 1);
            prevRealm.troops = Math.max(0, prevRealm.troops - tileCost * 0.65);
          }
        }
        this.owner[idx] = owner.id;
        owner.tileCount++;
        landedTiles++;
        this.handleTileStructureCapture(idx, owner, isDemo);
      }
    }

    if (landedTiles > 0) {
      this.territoryDirty = true;
      this.recomputeRealmCap(owner);
      if (defender) {
        this.recomputeRealmCap(defender);
        if (defender.tileCount <= 0 && defender.alive) {
          this.handleRealmEliminated(defender, owner, isDemo);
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
    }
  }

  private updatePacts(dt: number, isDemo: boolean): void {
    for (let i = this.pacts.length - 1; i >= 0; i--) {
      const p = this.pacts[i];
      if (p.status === 'ACTIVE') {
        p.remainingSec -= dt;
        if (p.remainingSec <= 0) {
          const involvesPlayer = p.realmA === 1 || p.realmB === 1;
          if (!isDemo && involvesPlayer) {
            const other = this.getRealm(p.realmA === 1 ? p.realmB : p.realmA);
            this.setAlert(`Pact with ${other?.name ?? 'ally'} expired peacefully.`, 'gold');
          }
          this.pacts.splice(i, 1);
          this.territoryDirty = true;
        }
      } else {
        p.breakCountdown -= dt;
        if (p.breakCountdown <= 0) {
          const involvesPlayer = p.realmA === 1 || p.realmB === 1;
          if (!isDemo && involvesPlayer) {
            const other = this.getRealm(p.realmA === 1 ? p.realmB : p.realmA);
            this.setAlert(
              `Pact with ${other?.name ?? 'rival'} has ended — borders are now open!`,
              'crimson'
            );
            audioEngine.playOrderAttack();
          }
          this.pacts.splice(i, 1);
          this.territoryDirty = true;
        }
      }
    }
  }

  private updateAi(dt: number, isDemo: boolean): void {
    const activeAttacksOnPlayer = this.offensives.filter((o) => o.targetOwnerId === 1).length;
    const inGracePeriod =
      !isDemo && (this.isTutorialMode || this.elapsedSec < this.diffConfig.earlyGraceSec);
    const era = this.getGrowthEraInfo(isDemo);

    for (const r of this.realms) {
      if (r.isPlayer || !r.alive) continue;
      r.aiThinkTimer -= dt;
      if (r.aiThinkTimer > 0) continue;

      const paceFactor = era.id === 'OPENING' ? 1.85 : era.id === 'ENDGAME' ? 1.05 : 1.55;
      const baseInterval = (this.isTutorialMode ? 4.8 : this.diffConfig.aiThinkInterval) * paceFactor;
      r.aiThinkTimer = baseInterval * (0.8 + Math.random() * 0.5) * (r.isMinor ? 1.35 : 1);

      const ratio = r.troops / Math.max(1, r.maxTroops);

      // 1. Structure & Micro Placement
      const towns = this.structures.filter(
        (s) => s.ownerId === r.id && (s.type === 'TOWN' || s.type === 'CAPITAL')
      );
      const forts = this.structures.filter((s) => s.ownerId === r.id && s.type === 'FORT');
      const ports = this.structures.filter((s) => s.ownerId === r.id && s.type === 'PORT');
      const garrisons = this.structures.filter((s) => s.ownerId === r.id && s.type === 'GARRISON');
      const outposts = this.structures.filter((s) => s.ownerId === r.id && s.type === 'OUTPOST');
      const myRegs = this.regiments.filter((reg) => reg.ownerId === r.id);

      // AI Mustering of Field Regiments (Vanguard, Cavalry, Siege)
      const desiredRegs = this.isTutorialMode ? 1 : r.isMinor ? 1 : Math.min(5, 1 + Math.floor(r.tileCount / 180));
      if (myRegs.length < desiredRegs && r.troops > 460 && r.gold >= 95 && r.tileCount > 50) {
        const capX = r.capitalIdx % this.gridW;
        const capY = (r.capitalIdx / this.gridW) | 0;
        const chosenClass: RegimentClass =
          myRegs.length === 0
            ? 'VANGUARD'
            : myRegs.length === 1
              ? 'CAVALRY'
              : 'SIEGE';
        if (this.owner[r.capitalIdx] === r.id) {
          this.musterRegiment(r.id, chosenClass, capX, capY, 0.24);
        }
      }

      if (r.gold >= STRUCTURE_COSTS.TOWN && towns.length < (r.isMinor ? 2 : 5) && r.tileCount > 60) {
        const spot = this.findAiBuildSpot(r.id, 'TOWN');
        if (spot) this.buildStructure(r.id, 'TOWN', spot.x, spot.y);
      } else if (
        !this.isTutorialMode &&
        r.gold >= STRUCTURE_COSTS.GARRISON &&
        r.troops > 450 &&
        garrisons.length < (r.personality === 'Fortifier' ? 4 : 2) &&
        r.tileCount > 75
      ) {
        const spot = this.findAiBuildSpot(r.id, 'GARRISON');
        if (spot) this.buildStructure(r.id, 'GARRISON', spot.x, spot.y, 0.24);
      } else if (
        !this.isTutorialMode &&
        r.gold >= STRUCTURE_COSTS.FORT &&
        forts.length < (r.personality === 'Fortifier' ? 4 : 2) &&
        r.tileCount > 95
      ) {
        const spot = this.findAiBuildSpot(r.id, 'FORT');
        if (spot) this.buildStructure(r.id, 'FORT', spot.x, spot.y);
      } else if (
        !this.isTutorialMode &&
        r.gold >= STRUCTURE_COSTS.PORT &&
        ports.length < (r.personality === 'Corsair' ? 3 : 2) &&
        r.tileCount > 85
      ) {
        const spot = this.findAiBuildSpot(r.id, 'PORT');
        if (spot) this.buildStructure(r.id, 'PORT', spot.x, spot.y);
      }

      // 2. Naval fleet launches
      if (
        !this.isTutorialMode &&
        ports.length > 0 &&
        ratio > 0.6 &&
        r.gold >= STRUCTURE_COSTS.FLEET + 35
      ) {
        const port = ports[(Math.random() * ports.length) | 0];
        if (port.fleetCooldown <= 0 && Math.random() < (r.personality === 'Corsair' ? 0.34 : 0.14)) {
          const coastalTarget = this.findAiNavalTarget(r.id, port.x, port.y, inGracePeriod);
          if (coastalTarget) {
            port.rallyX = coastalTarget.x;
            port.rallyY = coastalTarget.y;
            this.launchFleetFromPort(port.id, 0.28);
          }
        }
      }

      // 3. Neutral land expansion (measured pace for 30-min games)
      const neutralBorder = this.findBorderCells(r.id, 0);
      if (neutralBorder.length > 0 && ratio > 0.5) {
        const pick = neutralBorder[(Math.random() * neutralBorder.length) | 0];
        const px = pick % this.gridW;
        const py = (pick / this.gridW) | 0;
        // Direct idle regiments to march onto the frontier too
        for (const reg of myRegs) {
          if (reg.targetX === null && reg.routedTimer <= 0 && Math.random() < 0.55) {
            this.orderRegimentMove(reg.id, px, py);
          }
        }
        this.launchAttack(r.id, px, py, 0.18, false);
        continue;
      }

      if (this.isTutorialMode) continue;

      // 4. Evaluate bordering rivals
      const neighbors = this.findNeighborRealms(r.id);
      if (neighbors.length === 0) continue;

      for (const nId of neighbors) {
        const pact = this.getPactBetween(r.id, nId);
        if (pact && pact.status === 'ACTIVE' && pact.remainingSec < 80) {
          const other = this.getRealm(nId);
          if (
            other &&
            r.troops > other.troops * 2.5 &&
            r.personality !== 'Diplomat' &&
            Math.random() < 0.04 * this.diffConfig.aiAggression
          ) {
            pact.status = 'BREAKING';
            pact.breakCountdown = PACT_BREAK_WARNING_SEC;
            pact.brokenByRealmId = r.id;
            this.territoryDirty = true;
            if (!isDemo && other.isPlayer) {
              this.addCallout(r.centroidX, r.centroidY, 'BETRAYAL WARNING (12s)', '#EF4444');
              this.setAlert(
                `WARNING: ${r.name} is breaking your Pact! 12s before they can attack.`,
                'crimson'
              );
              audioEngine.playBetrayalHorn();
            }
          }
        }
      }

      if (ratio < 0.56) continue;

      let bestTarget: { id: number; score: number } | null = null;
      for (const nId of neighbors) {
        if (this.isPactBlockingAttack(r.id, nId)) continue;
        if (nId === 1) {
          if (inGracePeriod) continue;
          if (activeAttacksOnPlayer >= this.diffConfig.aiDogpileLimit) continue;
        }
        const other = this.getRealm(nId);
        if (!other || !other.alive) continue;
        const advantage = r.troops / Math.max(90, other.troops);
        const minAdv =
          (r.personality === 'Expansionist' ? 1.08 : 1.28) / this.diffConfig.aiAggression;
        if (advantage >= minAdv && (!bestTarget || advantage > bestTarget.score)) {
          bestTarget = { id: nId, score: advantage };
        }
      }

      if (bestTarget) {
        const border = this.findBorderCells(r.id, bestTarget.id);
        if (border.length > 0) {
          const pick = border[(Math.random() * border.length) | 0];
          const px = pick % this.gridW;
          const py = (pick / this.gridW) | 0;

          // March AI Regiments into the offensive sector!
          for (const reg of myRegs) {
            if (reg.routedTimer <= 0 && (reg.targetX === null || Math.random() < 0.35)) {
              reg.stance = reg.unitClass === 'CAVALRY' ? 'RAID' : 'ASSAULT';
              this.orderRegimentMove(reg.id, px, py);
            }
          }

          if (outposts.length === 0 && r.gold >= STRUCTURE_COSTS.OUTPOST + 45 && Math.random() < 0.22) {
            const spot = this.findAiBuildSpot(r.id, 'OUTPOST');
            if (spot) this.buildStructure(r.id, 'OUTPOST', spot.x, spot.y);
          }

          const alloc = bestTarget.score > 1.8 ? 0.3 : 0.22;
          this.launchAttack(r.id, px, py, alloc, true);
        }
      }
    }
  }

  private findNeighborRealms(realmId: number): number[] {
    const found = new Set<number>();
    for (let y = 1; y < this.gridH - 1; y += 2) {
      const row = y * this.gridW;
      for (let x = 1; x < this.gridW - 1; x += 2) {
        const idx = row + x;
        if (this.owner[idx] !== realmId) continue;
        const n1 = this.owner[idx - 1];
        const n2 = this.owner[idx + 1];
        const n3 = this.owner[idx - this.gridW];
        const n4 = this.owner[idx + this.gridW];
        if (n1 > 0 && n1 !== realmId) found.add(n1);
        if (n2 > 0 && n2 !== realmId) found.add(n2);
        if (n3 > 0 && n3 !== realmId) found.add(n3);
        if (n4 > 0 && n4 !== realmId) found.add(n4);
      }
    }
    return Array.from(found);
  }

  private findAiBuildSpot(
    realmId: number,
    type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST'
  ): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 95; attempt++) {
      const x = 4 + ((Math.random() * (this.gridW - 8)) | 0);
      const y = 4 + ((Math.random() * (this.gridH - 8)) | 0);
      const idx = y * this.gridW + x;
      if (this.owner[idx] !== realmId) continue;
      if (type === 'FORT' || type === 'GARRISON' || type === 'OUTPOST') {
        let nearEnemy = false;
        for (let dy = -5; dy <= 5; dy += 2) {
          for (let dx = -5; dx <= 5; dx += 2) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < this.gridW && ny >= 0 && ny < this.gridH) {
              const o = this.owner[ny * this.gridW + nx];
              if (o > 0 && o !== realmId) nearEnemy = true;
            }
          }
        }
        if (!nearEnemy && attempt < 70) continue;
      }
      if (this.canPlaceStructure(realmId, type, x, y).ok) {
        return { x, y };
      }
    }
    return null;
  }

  private findAiNavalTarget(
    realmId: number,
    portX: number,
    portY: number,
    avoidPlayer: boolean
  ): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 110; attempt++) {
      const x = 4 + ((Math.random() * (this.gridW - 8)) | 0);
      const y = 4 + ((Math.random() * (this.gridH - 8)) | 0);
      const idx = y * this.gridW + x;
      if (this.map.isCoast[idx] !== 1) continue;
      const o = this.owner[idx];
      if (o === realmId) continue;
      if (avoidPlayer && o === 1) continue;
      if (o > 0 && this.isPactBlockingAttack(realmId, o)) continue;
      const d = Math.hypot(x - portX, y - portY);
      if (d >= 12 && d <= 85) {
        return { x, y };
      }
    }
    return null;
  }

  private recomputeCentroids(): void {
    const sumX = new Float64Array(32);
    const sumY = new Float64Array(32);
    const count = new Int32Array(32);

    for (let y = 0; y < this.gridH; y++) {
      const row = y * this.gridW;
      for (let x = 0; x < this.gridW; x++) {
        const o = this.owner[row + x];
        if (o > 0 && o < 32) {
          sumX[o] += x;
          sumY[o] += y;
          count[o]++;
        }
      }
    }

    for (const r of this.realms) {
      if (r.id < 32 && count[r.id] > 0) {
        r.tileCount = count[r.id];
        r.centroidX = sumX[r.id] / count[r.id];
        r.centroidY = sumY[r.id] / count[r.id];
      } else {
        r.tileCount = 0;
        r.alive = false;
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
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = 2.8 + Math.random() * 7.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: 1.6 + Math.random() * 2.2,
        age: 0,
        maxAge: 0.45 + Math.random() * 0.35,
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
    if (player) {
      const growth = this.computeGrowthRate(player, false);
      const econ = this.computeRealmEconomyBreakdown(player);
      const townCount = this.structures.filter(
        (s) => s.ownerId === player.id && (s.type === 'TOWN' || s.type === 'CAPITAL')
      ).length;
      const fortCount = this.structures.filter(
        (s) => s.ownerId === player.id && s.type === 'FORT'
      ).length;
      const portCount = this.structures.filter(
        (s) => s.ownerId === player.id && s.type === 'PORT'
      ).length;
      const playerGarrisons = this.structures.filter(
        (s) => s.ownerId === player.id && s.type === 'GARRISON'
      );
      const playerRegs = this.regiments.filter((r) => r.ownerId === player.id);
      const outpostCount = this.structures.filter(
        (s) => s.ownerId === player.id && s.type === 'OUTPOST'
      ).length;
      const corridorCount = this.corridors.filter((c) => c.ownerId === player.id).length;
      const stationedTotal = Math.floor(
        playerGarrisons.reduce((sum, g) => sum + g.stationedTroops, 0)
      );
      const fieldedTroops = Math.floor(playerRegs.reduce((sum, r) => sum + r.troops, 0));
      const cutOffRegiments = playerRegs.filter((r) => r.supply === 'CUT_OFF').length;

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
    const legacyPaths = player ? this.computeLegacyPaths(player) : [];
    const completedLegacyCount = legacyPaths.filter((l) => l.completed).length;
    const diplomacy = player ? this.buildDiplomaticLedger(player, totalLand) : [];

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
        };
      });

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
        return {
          id: r.id,
          name: r.name,
          color: r.color.border,
          landPct: (r.tileCount / totalLand) * 100,
          troops: Math.floor(r.troops),
          isPlayer: r.isPlayer,
          hasPactWithPlayer: pact !== undefined && pact.status === 'ACTIVE',
          pactBreaking: pact !== undefined && pact.status === 'BREAKING',
        };
      }),
      pacts: playerPacts,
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
        this.recomputeFortAura();
        for (const rid of touchedRealms) {
          const rm = this.getRealm(rid);
          if (rm) {
            this.recomputeRealmCap(rm);
            if (rm.tileCount <= 0 && rm.alive && !rm.isPlayer) {
              this.handleRealmEliminated(rm, targetRealm ?? this.getPlayer() ?? rm, false);
            }
          }
        }
        this.recomputeCentroids();
        if (!isDragStroke) {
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

      // Destroy enemy regiments inside blast
      let killedRegs = 0;
      for (let i = this.regiments.length - 1; i >= 0; i--) {
        const reg = this.regiments[i];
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

      // Destroy structures inside blast
      for (let i = this.structures.length - 1; i >= 0; i--) {
        const s = this.structures[i];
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
              if (pr) pr.tileCount = Math.max(0, pr.tileCount - 1);
            }
            this.owner[cIdx] = realm.id;
            realm.tileCount++;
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
      this.recomputeFortAura();
      this.recomputeRealmCap(realm);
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
    target.alive = false;
    this.structures = this.structures.filter((s) => s.ownerId !== target.id);
    this.regiments = this.regiments.filter((r) => r.ownerId !== target.id);
    this.offensives = this.offensives.filter(
      (o) => o.attackerId !== target.id && o.targetOwnerId !== target.id
    );
    this.pacts = this.pacts.filter((p) => p.realmA !== target.id && p.realmB !== target.id);
    this.territoryDirty = true;
    this.recomputeFortAura();
    this.recomputeCentroids();
    this.addCallout(target.centroidX, target.centroidY, `${target.name} ERASED`, '#EF4444');
    this.setAlert(`Dissolved ${target.name} back into unclaimed wilderness.`, 'crimson');
  }

  public godForcePact(targetRealmId: number): void {
    const player = this.getPlayer();
    const target = this.getRealm(targetRealmId);
    if (!player || !target || !target.alive || target.isPlayer) return;
    const existing = this.getPactBetween(player.id, target.id);
    if (existing) {
      existing.status = 'ACTIVE';
      existing.remainingSec = PACT_DURATION_SEC;
      existing.breakCountdown = 0;
      existing.brokenByRealmId = null;
    } else {
      this.createPact(player.id, target.id);
    }
    this.territoryDirty = true;
    this.setAlert(`Imperial Treaty imposed upon ${target.name}.`, 'emerald');
    audioEngine.playPactSigned();
  }

  public godBreakAllPacts(): void {
    this.pacts = [];
    this.territoryDirty = true;
    this.setAlert('All diplomatic pacts across the atlas have been dissolved.', 'crimson');
    audioEngine.playBetrayalHorn();
  }

  public godWorldPeace(): void {
    const player = this.getPlayer();
    if (!player) return;
    this.offensives = [];
    for (const r of this.realms) {
      if (r.alive && !r.isPlayer) {
        const existing = this.getPactBetween(player.id, r.id);
        if (!existing) this.createPact(player.id, r.id);
        else {
          existing.status = 'ACTIVE';
          existing.remainingSec = PACT_DURATION_SEC;
          existing.breakCountdown = 0;
        }
      }
    }
    this.territoryDirty = true;
    this.setAlert('Pax Imperialis declared — all realms bound in truce with your Crown.', 'emerald');
    audioEngine.playPactSigned();
  }

  public godTriggerTotalWar(): void {
    this.pacts = [];
    this.territoryDirty = true;
    const alive = this.realms.filter((r) => r.alive);
    for (const r of alive) {
      if (r.isPlayer) continue;
      const others = alive.filter((o) => o.id !== r.id);
      if (others.length === 0) continue;
      const foe = others[Math.floor(Math.random() * others.length)];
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

      // Decay diplomatic timers & drift relations gently toward personality equilibrium
      if (!r.isPlayer) {
        if (r.tradeCharterSec > 0) r.tradeCharterSec = Math.max(0, r.tradeCharterSec - dt);
        if (r.claimFromPlayerSec > 0) r.claimFromPlayerSec = Math.max(0, r.claimFromPlayerSec - dt);
        if (r.culturalExchangeSec > 0) r.culturalExchangeSec = Math.max(0, r.culturalExchangeSec - dt);

        let targetRel = r.personality === 'Diplomat' ? 22 : r.personality === 'Expansionist' ? -14 : 4;
        if (player && this.getPactBetween(player.id, r.id)) targetRel += 38;
        if (r.tradeCharterSec > 0) targetRel += 18;
        if (r.culturalExchangeSec > 0) targetRel += 16;
        if (r.claimFromPlayerSec > 0) targetRel -= 35;

        const diff = targetRel - r.relationToPlayer;
        r.relationToPlayer = Math.max(-100, Math.min(100, r.relationToPlayer + diff * 0.012 * dt));
      }
    }

    // Track Legacy Path completions & unlock permanent Golden Age bonuses for the player
    if (!isDemo && player && player.alive) {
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

      // Periodic Historical Narrative Dispatches (Civilization VII-style choices)
      if (!this.activeEvent && !this.isTutorialMode) {
        this.nextEventTimer -= dt;
        if (this.nextEventTimer <= 0) {
          this.triggerNextNarrativeEvent(cal.config.label, cal.year);
          this.nextEventTimer = 78 + Math.random() * 28;
        }
      }
    }
  }

  private triggerNextNarrativeEvent(seasonLabel: string, year: number): void {
    const unused = NARRATIVE_EVENTS.filter((e) => !this.usedEventIds.has(e.id));
    const pool = unused.length > 0 ? unused : NARRATIVE_EVENTS;
    if (unused.length === 0) this.usedEventIds.clear();
    const chosen = pool[Math.floor(Math.random() * pool.length)];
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

  public computeLegacyPaths(player: Realm): LegacyPathStatus[] {
    const totalLand = Math.max(1, this.map.totalLandTiles);
    const landPct = (player.tileCount / totalLand) * 100;
    const regCount = this.regiments.filter((r) => r.ownerId === player.id).length;
    const econ = this.computeRealmEconomyBreakdown(player);
    const specializedTowns = econ.marketCount + econ.granaryCount + econ.mintCount;
    const hasDiplomaticPartner =
      this.pacts.some((p) => (p.realmA === player.id || p.realmB === player.id) && p.status === 'ACTIVE') ||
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

  private getRelationLabel(rel: number, hasPact: boolean): DiplomaticLedgerEntry['relationLabel'] {
    if (hasPact || rel >= 55) return 'Allied';
    if (rel >= 20) return 'Cordial';
    if (rel >= -15) return 'Neutral';
    if (rel >= -45) return 'Wary';
    return 'Hostile';
  }

  public buildDiplomaticLedger(player: Realm, totalLand: number): DiplomaticLedgerEntry[] {
    const entries: DiplomaticLedgerEntry[] = [];
    for (const r of this.realms) {
      if (!r.alive || r.isPlayer) continue;
      const pact = this.getPactBetween(player.id, r.id);
      const bordersPlayer = this.findBorderCells(player.id, r.id).length > 0;
      const rel = Math.round(r.relationToPlayer);
      entries.push({
        realmId: r.id,
        name: r.name,
        color: r.color.border,
        personality: r.personality,
        landPct: (r.tileCount / Math.max(1, totalLand)) * 100,
        troops: Math.floor(r.troops),
        stability: Math.round(r.stability),
        relation: rel,
        relationLabel: this.getRelationLabel(rel, pact?.status === 'ACTIVE'),
        hasPact: Boolean(pact && pact.status === 'ACTIVE'),
        pactBreaking: Boolean(pact && pact.status === 'BREAKING'),
        hasTradeCharter: r.tradeCharterSec > 0,
        hasClaim: r.claimFromPlayerSec > 0,
        bordersPlayer,
      });
    }
    entries.sort((a, b) => {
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
      if (!freeInf) player.influence -= cost;
      target.culturalExchangeSec = 140;
      target.relationToPlayer = Math.min(100, target.relationToPlayer + 22);
      this.setAlert(`Cultural Exchange signed with ${target.name} (+0.55 Sci/Cul/s & +22 Relations).`, 'azure');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'TRADE_CHARTER') {
      if (target.relationToPlayer < -35 && !this.godMode.forceAcceptPacts) {
        this.setAlert(`${target.name} is too hostile for a Trade Charter (need Relations ≥ -35).`, 'crimson');
        return false;
      }
      if (!freeInf) player.influence -= cost;
      target.tradeCharterSec = 180;
      target.relationToPlayer = Math.min(100, target.relationToPlayer + 14);
      this.setAlert(`Royal Trade Charter opened with ${target.name} — Caravans & Sea Convoys active!`, 'gold');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'FORMAL_PACT') {
      const existing = this.getPactBetween(player.id, target.id);
      if (existing && existing.status === 'ACTIVE') {
        this.setAlert(`Already bound by an active Pact with ${target.name}.`, 'azure');
        return false;
      }
      if (target.relationToPlayer < -20 && !this.godMode.forceAcceptPacts) {
        this.setAlert(`${target.name} refuses a Pact — improve relations above -20 first.`, 'crimson');
        return false;
      }
      if (!freeInf) player.influence -= cost;
      this.createPact(player.id, target.id);
      this.milestones.checkedOddsOrPact = true;
      this.territoryDirty = true;
      this.setAlert(`Formal Non-Aggression Pact ratified with ${target.name}!`, 'emerald');
      audioEngine.playPactSigned();
      return true;
    }

    if (action === 'FABRICATE_CLAIM') {
      if (!freeInf) player.influence -= cost;
      target.claimFromPlayerSec = 180;
      target.relationToPlayer = Math.max(-100, target.relationToPlayer - 20);
      this.setAlert(
        `Casus Belli fabricated against ${target.name} (+10% assault force, -50% War Weariness).`,
        'gold'
      );
      audioEngine.playOrderAttack();
      return true;
    }

    if (action === 'INCITE_UNREST') {
      if (!freeInf) player.influence -= cost;
      target.stability = Math.max(5, target.stability - 24);
      target.relationToPlayer = Math.max(-100, target.relationToPlayer - 28);
      this.addCallout(target.centroidX, Math.max(4, target.centroidY - 3), 'UNREST INCITED -24', '#F87171');
      this.setAlert(`Agents incited provincial unrest in ${target.name} (Stability now ${Math.round(target.stability)}%).`, 'crimson');
      audioEngine.playBetrayalHorn();
      return true;
    }

    return false;
  }

  public resolveNarrativeEvent(choiceId: string): boolean {
    const player = this.getPlayer();
    if (!this.activeEvent || !player || !player.alive) return false;
    const choice = this.activeEvent.choices.find((c) => c.id === choiceId);
    if (!choice) return false;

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
          r.relationToPlayer = Math.max(-100, Math.min(100, r.relationToPlayer + choice.allRelationsDelta));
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

    // Reset world cleanly onto the expanded theater (automatically adopts Stage III 280x175 or Stage IV 360x210!)
    this.resetWorld(targetMapId, this.difficultyId, false);
    this.campaignStage = targetMeta.stage;
    this.originMapId = originId;
    this.conqueredTheaters = carriedConquered;
    this.elapsedSec = carriedElapsed;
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
    }

    this.territoryDirty = true;
    this.recomputeFortAura();
    this.recomputeCentroids();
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
    if (player) {
      player.peakLandPct = Math.max(
        player.peakLandPct,
        (player.tileCount / Math.max(1, this.map.totalLandTiles)) * 100
      );
    }

    return {
      version: 1,
      slotId,
      slotName,
      isAutoSave,
      savedAt: Date.now(),
      mapId: this.mapId,
      difficultyId: this.difficultyId,
      isTutorialMode: this.isTutorialMode,
      phase: this.phase === 'PAUSED' ? 'PLAYING' : this.phase,
      elapsedSec: this.elapsedSec,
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
      offensives: JSON.parse(JSON.stringify(this.offensives)) as Offensive[],
      pacts: JSON.parse(JSON.stringify(this.pacts)) as DiplomaticPact[],
      fleets: JSON.parse(JSON.stringify(this.fleets)) as Fleet[],
      activeEvent: this.activeEvent ? JSON.parse(JSON.stringify(this.activeEvent)) : null,
      victoryReason: this.victoryReason,
      lastSeasonIdx: this.lastSeasonIdx,
      nextEventTimer: this.nextEventTimer,
      usedEventIds: Array.from(this.usedEventIds),
      completedLegacies: Array.from(this.completedLegacies),
      milestones: { ...this.milestones },
    };
  }

  public importSaveData(save: CampaignSaveData): boolean {
    if (!save || save.version !== 1 || !Array.isArray(save.ownerRle)) return false;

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
    this.simSpeed = save.simSpeed || 1;
    this.campaignStage = save.campaignStage || 1;
    this.originMapId = save.originMapId ?? null;
    this.conqueredTheaters = Array.isArray(save.conqueredTheaters) ? [...save.conqueredTheaters] : [];
    this.nextId = save.nextId || 100;
    this.regimentSeq = save.regimentSeq || 1;

    this.realms = JSON.parse(JSON.stringify(save.realms)) as Realm[];
    this.structures = JSON.parse(JSON.stringify(save.structures)) as Structure[];
    this.regiments = JSON.parse(JSON.stringify(save.regiments)) as Regiment[];
    this.corridors = JSON.parse(JSON.stringify(save.corridors)) as AssaultCorridor[];
    this.offensives = JSON.parse(JSON.stringify(save.offensives)) as Offensive[];
    this.pacts = JSON.parse(JSON.stringify(save.pacts)) as DiplomaticPact[];
    this.fleets = JSON.parse(JSON.stringify(save.fleets)) as Fleet[];
    this.activeEvent = save.activeEvent ? JSON.parse(JSON.stringify(save.activeEvent)) : null;
    this.victoryReason = save.victoryReason ?? null;
    this.lastSeasonIdx = save.lastSeasonIdx ?? this.getCalendarInfo().totalSeasonIdx;
    this.nextEventTimer = save.nextEventTimer ?? 55;
    this.usedEventIds = new Set(save.usedEventIds ?? []);
    this.completedLegacies = new Set(save.completedLegacies ?? []);
    this.milestones = { ...this.milestones, ...(save.milestones ?? {}) };

    // Rebuild cached derived fields cleanly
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
