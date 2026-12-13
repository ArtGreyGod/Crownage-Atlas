import { describe, it, expect } from 'vitest';
import {
  ALLIANCE_MIN_RELATION,
  COALITION_DOGPILE_MULT,
  DIFFICULTIES,
  SOFT_DOGPILE_MULT,
  TerrainType,
} from '../../types';
import { createSeededRng } from '../rng';
import {
  computeCoalitionFearScore,
  scoreAttackTarget,
  scoreBuildSpot,
  shouldAcceptAlliance,
  shouldAcceptPact,
  shouldAcceptPeace,
  shouldBetrayPact,
  shouldJoinOffensiveWar,
} from '../scoring';
import type { AiCachedBorderSummary, AiRealmSnapshot, AiWorldSnapshot } from '../types';

function makeRealm(overrides: Partial<AiRealmSnapshot> & { id: number }): AiRealmSnapshot {
  return {
    name: `Realm ${overrides.id}`,
    isPlayer: overrides.id === 1,
    isMinor: false,
    personality: 'Expansionist',
    troops: 600,
    maxTroops: 1200,
    gold: 200,
    influence: 50,
    tileCount: 180,
    capitalIdx: 5 * 20 + 5,
    centroidX: 5,
    centroidY: 5,
    alive: true,
    caravanIncomePerMin: 20,
    seaTradeIncomePerMin: 10,
    stability: 80,
    recentConqueredTiles: 0,
    ...overrides,
  };
}

function makeSnapshot(overrides?: Partial<AiWorldSnapshot>): AiWorldSnapshot {
  const gridW = 24;
  const gridH = 24;
  const terrain = new Uint8Array(gridW * gridH).fill(TerrainType.Plains);
  const isCoast = new Uint8Array(gridW * gridH);
  const owner = new Uint8Array(gridW * gridH);
  const fortOwnerMask = new Uint8Array(gridW * gridH);

  const player = makeRealm({ id: 1, name: 'Player', isPlayer: true, centroidX: 6, centroidY: 12 });
  const exp = makeRealm({ id: 2, name: 'Expansionist', personality: 'Expansionist', troops: 900, centroidX: 12, centroidY: 12 });
  const fort = makeRealm({ id: 3, name: 'Fortifier', personality: 'Fortifier', troops: 500, centroidX: 18, centroidY: 12 });
  const dipl = makeRealm({ id: 4, name: 'Diplomat', personality: 'Diplomat', troops: 650, centroidX: 12, centroidY: 18 });

  const realms = [player, exp, fort, dipl];
  const realmsById = new Map(realms.map((r) => [r.id, r]));

  const defaultDiff = DIFFICULTIES.find((d) => d.id === 'lord')!;

  return {
    gridW,
    gridH,
    totalLandTiles: gridW * gridH,
    elapsedSec: 120,
    isDemo: false,
    isTutorialMode: false,
    eraId: 'OPENING',
    diffConfig: defaultDiff,
    inGracePeriod: false,
    realms,
    realmsById,
    structures: [],
    regiments: [],
    offensives: [],
    pacts: [],
    alliances: [],
    coalitions: [],
    diplomaticPairs: new Map(),
    relations: new Map(),
    claims: new Map(),
    grudges: [],
    resourceNodes: [],
    terrain,
    isCoast,
    owner,
    fortOwnerMask,
    neighborsByRealm: new Map([
      [1, new Set([2])],
      [2, new Set([1, 3, 4])],
      [3, new Set([2])],
      [4, new Set([2])],
    ]),
    neutralBordersByRealm: new Map(),
    rivalBordersByPair: new Map(),
    ownBorderCellsByRealm: new Map(),
    pairDefenseSummary: new Map(),
    threatScores: new Map(),
    hostileToPlayerIds: new Set(),
    memories: new Map(),
    ...overrides,
  };
}

describe('AI scoring utilities', () => {
  it('reduces target score for fortified and highland borders', () => {
    const borderSoft: AiCachedBorderSummary = {
      borderLen: 12,
      avgDefenseMult: 1.0,
      fortCoverage: 0,
      weakestCellIdx: 0,
      weakestScore: 1,
      centroidX: 10,
      centroidY: 12,
    };
    const borderHard: AiCachedBorderSummary = {
      ...borderSoft,
      avgDefenseMult: 1.65,
      fortCoverage: 0.85,
    };

    const snapSoft = makeSnapshot({
      pairDefenseSummary: new Map([['2:1', borderSoft]]),
    });
    const snapHard = makeSnapshot({
      pairDefenseSummary: new Map([['2:1', borderHard]]),
    });

    const exp = snapSoft.realmsById.get(2)!;
    const player = snapSoft.realmsById.get(1)!;
    const resSoft = scoreAttackTarget(snapSoft, exp, player, false);
    const resHard = scoreAttackTarget(snapHard, exp, player, false);

    expect(resSoft).not.toBeNull();
    expect(resHard).not.toBeNull();
    expect(resHard!.score).toBeLessThan(resSoft!.score);
  });

  it('blocks non-war targeting of cordial targets and boosts hostile targets', () => {
    const cordialSnap = makeSnapshot({
      relations: new Map([['2:1', 40]]),
    });
    const hostileSnap = makeSnapshot({
      relations: new Map([['2:1', -50]]),
    });
    const neutralSnap = makeSnapshot({
      relations: new Map([['2:1', 0]]),
    });

    const exp = cordialSnap.realmsById.get(2)!;
    const player = cordialSnap.realmsById.get(1)!;

    expect(scoreAttackTarget(cordialSnap, exp, player, false)).toBeNull();
    const resNeutral = scoreAttackTarget(neutralSnap, exp, player, false);
    const resHostile = scoreAttackTarget(hostileSnap, exp, player, false);
    expect(resNeutral).not.toBeNull();
    expect(resHostile).not.toBeNull();
    expect(resHostile!.score).toBeGreaterThan(resNeutral!.score);
  });

  it('applies target commitment hysteresis bonus (1.55x) to committed target', () => {
    const baseSnap = makeSnapshot();
    const exp = baseSnap.realmsById.get(2)!;
    const target = makeRealm({ id: 3, troops: 550 });
    const baseRes = scoreAttackTarget(baseSnap, exp, target, false);

    const committedSnap = makeSnapshot({
      memories: new Map([
        [
          2,
          {
            realmId: 2,
            committedTargetId: 3,
            commitExpiresAtSec: 200,
            posture: 'PREPARE_WAR',
            intentFocusX: 12,
            intentFocusY: 12,
            intentSummary: 'Target locked',
            lastWarnedTargetId: null,
            lastWarningAtSec: -999,
          },
        ],
      ]),
    });
    const committedRes = scoreAttackTarget(committedSnap, exp, target, false);

    expect(baseRes).not.toBeNull();
    expect(committedRes).not.toBeNull();
    expect(committedRes!.score / baseRes!.score).toBeCloseTo(1.55, 2);
  });

  it('enforces soft dogpile multiplier (1.6^extra normal, 1.3^extra coalition)', () => {
    const lord = DIFFICULTIES.find((d) => d.id === 'lord')!; // aiDogpileLimit = 2
    const attacker = makeRealm({ id: 5, personality: 'Expansionist', troops: 1100 });
    const player = makeRealm({ id: 1, isPlayer: true, troops: 600 });

    const baseSnap = makeSnapshot({
      diffConfig: lord,
      realms: [player, attacker],
      realmsById: new Map([
        [1, player],
        [5, attacker],
      ]),
      hostileToPlayerIds: new Set([2, 3]), // Reached limit = 2 -> extra = 1
    });

    const coalSnap = makeSnapshot({
      diffConfig: lord,
      realms: [player, attacker],
      realmsById: new Map([
        [1, player],
        [5, attacker],
      ]),
      hostileToPlayerIds: new Set([2, 3]),
      coalitions: [
        {
          id: 90,
          targetRealmId: 1,
          leaderRealmId: 5,
          memberRealmIds: [5, 6],
          formedAtSec: 100,
          threatScore: 60,
          announced: true,
        },
      ],
    });

    const normalRes = scoreAttackTarget(baseSnap, attacker, player, false);
    const belowLimitSnap = makeSnapshot({
      diffConfig: lord,
      realms: [player, attacker],
      realmsById: new Map([
        [1, player],
        [5, attacker],
      ]),
      hostileToPlayerIds: new Set([2]), // Below limit = 2 -> extra = 0
    });
    const belowRes = scoreAttackTarget(belowLimitSnap, attacker, player, false);

    expect(belowRes).not.toBeNull();
    // 1.83 ratio fails normal dogpile cap? Let's verify exact math or minAdvantage scaling
    if (normalRes) {
      expect(normalRes.minAdvantage / belowRes!.minAdvantage).toBeCloseTo(SOFT_DOGPILE_MULT, 2);
    } else {
      // If null due to advantage < minAdv, check with higher troop count
      const strongAttacker = makeRealm({ id: 5, personality: 'Expansionist', troops: 2000 });
      const rBelow = scoreAttackTarget(belowLimitSnap, strongAttacker, player, false)!;
      const rNormal = scoreAttackTarget(baseSnap, strongAttacker, player, false)!;
      expect(rNormal.minAdvantage / rBelow.minAdvantage).toBeCloseTo(SOFT_DOGPILE_MULT, 2);
    }

    const strongCoalAttacker = makeRealm({ id: 5, personality: 'Expansionist', troops: 2000 });
    const coalRes = scoreAttackTarget(coalSnap, strongCoalAttacker, player, false)!;
    // Note coalition reduces base minAdv by *0.72 and adds COALITION_DOGPILE_MULT (1.3)
    const coalNoHostiles = makeSnapshot({
      ...coalSnap,
      hostileToPlayerIds: new Set(),
    });
    const coalBelow = scoreAttackTarget(coalNoHostiles, strongCoalAttacker, player, false)!;
    expect(coalRes.minAdvantage / coalBelow.minAdvantage).toBeCloseTo(COALITION_DOGPILE_MULT, 2);
  });

  it('respects shouldBetrayPact hard rule for Diplomat and Expansionist negative relation gate', () => {
    const partner = makeRealm({ id: 1, isPlayer: true, troops: 400 });
    const diplomat = makeRealm({ id: 4, personality: 'Diplomat', troops: 1200 });
    const expansionist = makeRealm({ id: 2, personality: 'Expansionist', troops: 1200 });

    const snapHostile = makeSnapshot({
      relations: new Map([
        ['4:1', -80],
        ['2:1', -10],
      ]),
    });
    expect(shouldBetrayPact(snapHostile, diplomat, partner, 40)).toBe(false);
    expect(shouldBetrayPact(snapHostile, expansionist, partner, 40)).toBe(true);

    const snapCordial = makeSnapshot({
      relations: new Map([['2:1', 15]]),
    });
    expect(shouldBetrayPact(snapCordial, expansionist, partner, 40)).toBe(false);
    // RemainingSec >= 100 prevents premature betrayal right after signing
    expect(shouldBetrayPact(snapHostile, expansionist, partner, 150)).toBe(false);
  });

  it('evaluates pact, alliance, peace, and offensive call acceptance gates', () => {
    const player = makeRealm({ id: 1, isPlayer: true, troops: 700 });
    const fortifier = makeRealm({ id: 3, personality: 'Fortifier', troops: 500 });
    const expansionist = makeRealm({ id: 2, personality: 'Expansionist', troops: 700 });

    expect(shouldAcceptPact(player, fortifier, 10, false, false).ok).toBe(true);
    expect(shouldAcceptPact(player, expansionist, -60, false, false).ok).toBe(false);
    expect(shouldAcceptPact(player, expansionist, -60, false, true).ok).toBe(true);

    expect(shouldAcceptAlliance(player, fortifier, ALLIANCE_MIN_RELATION - 5, true, false).ok).toBe(false);
    expect(shouldAcceptAlliance(player, fortifier, ALLIANCE_MIN_RELATION + 10, true, false).ok).toBe(true);

    // Fortifier makes peace much sooner than Expansionist
    expect(shouldAcceptPeace(fortifier, 45, 20, 1.0, false)).toBe(true);
    expect(shouldAcceptPeace(expansionist, 45, 20, 1.0, false)).toBe(false);
    expect(shouldAcceptPeace(expansionist, 82, 20, 1.0, false)).toBe(true);

    const snap = makeSnapshot({
      relations: new Map([['3:2', -45]]),
    });
    expect(shouldJoinOffensiveWar(snap, fortifier, expansionist, false)).toBe(true);
  });

  it('prefers placing frontline Forts on hostile Highland borders over interior Plains', () => {
    const gridW = 20;
    const gridH = 20;
    const terrain = new Uint8Array(gridW * gridH).fill(TerrainType.Plains);
    const highlandIdx = 10 * gridW + 14;
    terrain[highlandIdx] = TerrainType.Highlands;

    const borders = [
      { x: 6, y: 10, idx: 10 * gridW + 6, foreignOwnerId: 0, terrain: TerrainType.Plains },
      { x: 14, y: 10, idx: highlandIdx, foreignOwnerId: 1, terrain: TerrainType.Highlands },
    ];
    const exp = makeRealm({ id: 2, centroidX: 10, centroidY: 10 });
    const snap = makeSnapshot({
      gridW,
      gridH,
      terrain,
      diplomaticPairs: new Map([
        [
          '1:2',
          {
            realmA: 1,
            realmB: 2,
            state: 'WAR',
            declaredByRealmId: 2,
            countdownSec: 0,
            warDurationSec: 20,
            warExhaustionA: 5,
            warExhaustionB: 5,
            truceRemainingSec: 0,
            truceReason: null,
            hadClaimOnDeclare: false,
            peaceOfferFromId: null,
            peaceOfferCooldownSec: 0,
          },
        ],
      ]),
      ownBorderCellsByRealm: new Map([[2, borders]]),
    });

    const spot = scoreBuildSpot(snap, exp, 'FORT', createSeededRng(7));
    expect(spot).toEqual({ x: 14, y: 10 });
  });

  it('computes coalition fear above threshold only for fearful neighbors of high-threat targets', () => {
    const threatTarget = makeRealm({ id: 1, isPlayer: true, centroidX: 10, centroidY: 10 });
    const diplomat = makeRealm({ id: 4, personality: 'Diplomat', centroidX: 14, centroidY: 10 });
    const snap = makeSnapshot({
      threatScores: new Map([[1, 68]]),
      relations: new Map([['4:1', -30]]),
      neighborsByRealm: new Map([[4, new Set([1])]]),
    });

    const fear = computeCoalitionFearScore(snap, diplomat, threatTarget);
    expect(fear).toBeGreaterThan(22);

    const lowThreatSnap = makeSnapshot({
      threatScores: new Map([[1, 20]]),
      relations: new Map([['4:1', -30]]),
      neighborsByRealm: new Map([[4, new Set([1])]]),
    });
    expect(computeCoalitionFearScore(lowThreatSnap, diplomat, threatTarget)).toBe(0);
  });
});
