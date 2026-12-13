import type {
  AIPersonality,
  Coalition,
  DifficultyConfig,
  DiplomaticAlliance,
  DiplomaticPact,
  DiplomaticPairState,
  GrudgeEntry,
  GrowthEra,
  Offensive,
  Regiment,
  RegimentClass,
  RegimentStance,
  ResourceNode,
  Structure,
  TerrainType,
} from '../types';

export type AiPosture =
  | 'EXPAND_NEUTRAL'
  | 'DEFEND'
  | 'PREPARE_WAR'
  | 'ATTACK'
  | 'RAID'
  | 'CONSOLIDATE';

export interface PersonalityWeights {
  warAggression: number; // Base propensity to initiate wars
  opportunism: number; // Weight on troop ratio advantage
  greed: number; // Weight on target economic value (towns, nodes)
  defenseRespect: number; // How strongly forts/terrain/garrisons deter attacking
  relationWeight: number; // How strongly relations & grudges shift target scores
  fortPriority: number; // Priority for building border Forts
  garrisonPriority: number; // Priority for building forward Garrisons
  portPriority: number; // Priority for Coastal Ports & fleets
  defensivePosture: number; // Readiness to recall/entrench regiments on threatened fronts
  coastRaidBias: number; // Preference for coastal/caravan-rich targets & cavalry raids
  canBetray: boolean; // Hard rule: Diplomat = false
  betrayalThreshold: number; // Relation threshold below which betrayal is considered
  warExhaustionTolerance: number; // Exhaustion level before offering/accepting peace
  allianceDesire: number; // Readiness to form alliances
  defensiveAllianceBias: number; // Preference for defensive alliances when threatened
  coalitionOrganizeBias: number; // Readiness to form/join anti-threat coalitions
  claimBeforeWarChance: number; // Chance to fabricate claim before declaring war
  targetCommitSec: number; // Minimum commitment duration once a target is chosen
  maxForts: number;
  maxGarrisons: number;
  maxPorts: number;
  fleetLaunchChance: number;
  preferredUnitMix: readonly [RegimentClass, RegimentClass, RegimentClass];
}

export interface AiRealmMemory {
  realmId: number;
  committedTargetId: number | null;
  commitExpiresAtSec: number;
  posture: AiPosture;
  intentFocusX: number | null;
  intentFocusY: number | null;
  intentSummary: string;
  lastWarnedTargetId: number | null;
  lastWarningAtSec: number;
}

export interface AiOwnBorderCell {
  idx: number;
  x: number;
  y: number;
  foreignOwnerId: number;
  terrain: TerrainType;
}

export interface AiCachedBorderSummary {
  borderLen: number;
  avgDefenseMult: number;
  fortCoverage: number;
  weakestCellIdx: number;
  weakestScore: number;
  centroidX: number;
  centroidY: number;
}

export interface AiRealmSnapshot {
  id: number;
  name: string;
  isPlayer: boolean;
  isMinor: boolean;
  personality: AIPersonality;
  troops: number;
  maxTroops: number;
  gold: number;
  influence: number;
  tileCount: number;
  capitalIdx: number;
  centroidX: number;
  centroidY: number;
  alive: boolean;
  caravanIncomePerMin: number;
  seaTradeIncomePerMin: number;
  stability: number;
  recentConqueredTiles: number;
}

export interface AiWorldSnapshot {
  gridW: number;
  gridH: number;
  totalLandTiles: number;
  elapsedSec: number;
  isDemo: boolean;
  isTutorialMode: boolean;
  eraId: GrowthEra;
  diffConfig: DifficultyConfig;
  inGracePeriod: boolean;
  realms: AiRealmSnapshot[];
  realmsById: Map<number, AiRealmSnapshot>;
  structures: readonly Structure[];
  regiments: readonly Regiment[];
  offensives: readonly Offensive[];
  pacts: readonly DiplomaticPact[];
  alliances: readonly DiplomaticAlliance[];
  coalitions: readonly Coalition[];
  diplomaticPairs: ReadonlyMap<string, DiplomaticPairState>;
  relations: ReadonlyMap<string, number>;
  claims: ReadonlyMap<string, number>;
  grudges: readonly GrudgeEntry[];
  resourceNodes: readonly ResourceNode[];
  terrain: Uint8Array;
  isCoast: Uint8Array;
  owner: Uint8Array;
  fortOwnerMask: Uint8Array;
  neighborsByRealm: ReadonlyMap<number, Set<number>>;
  neutralBordersByRealm: ReadonlyMap<number, number[]>;
  rivalBordersByPair: ReadonlyMap<string, number[]>;
  ownBorderCellsByRealm: ReadonlyMap<number, AiOwnBorderCell[]>;
  ownCoastCellsByRealm?: ReadonlyMap<number, number[]>;
  ownLandSampleByRealm?: ReadonlyMap<number, number[]>;
  pairDefenseSummary: ReadonlyMap<string, AiCachedBorderSummary>;
  threatScores: ReadonlyMap<number, number>;
  hostileToPlayerIds: Set<number>;
  memories: ReadonlyMap<number, AiRealmMemory>;
}

export type AiIntentAction =
  | { type: 'MUSTER_REGIMENT'; unitClass: RegimentClass; x: number; y: number; allocationPct: number }
  | { type: 'BUILD_STRUCTURE'; structureType: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST'; x: number; y: number; allocationPct?: number }
  | { type: 'LAUNCH_FLEET'; portId: number; targetX: number; targetY: number; allocationPct: number }
  | { type: 'ORDER_REGIMENT'; regimentId: number; targetX: number; targetY: number; stance?: RegimentStance }
  | { type: 'ENTRENCH_REGIMENT'; regimentId: number }
  | { type: 'LAUNCH_ATTACK'; targetX: number; targetY: number; allocationPct: number; isFocused: boolean; targetOwnerId: number }
  | { type: 'DECLARE_WAR'; targetRealmId: number; focusX?: number; focusY?: number }
  | { type: 'OFFER_PEACE'; targetRealmId: number }
  | { type: 'BREAK_PACT'; pactId: number; targetRealmId: number }
  | { type: 'RENEW_PACT'; pactId: number; targetRealmId: number }
  | { type: 'PROPOSE_PACT'; targetRealmId: number }
  | { type: 'PROPOSE_ALLIANCE'; targetRealmId: number }
  | { type: 'BREAK_ALLIANCE'; allianceId: number; targetRealmId: number }
  | { type: 'FABRICATE_CLAIM'; targetRealmId: number }
  | { type: 'ORGANIZE_COALITION'; targetRealmId: number; memberIds: number[] }
  | { type: 'UPDATE_MEMORY'; memory: AiRealmMemory };
