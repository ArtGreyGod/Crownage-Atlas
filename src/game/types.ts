export type GamePhase =
  | 'TITLE_MENU'
  | 'FOUNDING'
  | 'PLAYING'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

export type CampaignStage = 1 | 2 | 3 | 4;

export type MapId =
  | 'iberian_strait'
  | 'japan'
  | 'korea'
  | 'italy'
  | 'british_isles'
  | 'aegean_sea'
  | 'western_mediterranean'
  | 'east_asian_seas'
  | 'northeast_asia'
  | 'central_mediterranean'
  | 'north_atlantic_europe'
  | 'eastern_mediterranean'
  | 'greater_asia'
  | 'greater_europe_atlantic'
  | 'afro_eurasian_heartland'
  | 'world_atlas';

export type DifficultyId = 'squire' | 'lord' | 'sovereign';

export type GraphicsResolutionId = 'low' | 'medium' | 'high' | 'ultra';

export type TouchNavMode = 'COMMAND' | 'PAN' | 'SELECT';

export interface GraphicsResolutionConfig {
  id: GraphicsResolutionId;
  label: string;
  shortLabel: string;
  renderScale: number;
  dprCap: number;
  bathyPasses: 0 | 1 | 2;
  showMountainChevrons: boolean;
  showCoastalHalo: boolean;
  smoothTerritoryBorders: boolean;
  rebuildIntervalMult: number;
  summary: string;
}

export const GRAPHICS_RESOLUTIONS: GraphicsResolutionConfig[] = [
  {
    id: 'low',
    label: 'Performance',
    shortLabel: 'Low',
    renderScale: 0.78,
    dprCap: 1.0,
    bathyPasses: 0,
    showMountainChevrons: false,
    showCoastalHalo: false,
    smoothTerritoryBorders: false,
    rebuildIntervalMult: 1.55,
    summary: 'Best for phones & weak devices · Crisp vector map, lowest GPU load',
  },
  {
    id: 'medium',
    label: 'Balanced',
    shortLabel: 'Med',
    renderScale: 1.0,
    dprCap: 1.25,
    bathyPasses: 1,
    showMountainChevrons: false,
    showCoastalHalo: true,
    smoothTerritoryBorders: false,
    rebuildIntervalMult: 1.15,
    summary: 'Smooth 60fps on mobile & laptops · Crisp vector coastlines',
  },
  {
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    renderScale: 1.0,
    dprCap: 1.75,
    bathyPasses: 2,
    showMountainChevrons: true,
    showCoastalHalo: true,
    smoothTerritoryBorders: true,
    rebuildIntervalMult: 1.0,
    summary: 'Sharp vector coastlines, smooth borders & mountain chevrons',
  },
  {
    id: 'ultra',
    label: 'Ultra',
    shortLabel: 'Ultra',
    renderScale: 1.0,
    dprCap: 3.0,
    bathyPasses: 2,
    showMountainChevrons: true,
    showCoastalHalo: true,
    smoothTerritoryBorders: true,
    rebuildIntervalMult: 0.85,
    summary: 'Native Retina / 4K vector sharpness at every zoom level',
  },
];

export function getGraphicsResolutionConfig(id: GraphicsResolutionId): GraphicsResolutionConfig {
  return GRAPHICS_RESOLUTIONS.find((g) => g.id === id) ?? GRAPHICS_RESOLUTIONS[2];
}

export type TaxPolicy = 'LOW' | 'BALANCED' | 'WAR_TAX';
export type TownUpgrade = 'NONE' | 'MARKET' | 'GRANARY' | 'MINT';
export type ResourceNodeType = 'TRADE_PORT' | 'SILVER_MINE' | 'FERTILE_VALLEY';

export type SeasonId = 'SPRING' | 'SUMMER' | 'AUTUMN' | 'WINTER';

export interface SeasonConfig {
  id: SeasonId;
  label: string;
  shortLabel: string;
  accent: string;
  growthMult: number;
  taxMult: number;
  moveMult: number;
  winterDefenseBonus: number;
  winterAttrition: number;
  summary: string;
}

export type TechId =
  | 'iron_stirrups'
  | 'masonry_bastions'
  | 'cartography_carracks'
  | 'siege_engineering'
  | 'logistics_corps'
  | 'standing_armies';

export interface TechDef {
  id: TechId;
  name: string;
  age: 1 | 2 | 3;
  cost: number;
  prereq: TechId | null;
  effectSummary: string;
  icon: 'cavalry' | 'fort' | 'naval' | 'siege' | 'supply' | 'army';
}

export type CivicId =
  | 'feudal_charters'
  | 'royal_chancery'
  | 'provincial_estates'
  | 'military_ordinances'
  | 'winter_commissariat'
  | 'sovereign_code';

export interface CivicDef {
  id: CivicId;
  name: string;
  age: 1 | 2 | 3;
  cost: number;
  prereq: CivicId | null;
  effectSummary: string;
  unlocksPolicy: PolicyId;
  settlementLimitBonus: number;
  policySlotBonus: number;
}

export type PolicyId =
  | 'feudal_levies'
  | 'march_wardens'
  | 'merchant_charters'
  | 'diplomatic_corps'
  | 'crown_administration'
  | 'professional_drill'
  | 'winter_quarters'
  | 'imperial_surveyors';

export interface PolicyDef {
  id: PolicyId;
  name: string;
  category: 'MILITARY' | 'ECONOMIC' | 'DIPLOMATIC';
  unlockedByDefault: boolean;
  summary: string;
}

export type LegacyPathId = 'MILITARY' | 'ECONOMIC' | 'SCIENTIFIC' | 'DIPLOMATIC';

export interface LegacyPathStatus {
  id: LegacyPathId;
  title: string;
  subtitle: string;
  bonusLabel: string;
  accent: string;
  progressPct: number; // 0..100
  completed: boolean;
}

export type DiplomacyActionType =
  | 'CULTURAL_EXCHANGE'
  | 'TRADE_CHARTER'
  | 'FORMAL_PACT'
  | 'FABRICATE_CLAIM'
  | 'INCITE_UNREST'
  | 'DECLARE_WAR'
  | 'SUE_FOR_PEACE'
  | 'FORM_ALLIANCE'
  | 'BREAK_ALLIANCE'
  | 'CALL_ALLY_OFFENSIVE'
  | 'RENEW_PACT';

export type DiplomaticRelationState = 'PEACE' | 'DECLARED' | 'WAR' | 'TRUCE';

export interface DiplomaticPairState {
  realmA: number;
  realmB: number;
  state: DiplomaticRelationState;
  declaredByRealmId: number | null;
  countdownSec: number;
  truceRemainingSec: number;
  truceReason: 'PEACE' | 'PACT_ENDED' | null;
  warDurationSec: number;
  warExhaustionA: number;
  warExhaustionB: number;
  hadClaimOnDeclare: boolean;
  peaceOfferFromId: number | null;
  peaceOfferCooldownSec: number;
}

export interface QueuedAttackOrder {
  attackerId: number;
  targetRealmId: number;
  targetX: number;
  targetY: number;
  allocationPct: number;
  isFocused: boolean;
}

export type GrudgeReason =
  | 'CLAIM'
  | 'BETRAYAL'
  | 'UNPROVOKED_WAR'
  | 'CONQUEST'
  | 'UNREST'
  | 'BORDER_MASSING';

export interface GrudgeEntry {
  fromRealmId: number;
  againstRealmId: number;
  reason: GrudgeReason;
  severity: number;
  remainingSec: number;
}

export interface DiplomaticAlliance {
  id: number;
  realmA: number;
  realmB: number;
  status: PactStatus;
  breakCountdown: number;
  brokenByRealmId: number | null;
  formedAtSec: number;
}

export interface Coalition {
  id: number;
  targetRealmId: number;
  leaderRealmId: number;
  memberRealmIds: number[];
  formedAtSec: number;
  threatScore: number;
  announced: boolean;
}

export type DiplomacyLogCategory = 'WAR' | 'PEACE' | 'PACT' | 'ALLIANCE' | 'COALITION' | 'CLAIM';

export interface DiplomacyLogEntry {
  id: number;
  yearLabel: string;
  elapsedSec: number;
  category: DiplomacyLogCategory;
  text: string;
  involvedRealmIds: number[];
}

export interface DiplomaticDispatchChoice {
  id: string;
  label: string;
  effectText: string;
}

export interface DiplomaticDispatch {
  uid: number;
  kind: 'PEACE_OFFER' | 'PACT_RENEW' | 'AI_WARNING' | 'COALITION_ALERT' | 'CLAIM_WARNING';
  sourceRealmId: number;
  targetRealmId: number;
  title: string;
  subtitle: string;
  body: string;
  yearLabel: string;
  choices: DiplomaticDispatchChoice[];
}

export interface NarrativeEventChoice {
  id: string;
  label: string;
  effectText: string;
  goldDelta?: number;
  troopsDelta?: number;
  stabilityDelta?: number;
  scienceDelta?: number;
  cultureDelta?: number;
  influenceDelta?: number;
  moraleDelta?: number;
  allRelationsDelta?: number;
}

export interface NarrativeEventTemplate {
  id: string;
  title: string;
  subtitle: string;
  body: string;
  choices: NarrativeEventChoice[];
}

export interface ActiveNarrativeEvent {
  uid: number;
  templateId: string;
  title: string;
  subtitle: string;
  body: string;
  yearLabel: string;
  choices: NarrativeEventChoice[];
}

export interface DiplomaticLedgerEntry {
  realmId: number;
  name: string;
  color: string;
  personality: AIPersonality;
  landPct: number;
  troops: number;
  stability: number;
  relation: number; // -100..100
  relationLabel: 'Allied' | 'Cordial' | 'Neutral' | 'Wary' | 'Hostile';
  hasPact: boolean;
  pactBreaking: boolean;
  hasAlliance: boolean;
  allianceBreaking: boolean;
  hasTradeCharter: boolean;
  hasClaim: boolean;
  hasClaimOnPlayer: boolean;
  bordersPlayer: boolean;
  diplomaticState: DiplomaticRelationState;
  declaredById: number | null;
  declareCountdownSec: number;
  truceRemainingSec: number;
  truceReason: 'PEACE' | 'PACT_ENDED' | null;
  warExhaustion: number;
  inCoalitionAgainstPlayer: boolean;
  inSameCoalition: boolean;
  callableWarEnemyIds: number[];
  intentNote?: string;
  grudgeNote?: string;
}

export interface ResourceNode {
  id: string;
  name: string;
  type: ResourceNodeType;
  lon: number;
  lat: number;
  x: number;
  y: number;
  goldPerSec: number;
  troopCapBonus: number;
}

export type CommandMode =
  | 'ATTACK'
  | 'MUSTER'
  | 'CORRIDOR'
  | 'GARRISON'
  | 'OUTPOST'
  | 'TOWN'
  | 'FORT'
  | 'PORT'
  | 'PACT';

export type GrowthEra = 'OPENING' | 'STEADY' | 'ENDGAME';

export type GodBrushMode =
  | 'NONE'
  | 'ANNEX'
  | 'NEUTRALIZE'
  | 'SMITE'
  | 'SPAWN_REGIMENT'
  | 'INSTANT_CITADEL';

export interface DebugOverlayConfig {
  showHitboxes: boolean;
  showSupplyGraph: boolean;
  showAiIntents: boolean;
  showGridCoords: boolean;
}

export interface GodModeConfig {
  infiniteGold: boolean;
  infiniteTroops: boolean;
  invincibleRegiments: boolean;
  instantCooldowns: boolean;
  freezeAi: boolean;
  forceAcceptPacts: boolean;
  growthMultiplier: number;
  forcedEra: GrowthEra | 'AUTO';
  brush: GodBrushMode;
  brushRadius: number;
  brushRealmId: number; // 1 = Player
  brushUnitClass: RegimentClass;
  debug: DebugOverlayConfig;
}

export const DEFAULT_GOD_MODE: GodModeConfig = {
  infiniteGold: false,
  infiniteTroops: false,
  invincibleRegiments: false,
  instantCooldowns: false,
  freezeAi: false,
  forceAcceptPacts: false,
  growthMultiplier: 1.0,
  forcedEra: 'AUTO',
  brush: 'NONE',
  brushRadius: 6,
  brushRealmId: 1,
  brushUnitClass: 'VANGUARD',
  debug: {
    showHitboxes: false,
    showSupplyGraph: false,
    showAiIntents: false,
    showGridCoords: false,
  },
};

export type RegimentClass = 'VANGUARD' | 'CAVALRY' | 'SIEGE';
export type RegimentStance = 'ASSAULT' | 'ENTRENCH' | 'RAID';
export type SupplyStatus = 'SUPPLIED' | 'STRETCHED' | 'CUT_OFF';

export enum TerrainType {
  Ocean = 0,
  Plains = 1,
  Forest = 2,
  Highlands = 3,
}

export type OddsVerdict =
  | 'DECISIVE'
  | 'FAVORED'
  | 'EVEN'
  | 'RISKY'
  | 'SUICIDAL'
  | 'UNCLAIMED'
  | 'ALLY_PACT'
  | 'PACT_BREAKING'
  | 'PEACE_CONFIRM'
  | 'WAR_DECLARED'
  | 'TRUCE'
  | 'ALLIANCE'
  | 'COALITION';

export type AIPersonality = 'Expansionist' | 'Fortifier' | 'Corsair' | 'Diplomat';

export interface GeoBounds {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}

export interface MapMeta {
  id: MapId;
  name: string;
  subtitle: string;
  tagline: string;
  stage: CampaignStage;
  gridW: number;
  gridH: number;
  expandsTo?: MapId;
  originMapId?: MapId;
  requiredConquests?: MapId[];
  expansionPreview?: string;
  aiCount: number;
  minorCount: number;
  bounds: GeoBounds;
}

export interface SaveSlotSummary {
  slotId: string;
  slotName: string;
  isAutoSave: boolean;
  savedAt: number;
  mapId: MapId;
  mapName: string;
  difficultyId: DifficultyId;
  campaignStage: CampaignStage;
  yearLabel: string;
  landPct: number;
  completedLegacies: number;
  phase: GamePhase;
}

export interface CampaignSaveData {
  version: 1 | 2;
  slotId: string;
  slotName: string;
  isAutoSave: boolean;
  savedAt: number;
  mapId: MapId;
  difficultyId: DifficultyId;
  isTutorialMode: boolean;
  phase: GamePhase;
  elapsedSec: number;
  simSpeed: number;
  campaignStage: CampaignStage;
  originMapId: MapId | null;
  conqueredTheaters: MapId[];
  gridW?: number;
  gridH?: number;
  nextId: number;
  regimentSeq: number;
  ownerRle: number[];
  realms: Realm[];
  structures: Structure[];
  regiments: Regiment[];
  corridors: AssaultCorridor[];
  offensives: Offensive[];
  pacts: DiplomaticPact[];
  fleets: Fleet[];
  activeEvent: ActiveNarrativeEvent | null;
  victoryReason: string | null;
  lastSeasonIdx: number;
  nextEventTimer: number;
  usedEventIds: string[];
  completedLegacies: LegacyPathId[];
  milestones: TutorialMilestones;
  // v2 diplomatic & AI state
  diplomaticPairs?: DiplomaticPairState[];
  relations?: Array<[string, number]>;
  claims?: Array<[string, number]>;
  grudges?: GrudgeEntry[];
  alliances?: DiplomaticAlliance[];
  coalitions?: Coalition[];
  aiMemory?: Array<[number, {
    realmId: number;
    committedTargetId: number | null;
    commitExpiresAtSec: number;
    posture: string;
    intentFocusX: number | null;
    intentFocusY: number | null;
    intentSummary: string;
    lastWarnedTargetId: number | null;
    lastWarningAtSec: number;
  }]>;
  playerReputation?: number;
  diplomacyLog?: DiplomacyLogEntry[];
  queuedOrders?: QueuedAttackOrder[];
  diplomaticDispatchQueue?: DiplomaticDispatch[];
  recentConqueredTiles?: Array<[number, number]>;
  coalitionCooldownUntil?: Array<[number, number]>;
  stageElapsedSec?: number;
  currentLandPct?: number;
}

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  summary: string;
  aiGrowthMult: number;
  aiAggression: number;
  aiThinkInterval: number;
  playerStartGold: number;
  playerStartTroops: number;
  playerGrowthBonus: number;
  aiDogpileLimit: number;
  earlyGraceSec: number;
  warDeclareCountdownSec: number;
}

export interface FactionColor {
  fill: string;
  fillRgb: [number, number, number];
  border: string;
  borderRgb: [number, number, number];
  text: string;
}

export interface Realm {
  id: number;
  name: string;
  isPlayer: boolean;
  isMinor: boolean;
  personality: AIPersonality;
  color: FactionColor;
  troops: number;
  maxTroops: number;
  gold: number;
  caravanIncomePerMin: number;
  seaTradeIncomePerMin: number;
  taxPolicy: TaxPolicy;
  warBondDebtSec: number;
  warBondStacks: number;
  nodeGoldPerSec: number;
  tileCount: number;
  capitalIdx: number;
  centroidX: number;
  centroidY: number;
  alive: boolean;
  aiThinkTimer: number;
  expandCooldown: number;
  caravansRaided: number;
  fortsBuilt: number;
  fleetsLaunched: number;
  peakLandPct: number;
  // Grand-strategy simulation state (Civ VII-inspired)
  stability: number; // 0..100
  science: number;
  culture: number;
  influence: number;
  activeTechId: TechId | null;
  techProgress: number;
  completedTechs: TechId[];
  activeCivicId: CivicId | null;
  civicProgress: number;
  completedCivics: CivicId[];
  activePolicies: PolicyId[];
  relationToPlayer: number; // -100..100
  tradeCharterSec: number; // >0 enables peaceful cross-border trade with player
  claimFromPlayerSec: number; // >0 = player holds fabricated Casus Belli claim against this realm
  culturalExchangeSec: number; // >0 = temporary shared science/culture boost
}

export type StructureType = 'CAPITAL' | 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST';

export interface Structure {
  id: number;
  type: StructureType;
  ownerId: number;
  x: number;
  y: number;
  idx: number;
  hp: number;
  maxHp: number;
  caravanTimer: number;
  // Town / Capital economic specialization
  townUpgrade: TownUpgrade;
  // Port-specific persistent naval rally waypoint & merchant shipping
  rallyX: number | null;
  rallyY: number | null;
  fleetCooldown: number;
  seaTradeTimer: number;
  // Garrison-specific local stationed regiment
  stationedTroops: number;
  maxStationed: number;
  // Temporary Outpost countdown timer (seconds remaining; null for permanent structures)
  remainingSec: number | null;
  maxDurationSec: number | null;
}

export interface Regiment {
  id: number;
  ownerId: number;
  name: string;
  unitClass: RegimentClass;
  stance: RegimentStance;
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  troops: number;
  maxTroops: number;
  morale: number; // 0..100
  entrenchProgress: number; // 0..1
  supply: SupplyStatus;
  supplySourceX: number | null;
  supplySourceY: number | null;
  inCombat: boolean;
  routedTimer: number;
  captureAccum: number;
}

export interface AssaultCorridor {
  id: number;
  ownerId: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  createdAt: number;
}

export interface Offensive {
  id: number;
  attackerId: number;
  targetOwnerId: number;
  troopsRemaining: number;
  initialTroops: number;
  focusX: number;
  focusY: number;
  isFocused: boolean;
  age: number;
  frontierCells: number[];
  corridorId: number | null;
}

export interface Caravan {
  id: number;
  ownerId: number;
  partnerOwnerId: number;
  fromTownId: number;
  toTownId: number;
  path: number[];
  pathIndex: number;
  progress: number;
  x: number;
  y: number;
  goldValue: number;
  isAlliedTrade: boolean;
  speed: number;
}

export interface SeaConvoy {
  id: number;
  ownerId: number;
  partnerOwnerId: number;
  fromPortId: number;
  toPortId: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  progress: number;
  duration: number;
  goldValue: number;
  isAlliedTrade: boolean;
}

export interface Fleet {
  id: number;
  ownerId: number;
  fromPortId: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  progress: number;
  duration: number;
  troops: number;
}

export type PactStatus = 'ACTIVE' | 'BREAKING';

export interface DiplomaticPact {
  id: number;
  realmA: number;
  realmB: number;
  status: PactStatus;
  remainingSec: number;
  breakCountdown: number;
  brokenByRealmId: number | null;
  expiryNoticed?: boolean;
}

export interface FloatingCallout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  maxAge: number;
}

export interface BattleOddsPreview {
  valid: boolean;
  targetX: number;
  targetY: number;
  targetOwnerId: number;
  targetName: string;
  committedTroops: number;
  defenderLocalStrength: number;
  terrain: TerrainType;
  terrainLabel: string;
  terrainDefensePct: number;
  fortDefensePct: number;
  garrisonTroopsBlocking: number;
  enemyRegimentTroops: number;
  attackerCorridorBonusPct: number;
  attackerOutpostBonusPct: number;
  totalDefenseMult: number;
  verdict: OddsVerdict;
  estimatedRatioText: string;
  borderContactCount: number;
  canRaidCaravan: boolean;
  pactWarningText?: string;
  diplomaticState?: DiplomaticRelationState;
  warDeclareCountdownSec?: number;
  truceRemainingSec?: number;
  hasClaim?: boolean;
  isAllied?: boolean;
  aiIntentNote?: string;
  grudgeNote?: string;
}

export interface FoundingPreview {
  valid: boolean;
  x: number;
  y: number;
  terrainLabel: string;
  hasCoastNearby: boolean;
  hasHighlandsNearby: boolean;
  hasForestNearby: boolean;
  openSpaceRating: 'Wide Plains' | 'Balanced Basin' | 'Tight Chokepoint';
}

export interface TutorialMilestones {
  founded: boolean;
  expanded: boolean;
  musteredRegiment: boolean;
  drewCorridor: boolean;
  builtGarrisonOrOutpost: boolean;
  builtTown: boolean;
  builtFortOrPort: boolean;
  checkedOddsOrPact: boolean;
  declaredWar: boolean;
  suedForPeace: boolean;
}

export interface PendingWarConfirmation {
  targetRealmId: number;
  targetName: string;
  countdownSec: number;
  hasClaim: boolean;
  isTruceBreak: boolean;
  truceRemainingSec: number;
  defendingAllyNames: string[];
  queuedOrder: {
    targetX: number;
    targetY: number;
    allocationPct: number;
    isFocused: boolean;
  } | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  mapId: MapId;
  mapName: string;
  campaignStage: CampaignStage;
  gridW: number;
  gridH: number;
  expansionTarget: {
    id: MapId;
    name: string;
    subtitle: string;
    preview: string;
    nextStage: CampaignStage;
  } | null;
  isTutorialMode: boolean;
  elapsedSec: number;
  totalLandTiles: number;
  victoryTargetPct: number;
  growthEra: {
    id: GrowthEra;
    phaseNumber: 1 | 2 | 3;
    label: string;
    multiplier: number;
    description: string;
    nextPhaseHint: string;
  };
  player: {
    id: number;
    name: string;
    troops: number;
    fieldedTroops: number;
    stationedTotal: number;
    maxTroops: number;
    troopRatio: number;
    growthRatePerSec: number;
    inSweetSpot: boolean;
    gold: number;
    caravanIncomePerMin: number;
    seaTradeIncomePerMin: number;
    taxPolicy: TaxPolicy;
    taxGoldPerSec: number;
    nodeGoldPerSec: number;
    townGoldPerSec: number;
    upkeepPerSec: number;
    debtPerSec: number;
    netGoldPerSec: number;
    warBondDebtSec: number;
    warBondStacks: number;
    controlledNodesCount: number;
    totalNodesCount: number;
    marketCount: number;
    granaryCount: number;
    mintCount: number;
    landPct: number;
    townCount: number;
    fortCount: number;
    portCount: number;
    garrisonCount: number;
    outpostCount: number;
    corridorCount: number;
    regimentCount: number;
    maxRegiments: number;
    cutOffRegiments: number;
    alive: boolean;
    caravansRaided: number;
    fortsBuilt: number;
    fleetsLaunched: number;
    peakLandPct: number;
    // Simulation yields & stability
    stability: number;
    stabilityDeltaPerSec: number;
    stabilityTier: 'GOLDEN' | 'STEADY' | 'UNREST' | 'CRISIS';
    settlementCount: number;
    settlementLimit: number;
    overSettlementCap: number;
    sciencePerSec: number;
    culturePerSec: number;
    influence: number;
    influencePerSec: number;
    activeTechId: TechId | null;
    techProgress: number;
    techCost: number;
    completedTechs: TechId[];
    activeCivicId: CivicId | null;
    civicProgress: number;
    civicCost: number;
    completedCivics: CivicId[];
    activePolicies: PolicyId[];
    policySlots: number;
    unlockedPolicies: PolicyId[];
  } | null;
  calendar: {
    year: number;
    season: SeasonId;
    seasonLabel: string;
    seasonShort: string;
    seasonAccent: string;
    seasonProgress: number; // 0..1
    seasonSummary: string;
  };
  legacyPaths: LegacyPathStatus[];
  completedLegacyCount: number;
  diplomacy: DiplomaticLedgerEntry[];
  playerReputation: number;
  pactsCount: number;
  alliancesCount: number;
  diplomacyLog: DiplomacyLogEntry[];
  diplomaticDispatch: DiplomaticDispatch | null;
  activeEvent: ActiveNarrativeEvent | null;
  victoryReason: string | null;
  crownLeader: {
    id: number;
    name: string;
    color: string;
    landPct: number;
    isPlayer: boolean;
  } | null;
  standings: Array<{
    id: number;
    name: string;
    color: string;
    landPct: number;
    troops: number;
    isPlayer: boolean;
    hasPactWithPlayer: boolean;
    pactBreaking: boolean;
    hasAllianceWithPlayer: boolean;
    atWarWithPlayer: boolean;
    declaringOnPlayer: boolean;
  }>;
  pacts: Array<{
    id: number;
    otherId: number;
    otherName: string;
    otherColor: string;
    status: PactStatus;
    remainingSec: number;
    breakCountdown: number;
    brokenByOther: boolean;
    expiringSoon: boolean;
  }>;
  alliances: Array<{
    id: number;
    otherId: number;
    otherName: string;
    otherColor: string;
    status: PactStatus;
    breakCountdown: number;
    brokenByOther: boolean;
  }>;
  wars: Array<{
    otherId: number;
    otherName: string;
    otherColor: string;
    state: 'DECLARED' | 'WAR';
    declaredByPlayer: boolean;
    countdownSec: number;
    warExhaustion: number;
    enemyWarExhaustion: number;
    warDurationSec: number;
  }>;
  coalitions: Array<{
    id: number;
    targetRealmId: number;
    targetName: string;
    memberIds: number[];
    memberNames: string[];
    threatScore: number;
  }>;
  selectedPort: {
    id: number;
    x: number;
    y: number;
    hasRally: boolean;
    rallyX: number | null;
    rallyY: number | null;
    fleetCooldown: number;
  } | null;
  selectedTown: {
    id: number;
    type: 'CAPITAL' | 'TOWN';
    upgrade: TownUpgrade;
    x: number;
    y: number;
  } | null;
  selectedGarrison: {
    id: number;
    x: number;
    y: number;
    stationedTroops: number;
    maxStationed: number;
  } | null;
  selectedGarrisons: Array<{
    id: number;
    x: number;
    y: number;
    stationedTroops: number;
    maxStationed: number;
  }>;
  selectedRegiment: {
    id: number;
    name: string;
    unitClass: RegimentClass;
    stance: RegimentStance;
    troops: number;
    maxTroops: number;
    morale: number;
    entrenchProgress: number;
    supply: SupplyStatus;
    inCombat: boolean;
    routed: boolean;
    hasTarget: boolean;
  } | null;
  selectedRegiments: Array<{
    id: number;
    name: string;
    unitClass: RegimentClass;
    stance: RegimentStance;
    troops: number;
    maxTroops: number;
    morale: number;
    supply: SupplyStatus;
  }>;
  milestones: TutorialMilestones;
  recentAlert: {
    text: string;
    tone: 'gold' | 'crimson' | 'emerald' | 'azure';
    id: number;
  } | null;
  aliveRealmsCount: number;
  godModeFlags: {
    infiniteGold: boolean;
    infiniteTroops: boolean;
    instantCooldowns: boolean;
    forceAcceptPacts: boolean;
  };
  effectiveCosts: {
    TOWN: number;
    FORT: number;
    PORT: number;
    FLEET: number;
    GARRISON: number;
    OUTPOST: number;
  };
}

export const GRID_W = 200;
export const GRID_H = 125;
export const VICTORY_LAND_PCT = 75;

export const STRUCTURE_COSTS: Record<
  'TOWN' | 'FORT' | 'PORT' | 'FLEET' | 'GARRISON' | 'OUTPOST',
  number
> = {
  TOWN: 115,
  FORT: 145,
  PORT: 135,
  FLEET: 50,
  GARRISON: 80,
  OUTPOST: 60,
};

export interface TaxPolicyConfig {
  id: TaxPolicy;
  label: string;
  goldMult: number;
  growthMult: number;
  moraleCap: number;
  moraleRecoveryMult: number;
  summary: string;
}

export const TAX_POLICIES: Record<TaxPolicy, TaxPolicyConfig> = {
  LOW: {
    id: 'LOW',
    label: 'Low Tax',
    goldMult: 0.7,
    growthMult: 1.18,
    moraleCap: 100,
    moraleRecoveryMult: 1.25,
    summary: '-30% tax gold · +18% troop growth · +25% regiment morale recovery',
  },
  BALANCED: {
    id: 'BALANCED',
    label: 'Balanced',
    goldMult: 1.0,
    growthMult: 1.0,
    moraleCap: 100,
    moraleRecoveryMult: 1.0,
    summary: 'Standard royal taxation with steady manpower recruitment',
  },
  WAR_TAX: {
    id: 'WAR_TAX',
    label: 'War Tax',
    goldMult: 1.55,
    growthMult: 0.82,
    moraleCap: 90,
    moraleRecoveryMult: 0.85,
    summary: '+55% tax gold · -18% troop growth · 90% regiment morale ceiling',
  },
};

export interface TownUpgradeConfig {
  id: Exclude<TownUpgrade, 'NONE'>;
  label: string;
  shortTag: string;
  cost: number;
  goldPerSec: number;
  troopCapBonus: number;
  summary: string;
}

export const TOWN_UPGRADES: Record<Exclude<TownUpgrade, 'NONE'>, TownUpgradeConfig> = {
  MARKET: {
    id: 'MARKET',
    label: 'Market Hub',
    shortTag: 'MKT',
    cost: 120,
    goldPerSec: 2.5,
    troopCapBonus: 0,
    summary: '+45% caravan value, faster dispatch, +2.5g/s passive market duties',
  },
  GRANARY: {
    id: 'GRANARY',
    label: 'Royal Granary',
    shortTag: 'GRN',
    cost: 110,
    goldPerSec: 0,
    troopCapBonus: 700,
    summary: '+700 max troop cap, +10% growth rate, +8 tile extended Regiment supply range',
  },
  MINT: {
    id: 'MINT',
    label: 'Guild Mint',
    shortTag: 'MNT',
    cost: 150,
    goldPerSec: 5.5,
    troopCapBonus: 0,
    summary: '+5.5g/s coinage revenue and +20% town defense aura',
  },
};

export const REGIMENT_UPKEEP_PER_SEC: Record<RegimentClass, number> = {
  VANGUARD: 0.55,
  CAVALRY: 0.85,
  SIEGE: 1.05,
};

export const WAR_BOND_GRANT = 220;
export const WAR_BOND_DEBT_PER_SEC = 6.0;
export const WAR_BOND_DURATION_SEC = 45;
export const WAR_BOND_MAX_STACKS = 2;

export const MERCENARY_LEVY_COST = 120;
export const MERCENARY_LEVY_TROOPS = 360;

export interface RegimentSpec {
  id: RegimentClass;
  label: string;
  shortTag: string;
  goldCost: number;
  speed: number; // grid cells per second on plains
  attackMult: number;
  defenseMult: number;
  fortPierce: number; // fraction of Fort/Garrison bonus ignored
  plainsBonus: number;
  caravanLootBonus: number;
  summary: string;
}

export const REGIMENT_SPECS: Record<RegimentClass, RegimentSpec> = {
  VANGUARD: {
    id: 'VANGUARD',
    label: 'Infantry Vanguard',
    shortTag: 'INF',
    goldCost: 50,
    speed: 2.0,
    attackMult: 1.05,
    defenseMult: 1.25,
    fortPierce: 0.1,
    plainsBonus: 0,
    caravanLootBonus: 1.0,
    summary: 'Heavy frontline infantry (+25% def, +45% when entrenched). Anchors lines.',
  },
  CAVALRY: {
    id: 'CAVALRY',
    label: 'Cavalry Raiders',
    shortTag: 'CAV',
    goldCost: 75,
    speed: 3.5,
    attackMult: 1.12,
    defenseMult: 0.9,
    fortPierce: 0.0,
    plainsBonus: 0.3,
    caravanLootBonus: 1.5,
    summary: 'Rapid flankers (+30% plains shock, +50% caravan loot). Cuts enemy supply.',
  },
  SIEGE: {
    id: 'SIEGE',
    label: 'Siege Corps',
    shortTag: 'SGE',
    goldCost: 95,
    speed: 1.4,
    attackMult: 1.18,
    defenseMult: 0.85,
    fortPierce: 0.55,
    plainsBonus: 0,
    caravanLootBonus: 1.0,
    summary: 'Sappers & trebuchets (ignores 55% of Fort/Garrison bonuses, breaches bastions).',
  },
};

export const MAX_REGIMENTS_PER_REALM = 8;
export const SUPPLY_RANGE_DIRECT = 15;
export const SUPPLY_RANGE_STRETCHED = 28;

export const FORT_RADIUS = 5.5;
export const FORT_DEFENSE_BONUS = 0.65;

export const GARRISON_RADIUS = 5.0;
export const GARRISON_DEFENSE_BONUS = 0.35; // +35% entrenched local defense

export const OUTPOST_RADIUS = 8.0;
export const OUTPOST_DURATION_SEC = 120; // 2-minute forward siege & supply camp
export const OUTPOST_ATTACK_BONUS = 0.25; // +25% offensive surge near camp
export const OUTPOST_DEFENSE_BONUS = 0.2; // +20% field cover

export const CORRIDOR_WIDTH = 4.8;
export const CORRIDOR_ATTACK_BONUS = 0.18; // +18% focused corridor punch
export const MAX_CORRIDORS_PER_REALM = 4;

export const PACT_DURATION_SEC = 180; // 3-minute diplomatic pact for grand campaigns
export const PACT_BREAK_WARNING_SEC = 30;
export const PACT_EXPIRY_NOTICE_SEC = 20;
export const PACT_END_GRACE_SEC = 30;
export const PEACE_TRUCE_SEC = 120;
export const MAX_PLAYER_PACTS = 3;
export const MAX_PLAYER_ALLIANCES = 2;
export const ALLIANCE_MIN_RELATION = 40;
export const ALLIANCE_BREAK_RELATION = 10;
export const ALLIANCE_BREAK_WARNING_SEC = 30;
export const SOFT_DOGPILE_MULT = 1.6;
export const COALITION_DOGPILE_MULT = 1.3;

export const TERRAIN_INFO: Record<
  TerrainType,
  { label: string; defenseBonus: number; moveCost: number; desc: string }
> = {
  [TerrainType.Ocean]: {
    label: 'Open Sea',
    defenseBonus: 0,
    moveCost: 1,
    desc: 'Navigable waters crossed by Coastal Port fleets.',
  },
  [TerrainType.Plains]: {
    label: 'Plains',
    defenseBonus: 0,
    moveCost: 1.0,
    desc: 'Open farmland. Standard combat (1.0x defense) and rapid expansion.',
  },
  [TerrainType.Forest]: {
    label: 'Timberland',
    defenseBonus: 0.25,
    moveCost: 1.25,
    desc: 'Dense woodland granting +25% defender advantage.',
  },
  [TerrainType.Highlands]: {
    label: 'Highland Ridge',
    defenseBonus: 0.5,
    moveCost: 1.55,
    desc: 'Elevated mountain passes granting +50% defender advantage.',
  },
};

export const MAPS: MapMeta[] = [
  {
    id: 'iberian_strait',
    name: 'Iberian Strait',
    subtitle: 'Spain, Portugal & Maghreb',
    tagline: 'Real Iberian Peninsula, Pyrenees, Balearic Isles, and the Strait of Gibraltar.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'western_mediterranean',
    expansionPreview: 'Unify Iberia & expand across France, Italy, Central Europe, and the Maghreb.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: -11.4, lonMax: 8.6, latMin: 34.0, latMax: 44.0 },
  },
  {
    id: 'japan',
    name: 'Japan',
    subtitle: 'Honshu, Hokkaido, Kyushu & Shikoku',
    tagline: 'Real Japanese archipelago with the Japanese Alps, Seto Inland Sea, and northern straits.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'east_asian_seas',
    expansionPreview: 'Unify Japan & expand across Korea, Ming China, Manchuria, Taiwan, and Sakhalin.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: 124.2, lonMax: 150.2, latMin: 30.8, latMax: 44.6 },
  },
  {
    id: 'korea',
    name: 'Korean Peninsula',
    subtitle: 'Goryeo, Silla, Baekje & Jeju',
    tagline: 'Real Korean Peninsula with the Taebaek Spine, Han & Nakdong basins, and Jeju Strait.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'northeast_asia',
    expansionPreview: 'Unify Korea & expand across Manchuria, Northern China, Japan, and Mongolia.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: 122.4, lonMax: 133.4, latMin: 32.8, latMax: 41.2 },
  },
  {
    id: 'italy',
    name: 'Italian Peninsula',
    subtitle: 'Po Valley, Apennines, Sicily & Sardinia',
    tagline: 'Real Italian boot from the Alpine arc and Venice down through Rome, Naples, Sicily, and Sardinia.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'central_mediterranean',
    expansionPreview: 'Unify Italy & expand across France, the Alps, Balkans, Greece, and North Africa.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: 5.5, lonMax: 21.5, latMin: 36.2, latMax: 46.8 },
  },
  {
    id: 'british_isles',
    name: 'Great Britain',
    subtitle: 'England, Scotland & Wales',
    tagline: 'Main British island in high detail — Scottish Highlands, Pennines, Snowdonia, Thames & Severn valleys.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'north_atlantic_europe',
    expansionPreview: 'Unify Great Britain & Scotland, then expand to Iceland, Greenland, Central & Eastern Europe.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: -8.6, lonMax: 3.4, latMin: 49.6, latMax: 59.7 },
  },
  {
    id: 'aegean_sea',
    name: 'Aegean Basin',
    subtitle: 'Greece, Crete & Anatolia',
    tagline: 'Real Peloponnese, Crete, Cyclades, and western Anatolian shores.',
    stage: 1,
    gridW: 200,
    gridH: 125,
    expandsTo: 'eastern_mediterranean',
    expansionPreview: 'Unify the Aegean & expand across all Anatolia, the Balkans, Crimea, the Levant, and Egypt.',
    aiCount: 9,
    minorCount: 4,
    bounds: { lonMin: 18.8, lonMax: 32.6, latMin: 34.6, latMax: 41.6 },
  },
];

export const EXPANSION_MAPS: MapMeta[] = [
  {
    id: 'western_mediterranean',
    name: 'Western Europe & Maghreb',
    subtitle: 'Iberia, France, Italy, Alps & North Africa',
    tagline: 'Stage II Continental Expansion — carry unified Iberia across Western Europe and the Mediterranean.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'iberian_strait',
    requiredConquests: ['iberian_strait'],
    expandsTo: 'greater_europe_atlantic',
    expansionPreview: 'Unify Western Europe & expand across all of Europe, Greenland, Russia, and the Mediterranean.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: -11.8, lonMax: 20.2, latMin: 29.5, latMax: 51.5 },
  },
  {
    id: 'east_asian_seas',
    name: 'East Asian Seas & Rim',
    subtitle: 'Japan, Korea, Ming Coast, Manchuria & Taiwan',
    tagline: 'Stage II Continental Expansion — project unified Japan across the Yellow Sea and mainland China.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'japan',
    requiredConquests: ['japan'],
    expandsTo: 'greater_asia',
    expansionPreview: 'Unify East Asia & expand across Central Asia, Southeast Asia, India, and the Indo-Pacific in High-Res.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: 108.0, lonMax: 150.5, latMin: 21.5, latMax: 48.5 },
  },
  {
    id: 'northeast_asia',
    name: 'Northeast Asia & Yellow Sea',
    subtitle: 'Korea, Manchuria, Northern China & Japan',
    tagline: 'Stage II Continental Expansion — lead unified Korea into the Central Plains, Steppe, and Japanese Isles.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'korea',
    requiredConquests: ['korea'],
    expandsTo: 'greater_asia',
    expansionPreview: 'Unify Northeast Asia & expand across Central Asia, Southeast Asia, and India in High-Res.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: 106.5, lonMax: 146.5, latMin: 27.0, latMax: 49.0 },
  },
  {
    id: 'central_mediterranean',
    name: 'Roman Mediterranean & Balkans',
    subtitle: 'Italy, France, Austria, Balkans, Greece & Tunisia',
    tagline: 'Stage II Continental Expansion — march from unified Italy to restore imperial dominion across Mare Nostrum.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'italy',
    requiredConquests: ['italy'],
    expandsTo: 'greater_europe_atlantic',
    expansionPreview: 'Unify the Roman Mediterranean & expand across all Europe, Britain, Greenland, and the Russian steppe in High-Res.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: -2.0, lonMax: 31.5, latMin: 31.5, latMax: 50.2 },
  },
  {
    id: 'north_atlantic_europe',
    name: 'North Atlantic & Europe',
    subtitle: 'Britain, Scotland, Iceland, Greenland, Central & Eastern Europe',
    tagline: 'Stage II Continental Expansion — sail from unified Great Britain across the North Atlantic and deep into Central & Eastern Europe.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'british_isles',
    requiredConquests: ['british_isles'],
    expandsTo: 'greater_europe_atlantic',
    expansionPreview: 'Unify the North Atlantic & expand across all of Europe, the Mediterranean, North Africa, and the Urals in High-Res.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: -46.0, lonMax: 30.0, latMin: 44.5, latMax: 67.0 },
  },
  {
    id: 'eastern_mediterranean',
    name: 'Eastern Mediterranean & Levant',
    subtitle: 'Aegean, Anatolia, Balkans, Black Sea, Levant & Egypt',
    tagline: 'Stage II Continental Expansion — expand from the unified Aegean across the Crossroads of Empires.',
    stage: 2,
    gridW: 200,
    gridH: 125,
    originMapId: 'aegean_sea',
    requiredConquests: ['aegean_sea'],
    expandsTo: 'afro_eurasian_heartland',
    expansionPreview: 'Unify the Levant & expand across Arabia, Persia, Central Asia, India, and the Eastern Steppe in High-Res.',
    aiCount: 10,
    minorCount: 3,
    bounds: { lonMin: 13.0, lonMax: 42.0, latMin: 29.0, latMax: 47.5 },
  },
];

export const SUPER_REGION_MAPS: MapMeta[] = [
  {
    id: 'greater_asia',
    name: 'Greater Asia & Indo-Pacific',
    subtitle: 'East Asia, Central Asia, Southeast Asia & India',
    tagline: 'Stage III High-Resolution Theater (280×175) — push from East Asia across the Silk Road, Indochina, Indonesia, and the Indian Subcontinent.',
    stage: 3,
    gridW: 280,
    gridH: 175,
    requiredConquests: ['east_asian_seas', 'northeast_asia'],
    expandsTo: 'world_atlas',
    expansionPreview: 'Unify Greater Asia & ascend to the Ultra-Resolution World Stage to claim Global Hegemony.',
    aiCount: 12,
    minorCount: 3,
    bounds: { lonMin: 52.0, lonMax: 152.0, latMin: -10.5, latMax: 56.0 },
  },
  {
    id: 'greater_europe_atlantic',
    name: 'Greater Europe & Atlantic Rim',
    subtitle: 'Greenland, Europe to the Urals, Mediterranean & Maghreb',
    tagline: 'Stage III High-Resolution Theater (280×175) — unite the entire European continent, North Atlantic, and Mediterranean basin.',
    stage: 3,
    gridW: 280,
    gridH: 175,
    requiredConquests: ['north_atlantic_europe', 'western_mediterranean', 'central_mediterranean'],
    expandsTo: 'world_atlas',
    expansionPreview: 'Unify Greater Europe & ascend to the Ultra-Resolution World Stage to claim Global Hegemony.',
    aiCount: 12,
    minorCount: 3,
    bounds: { lonMin: -54.0, lonMax: 56.0, latMin: 24.0, latMax: 70.0 },
  },
  {
    id: 'afro_eurasian_heartland',
    name: 'Afro-Eurasian Heartland',
    subtitle: 'Eastern Europe, Persia, Central Asia, Arabia, Nile & India',
    tagline: 'Stage III High-Resolution Theater (280×175) — command the Silk Road and Indian Ocean from the Danube and Nile to Delhi and Samarkand.',
    stage: 3,
    gridW: 280,
    gridH: 175,
    requiredConquests: ['eastern_mediterranean'],
    expandsTo: 'world_atlas',
    expansionPreview: 'Unify the Afro-Eurasian Heartland & ascend to the Ultra-Resolution World Stage to claim Global Hegemony.',
    aiCount: 12,
    minorCount: 3,
    bounds: { lonMin: 10.0, lonMax: 98.0, latMin: 6.0, latMax: 58.0 },
  },
];

export const WORLD_MAPS: MapMeta[] = [
  {
    id: 'world_atlas',
    name: 'The World Stage',
    subtitle: 'Americas, Europe, Africa, Asia & Oceania · Ultra-Res',
    tagline: 'Stage IV Grand Finale (360×210) — carry your hemispheric empire onto the complete global vector atlas.',
    stage: 4,
    gridW: 360,
    gridH: 210,
    requiredConquests: ['greater_asia', 'greater_europe_atlantic', 'afro_eurasian_heartland'],
    aiCount: 13,
    minorCount: 4,
    bounds: { lonMin: -168.0, lonMax: 178.0, latMin: -56.0, latMax: 74.0 },
  },
];

export const ALL_MAPS: MapMeta[] = [
  ...MAPS,
  ...EXPANSION_MAPS,
  ...SUPER_REGION_MAPS,
  ...WORLD_MAPS,
];

export function getMapMeta(id: MapId): MapMeta {
  return ALL_MAPS.find((m) => m.id === id) ?? MAPS[0];
}

export function isMapUnlocked(
  id: MapId,
  conqueredTheaters: MapId[],
  vaultUnlockAll: boolean
): boolean {
  if (vaultUnlockAll) return true;
  const meta = getMapMeta(id);
  if (meta.stage === 1 || !meta.requiredConquests || meta.requiredConquests.length === 0) {
    return true;
  }
  return meta.requiredConquests.some((reqId) => conqueredTheaters.includes(reqId));
}

export function getMapUnlockRequirementText(id: MapId): string | null {
  const meta = getMapMeta(id);
  if (!meta.requiredConquests || meta.requiredConquests.length === 0) return null;
  const names = meta.requiredConquests.map((reqId) => getMapMeta(reqId).name);
  if (names.length === 1) return `Conquer ${names[0]} to unlock`;
  if (names.length === 2) return `Conquer ${names[0]} or ${names[1]} to unlock`;
  return `Conquer ${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]} to unlock`;
}

export function getStageRoman(stage: CampaignStage): string {
  return stage === 1 ? 'I' : stage === 2 ? 'II' : stage === 3 ? 'III' : 'IV';
}

export const DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'squire',
    label: 'Squire',
    summary: 'Relaxed pace · Forgiving rivals and extra opening gold',
    aiGrowthMult: 0.68,
    aiAggression: 0.55,
    aiThinkInterval: 3.3,
    playerStartGold: 260,
    playerStartTroops: 680,
    playerGrowthBonus: 1.15,
    aiDogpileLimit: 1,
    earlyGraceSec: 32,
    warDeclareCountdownSec: 30,
  },
  {
    id: 'lord',
    label: 'Lord',
    summary: 'Balanced challenge · Corridors, garrisons, and pacts decide wars',
    aiGrowthMult: 0.84,
    aiAggression: 0.82,
    aiThinkInterval: 2.4,
    playerStartGold: 215,
    playerStartTroops: 620,
    playerGrowthBonus: 1.05,
    aiDogpileLimit: 2,
    earlyGraceSec: 24,
    warDeclareCountdownSec: 20,
  },
  {
    id: 'sovereign',
    label: 'Sovereign',
    summary: 'Sharp, relentless kingdoms · Winnable with strong micro & diplomacy',
    aiGrowthMult: 0.96,
    aiAggression: 1.05,
    aiThinkInterval: 1.8,
    playerStartGold: 185,
    playerStartTroops: 580,
    playerGrowthBonus: 1.0,
    aiDogpileLimit: 2,
    earlyGraceSec: 16,
    warDeclareCountdownSec: 12,
  },
];

export const PLAYER_COLOR: FactionColor = {
  fill: '#2563EB',
  fillRgb: [37, 99, 235],
  border: '#60A5FA',
  borderRgb: [96, 165, 250],
  text: '#DBEAFE',
};

export const AI_COLORS: FactionColor[] = [
  {
    fill: '#DC2626',
    fillRgb: [220, 38, 38],
    border: '#F87171',
    borderRgb: [248, 113, 113],
    text: '#FEE2E2',
  },
  {
    fill: '#D97706',
    fillRgb: [217, 119, 6],
    border: '#FBBF24',
    borderRgb: [251, 191, 36],
    text: '#FEF3C7',
  },
  {
    fill: '#059669',
    fillRgb: [5, 150, 105],
    border: '#34D399',
    borderRgb: [52, 211, 153],
    text: '#D1FAE5',
  },
  {
    fill: '#7C3AED',
    fillRgb: [124, 58, 237],
    border: '#A78BFA',
    borderRgb: [167, 139, 250],
    text: '#EDE9FE',
  },
  {
    fill: '#0891B2',
    fillRgb: [8, 145, 178],
    border: '#22D3EE',
    borderRgb: [34, 211, 238],
    text: '#CFFAFE',
  },
  {
    fill: '#BE185D',
    fillRgb: [190, 24, 93],
    border: '#F472B6',
    borderRgb: [244, 114, 182],
    text: '#FCE7F3',
  },
  {
    fill: '#EA580C',
    fillRgb: [234, 88, 12],
    border: '#FB923C',
    borderRgb: [251, 146, 60],
    text: '#FFEDD5',
  },
  {
    fill: '#65A30D',
    fillRgb: [101, 163, 13],
    border: '#A3E635',
    borderRgb: [163, 230, 53],
    text: '#ECFCCB',
  },
  {
    fill: '#64748B',
    fillRgb: [100, 116, 139],
    border: '#94A3B8',
    borderRgb: [148, 163, 184],
    text: '#E2E8F0',
  },
  {
    fill: '#9333EA',
    fillRgb: [147, 51, 234],
    border: '#C084FC',
    borderRgb: [192, 132, 252],
    text: '#F3E8FF',
  },
  {
    fill: '#0D9488',
    fillRgb: [13, 148, 136],
    border: '#2DD4BF',
    borderRgb: [45, 212, 191],
    text: '#CCFBF1',
  },
  {
    fill: '#B45309',
    fillRgb: [180, 83, 9],
    border: '#F59E0B',
    borderRgb: [245, 158, 11],
    text: '#FEF3C7',
  },
  {
    fill: '#E11D48',
    fillRgb: [225, 29, 72],
    border: '#FB7185',
    borderRgb: [251, 113, 133],
    text: '#FFE4E6',
  },
  {
    fill: '#4F46E5',
    fillRgb: [79, 70, 229],
    border: '#818CF8',
    borderRgb: [129, 140, 248],
    text: '#E0E7FF',
  },
  {
    fill: '#15803D',
    fillRgb: [21, 128, 61],
    border: '#4ADE80',
    borderRgb: [74, 222, 128],
    text: '#DCFCE7',
  },
  {
    fill: '#C2410C',
    fillRgb: [194, 65, 12],
    border: '#FDBA74',
    borderRgb: [253, 186, 116],
    text: '#FFEDD5',
  },
  {
    fill: '#0284C7',
    fillRgb: [2, 132, 199],
    border: '#38BDF8',
    borderRgb: [56, 189, 248],
    text: '#E0F2FE',
  },
];

export const REGIONAL_KINGDOM_NAMES: Record<MapId, string[]> = {
  iberian_strait: [
    'Kingdom of Castile',
    'Crown of Aragon',
    'County of Portugal',
    'Emirate of Granada',
    'Kingdom of Navarre',
    'Marinid Sultanate',
    'Duchy of Leon',
    'Taifa of Valencia',
    'Freehold of Tangier',
    'Kingdom of Galicia',
    'Taifa of Seville',
    'County of Barcelona',
    'Emirate of Badajoz',
  ],
  japan: [
    'Clan Oda',
    'Clan Takeda',
    'Clan Shimazu',
    'Clan Date',
    'Clan Mori',
    'Clan Uesugi',
    'Clan Chosokabe',
    'Clan Hojo',
    'Clan Matsumae',
    'Clan Tokugawa',
    'Clan Otomo',
    'Clan Ashikaga',
    'Clan Imagawa',
  ],
  korea: [
    'Kingdom of Goryeo',
    'Kingdom of Silla',
    'Kingdom of Baekje',
    'Crown of Goguryeo',
    'Joseon Dynasty',
    'Confederacy of Gaya',
    'Kingdom of Tamna',
    'March of Balhae',
    'Lords of Gangwon',
    'Duchy of Chungcheong',
    'March of Hamgyong',
    'Clan of Jeonju',
    'House of Andong',
  ],
  italy: [
    'Republic of Venice',
    'Duchy of Milan',
    'Republic of Florence',
    'Papal States',
    'Kingdom of Naples',
    'Kingdom of Sicily',
    'Republic of Genoa',
    'Duchy of Savoy',
    'Giudicato of Arborea',
    'Duchy of Ferrara',
    'Republic of Siena',
    'Marquisate of Mantua',
    'Duchy of Urbino',
  ],
  british_isles: [
    'Kingdom of Wessex',
    'Kingdom of Scotland',
    'Kingdom of Mercia',
    'Kingdom of Northumbria',
    'Principality of Gwynedd',
    'Earldom of East Anglia',
    'Duchy of Cornwall',
    'Lordship of the Isles',
    'March of Strathclyde',
    'Kingdom of Kent',
    'Earldom of York',
    'Principality of Deheubarth',
    'Kingdom of Fife',
  ],
  aegean_sea: [
    'Despotate of Morea',
    'Empire of Nicaea',
    'Duchy of Athens',
    'League of Crete',
    'Kingdom of Macedon',
    'Beylik of Aydin',
    'Knights of Rhodes',
    'Duchy of the Archipelago',
    'Principality of Epirus',
    'Beylik of Saruhan',
    'Republic of Chios',
    'Duchy of Thessaly',
    'March of Thrace',
  ],
  western_mediterranean: [
    'Kingdom of France',
    'Holy Roman Empire',
    'Republic of Venice',
    'Papal States',
    'Kingdom of England',
    'Hafsid Caliphate',
    'Kingdom of Naples',
    'Duchy of Burgundy',
    'Duchy of Savoy',
    'Zayyanid Sultanate',
    'Swiss Confederacy',
    'Republic of Genoa',
    'Kingdom of Sicily',
  ],
  east_asian_seas: [
    'Ming Empire',
    'Joseon Dynasty',
    'Jianzhou Jurchens',
    'Wu Coastal League',
    'Shandong Admiralty',
    'Liaodong Viceroyalty',
    'Kingdom of Ryukyu',
    'Kingdom of Formosa',
    'Manchurian Banners',
    'Southern Song Remnant',
    'Yue Confederacy',
    'Amur Khaganate',
    'Sakhalin Clans',
  ],
  northeast_asia: [
    'Ming Dynasty',
    'Ashikaga Shogunate',
    'Jianzhou Jurchens',
    'Northern Yuan',
    'Clan Shimazu',
    'Clan Mori',
    'Liaodong March',
    'Shandong Marches',
    'Khalkha Horde',
    'Bohai Fleet',
    'Central Plains League',
    'Haixi Jurchens',
    'Clan Date',
  ],
  central_mediterranean: [
    'Ottoman Empire',
    'Archduchy of Austria',
    'Kingdom of Hungary',
    'Kingdom of France',
    'Crown of Aragon',
    'Hafsid Tunisia',
    'Kingdom of Serbia',
    'Despotate of Morea',
    'Swiss Confederacy',
    'Principality of Wallachia',
    'Duchy of Bavaria',
    'Republic of Ragusa',
    'Beylik of Aydin',
  ],
  north_atlantic_europe: [
    'Kingdom of France',
    'Holy Roman Empire',
    'Kingdom of Poland',
    'Grand Duchy of Lithuania',
    'Kalmar Union',
    'Kingdom of Ireland',
    'Republic of Novgorod',
    'Kingdom of Bohemia',
    'Kingdom of Hungary',
    'Teutonic Order',
    'Commonwealth of Iceland',
    'Duchy of Burgundy',
    'Norse Greenlanders',
  ],
  eastern_mediterranean: [
    'Mamluk Sultanate',
    'Kingdom of Hungary',
    'Crimean Khanate',
    'Kingdom of Naples',
    'Aq Qoyunlu',
    'Principality of Wallachia',
    'Kingdom of Serbia',
    'Republic of Venice',
    'Empire of Trebizond',
    'Principality of Moldavia',
    'Karamanid Beylik',
    'Kingdom of Cyprus',
    'Knights Hospitaller',
  ],
  greater_asia: [
    'Timurid Empire',
    'Delhi Sultanate',
    'Vijayanagara Empire',
    'Majapahit Thalassocracy',
    'Ayutthaya Kingdom',
    'Dai Viet Empire',
    'Chagatai Khanate',
    'Oirat Confederation',
    'Kingdom of Ava',
    'Bengal Sultanate',
    'Malacca Sultanate',
    'Tibetan High Kingdom',
    'Khmer Crown',
    'Kingdom of Tondo',
    'Uzbek Khanate',
  ],
  greater_europe_atlantic: [
    'Grand Duchy of Moscow',
    'Ottoman Empire',
    'Kingdom of France',
    'Holy Roman Empire',
    'Polish-Lithuanian Union',
    'Kalmar Union',
    'Crown of Castile',
    'Kingdom of England',
    'Mamluk Sultanate',
    'Kingdom of Hungary',
    'Republic of Venice',
    'Golden Horde',
    'Marinid Morocco',
    'Republic of Novgorod',
    'Commonwealth of Iceland',
  ],
  afro_eurasian_heartland: [
    'Timurid Persia',
    'Delhi Sultanate',
    'Mamluk Egypt',
    'Grand Duchy of Moscow',
    'Ethiopian Empire',
    'Golden Horde',
    'Vijayanagara Crown',
    'Kingdom of Hungary',
    'Polish-Lithuanian Union',
    'Sharifate of Mecca',
    'Sultanate of Oman',
    'Uzbek Khanate',
    'Kingdom of Georgia',
    'Bahmani Sultanate',
    'Sultanate of Gujarat',
  ],
  world_atlas: [
    'Ming Empire',
    'Ottoman Empire',
    'Holy Roman Empire',
    'Kingdom of France',
    'Crown of Castile',
    'Inca Tawantinsuyu',
    'Aztec Triple Alliance',
    'Grand Duchy of Moscow',
    'Mamluk Sultanate',
    'Delhi Sultanate',
    'Songhai Empire',
    'Ethiopian Empire',
    'Majapahit Empire',
    'Timurid Empire',
    'Ashikaga Shogunate',
    'Iroquois Confederacy',
    'Kingdom of Kongo',
  ],
};
