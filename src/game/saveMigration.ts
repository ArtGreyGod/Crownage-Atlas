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
  const realms = Array.isArray(raw.realms) ? raw.realms : [];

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
    diplomaticPairs: [],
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
  };
}
