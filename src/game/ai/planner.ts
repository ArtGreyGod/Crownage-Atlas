import {
  ALLIANCE_BREAK_RELATION,
  ALLIANCE_MIN_RELATION,
  MAX_PLAYER_ALLIANCES,
  MAX_PLAYER_PACTS,
  PACT_EXPIRY_NOTICE_SEC,
  STRUCTURE_COSTS,
} from '../types';
import type { RegimentClass } from '../types';
import { getPersonalityWeights } from './personalities';
import type { Rng } from './rng';
import {
  computeCoalitionFearScore,
  getSnapshotClaimSec,
  getSnapshotGrudgeSum,
  getSnapshotPairState,
  getSnapshotRelation,
  hasBlockingAgreement,
  scoreAttackTarget,
  scoreBuildSpot,
  selectAttackFocalCell,
  shouldAcceptAlliance,
  shouldAcceptPact,
  shouldAcceptPeace,
  shouldBetrayPact,
  type TargetScoreResult,
} from './scoring';
import type { AiIntentAction, AiRealmMemory, AiRealmSnapshot, AiWorldSnapshot } from './types';

function getPactBetween(snapshot: AiWorldSnapshot, a: number, b: number) {
  return snapshot.pacts.find(
    (p) => (p.realmA === a && p.realmB === b) || (p.realmA === b && p.realmB === a)
  );
}

function getAllianceBetween(snapshot: AiWorldSnapshot, a: number, b: number) {
  return snapshot.alliances.find(
    (al) => (al.realmA === a && al.realmB === b) || (al.realmA === b && al.realmB === a)
  );
}

function findStrategicNavalTarget(
  snapshot: AiWorldSnapshot,
  realm: AiRealmSnapshot,
  portX: number,
  portY: number,
  rng: Rng
): { x: number; y: number } | null {
  const { gridW, gridH, owner, isCoast } = snapshot;
  const maxDist = 85 * Math.max(1, gridW / 200);

  // First check cached coastal cells of active WAR enemies (instant O(K) even on 360x210!)
  if (snapshot.ownCoastCellsByRealm) {
    for (const pair of snapshot.diplomaticPairs.values()) {
      if (pair.state !== 'WAR') continue;
      if (pair.realmA !== realm.id && pair.realmB !== realm.id) continue;
      const enemyId = pair.realmA === realm.id ? pair.realmB : pair.realmA;
      if (enemyId === 1 && snapshot.inGracePeriod) continue;
      const enemyCoasts = snapshot.ownCoastCellsByRealm.get(enemyId);
      if (!enemyCoasts || enemyCoasts.length === 0) continue;
      for (let i = 0; i < Math.min(20, enemyCoasts.length); i++) {
        const idx = enemyCoasts[rng.int(0, enemyCoasts.length)];
        const x = idx % gridW;
        const y = (idx / gridW) | 0;
        const d = Math.hypot(x - portX, y - portY);
        if (d >= 12 && d <= maxDist) return { x, y };
      }
    }
  }

  for (let attempt = 0; attempt < 95; attempt++) {
    const x = 4 + rng.int(0, Math.max(1, gridW - 8));
    const y = 4 + rng.int(0, Math.max(1, gridH - 8));
    const idx = y * gridW + x;
    if (isCoast[idx] !== 1) continue;
    const o = owner[idx];
    if (o === realm.id) continue;
    if (o === 1 && snapshot.inGracePeriod) continue;
    if (o > 0) {
      const pair = getSnapshotPairState(snapshot, realm.id, o);
      if (!pair || pair.state !== 'WAR') continue;
    }
    const d = Math.hypot(x - portX, y - portY);
    if (d >= 12 && d <= maxDist) {
      return { x, y };
    }
  }
  return null;
}

function computeThreatenedFrontPoint(
  snapshot: AiWorldSnapshot,
  realm: AiRealmSnapshot
): { x: number; y: number; enemyId: number } | null {
  // 1. Incoming active offensives targeting us
  let bestOff = null as (typeof snapshot.offensives)[number] | null;
  for (const off of snapshot.offensives) {
    if (off.targetOwnerId === realm.id) {
      if (!bestOff || off.troopsRemaining > bestOff.troopsRemaining) {
        bestOff = off;
      }
    }
  }
  if (bestOff) {
    return { x: bestOff.focusX, y: bestOff.focusY, enemyId: bestOff.attackerId };
  }

  // 2. Active enemy regiments near or inside our territory during WAR
  for (const reg of snapshot.regiments) {
    if (reg.ownerId === realm.id || reg.routedTimer > 0) continue;
    const pair = getSnapshotPairState(snapshot, realm.id, reg.ownerId);
    if (!pair || pair.state !== 'WAR') continue;
    const gx = Math.max(0, Math.min(snapshot.gridW - 1, Math.round(reg.x)));
    const gy = Math.max(0, Math.min(snapshot.gridH - 1, Math.round(reg.y)));
    const tileOwner = snapshot.owner[gy * snapshot.gridW + gx];
    if (tileOwner === realm.id || Math.hypot(reg.x - realm.centroidX, reg.y - realm.centroidY) < 28) {
      return { x: gx, y: gy, enemyId: reg.ownerId };
    }
  }

  // 3. Incoming DECLARED war border centroid (mobilize defense before countdown expires!)
  const neighbors = snapshot.neighborsByRealm.get(realm.id);
  if (neighbors) {
    for (const nId of neighbors) {
      const pair = getSnapshotPairState(snapshot, realm.id, nId);
      if (pair && pair.state === 'DECLARED' && pair.declaredByRealmId === nId) {
        const summary = snapshot.pairDefenseSummary.get(`${nId}:${realm.id}`);
        if (summary) {
          return {
            x: Math.round(summary.centroidX),
            y: Math.round(summary.centroidY),
            enemyId: nId,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Full Phase 1-4 AI planner: reads immutable world snapshot and emits intended actions
 * driven by personality weights, N×N relations, explicit war/peace, smarter fronts,
 * alliances, and coalitions.
 */
export function evaluateAiTurn(
  snapshot: AiWorldSnapshot,
  realm: AiRealmSnapshot,
  rng: Rng
): AiIntentAction[] {
  const actions: AiIntentAction[] = [];
  const weights = getPersonalityWeights(realm.personality);
  const ratio = realm.troops / Math.max(1, realm.maxTroops);

  const prevMemory = snapshot.memories.get(realm.id);
  const memory: AiRealmMemory = prevMemory
    ? { ...prevMemory }
    : {
        realmId: realm.id,
        committedTargetId: null,
        commitExpiresAtSec: 0,
        posture: 'CONSOLIDATE',
        intentFocusX: null,
        intentFocusY: null,
        intentSummary: 'Consolidating',
        lastWarnedTargetId: null,
        lastWarningAtSec: -999,
      };

  const towns = snapshot.structures.filter(
    (s) => s.ownerId === realm.id && (s.type === 'TOWN' || s.type === 'CAPITAL')
  );
  const forts = snapshot.structures.filter((s) => s.ownerId === realm.id && s.type === 'FORT');
  const ports = snapshot.structures.filter((s) => s.ownerId === realm.id && s.type === 'PORT');
  const garrisons = snapshot.structures.filter(
    (s) => s.ownerId === realm.id && s.type === 'GARRISON'
  );
  const outposts = snapshot.structures.filter(
    (s) => s.ownerId === realm.id && s.type === 'OUTPOST'
  );
  const myRegs = snapshot.regiments.filter((reg) => reg.ownerId === realm.id);

  // =========================================================================
  // STEP 1: ALWAYS-ACTIVE BEHAVIORS (even while neutral land remains)
  // - Active Front Defense & Regiment Entrenchment
  // - White Peace offers on exhausting wars
  // - Pact renewals & Alliance maintenance
  // - AI-AI Pacts, Alliances & Coalitions
  // =========================================================================
  const threatPoint = computeThreatenedFrontPoint(snapshot, realm);
  const assignedDefendersSet = new Set<number>();
  if (threatPoint && myRegs.length > 0 && (weights.defensivePosture >= 0.85 || snapshot.offensives.some((o) => o.targetOwnerId === realm.id))) {
    let assignedDefenders = 0;
    const maxDefenders = weights.defensivePosture >= 1.3 ? myRegs.length : Math.max(1, Math.ceil(myRegs.length * 0.6));
    for (const reg of myRegs) {
      if (reg.routedTimer > 0) continue;
      if (assignedDefenders >= maxDefenders) break;
      const dist = Math.hypot(reg.x - threatPoint.x, reg.y - threatPoint.y);
      if (dist <= 4.5) {
        if (reg.unitClass !== 'CAVALRY' && reg.stance !== 'ENTRENCH') {
          actions.push({ type: 'ENTRENCH_REGIMENT', regimentId: reg.id });
        }
        assignedDefendersSet.add(reg.id);
        assignedDefenders++;
      } else if (reg.targetX === null || (reg.stance !== 'ENTRENCH' && rng.chance(0.45))) {
        actions.push({
          type: 'ORDER_REGIMENT',
          regimentId: reg.id,
          targetX: threatPoint.x,
          targetY: threatPoint.y,
          stance: 'ASSAULT',
        });
        assignedDefendersSet.add(reg.id);
        assignedDefenders++;
      }
    }
    memory.posture = 'DEFEND';
    memory.intentFocusX = threatPoint.x;
    memory.intentFocusY = threatPoint.y;
    memory.intentSummary = `Defending against #${threatPoint.enemyId}`;
  }

  // Evaluate Peace Offers on active wars
  for (const pair of snapshot.diplomaticPairs.values()) {
    if (pair.state !== 'WAR') continue;
    if (pair.realmA !== realm.id && pair.realmB !== realm.id) continue;
    if (pair.peaceOfferCooldownSec > 0) continue;
    const enemyId = pair.realmA === realm.id ? pair.realmB : pair.realmA;
    const enemy = snapshot.realmsById.get(enemyId);
    if (!enemy || !enemy.alive) continue;
    const myExh = pair.realmA === realm.id ? pair.warExhaustionA : pair.warExhaustionB;
    const enemyExh = pair.realmA === realm.id ? pair.warExhaustionB : pair.warExhaustionA;
    const enemyStrengthRatio = enemy.troops / Math.max(90, realm.troops);
    if (shouldAcceptPeace(realm, myExh, enemyExh, enemyStrengthRatio, false)) {
      actions.push({ type: 'OFFER_PEACE', targetRealmId: enemyId });
    }
  }

  // Renew cordial expiring pacts
  for (const pact of snapshot.pacts) {
    if (pact.status !== 'ACTIVE') continue;
    if (pact.realmA !== realm.id && pact.realmB !== realm.id) continue;
    if (pact.remainingSec > PACT_EXPIRY_NOTICE_SEC) continue;
    const otherId = pact.realmA === realm.id ? pact.realmB : pact.realmA;
    const rel = getSnapshotRelation(snapshot, realm.id, otherId);
    const grudge = getSnapshotGrudgeSum(snapshot, realm.id, otherId);
    if (rel >= 8 && grudge < 10 && rng.chance(0.45)) {
      actions.push({ type: 'RENEW_PACT', pactId: pact.id, targetRealmId: otherId });
    }
  }

  // Check broken alliances or low-relation AI-AI diplomacy (Pacts, Alliances, Coalitions)
  if (!snapshot.isTutorialMode && !snapshot.isDemo) {
    for (const al of snapshot.alliances) {
      if (al.status !== 'ACTIVE') continue;
      if (al.realmA !== realm.id && al.realmB !== realm.id) continue;
      const otherId = al.realmA === realm.id ? al.realmB : al.realmA;
      if (getSnapshotRelation(snapshot, realm.id, otherId) < ALLIANCE_BREAK_RELATION) {
        actions.push({ type: 'BREAK_ALLIANCE', allianceId: al.id, targetRealmId: otherId });
      }
    }

    const neighborSet = snapshot.neighborsByRealm.get(realm.id);
    if (neighborSet && neighborSet.size > 0 && rng.chance(0.28)) {
      const myPacts = snapshot.pacts.filter(
        (p) => p.realmA === realm.id || p.realmB === realm.id
      ).length;
      const myAlliances = snapshot.alliances.filter(
        (a) => a.realmA === realm.id || a.realmB === realm.id
      ).length;

      const candidateNeighborIds = Array.from(neighborSet);
      const pickN = candidateNeighborIds[rng.int(0, candidateNeighborIds.length)];
      const partner = pickN !== undefined ? snapshot.realmsById.get(pickN) : undefined;
      if (partner && partner.alive && !partner.isPlayer) {
        const pair = getSnapshotPairState(snapshot, realm.id, partner.id);
        const isAtPeace = !pair || pair.state === 'PEACE' || pair.state === 'TRUCE';
        const partnerRel = getSnapshotRelation(snapshot, partner.id, realm.id);
        const proposerRel = getSnapshotRelation(snapshot, realm.id, partner.id);
        const alreadyAgreed = Boolean(
          getPactBetween(snapshot, realm.id, partner.id) ||
            getAllianceBetween(snapshot, realm.id, partner.id)
        );
        if (isAtPeace && !alreadyAgreed && myPacts < MAX_PLAYER_PACTS && proposerRel >= -10) {
          const pactChance = 0.25 * weights.allianceDesire;
          if (rng.chance(pactChance) && shouldAcceptPact(realm, partner, partnerRel, false, false).ok) {
            actions.push({ type: 'PROPOSE_PACT', targetRealmId: partner.id });
          }
        } else if (
          isAtPeace &&
          !getAllianceBetween(snapshot, realm.id, partner.id) &&
          myAlliances < MAX_PLAYER_ALLIANCES &&
          proposerRel >= ALLIANCE_MIN_RELATION &&
          partnerRel >= ALLIANCE_MIN_RELATION
        ) {
          const allyChance = 0.35 * weights.allianceDesire + (threatPoint ? 0.25 * weights.defensiveAllianceBias : 0);
          if (
            rng.chance(allyChance) &&
            shouldAcceptAlliance(realm, partner, partnerRel, Boolean(threatPoint), false).ok
          ) {
            actions.push({ type: 'PROPOSE_ALLIANCE', targetRealmId: partner.id });
          }
        }
      }
    }

    // Coalition organization trigger (Diplomats & threatened neighbors organize actively)
    if (rng.chance(0.18 * weights.coalitionOrganizeBias)) {
      const threatening = snapshot.realms.find(
        (cand) => cand.alive && cand.id !== realm.id && computeCoalitionFearScore(snapshot, realm, cand) >= 22
      );
      if (threatening) {
        actions.push({ type: 'ORGANIZE_COALITION', targetRealmId: threatening.id, memberIds: [realm.id] });
      }
    }
  }

  // =========================================================================
  // STEP 2: MUSTER REGIMENTS & STRATEGIC FRONTLINE STRUCTURES
  // =========================================================================
  const desiredRegs = snapshot.isTutorialMode
    ? 1
    : realm.isMinor
      ? 1
      : Math.min(5, 1 + Math.floor(realm.tileCount / 180));
  if (
    myRegs.length < desiredRegs &&
    realm.troops > 460 &&
    realm.gold >= 95 &&
    realm.tileCount > 50 &&
    snapshot.owner[realm.capitalIdx] === realm.id
  ) {
    const capX = realm.capitalIdx % snapshot.gridW;
    const capY = (realm.capitalIdx / snapshot.gridW) | 0;
    const chosenClass: RegimentClass = weights.preferredUnitMix[myRegs.length % weights.preferredUnitMix.length];
    actions.push({
      type: 'MUSTER_REGIMENT',
      unitClass: chosenClass,
      x: capX,
      y: capY,
      allocationPct: 0.24,
    });
  }

  // Priority-weighted frontline Fort/Garrison/Port vs Economic Town choice
  const buildOptions: Array<{
    type: 'FORT' | 'GARRISON' | 'PORT' | 'TOWN';
    weight: number;
    alloc?: number;
  }> = [];
  if (
    !snapshot.isTutorialMode &&
    realm.gold >= STRUCTURE_COSTS.FORT &&
    forts.length < weights.maxForts &&
    realm.tileCount > 85
  ) {
    buildOptions.push({ type: 'FORT', weight: weights.fortPriority * (threatPoint ? 1.5 : 1.0) });
  }
  if (
    !snapshot.isTutorialMode &&
    realm.gold >= STRUCTURE_COSTS.GARRISON &&
    realm.troops > 450 &&
    garrisons.length < weights.maxGarrisons &&
    realm.tileCount > 75
  ) {
    buildOptions.push({
      type: 'GARRISON',
      weight: weights.garrisonPriority * (threatPoint ? 1.45 : 0.95),
      alloc: 0.24,
    });
  }
  if (
    !snapshot.isTutorialMode &&
    realm.gold >= STRUCTURE_COSTS.PORT &&
    ports.length < weights.maxPorts &&
    realm.tileCount > 75 &&
    (snapshot.ownCoastCellsByRealm?.get(realm.id)?.length ?? 1) > 0
  ) {
    buildOptions.push({ type: 'PORT', weight: weights.portPriority * (ports.length === 0 ? 1.5 : 0.9) });
  }
  if (
    realm.gold >= STRUCTURE_COSTS.TOWN &&
    towns.length < (realm.isMinor ? 2 : 5) &&
    realm.tileCount > 60
  ) {
    buildOptions.push({ type: 'TOWN', weight: Math.max(0.75, 1.35 - towns.length * 0.15) });
  }

  if (buildOptions.length > 0) {
    buildOptions.sort((a, b) => b.weight - a.weight);
    for (let i = 0; i < Math.min(2, buildOptions.length); i++) {
      const opt = buildOptions[i];
      if (i === 0 && buildOptions.length > 1 && rng.chance(0.28)) continue;
      const spot = scoreBuildSpot(snapshot, realm, opt.type, rng);
      if (spot) {
        actions.push({
          type: 'BUILD_STRUCTURE',
          structureType: opt.type,
          x: spot.x,
          y: spot.y,
          ...(opt.alloc !== undefined ? { allocationPct: opt.alloc } : {}),
        });
        break;
      }
    }
  }

  // Naval fleets (strictly against active WAR enemies or neutral shores)
  if (
    !snapshot.isTutorialMode &&
    ports.length > 0 &&
    ratio > 0.58 &&
    realm.gold >= STRUCTURE_COSTS.FLEET + 35
  ) {
    const port = ports[rng.int(0, ports.length)];
    if (port && port.fleetCooldown <= 0 && rng.chance(weights.fleetLaunchChance)) {
      const coastalTarget = findStrategicNavalTarget(snapshot, realm, port.x, port.y, rng);
      if (coastalTarget) {
        actions.push({
          type: 'LAUNCH_FLEET',
          portId: port.id,
          targetX: coastalTarget.x,
          targetY: coastalTarget.y,
          allocationPct: 0.28,
        });
      }
    }
  }

  // =========================================================================
  // STEP 3: PROSECUTE EXISTING ACTIVE WARS (always runs, even if neutral borders exist!)
  // =========================================================================
  const neighborSet = snapshot.neighborsByRealm.get(realm.id);
  const activeWarTargets: TargetScoreResult[] = [];
  if (neighborSet && ratio >= 0.42) {
    for (const nId of neighborSet) {
      const pair = getSnapshotPairState(snapshot, realm.id, nId);
      if (!pair || pair.state !== 'WAR') continue;
      const other = snapshot.realmsById.get(nId);
      if (!other || !other.alive) continue;
      const scored = scoreAttackTarget(snapshot, realm, other, true);
      if (scored) activeWarTargets.push(scored);
    }
  }

  if (activeWarTargets.length > 0) {
    activeWarTargets.sort((a, b) => b.score - a.score);
    const chosen = activeWarTargets[0];
    const focal = selectAttackFocalCell(snapshot, realm.id, chosen.targetId, rng);
    if (focal) {
      memory.committedTargetId = chosen.targetId;
      memory.commitExpiresAtSec = snapshot.elapsedSec + weights.targetCommitSec;
      memory.posture = realm.personality === 'Corsair' ? 'RAID' : 'ATTACK';
      memory.intentFocusX = focal.x;
      memory.intentFocusY = focal.y;
      memory.intentSummary = `${memory.posture === 'RAID' ? 'Raiding' : 'Attacking'} #${chosen.targetId}`;

      for (const reg of myRegs) {
        if (assignedDefendersSet.has(reg.id)) continue;
        if (reg.routedTimer <= 0 && (reg.targetX === null || rng.chance(0.35))) {
          const stance =
            reg.unitClass === 'CAVALRY' || realm.personality === 'Corsair' ? 'RAID' : 'ASSAULT';
          actions.push({
            type: 'ORDER_REGIMENT',
            regimentId: reg.id,
            targetX: focal.x,
            targetY: focal.y,
            stance,
          });
        }
      }

      if (
        outposts.length === 0 &&
        realm.gold >= STRUCTURE_COSTS.OUTPOST + 45 &&
        rng.chance(0.24)
      ) {
        const spot = scoreBuildSpot(snapshot, realm, 'OUTPOST', rng);
        if (spot) {
          actions.push({ type: 'BUILD_STRUCTURE', structureType: 'OUTPOST', x: spot.x, y: spot.y });
        }
      }

      const alloc = chosen.advantage > 1.8 ? 0.3 : 0.22;
      actions.push({
        type: 'LAUNCH_ATTACK',
        targetX: focal.x,
        targetY: focal.y,
        allocationPct: alloc,
        isFocused: true,
        targetOwnerId: chosen.targetId,
      });
      actions.push({ type: 'UPDATE_MEMORY', memory });
      return actions;
    }
  }

  // =========================================================================
  // STEP 4: NEUTRAL LAND EXPANSION (keeps calmer early game — new wars & betrayals wait)
  // =========================================================================
  const neutralBorder = snapshot.neutralBordersByRealm.get(realm.id) ?? [];
  if (neutralBorder.length > 0 && ratio > 0.5) {
    const pick = neutralBorder[rng.int(0, neutralBorder.length)];
    const px = pick % snapshot.gridW;
    const py = (pick / snapshot.gridW) | 0;
    for (const reg of myRegs) {
      if (assignedDefendersSet.has(reg.id)) continue;
      if (reg.targetX === null && reg.routedTimer <= 0 && rng.chance(0.55)) {
        actions.push({ type: 'ORDER_REGIMENT', regimentId: reg.id, targetX: px, targetY: py });
      }
    }
    actions.push({
      type: 'LAUNCH_ATTACK',
      targetX: px,
      targetY: py,
      allocationPct: 0.18,
      isFocused: false,
      targetOwnerId: 0,
    });
    if (!threatPoint) {
      memory.posture = 'EXPAND_NEUTRAL';
      memory.intentFocusX = px;
      memory.intentFocusY = py;
      memory.intentSummary = 'Expanding neutral land';
    }
    actions.push({ type: 'UPDATE_MEMORY', memory });
    return actions;
  }

  if (snapshot.isTutorialMode || !neighborSet || neighborSet.size === 0) {
    actions.push({ type: 'UPDATE_MEMORY', memory });
    return actions;
  }

  // =========================================================================
  // STEP 5: PACT BETRAYAL, TARGET COMMITMENT, CLAIMS & WAR DECLARATIONS
  // =========================================================================
  for (const nId of neighborSet) {
    const pact = getPactBetween(snapshot, realm.id, nId);
    if (!pact || pact.status !== 'ACTIVE') continue;
    const other = snapshot.realmsById.get(nId);
    if (!other || !other.alive) continue;
    if (
      shouldBetrayPact(snapshot, realm, other, pact.remainingSec) &&
      rng.chance(0.08 * snapshot.diffConfig.aiAggression)
    ) {
      actions.push({ type: 'BREAK_PACT', pactId: pact.id, targetRealmId: nId });
    }
  }

  // Validate existing commitment expiry or broken preconditions
  if (memory.committedTargetId !== null) {
    const cTarget = snapshot.realmsById.get(memory.committedTargetId);
    const cPair = getSnapshotPairState(snapshot, realm.id, memory.committedTargetId);
    const stillNeighbors = neighborSet.has(memory.committedTargetId);
    const blocked =
      !cTarget ||
      !cTarget.alive ||
      !stillNeighbors ||
      hasBlockingAgreement(snapshot, realm.id, memory.committedTargetId) ||
      (cPair && cPair.state === 'TRUCE') ||
      snapshot.elapsedSec >= memory.commitExpiresAtSec;
    if (blocked) {
      memory.committedTargetId = null;
    }
  }

  if (ratio >= 0.56) {
    const candidates: TargetScoreResult[] = [];
    for (const nId of neighborSet) {
      const other = snapshot.realmsById.get(nId);
      if (!other || !other.alive) continue;
      const scored = scoreAttackTarget(snapshot, realm, other, false);
      if (scored) candidates.push(scored);
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      const focal = selectAttackFocalCell(snapshot, realm.id, best.targetId, rng);
      const target = snapshot.realmsById.get(best.targetId);

      if (focal && target) {
        memory.committedTargetId = best.targetId;
        memory.commitExpiresAtSec = snapshot.elapsedSec + weights.targetCommitSec;
        memory.posture = 'PREPARE_WAR';
        memory.intentFocusX = focal.x;
        memory.intentFocusY = focal.y;
        memory.intentSummary = `Preparing war on ${target.name}`;

        // Counter-attack if they already declared on us -> instant escalation!
        const pair = getSnapshotPairState(snapshot, realm.id, best.targetId);
        if (pair && pair.state === 'DECLARED' && pair.declaredByRealmId === best.targetId) {
          actions.push({
            type: 'DECLARE_WAR',
            targetRealmId: best.targetId,
            focusX: focal.x,
            focusY: focal.y,
          });
        } else {
          // Fabricate claim before war (especially Expansionist) -> gives player early warning!
          const hasClaim = getSnapshotClaimSec(snapshot, realm.id, best.targetId) > 0;
          if (!hasClaim && realm.influence >= 30 && rng.chance(weights.claimBeforeWarChance)) {
            actions.push({ type: 'FABRICATE_CLAIM', targetRealmId: best.targetId });
          } else {
            actions.push({
              type: 'DECLARE_WAR',
              targetRealmId: best.targetId,
              focusX: focal.x,
              focusY: focal.y,
            });
          }
        }
      }
    }
  }

  actions.push({ type: 'UPDATE_MEMORY', memory });
  return actions;
}
