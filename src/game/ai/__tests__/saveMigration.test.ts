import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../engine';
import { migrateSaveData } from '../../saveMigration';
import type { CampaignSaveData } from '../../types';
import { PERSONALITY_EQUILIBRIUM } from '../personalities';

describe('Campaign Save Migration & Serialization', () => {
  it('migrates legacy v1 saves into valid v2 state cleanly', () => {
    const engine = new GameEngine('iberian_strait', 'lord', 555);
    engine.startHeadlessMatch('iberian_strait', 'lord', 555, true);

    const v2 = engine.exportSaveData('test-slot', 'Legacy Test', false);
    // Construct a legacy v1 save without version and without v2 diplomacy/AI fields
    const legacyRaw = {
      ...v2,
      version: 1 as const,
    };
    delete legacyRaw.diplomaticPairs;
    delete legacyRaw.relations;
    delete legacyRaw.claims;
    delete legacyRaw.grudges;
    delete legacyRaw.alliances;
    delete legacyRaw.coalitions;
    delete legacyRaw.aiMemory;
    delete legacyRaw.playerReputation;
    delete legacyRaw.diplomacyLog;
    delete legacyRaw.queuedOrders;
    delete legacyRaw.diplomaticDispatchQueue;
    const legacyMilestones = legacyRaw.milestones as unknown as Record<string, unknown>;
    delete legacyMilestones.declaredWar;
    delete legacyMilestones.suedForPeace;

    // Give realm 2 a custom player relation and claim for migration test
    const r2 = legacyRaw.realms.find((r) => !r.isPlayer && r.alive)!;
    r2.relationToPlayer = 33;
    r2.claimFromPlayerSec = 140;

    const migrated = migrateSaveData(legacyRaw as CampaignSaveData);
    expect(migrated.version).toBe(2);
    expect(migrated.playerReputation).toBe(0);
    expect(migrated.diplomaticPairs).toEqual([]);
    expect(migrated.alliances).toEqual([]);
    expect(migrated.coalitions).toEqual([]);
    expect(migrated.milestones.declaredWar).toBe(false);
    expect(migrated.milestones.suedForPeace).toBe(false);

    const relMap = new Map(migrated.relations);
    expect(relMap.get(`${r2.id}:1`)).toBe(33);

    const r3 = legacyRaw.realms.find((r) => !r.isPlayer && r.alive && r.id !== r2.id)!;
    expect(relMap.get(`${r2.id}:${r3.id}`)).toBe(PERSONALITY_EQUILIBRIUM[r2.personality]);

    const claimMap = new Map(migrated.claims);
    expect(claimMap.get(`1:${r2.id}`)).toBe(140);
  });

  it('round-trips v2 diplomatic pairs, alliances, coalitions, reputation, and AI memory', () => {
    const engine = new GameEngine('iberian_strait', 'lord', 666);
    engine.startHeadlessMatch('iberian_strait', 'lord', 666, true);
    engine.elapsedSec = 60;

    const ais = engine.realms.filter((r) => !r.isPlayer && r.alive);
    engine.playerReputation = 24;
    engine.getPlayer()!.influence = 150;
    engine.setRelation(ais[0].id, 1, 65);
    engine.godMode.forceAcceptPacts = true;
    expect(engine.performDiplomacyAction(ais[0].id, 'FORM_ALLIANCE')).toBe(true);
    expect(engine.declareWar(1, ais[1].id, {
      targetX: 20,
      targetY: 20,
      allocationPct: 0.35,
      isFocused: true,
    })).toBe(true);

    engine.aiMemory.set(ais[2].id, {
      realmId: ais[2].id,
      committedTargetId: 1,
      commitExpiresAtSec: 180,
      posture: 'PREPARE_WAR',
      intentFocusX: 30,
      intentFocusY: 22,
      intentSummary: 'Massing on border',
      lastWarnedTargetId: 1,
      lastWarningAtSec: 55,
    });

    const exported = engine.exportSaveData('rt-slot', 'Roundtrip', false);
    const expectedRel = engine.getRelation(ais[0].id, 1);
    expect(exported.version).toBe(2);

    const loader = new GameEngine('iberian_strait', 'lord', 1);
    expect(loader.importSaveData(exported)).toBe(true);

    // 24 minus -10 penalty for declaring war without a claim
    expect(loader.playerReputation).toBe(14);
    expect(loader.getRelation(ais[0].id, 1)).toBeCloseTo(expectedRel, 1);
    expect(loader.hasMilitaryAlliance(1, ais[0].id)).toBe(true);
    expect(loader.getPairState(1, ais[1].id).state).toBe('DECLARED');
    expect(loader.queuedOrders.length).toBe(1);
    expect(loader.aiMemory.get(ais[2].id)?.posture).toBe('PREPARE_WAR');
    expect(loader.aiMemory.get(ais[2].id)?.committedTargetId).toBe(1);
  });
});
