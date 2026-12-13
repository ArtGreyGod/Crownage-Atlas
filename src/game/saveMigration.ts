import { PERSONALITY_EQUILIBRIUM } from './ai/personalities';
import type { CampaignSaveData } from './types';

/**
 * Migrates legacy v1 campaign saves into v2 format with explicit war/peace pairs,
 * N×N relations initialized from personality defaults & legacy player relations,
 * empty alliances/coalitions/grudges, and neutral Realm Reputation.
 */
export function migrateSaveData(raw: CampaignSaveData): CampaignSaveData {
  const prevMilestones = (raw.milestones ?? {}) as Partial<CampaignSaveData['milestones']>;
  const milestones: CampaignSaveData['milestones'] = {
    founded: prevMilestones.founded ?? false,
    expanded: prevMilestones.expanded ?? false,
    musteredRegiment: prevMilestones.musteredRegiment ?? false,
    drewCorridor: prevMilestones.drewCorridor ?? false,
    builtGarrisonOrOutpost: prevMilestones.builtGarrisonOrOutpost ?? false,
    builtTown: prevMilestones.builtTown ?? false,
    builtFortOrPort: prevMilestones.builtFortOrPort ?? false,
    checkedOddsOrPact: prevMilestones.checkedOddsOrPact ?? false,
    declaredWar: prevMilestones.declaredWar ?? false,
    suedForPeace: prevMilestones.suedForPeace ?? false,
  };

  if (raw.version === 2) {
    return {
      ...raw,
      milestones,
      diplomaticPairs: raw.diplomaticPairs ?? [],
      relations: raw.relations ?? [],
      claims: raw.claims ?? [],
      grudges: raw.grudges ?? [],
      alliances: raw.alliances ?? [],
      coalitions: raw.coalitions ?? [],
      aiMemory: raw.aiMemory ?? [],
      playerReputation: raw.playerReputation ?? 0,
      diplomacyLog: raw.diplomacyLog ?? [],
      queuedOrders: raw.queuedOrders ?? [],
      diplomaticDispatchQueue: raw.diplomaticDispatchQueue ?? [],
    };
  }

  const relations: Array<[string, number]> = [];
  const claims: Array<[string, number]> = [];
  const diplomaticPairs: NonNullable<CampaignSaveData['diplomaticPairs']> = [];
  const seenPairs = new Set<string>();
  const realms = Array.isArray(raw.realms) ? raw.realms : [];

  // Synthesize active WAR states for any in-flight realm-vs-realm offensives in legacy v1 saves
  if (Array.isArray(raw.offensives)) {
    for (const off of raw.offensives) {
      if (!off || off.attackerId <= 0 || off.targetOwnerId <= 0 || off.attackerId === off.targetOwnerId) {
        continue;
      }
      const a = Math.min(off.attackerId, off.targetOwnerId);
      const b = Math.max(off.attackerId, off.targetOwnerId);
      const pk = `${a}:${b}`;
      if (seenPairs.has(pk)) continue;
      seenPairs.add(pk);
      diplomaticPairs.push({
        realmA: a,
        realmB: b,
        state: 'WAR',
        declaredByRealmId: off.attackerId,
        countdownSec: 0,
        warDurationSec: 15,
        warExhaustionA: 0,
        warExhaustionB: 0,
        truceRemainingSec: 0,
        truceReason: null,
        hadClaimOnDeclare: false,
        peaceOfferFromId: null,
        peaceOfferCooldownSec: 0,
      });
    }
  }

  for (const a of realms) {
    if (!a.alive) continue;
    if (!a.isPlayer && a.claimFromPlayerSec > 0) {
      claims.push([`1:${a.id}`, a.claimFromPlayerSec]);
    }
    for (const b of realms) {
      if (!b.alive || a.id === b.id) continue;
      if (b.isPlayer) {
        relations.push([`${a.id}:${b.id}`, a.relationToPlayer ?? PERSONALITY_EQUILIBRIUM[a.personality]]);
      } else if (a.isPlayer) {
        relations.push([`${a.id}:${b.id}`, b.relationToPlayer ?? PERSONALITY_EQUILIBRIUM[b.personality]]);
      } else {
        relations.push([`${a.id}:${b.id}`, PERSONALITY_EQUILIBRIUM[a.personality]]);
      }
    }
  }

  return {
    ...raw,
    version: 2,
    milestones,
    diplomaticPairs,
    relations,
    claims,
    grudges: [],
    alliances: [],
    coalitions: [],
    aiMemory: [],
    playerReputation: 0,
    diplomacyLog: [],
    queuedOrders: [],
    diplomaticDispatchQueue: [],
    recentConqueredTiles: [],
    coalitionCooldownUntil: [],
    stageElapsedSec: raw.elapsedSec ?? 0,
  };
}
