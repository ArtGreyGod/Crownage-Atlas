import { GameEngine } from '../engine';
import type { AIPersonality, DifficultyId, MapId } from '../types';

export interface SimPersonalityMetrics {
  count: number;
  warsStarted: number;
  betrayals: number;
  fortsBuilt: number;
  alliancesFormed: number;
  claimsFabricated: number;
  peacesSigned: number;
}

export interface SimRunReport {
  mapId: MapId;
  difficultyId: DifficultyId;
  seed: number;
  simSeconds: number;
  warnedAttacksOnPlayer: number;
  unwarnedAttacksOnPlayer: number;
  avgRealmsAtWarWithPlayer: number;
  maxRealmsAtWarWithPlayer: number;
  aiVsAiWars: number;
  aiVsAiPeaces: number;
  aiVsAiAlliances: number;
  coalitionsFormed: number;
  avgAiFrameMs: number;
  p95AiFrameMs: number;
  personality: Record<AIPersonality, SimPersonalityMetrics>;
}

function emptyPersonalityMap(): Record<AIPersonality, SimPersonalityMetrics> {
  return {
    Expansionist: {
      count: 0,
      warsStarted: 0,
      betrayals: 0,
      fortsBuilt: 0,
      alliancesFormed: 0,
      claimsFabricated: 0,
      peacesSigned: 0,
    },
    Fortifier: {
      count: 0,
      warsStarted: 0,
      betrayals: 0,
      fortsBuilt: 0,
      alliancesFormed: 0,
      claimsFabricated: 0,
      peacesSigned: 0,
    },
    Corsair: {
      count: 0,
      warsStarted: 0,
      betrayals: 0,
      fortsBuilt: 0,
      alliancesFormed: 0,
      claimsFabricated: 0,
      peacesSigned: 0,
    },
    Diplomat: {
      count: 0,
      warsStarted: 0,
      betrayals: 0,
      fortsBuilt: 0,
      alliancesFormed: 0,
      claimsFabricated: 0,
      peacesSigned: 0,
    },
  };
}

function driveScriptedPlayer(engine: GameEngine, mode: 'expand' | 'passive_contested'): void {
  const player = engine.getPlayer();
  if (!player || !player.alive) return;
  const ratio = player.troops / Math.max(1, player.maxTroops);
  if (mode === 'expand' && ratio > 0.55) {
    const neutral = engine.findBorderCells(player.id, 0);
    if (neutral.length > 0) {
      const idx = neutral[Math.floor(engine.rng.next() * neutral.length)];
      engine.launchAttack(player.id, idx % engine.gridW, (idx / engine.gridW) | 0, 0.25, false);
    }
  } else if (mode === 'passive_contested' && engine.elapsedSec < 220 && ratio > 0.62) {
    const neutral = engine.findBorderCells(player.id, 0);
    if (neutral.length > 0) {
      const idx = neutral[Math.floor(engine.rng.next() * neutral.length)];
      engine.launchAttack(player.id, idx % engine.gridW, (idx / engine.gridW) | 0, 0.14, false);
    }
  }
  if (player.gold >= 160) {
    const capX = player.capitalIdx % engine.gridW;
    const capY = (player.capitalIdx / engine.gridW) | 0;
    const towns = engine.structures.filter((s) => s.ownerId === 1 && s.type === 'TOWN').length;
    if (towns < 3) {
      const spot = engine.resolveStructureCell(1, 'TOWN', capX + 5, capY + 2);
      if (spot.ok) engine.buildStructure(1, 'TOWN', spot.x, spot.y);
    }
  }
}

export function runHeadlessSimulation(params: {
  mapId: MapId;
  difficultyId: DifficultyId;
  seed: number;
  simSeconds?: number;
  dt?: number;
  playerMode?: 'expand' | 'passive_contested' | 'none';
}): SimRunReport {
  const simSeconds = params.simSeconds ?? 1200;
  const dt = Math.min(0.05, params.dt ?? 0.05);
  const steps = Math.floor(simSeconds / dt);
  const engine = new GameEngine(params.mapId, params.difficultyId, params.seed);
  engine.startHeadlessMatch(params.mapId, params.difficultyId, params.seed, true);

  const personality = emptyPersonalityMap();
  for (const r of engine.realms) {
    if (!r.isPlayer) personality[r.personality].count++;
  }

  const aiTimes: number[] = [];
  let sumRealmsAtWarWithPlayer = 0;
  let maxRealmsAtWarWithPlayer = 0;
  let sampleCount = 0;

  let prevAttackingPlayerIds = new Set<number>();
  const warnedRealmsForPlayer = new Set<number>();
  let warnedAttacksOnPlayer = 0;
  let unwarnedAttacksOnPlayer = 0;

  const seenLogIds = new Set<number>();
  const prevBreakingPacts = new Set<number>();
  const prevClaims = new Set<string>();
  let aiVsAiWars = 0;
  let aiVsAiPeaces = 0;
  let aiVsAiAlliances = 0;
  let coalitionsFormed = 0;

  for (let s = 0; s < steps; s++) {
    if (engine.phase !== 'PLAYING') break;

    const pMode = params.playerMode ?? 'expand';
    if (pMode !== 'none' && s % 60 === 0) {
      driveScriptedPlayer(engine, pMode);
    }

    // Track warnings BEFORE the step advances
    for (const pair of engine.diplomaticPairs.values()) {
      if (pair.state === 'DECLARED' && (pair.realmA === 1 || pair.realmB === 1)) {
        const otherId = pair.realmA === 1 ? pair.realmB : pair.realmA;
        warnedRealmsForPlayer.add(otherId);
      }
      if (pair.state === 'WAR' && (pair.realmA === 1 || pair.realmB === 1)) {
        const otherId = pair.realmA === 1 ? pair.realmB : pair.realmA;
        if (pair.declaredByRealmId === 1) {
          warnedRealmsForPlayer.add(otherId);
        }
      }
    }
    for (const p of engine.pacts) {
      if (p.status === 'BREAKING' && (p.realmA === 1 || p.realmB === 1)) {
        warnedRealmsForPlayer.add(p.realmA === 1 ? p.realmB : p.realmA);
      }
    }

    engine.step(dt);
    aiTimes.push(engine.lastAiTickMs);

    for (const ck of prevClaims) {
      if (!engine.claims.has(ck)) prevClaims.delete(ck);
    }
    for (const [ck] of engine.claims) {
      if (!prevClaims.has(ck)) {
        prevClaims.add(ck);
        const claimerId = Number(ck.split(':')[0]);
        const claimer = engine.getRealm(claimerId);
        if (claimer && !claimer.isPlayer) {
          personality[claimer.personality].claimsFabricated++;
        }
      }
    }

    for (const p of engine.pacts) {
      if (p.status === 'BREAKING' && !prevBreakingPacts.has(p.id)) {
        prevBreakingPacts.add(p.id);
        const breaker = engine.getRealm(p.brokenByRealmId ?? 0);
        if (breaker && !breaker.isPlayer) {
          personality[breaker.personality].betrayals++;
        }
      }
    }

    for (const entry of engine.diplomacyLog) {
      if (seenLogIds.has(entry.id)) continue;
      seenLogIds.add(entry.id);
      if (
        entry.category === 'WAR' &&
        (entry.text.includes('declared war') || entry.text.includes('WAR DECLARED:'))
      ) {
        const declId = entry.involvedRealmIds[0];
        const decl = engine.getRealm(declId);
        if (decl && !decl.isPlayer) {
          personality[decl.personality].warsStarted++;
          if (!entry.involvedRealmIds.includes(1)) aiVsAiWars++;
        }
      } else if (entry.category === 'PEACE') {
        for (const id of entry.involvedRealmIds) {
          const rm = engine.getRealm(id);
          if (rm && !rm.isPlayer) personality[rm.personality].peacesSigned++;
        }
        if (!entry.involvedRealmIds.includes(1)) aiVsAiPeaces++;
      } else if (entry.category === 'ALLIANCE' && entry.text.includes('forged a Military Alliance')) {
        for (const id of entry.involvedRealmIds) {
          const rm = engine.getRealm(id);
          if (rm && !rm.isPlayer) personality[rm.personality].alliancesFormed++;
        }
        if (!entry.involvedRealmIds.includes(1)) aiVsAiAlliances++;
      } else if (entry.category === 'COALITION' && entry.text.includes('COALITION FORMED')) {
        coalitionsFormed++;
      }
    }

    for (const pair of engine.diplomaticPairs.values()) {
      if (pair.state === 'DECLARED' && (pair.realmA === 1 || pair.realmB === 1)) {
        warnedRealmsForPlayer.add(pair.realmA === 1 ? pair.realmB : pair.realmA);
      }
    }

    const curAtWarWithPlayer = new Set<number>();
    for (const pair of engine.diplomaticPairs.values()) {
      if (pair.state === 'WAR' && (pair.realmA === 1 || pair.realmB === 1)) {
        curAtWarWithPlayer.add(pair.realmA === 1 ? pair.realmB : pair.realmA);
      }
    }

    const curAttackingPlayer = new Set<number>(curAtWarWithPlayer);
    for (const off of engine.offensives) {
      if (off.attackerId !== 1 && off.targetOwnerId === 1) {
        curAttackingPlayer.add(off.attackerId);
      }
    }
    for (const fl of engine.fleets) {
      if (fl.ownerId !== 1) {
        const tIdx = fl.targetY * engine.gridW + fl.targetX;
        if (engine.owner[tIdx] === 1) curAttackingPlayer.add(fl.ownerId);
      }
    }

    for (const atkId of curAttackingPlayer) {
      if (!prevAttackingPlayerIds.has(atkId)) {
        if (warnedRealmsForPlayer.has(atkId)) {
          warnedAttacksOnPlayer++;
        } else {
          unwarnedAttacksOnPlayer++;
        }
      }
    }

    prevAttackingPlayerIds = curAttackingPlayer;
    sumRealmsAtWarWithPlayer += curAtWarWithPlayer.size;
    if (curAtWarWithPlayer.size > maxRealmsAtWarWithPlayer) {
      maxRealmsAtWarWithPlayer = curAtWarWithPlayer.size;
    }
    sampleCount++;
  }

  for (const r of engine.realms) {
    if (!r.isPlayer) {
      personality[r.personality].fortsBuilt += r.fortsBuilt;
    }
  }

  aiTimes.sort((a, b) => a - b);
  const avgAiFrameMs =
    aiTimes.length > 0 ? aiTimes.reduce((a, b) => a + b, 0) / aiTimes.length : 0;
  const p95AiFrameMs =
    aiTimes.length > 0 ? aiTimes[Math.min(aiTimes.length - 1, Math.floor(aiTimes.length * 0.95))] : 0;

  return {
    mapId: params.mapId,
    difficultyId: params.difficultyId,
    seed: params.seed,
    simSeconds: engine.elapsedSec,
    warnedAttacksOnPlayer,
    unwarnedAttacksOnPlayer,
    avgRealmsAtWarWithPlayer: sampleCount > 0 ? sumRealmsAtWarWithPlayer / sampleCount : 0,
    maxRealmsAtWarWithPlayer,
    aiVsAiWars,
    aiVsAiPeaces,
    aiVsAiAlliances,
    coalitionsFormed,
    avgAiFrameMs,
    p95AiFrameMs,
    personality,
  };
}

if (import.meta.main) {
  const scenarios: Array<{
    mapId: MapId;
    difficultyId: DifficultyId;
    seed: number;
    simSeconds: number;
    playerMode: 'expand' | 'passive_contested';
  }> = [
    { mapId: 'iberian_strait', difficultyId: 'squire', seed: 101, simSeconds: 1400, playerMode: 'expand' },
    { mapId: 'iberian_strait', difficultyId: 'lord', seed: 202, simSeconds: 1400, playerMode: 'expand' },
    { mapId: 'iberian_strait', difficultyId: 'sovereign', seed: 303, simSeconds: 1400, playerMode: 'passive_contested' },
    { mapId: 'world_atlas', difficultyId: 'lord', seed: 404, simSeconds: 1000, playerMode: 'expand' },
  ];

  console.log('=== Crownage Atlas AI Simulation Report ===');
  for (const sc of scenarios) {
    const r = runHeadlessSimulation(sc);
    console.log(
      `\n[${r.mapId} · ${r.difficultyId} (${sc.playerMode}) · seed=${r.seed} · t=${r.simSeconds.toFixed(0)}s]`
    );
    console.log(
      `  Player attacks -> warned: ${r.warnedAttacksOnPlayer}, unwarned: ${r.unwarnedAttacksOnPlayer}`
    );
    console.log(
      `  Realms at war w/ player -> avg: ${r.avgRealmsAtWarWithPlayer.toFixed(2)}, max: ${r.maxRealmsAtWarWithPlayer}`
    );
    console.log(
      `  AI-AI -> wars: ${r.aiVsAiWars}, peaces: ${r.aiVsAiPeaces}, alliances: ${r.aiVsAiAlliances}, coalitions: ${r.coalitionsFormed}`
    );
    console.log(
      `  AI perf -> avg: ${r.avgAiFrameMs.toFixed(3)}ms, p95: ${r.p95AiFrameMs.toFixed(3)}ms`
    );
    for (const [p, m] of Object.entries(r.personality)) {
      console.log(
        `  ${p.padEnd(13)} n=${m.count} wars=${m.warsStarted} betray=${m.betrayals} forts=${m.fortsBuilt} allies=${m.alliancesFormed} claims=${m.claimsFabricated} peace=${m.peacesSigned}`
      );
    }
  }
}
