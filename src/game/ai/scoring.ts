import {
  ALLIANCE_MIN_RELATION,
  COALITION_DOGPILE_MULT,
  FORT_RADIUS,
  SOFT_DOGPILE_MULT,
  TerrainType,
} from '../types';
import type { DiplomaticPairState } from '../types';
import { getPersonalityWeights } from './personalities';
import type { Rng } from './rng';
import type {
  AiCachedBorderSummary,
  AiRealmSnapshot,
  AiWorldSnapshot,
} from './types';

export function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function relationKey(fromId: number, toId: number): string {
  return `${fromId}:${toId}`;
}

export function getSnapshotRelation(snapshot: AiWorldSnapshot, fromId: number, toId: number): number {
  return snapshot.relations.get(relationKey(fromId, toId)) ?? 0;
}

export function getSnapshotClaimSec(snapshot: AiWorldSnapshot, claimerId: number, targetId: number): number {
  return snapshot.claims.get(relationKey(claimerId, targetId)) ?? 0;
}

export function getSnapshotGrudgeSum(snapshot: AiWorldSnapshot, fromId: number, againstId: number): number {
  let sum = 0;
  for (const g of snapshot.grudges) {
    if (g.fromRealmId === fromId && g.againstRealmId === againstId && g.remainingSec > 0) {
      sum += g.severity;
    }
  }
  return sum;
}

export function getSnapshotPairState(
  snapshot: AiWorldSnapshot,
  a: number,
  b: number
): DiplomaticPairState | undefined {
  return snapshot.diplomaticPairs.get(pairKey(a, b));
}

export function isCoalitionMemberPair(
  snapshot: AiWorldSnapshot,
  a: number,
  b: number
): boolean {
  return snapshot.coalitions.some(
    (c) => c.memberRealmIds.includes(a) && c.memberRealmIds.includes(b)
  );
}

export function getCoalitionTargeting(
  snapshot: AiWorldSnapshot,
  memberId: number,
  targetId: number
) {
  return snapshot.coalitions.find(
    (c) => c.targetRealmId === targetId && c.memberRealmIds.includes(memberId)
  );
}

export function hasBlockingAgreement(snapshot: AiWorldSnapshot, a: number, b: number): boolean {
  const pact = snapshot.pacts.some(
    (p) => (p.realmA === a && p.realmB === b) || (p.realmA === b && p.realmB === a)
  );
  if (pact) return true;
  const alliance = snapshot.alliances.some(
    (al) => (al.realmA === a && al.realmB === b) || (al.realmA === b && al.realmB === a)
  );
  if (alliance) return true;
  return isCoalitionMemberPair(snapshot, a, b);
}

export interface TargetScoreResult {
  targetId: number;
  score: number;
  advantage: number;
  minAdvantage: number;
  borderSummary: AiCachedBorderSummary | undefined;
}

/**
 * Multi-factor utility scoring for selecting which bordering realm to declare war on or attack.
 */
export function scoreAttackTarget(
  snapshot: AiWorldSnapshot,
  attacker: AiRealmSnapshot,
  target: AiRealmSnapshot,
  isAlreadyAtWar: boolean
): TargetScoreResult | null {
  if (!target.alive || target.id === attacker.id) return null;
  if (target.isPlayer && snapshot.isTutorialMode) return null;
  if (target.isPlayer && snapshot.inGracePeriod && !isAlreadyAtWar) return null;

  const pair = getSnapshotPairState(snapshot, attacker.id, target.id);
  if (!isAlreadyAtWar) {
    if (hasBlockingAgreement(snapshot, attacker.id, target.id)) return null;
    if (pair) {
      if (pair.state === 'TRUCE') return null;
      // Allow counter-attacking an aggressor during their DECLARED countdown, but block duplicate self-declare
      if (pair.state === 'DECLARED' && pair.declaredByRealmId === attacker.id) return null;
    }
  }

  const weights = getPersonalityWeights(attacker.personality);
  const pairSummary = snapshot.pairDefenseSummary.get(`${attacker.id}:${target.id}`);
  const advantage = attacker.troops / Math.max(90, target.troops);

  // Base minimum advantage scaled by personality aggression & difficulty
  let minAdv = (1.36 / Math.max(0.4, weights.warAggression)) / Math.max(0.45, snapshot.diffConfig.aiAggression);
  if (isAlreadyAtWar) {
    minAdv *= 0.72; // Continue prosecuting active wars more readily
  }

  const rel = getSnapshotRelation(snapshot, attacker.id, target.id);
  const grudge = getSnapshotGrudgeSum(snapshot, attacker.id, target.id);
  const coalition = getCoalitionTargeting(snapshot, attacker.id, target.id);
  const inCoalitionVsTarget = Boolean(coalition);

  // Relation modifier: friendly targets require much bigger advantage; hostile/grudge lowers bar
  if (!isAlreadyAtWar) {
    if (rel >= 35 && grudge < 12) return null; // Cordial realms don't randomly backstab
    minAdv *= Math.max(0.75, 1 + (rel / 120) * weights.relationWeight - grudge * 0.008);
  }

  let effectiveAdvantage = advantage;
  if (coalition) {
    // Coalition members coordinate against a dominant target using combined coalition strength
    let coalitionTroops = 0;
    for (const mId of coalition.memberRealmIds) {
      const m = snapshot.realmsById.get(mId);
      if (m && m.alive) coalitionTroops += m.troops;
    }
    const pooledAdvantage = coalitionTroops / Math.max(90, target.troops);
    effectiveAdvantage = Math.max(advantage, pooledAdvantage * 0.72);
    minAdv = Math.min(minAdv * 0.72, 0.9 / Math.max(0.45, snapshot.diffConfig.aiAggression));
  }

  // Soft dogpile limit on the player for new wars/declarations
  if (target.isPlayer && !isAlreadyAtWar && !snapshot.hostileToPlayerIds.has(attacker.id)) {
    const activeCount = snapshot.hostileToPlayerIds.size;
    if (activeCount >= snapshot.diffConfig.aiDogpileLimit) {
      const extra = activeCount - snapshot.diffConfig.aiDogpileLimit + 1;
      const mult = inCoalitionVsTarget ? COALITION_DOGPILE_MULT : SOFT_DOGPILE_MULT;
      minAdv *= Math.pow(mult, extra);
    }
  }

  if (effectiveAdvantage < minAdv) return null;

  // Target economic & strategic value
  let targetTowns = 0;
  let targetPorts = 0;
  let targetGarrisonsNear = 0;
  for (const s of snapshot.structures) {
    if (s.ownerId !== target.id) continue;
    if (s.type === 'TOWN' || s.type === 'CAPITAL') targetTowns++;
    else if (s.type === 'PORT') targetPorts++;
    else if (s.type === 'GARRISON' && pairSummary) {
      if (Math.hypot(s.x - pairSummary.centroidX, s.y - pairSummary.centroidY) < 16) {
        targetGarrisonsNear++;
      }
    }
  }

  let targetNodes = 0;
  for (const n of snapshot.resourceNodes) {
    if (snapshot.owner[n.y * snapshot.gridW + n.x] === target.id) targetNodes++;
  }

  const avgDef = pairSummary?.avgDefenseMult ?? 1.1;
  const fortCov = pairSummary?.fortCoverage ?? 0;
  const borderLen = pairSummary?.borderLen ?? 6;
  const defenseFactor = Math.max(
    0.35,
    1 + (avgDef - 1) * 0.9 * weights.defenseRespect + fortCov * 0.65 * weights.defenseRespect + targetGarrisonsNear * 0.25 * weights.defenseRespect
  );

  const econValue =
    1 +
    Math.min(1.2, targetTowns * 0.14 + targetNodes * 0.22) * weights.greed +
    (targetPorts * 0.15 + (target.caravanIncomePerMin / 140) * 0.25 + (target.seaTradeIncomePerMin / 140) * 0.25) *
      weights.coastRaidBias;

  const relationScoreMult = Math.max(
    0.45,
    1 + ((-rel) / 100) * 0.45 * weights.relationWeight + grudge * 0.014
  );

  const mem = snapshot.memories.get(attacker.id);
  const commitmentBonus =
    mem && mem.committedTargetId === target.id && snapshot.elapsedSec < mem.commitExpiresAtSec
      ? 1.55
      : 1.0;

  const coalitionBonus = inCoalitionVsTarget ? 1.85 : 1.0;
  const contactBonus = Math.min(1.4, 0.8 + borderLen / 45);
  const warBonus = isAlreadyAtWar ? 1.45 : 1.0;
  const claimBonus = getSnapshotClaimSec(snapshot, attacker.id, target.id) > 0 ? 1.3 : 1.0;

  const score =
    ((Math.pow(advantage, weights.opportunism) * econValue * relationScoreMult * contactBonus) /
      defenseFactor) *
    commitmentBonus *
    coalitionBonus *
    warBonus *
    claimBonus;

  return {
    targetId: target.id,
    score,
    advantage,
    minAdvantage: minAdv,
    borderSummary: pairSummary,
  };
}

/**
 * Selects a specific border cell to focus an attack on: prefers weakest defensive sector
 * or border tiles closest to valuable enemy Towns/Nodes rather than purely random cells.
 */
export function selectAttackFocalCell(
  snapshot: AiWorldSnapshot,
  attackerId: number,
  targetId: number,
  rng: Rng
): { x: number; y: number } | null {
  const border = snapshot.rivalBordersByPair.get(`${attackerId}:${targetId}`);
  if (!border || border.length === 0) return null;

  const targetTowns = snapshot.structures.filter(
    (s) => s.ownerId === targetId && (s.type === 'TOWN' || s.type === 'CAPITAL')
  );

  let bestIdx = border[0];
  let bestCellScore = Infinity;
  const sampleCount = Math.min(border.length, 28);

  for (let i = 0; i < sampleCount; i++) {
    const idx = border.length <= sampleCount ? border[i] : border[rng.int(0, border.length)];
    const x = idx % snapshot.gridW;
    const y = (idx / snapshot.gridW) | 0;
    const hasFort = snapshot.fortOwnerMask[idx] === targetId ? 0.65 : 0;
    const terrBonus = snapshot.terrain[idx] === TerrainType.Highlands ? 0.5 : snapshot.terrain[idx] === TerrainType.Forest ? 0.25 : 0;

    let minTownDist = 28;
    for (const t of targetTowns) {
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < minTownDist) minTownDist = d;
    }

    const cellScore = (1 + hasFort) * (1 + terrBonus) + minTownDist * 0.035 + rng.next() * 0.18;
    if (cellScore < bestCellScore) {
      bestCellScore = cellScore;
      bestIdx = idx;
    }
  }

  return {
    x: bestIdx % snapshot.gridW,
    y: (bestIdx / snapshot.gridW) | 0,
  };
}

export function shouldBetrayPact(
  snapshot: AiWorldSnapshot,
  betrayer: AiRealmSnapshot,
  partner: AiRealmSnapshot,
  remainingSec: number
): boolean {
  const weights = getPersonalityWeights(betrayer.personality);
  if (!weights.canBetray) return false;
  if (partner.isPlayer && (snapshot.inGracePeriod || snapshot.isTutorialMode)) return false;
  if (remainingSec >= 100) return false;
  if (betrayer.troops <= partner.troops * 1.95) return false;

  const rel = getSnapshotRelation(snapshot, betrayer.id, partner.id);
  const grudge = getSnapshotGrudgeSum(snapshot, betrayer.id, partner.id);
  return rel < weights.betrayalThreshold || grudge >= 14;
}

export function shouldAcceptPact(
  proposer: AiRealmSnapshot,
  target: AiRealmSnapshot,
  relation: number,
  isTutorialMode: boolean,
  forceAcceptPacts: boolean
): { ok: boolean; reason?: string } {
  if (forceAcceptPacts || isTutorialMode || target.isMinor) return { ok: true };
  const weights = getPersonalityWeights(target.personality);
  if (relation < -45) {
    return { ok: false, reason: `${target.name} despises you too deeply for a Pact.` };
  }
  const strengthRatio = proposer.troops / Math.max(100, target.troops);
  const relBonus = Math.max(-0.2, Math.min(0.25, relation / 160));
  const baseThreshold =
    target.personality === 'Diplomat'
      ? 0.3
      : target.personality === 'Fortifier'
        ? 0.45
        : target.personality === 'Corsair'
          ? 0.62
          : 0.7;
  const effThreshold = Math.max(0.2, baseThreshold - relBonus - (weights.allianceDesire - 1) * 0.08);
  if (strengthRatio >= effThreshold || relation >= 30) {
    return { ok: true };
  }
  return {
    ok: false,
    reason: `${target.name} declined — improve relations or build stronger armies first.`,
  };
}

export function shouldAcceptAlliance(
  proposer: AiRealmSnapshot,
  target: AiRealmSnapshot,
  relation: number,
  threatByCommonEnemy: boolean,
  forceAcceptPacts: boolean
): { ok: boolean; reason?: string } {
  if (forceAcceptPacts) return { ok: true };
  if (relation < ALLIANCE_MIN_RELATION) {
    return {
      ok: false,
      reason: `Need Relations ≥ +${ALLIANCE_MIN_RELATION} with ${target.name} (currently ${Math.round(relation)}).`,
    };
  }
  const weights = getPersonalityWeights(target.personality);
  const score =
    (relation - 25) * 0.7 +
    weights.allianceDesire * 22 +
    (threatByCommonEnemy ? 20 * weights.defensiveAllianceBias : 0) +
    (proposer.troops / Math.max(100, target.troops)) * 10;
  if (score >= 30 || target.isMinor) return { ok: true };
  return { ok: false, reason: `${target.name} sees no strategic gain in an Alliance yet.` };
}

export function shouldAcceptPeace(
  aiRealm: AiRealmSnapshot,
  myExhaustion: number,
  enemyExhaustion: number,
  enemyStrengthRatio: number,
  forceAcceptPacts: boolean
): boolean {
  if (forceAcceptPacts) return true;
  const weights = getPersonalityWeights(aiRealm.personality);
  const effectiveTolerance =
    weights.warExhaustionTolerance -
    (enemyStrengthRatio > 1.35 ? 12 : enemyStrengthRatio < 0.7 ? -8 : 0);
  if (myExhaustion >= effectiveTolerance) return true;
  if (myExhaustion >= effectiveTolerance * 0.72 && enemyExhaustion >= 40) return true;
  return false;
}

export function shouldJoinOffensiveWar(
  snapshot: AiWorldSnapshot,
  ally: AiRealmSnapshot,
  enemy: AiRealmSnapshot,
  forceAcceptPacts: boolean
): boolean {
  if (!ally.alive || !enemy.alive || ally.id === enemy.id) return false;
  if (enemy.isPlayer && snapshot.isTutorialMode) return false;
  if (!ally.isPlayer && snapshot.isTutorialMode) return false;
  if (hasBlockingAgreement(snapshot, ally.id, enemy.id)) return false;

  const pair = getSnapshotPairState(snapshot, ally.id, enemy.id);
  if (pair && (pair.state === 'WAR' || pair.state === 'DECLARED' || pair.state === 'TRUCE')) {
    return false;
  }
  if (forceAcceptPacts) return true;

  const weights = getPersonalityWeights(ally.personality);
  const relToEnemy = getSnapshotRelation(snapshot, ally.id, enemy.id);
  const odds = ally.troops / Math.max(100, enemy.troops);
  const score =
    (odds * 35) +
    ((-relToEnemy) * 0.45) +
    weights.warAggression * 18 +
    (getCoalitionTargeting(snapshot, ally.id, enemy.id) ? 25 : 0);
  return score >= 45;
}

/**
 * Scores candidate build sites for strategic frontline Forts/Garrisons/Outposts or safe interior Towns.
 */
export function scoreBuildSpot(
  snapshot: AiWorldSnapshot,
  realm: AiRealmSnapshot,
  type: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST',
  rng: Rng
): { x: number; y: number } | null {
  const { gridW, gridH, owner, terrain, isCoast, structures, resourceNodes } = snapshot;
  const minSpacing =
    type === 'TOWN' ? 5.5 : type === 'FORT' ? 5.0 : type === 'OUTPOST' ? 4.0 : 4.5;

  const isTooClose = (x: number, y: number): boolean => {
    for (const s of structures) {
      if (s.ownerId === realm.id && Math.hypot(s.x - x, s.y - y) < minSpacing) {
        return true;
      }
    }
    return false;
  };

  if (type === 'FORT' || type === 'GARRISON' || type === 'OUTPOST') {
    const borderCells = snapshot.ownBorderCellsByRealm.get(realm.id) ?? [];
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    const sampleCount = Math.min(borderCells.length, 64);

    // Also inspect hostile targets or active enemy offensives
    const hostileTargets = new Set<number>();
    for (const r of snapshot.realms) {
      if (!r.alive || r.id === realm.id) continue;
      const pair = getSnapshotPairState(snapshot, realm.id, r.id);
      const rel = getSnapshotRelation(snapshot, realm.id, r.id);
      if (
        (pair && (pair.state === 'WAR' || pair.state === 'DECLARED')) ||
        rel <= -15
      ) {
        hostileTargets.add(r.id);
      }
    }

    for (let i = 0; i < sampleCount; i++) {
      const cell =
        borderCells.length <= sampleCount
          ? borderCells[i]
          : borderCells[rng.int(0, borderCells.length)];
      if (cell.x < 2 || cell.x >= gridW - 2 || cell.y < 2 || cell.y >= gridH - 2) continue;
      if (isTooClose(cell.x, cell.y)) continue;

      let score = 10;
      if (cell.foreignOwnerId > 0) score += 24;
      if (hostileTargets.has(cell.foreignOwnerId)) score += 32;
      if (cell.terrain === TerrainType.Highlands) score += 18;
      else if (cell.terrain === TerrainType.Forest) score += 10;

      // Penalize overlapping an existing Fort aura so forts spread out along the front
      if (type === 'FORT') {
        for (const s of structures) {
          if (s.ownerId === realm.id && s.type === 'FORT') {
            const d = Math.hypot(s.x - cell.x, s.y - cell.y);
            if (d < FORT_RADIUS * 1.45) score -= 22;
          }
        }
      }

      // Bonus for blocking active incoming offensives
      for (const off of snapshot.offensives) {
        if (off.targetOwnerId === realm.id) {
          const d = Math.hypot(off.focusX - cell.x, off.focusY - cell.y);
          if (d < 12) score += 28 - d;
        }
      }

      // Outposts prefer borders of our current committed war target
      if (type === 'OUTPOST') {
        const mem = snapshot.memories.get(realm.id);
        if (mem?.committedTargetId && cell.foreignOwnerId === mem.committedTargetId) {
          score += 26;
        }
      }

      candidates.push({ x: cell.x, y: cell.y, score: score + rng.next() * 4 });
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return { x: candidates[0].x, y: candidates[0].y };
    }
  }

  // TOWN / PORT fast cached candidate sampling (avoids Stage III/IV full-grid dart misses)
  let bestSpot: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  const cachedPool =
    type === 'PORT'
      ? snapshot.ownCoastCellsByRealm?.get(realm.id)
      : type === 'TOWN'
        ? snapshot.ownLandSampleByRealm?.get(realm.id)
        : undefined;
  const borders = snapshot.ownBorderCellsByRealm.get(realm.id) ?? [];

  const evalSpot = (x: number, y: number, idx: number) => {
    if (x < 2 || x >= gridW - 2 || y < 2 || y >= gridH - 2) return;
    if (owner[idx] !== realm.id || terrain[idx] === TerrainType.Ocean) return;
    if (type === 'PORT' && isCoast[idx] !== 1) return;
    if (isTooClose(x, y)) return;

    let score = rng.next() * 5;
    if (type === 'TOWN') {
      let minForeignDist = 20;
      for (let b = 0; b < Math.min(borders.length, 24); b++) {
        const bc = borders[b];
        if (bc.foreignOwnerId > 0) {
          const d = Math.hypot(bc.x - x, bc.y - y);
          if (d < minForeignDist) minForeignDist = d;
        }
      }
      score += Math.min(18, minForeignDist * 1.4);
      for (const n of resourceNodes) {
        if (Math.hypot(n.x - x, n.y - y) < 8) score += 12;
      }
    } else if (type === 'PORT') {
      score += 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSpot = { x, y };
    }
  };

  if (cachedPool && cachedPool.length > 0) {
    const sampleCount = Math.min(cachedPool.length, 48);
    for (let i = 0; i < sampleCount; i++) {
      const idx =
        cachedPool.length <= sampleCount
          ? cachedPool[i]
          : cachedPool[rng.int(0, cachedPool.length)];
      evalSpot(idx % gridW, (idx / gridW) | 0, idx);
    }
  } else {
    for (let attempt = 0; attempt < 95; attempt++) {
      const x = 3 + rng.int(0, Math.max(1, gridW - 6));
      const y = 3 + rng.int(0, Math.max(1, gridH - 6));
      evalSpot(x, y, y * gridW + x);
    }
  }

  return bestSpot;
}

export function computeCoalitionFearScore(
  snapshot: AiWorldSnapshot,
  candidateMember: AiRealmSnapshot,
  threatTarget: AiRealmSnapshot
): number {
  if (!candidateMember.alive || !threatTarget.alive) return 0;
  if (candidateMember.id === threatTarget.id || candidateMember.isPlayer) return 0;
  if (threatTarget.isPlayer && snapshot.isTutorialMode) return 0;
  if (hasBlockingAgreement(snapshot, candidateMember.id, threatTarget.id)) return 0;

  const baseThreat = snapshot.threatScores.get(threatTarget.id) ?? 0;
  if (baseThreat < 48) return 0;

  const rel = getSnapshotRelation(snapshot, candidateMember.id, threatTarget.id);
  if (rel >= 15) return 0;

  const neighbors = snapshot.neighborsByRealm.get(candidateMember.id);
  const bordersTarget = Boolean(neighbors?.has(threatTarget.id));
  const dist = Math.hypot(
    candidateMember.centroidX - threatTarget.centroidX,
    candidateMember.centroidY - threatTarget.centroidY
  );
  if (!bordersTarget && dist > Math.max(snapshot.gridW, snapshot.gridH) * 0.45) {
    return 0;
  }

  const weights = getPersonalityWeights(candidateMember.personality);
  return (
    (baseThreat - 40) * 1.2 +
    (bordersTarget ? 18 : 6) +
    Math.max(0, -rel * 0.35) +
    weights.coalitionOrganizeBias * 14
  );
}
