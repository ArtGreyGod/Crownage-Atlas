import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../engine';
import {
  ALLIANCE_MIN_RELATION,
  MAX_PLAYER_ALLIANCES,
  MAX_PLAYER_PACTS,
  PACT_BREAK_WARNING_SEC,
  PACT_DURATION_SEC,
  PACT_END_GRACE_SEC,
  PEACE_TRUCE_SEC,
} from '../../types';

function stepFor(engine: GameEngine, seconds: number, dt = 0.05): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    engine.step(dt);
  }
}

function createPlayingEngine(seed = 777): GameEngine {
  const engine = new GameEngine('iberian_strait', 'lord', seed);
  engine.startHeadlessMatch('iberian_strait', 'lord', seed, true);
  // Advance past earlyGraceSec so war declarations aren't blocked by opening grace
  engine.godMode.freezeAi = true;
  engine.godMode.infiniteGold = true;
  stepFor(engine, 25);
  return engine;
}

describe('Diplomatic State Machine & Treaties', () => {
  it('transitions PEACE -> DECLARED -> WAR -> TRUCE -> PEACE via declaration and White Peace', () => {
    const engine = createPlayingEngine(101);
    const player = engine.getPlayer()!;
    const ai = engine.realms.find((r) => !r.isPlayer && r.alive)!;

    expect(engine.getPairState(player.id, ai.id).state).toBe('PEACE');
    expect(engine.canAttackRealm(player.id, ai.id).ok).toBe(false);

    const declared = engine.declareWar(player.id, ai.id);
    expect(declared).toBe(true);

    const pairAfterDecl = engine.getPairState(player.id, ai.id);
    expect(pairAfterDecl.state).toBe('DECLARED');
    expect(pairAfterDecl.countdownSec).toBeCloseTo(20, 1); // Lord difficulty = 20s

    // Tick halfway: still DECLARED
    stepFor(engine, 10);
    expect(engine.getPairState(player.id, ai.id).state).toBe('DECLARED');

    // Finish countdown: escalates to WAR
    stepFor(engine, 10.5);
    expect(engine.getPairState(player.id, ai.id).state).toBe('WAR');
    expect(engine.areAtWar(player.id, ai.id)).toBe(true);

    // Sign White Peace -> enters 120s TRUCE
    expect(engine.signWhitePeace(player.id, ai.id)).toBe(true);
    const pairAfterPeace = engine.getPairState(player.id, ai.id);
    expect(pairAfterPeace.state).toBe('TRUCE');
    expect(pairAfterPeace.truceRemainingSec).toBeCloseTo(PEACE_TRUCE_SEC, 1);

    // Advance past 120s truce -> returns to PEACE
    stepFor(engine, PEACE_TRUCE_SEC + 0.5);
    expect(engine.getPairState(player.id, ai.id).state).toBe('PEACE');
  });

  it('lets defender counter-attack aggressor immediately to escalate DECLARED -> WAR', () => {
    const engine = createPlayingEngine(102);
    const player = engine.getPlayer()!;
    const ai = engine.realms.find((r) => !r.isPlayer && r.alive)!;

    expect(engine.declareWar(ai.id, player.id)).toBe(true);
    expect(engine.getPairState(ai.id, player.id).state).toBe('DECLARED');

    // Defender can attack aggressor instantly
    const canCounter = engine.canAttackRealm(player.id, ai.id);
    expect(canCounter.ok).toBe(true);
    expect(canCounter.counterAttack).toBe(true);

    expect(engine.declareWar(player.id, ai.id)).toBe(true);
    expect(engine.getPairState(player.id, ai.id).state).toBe('WAR');
  });

  it('requires no war declaration for neutral land attacks', () => {
    const engine = createPlayingEngine(103);
    const neutral = engine.findBorderCells(1, 0);
    expect(neutral.length).toBeGreaterThan(0);

    const idx = neutral[0];
    const intent = engine.inspectPlayerAttackIntent(idx % engine.gridW, (idx / engine.gridW) | 0);
    expect(intent.status).toBe('READY');
    expect(intent.targetRealmId).toBe(0);
  });

  it('handles 20s pact expiry notice, renewal dispatch, 30s grace truce, 30s break warning, and 3-pact cap', () => {
    const engine = createPlayingEngine(104);
    const ais = engine.realms.filter((r) => !r.isPlayer && r.alive);
    expect(ais.length).toBeGreaterThanOrEqual(4);

    // Enforce 3-pact cap on FORMAL_PACT
    for (let i = 0; i < MAX_PLAYER_PACTS; i++) {
      engine.setRelation(ais[i].id, 1, 20);
      expect(engine.performDiplomacyAction(ais[i].id, 'FORMAL_PACT')).toBe(true);
    }
    engine.setRelation(ais[3].id, 1, 20);
    expect(engine.performDiplomacyAction(ais[3].id, 'FORMAL_PACT')).toBe(false);
    expect(engine.pacts.length).toBe(MAX_PLAYER_PACTS);

    // Advance pact[0] near expiry to trigger 20s PACT_RENEW dispatch
    const pact0 = engine.pacts[0];
    const pact1 = engine.pacts[1];
    pact0.remainingSec = 19;
    pact1.remainingSec = 19;
    stepFor(engine, 0.2);

    const renewDispatch = engine.diplomaticDispatchQueue.find(
      (d) => d.kind === 'PACT_RENEW' && d.sourceRealmId === ais[0].id
    );
    expect(renewDispatch).toBeDefined();

    // Renew via dispatch -> resets duration
    expect(engine.resolveDiplomaticDispatch(renewDispatch!.uid, 'renew_pact')).toBe(true);
    expect(pact0.remainingSec).toBeCloseTo(PACT_DURATION_SEC, 1);

    // Let pact[1] expire naturally -> 30s PACT_ENDED truce
    stepFor(engine, 20);
    const pair1 = engine.getPairState(1, ais[1].id);
    expect(pair1.state).toBe('TRUCE');
    expect(pair1.truceReason).toBe('PACT_ENDED');
    expect(pair1.truceRemainingSec).toBeGreaterThan(25);
    expect(engine.canAttackRealm(ais[1].id, 1).ok).toBe(false);

    // Break pact[2] -> 30s break warning + 30s post-pact grace
    const pact2 = engine.pacts.find((p) => p.realmB === ais[2].id || p.realmA === ais[2].id)!;
    engine.breakPactById(pact2.id, 1);
    expect(pact2.status).toBe('BREAKING');
    expect(pact2.breakCountdown).toBeCloseTo(PACT_BREAK_WARNING_SEC, 1);

    stepFor(engine, PACT_BREAK_WARNING_SEC + 0.5);
    const pair2 = engine.getPairState(1, ais[2].id);
    expect(pair2.state).toBe('TRUCE');
    expect(pair2.truceReason).toBe('PACT_ENDED');
    expect(pair2.truceRemainingSec).toBeGreaterThan(PACT_END_GRACE_SEC - 2);
  });

  it('waives global relation & reputation penalty when declaring war with a Fabricated Claim', () => {
    const engine = createPlayingEngine(105);
    const ais = engine.realms.filter((r) => !r.isPlayer && r.alive);
    const neutralObserver = ais[2];

    const relBefore = engine.getRelation(neutralObserver.id, 1);
    expect(engine.declareWar(1, ais[0].id)).toBe(true);
    expect(engine.getRelation(neutralObserver.id, 1)).toBeCloseTo(relBefore - 10, 1);
    expect(engine.playerReputation).toBe(-10);

    // Now fabricate claim against ais[1] first
    expect(engine.performDiplomacyAction(ais[1].id, 'FABRICATE_CLAIM')).toBe(true);
    const relBeforeClaimWar = engine.getRelation(neutralObserver.id, 1);
    expect(engine.declareWar(1, ais[1].id)).toBe(true);
    expect(engine.getRelation(neutralObserver.id, 1)).toBeCloseTo(relBeforeClaimWar, 1);
    expect(engine.playerReputation).toBe(-10);
  });

  it('enforces alliance gate + 2-cap, defensive auto-join without countdown, and offensive countdown', () => {
    const engine = createPlayingEngine(106);
    const ais = engine.realms.filter((r) => !r.isPlayer && r.alive);
    const allyA = ais[0];
    const allyB = ais[1];
    const attackerC = ais[2];
    const thirdCand = ais[3];

    // Relation below +40 blocks FORM_ALLIANCE
    engine.setRelation(allyA.id, 1, ALLIANCE_MIN_RELATION - 10);
    expect(engine.performDiplomacyAction(allyA.id, 'FORM_ALLIANCE')).toBe(false);

    // Max 2 alliances
    engine.setRelation(allyA.id, 1, 70);
    engine.setRelation(allyB.id, 1, 70);
    engine.setRelation(thirdCand.id, 1, 70);
    expect(engine.performDiplomacyAction(allyA.id, 'FORM_ALLIANCE')).toBe(true);
    expect(engine.performDiplomacyAction(allyB.id, 'FORM_ALLIANCE')).toBe(true);
    expect(engine.alliances.length).toBe(MAX_PLAYER_ALLIANCES);
    expect(engine.performDiplomacyAction(thirdCand.id, 'FORM_ALLIANCE')).toBe(false);

    // Attacker declares war on player -> when war activates, defensive ally auto-joins with state === 'WAR' (no countdown)
    expect(engine.declareWar(attackerC.id, 1)).toBe(true);
    stepFor(engine, 20.5);
    expect(engine.areAtWar(attackerC.id, 1)).toBe(true);
    expect(engine.getPairState(allyA.id, attackerC.id).state).toBe('WAR');

    // Calling allyB offensively against another enemy uses normal DECLARED countdown
    const enemyD = ais[4] ?? thirdCand;
    engine.declareWar(1, enemyD.id);
    stepFor(engine, 20.5); // Player-enemyD war activates
    expect(engine.areAtWar(1, enemyD.id)).toBe(true);

    engine.godMode.forceAcceptPacts = true;
    expect(engine.callAllyToOffensiveWar(1, allyB.id, enemyD.id)).toBe(true);
    expect(engine.getPairState(allyB.id, enemyD.id).state).toBe('DECLARED');
  });

  it('carries playerReputation into new AI starting relations on expandIntoContinentalTheater', () => {
    const engine = createPlayingEngine(107);
    engine.playerReputation = -40;
    expect(engine.expandIntoContinentalTheater()).toBe(true);
    expect(engine.playerReputation).toBe(-40);
    const aiRealms = engine.realms.filter((r) => !r.isPlayer && r.alive);
    expect(aiRealms.length).toBeGreaterThan(0);
    // Starting relations reflect negative reputation bias
    const avgRel =
      aiRealms.reduce((s, r) => s + engine.getRelation(r.id, 1), 0) / aiRealms.length;
    expect(avgRel).toBeLessThan(0);
  });
});
