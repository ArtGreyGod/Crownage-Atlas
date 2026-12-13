import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../engine';
import { generateRegionalMap } from '../../maps';
import { migrateSaveData } from '../../saveMigration';
import {
  CampaignSaveData,
  FORT_DEFENSE_BONUS,
  FORT_RADIUS,
  getMapMeta,
  TerrainType,
} from '../../types';

function stepFor(engine: GameEngine, seconds: number, dt = 0.05): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    engine.step(dt);
  }
}

function createPlayingEngine(seed = 909): GameEngine {
  const engine = new GameEngine('iberian_strait', 'lord', seed);
  engine.startHeadlessMatch('iberian_strait', 'lord', seed, true);
  engine.godMode.freezeAi = true;
  stepFor(engine, 25);
  return engine;
}

describe('Regression Suite — Combat, Diplomacy, Map, Cache, Save/Load', () => {
  it('applies exact Fort +65% aura at FORT_RADIUS and clears it when Fort is lost', () => {
    const engine = createPlayingEngine(1001);
    const player = engine.getPlayer()!;
    player.gold = 999;
    player.completedTechs = [];
    player.activePolicies = [];

    // Claim a small frontier patch so we have a placeable Fort site away from Capital
    const capX = player.capitalIdx % engine.gridW;
    const capY = (player.capitalIdx / engine.gridW) | 0;
    let fortX = -1;
    let fortY = -1;
    let testIdx = -1;
    for (let dy = -6; dy <= 6 && fortX < 0; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const nx = capX + dx;
        const ny = capY + dy;
        if (nx < 0 || nx >= engine.gridW || ny < 0 || ny >= engine.gridH) continue;
        const idx = ny * engine.gridW + nx;
        if (engine.map.terrain[idx] === TerrainType.Ocean) continue;
        if (engine.owner[idx] === 0) {
          engine.owner[idx] = player.id;
          player.tileCount++;
        }
        if (engine.owner[idx] === player.id && engine.canPlaceStructure(player.id, 'FORT', nx, ny)) {
          fortX = nx;
          fortY = ny;
          testIdx = idx;
          break;
        }
      }
    }
    expect(fortX).toBeGreaterThanOrEqual(0);

    // Measure baseline without fort
    const before = engine.getCellDefenseMultiplier(testIdx, player.id);
    expect(before.fortPct).toBe(0);

    // Place fort directly and verify O(1) mask aura up to FORT_RADIUS
    const fort = engine.buildStructure(player.id, 'FORT', fortX, fortY, 0.25);
    expect(fort).not.toBeNull();
    const atFort = engine.getCellDefenseMultiplier(testIdx, player.id);
    expect(atFort.fortPct).toBeCloseTo(FORT_DEFENSE_BONUS * 100, 1);

    // Verify fractional distance <= FORT_RADIUS is covered when owned
    let radiusChecked = false;
    for (let dy = -Math.ceil(FORT_RADIUS); dy <= Math.ceil(FORT_RADIUS) && !radiusChecked; dy++) {
      for (let dx = -Math.ceil(FORT_RADIUS); dx <= Math.ceil(FORT_RADIUS); dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist > 3.5 && dist <= FORT_RADIUS) {
          const rx = fortX + dx;
          const ry = fortY + dy;
          if (rx >= 0 && rx < engine.gridW && ry >= 0 && ry < engine.gridH) {
            const rIdx = ry * engine.gridW + rx;
            if (engine.map.terrain[rIdx] !== TerrainType.Ocean) {
              // Aura only covers the defender's own tiles: claim the cell, then flag the aura dirty
              if (engine.owner[rIdx] !== player.id) {
                engine.owner[rIdx] = player.id;
                player.tileCount++;
                (engine as unknown as { fortAuraDirty: boolean }).fortAuraDirty = true;
              }
              const rDef = engine.getCellDefenseMultiplier(rIdx, player.id);
              expect(rDef.fortPct).toBeCloseTo(FORT_DEFENSE_BONUS * 100, 1);
              radiusChecked = true;
              break;
            }
          }
        }
      }
    }
    expect(radiusChecked).toBe(true);

    // Remove the Fort (simulating destruction) and recompute via aura dirty check on step
    engine.structures = engine.structures.filter((s) => !(s.x === fortX && s.y === fortY && s.type === 'FORT'));
    // Force recompute via SMITE/elimination path or godEliminateRealm? Check fortOwnerMask after build/recompute via another dirty trigger:
    // Adding and expiring a 0s outpost triggers recomputeFortAura through updateStructures
    engine.structures.push({
      id: 99999,
      type: 'OUTPOST',
      ownerId: player.id,
      x: fortX,
      y: fortY,
      idx: testIdx,
      hp: 100,
      maxHp: 100,
      caravanTimer: 99,
      seaTradeTimer: 99,
      rallyX: null,
      rallyY: null,
      fleetCooldown: 0,
      stationedTroops: 0,
      maxStationed: 0,
      remainingSec: 0.01,
      maxDurationSec: 120,
      townUpgrade: 'NONE',
    });
    stepFor(engine, 0.2);
    const afterRemoved = engine.getCellDefenseMultiplier(testIdx, player.id);
    expect(afterRemoved.fortPct).toBe(0);
  });

  it('keeps Alliances stable regardless of player outgoing relation, preserves Influence on rejection, and allows Alliance trade', () => {
    const engine = createPlayingEngine(1002);
    const player = engine.getPlayer()!;
    const ally = engine.realms.find((r) => !r.isPlayer && r.alive)!;
    const foe = engine.realms.find((r) => !r.isPlayer && r.alive && r.id !== ally.id)!;

    // AI likes player (+68), player outgoing relation slot is low (0)
    engine.setRelation(ally.id, player.id, 68);
    engine.setRelation(player.id, ally.id, -30);
    player.influence = 150;
    engine.godMode.forceAcceptPacts = true;

    expect(engine.performDiplomacyAction(ally.id, 'FORM_ALLIANCE')).toBe(true);
    const infAfterAlly = player.influence;
    expect(engine.hasMilitaryAlliance(player.id, ally.id)).toBe(true);
    expect(engine.canTradeWith(player.id, ally.id)).toBe(true);

    // Step 12s: updateAlliances must NOT break because player -> AI is -30
    stepFor(engine, 12);
    const al = engine.getAllianceBetween(player.id, ally.id);
    expect(al?.status).toBe('ACTIVE');

    // Mutual exclusion: DECLARED war blocks FORMAL_PACT and FORM_ALLIANCE and preserves Influence
    engine.godMode.forceAcceptPacts = false;
    expect(engine.declareWar(player.id, foe.id)).toBe(true);
    expect(engine.getPairState(player.id, foe.id).state).toBe('DECLARED');

    const preInf = player.influence;
    expect(engine.performDiplomacyAction(foe.id, 'FORMAL_PACT')).toBe(false);
    expect(player.influence).toBe(preInf);
    expect(engine.performDiplomacyAction(foe.id, 'FORM_ALLIANCE')).toBe(false);
    expect(player.influence).toBe(preInf);

    // Escalate to WAR, then ask reluctant tiny-relation/weak ally via Call-to-Arms: must refund Influence if declined
    stepFor(engine, 21);
    expect(engine.areAtWar(player.id, foe.id)).toBe(true);
    ally.troops = 5; // too weak to join offensive war -> shouldJoinOffensiveWar declines
    const preCallInf = player.influence;
    expect(engine.callAllyToOffensiveWar(player.id, ally.id, foe.id)).toBe(false);
    expect(player.influence).toBe(preCallInf);
    expect(infAfterAlly).toBeLessThanOrEqual(150);
  });

  it('cleans up dead realms and relocates Capital on capture', () => {
    const engine = createPlayingEngine(1003);
    const player = engine.getPlayer()!;
    const ai = engine.realms.find((r) => !r.isPlayer && r.alive)!;

    // Pick another owned tile inside AI territory to hold a secondary Town
    let altIdx = -1;
    for (let i = 0; i < engine.totalCells; i++) {
      if (engine.owner[i] === ai.id && i !== ai.capitalIdx) {
        altIdx = i;
        break;
      }
    }
    expect(altIdx).toBeGreaterThanOrEqual(0);
    const altX = altIdx % engine.gridW;
    const altY = (altIdx / engine.gridW) | 0;
    const backupTownId = 88888;
    engine.structures.push({
      id: backupTownId,
      type: 'TOWN',
      ownerId: ai.id,
      x: altX,
      y: altY,
      idx: altIdx,
      hp: 100,
      maxHp: 100,
      caravanTimer: 10,
      seaTradeTimer: 10,
      rallyX: null,
      rallyY: null,
      fleetCooldown: 0,
      stationedTroops: 0,
      maxStationed: 0,
      remainingSec: null,
      maxDurationSec: null,
      townUpgrade: 'NONE',
    });

    // Give AI a corridor & active offensive & fleet to verify elimination cleanup later
    const oldCapIdx = ai.capitalIdx;
    const oldCapX = oldCapIdx % engine.gridW;
    const oldCapY = (oldCapIdx / engine.gridW) | 0;

    // Directly simulate player capturing ONLY the old capital tile via annexation brush of radius 1
    // First remove all AI defenses/troops around oldCapIdx cleanly: claim oldCapIdx via processOffensives or war
    // Easiest deterministic test of handleRealmEliminated: eliminate via godEliminateRealm and verify 0 ghosts!
    engine.offensives.push({
      id: 77777,
      attackerId: ai.id,
      targetOwnerId: 0,
      troopsRemaining: 100,
      initialTroops: 100,
      focusX: oldCapX,
      focusY: oldCapY,
      isFocused: false,
      age: 0,
      frontierCells: [],
      corridorId: null,
    });
    engine.godEliminateRealm(ai.id);

    expect(ai.alive).toBe(false);
    expect(engine.structures.some((s) => s.ownerId === ai.id)).toBe(false);
    expect(engine.offensives.some((o) => o.attackerId === ai.id || o.targetOwnerId === ai.id)).toBe(false);
    expect(engine.pacts.some((p) => p.realmA === ai.id || p.realmB === ai.id)).toBe(false);
    expect(engine.alliances.some((a) => a.realmA === ai.id || a.realmB === ai.id)).toBe(false);

    // Also test capital relocation cleanly using godMode ANNEX on another AI's capital tile
    const ai2 = engine.realms.find((r) => !r.isPlayer && r.alive)!;
    let ai2AltIdx = -1;
    for (let i = 0; i < engine.totalCells; i++) {
      if (
        engine.owner[i] === ai2.id &&
        i !== ai2.capitalIdx &&
        Math.hypot((i % engine.gridW) - (ai2.capitalIdx % engine.gridW), ((i / engine.gridW) | 0) - ((ai2.capitalIdx / engine.gridW) | 0)) > 2.5
      ) {
        ai2AltIdx = i;
        break;
      }
    }
    if (ai2AltIdx >= 0) {
      const a2x = ai2AltIdx % engine.gridW;
      const a2y = (ai2AltIdx / engine.gridW) | 0;
      engine.structures.push({
        id: 88889,
        type: 'TOWN',
        ownerId: ai2.id,
        x: a2x,
        y: a2y,
        idx: ai2AltIdx,
        hp: 100,
        maxHp: 100,
        caravanTimer: 10,
        seaTradeTimer: 10,
        rallyX: null,
        rallyY: null,
        fleetCooldown: 0,
        stationedTroops: 0,
        maxStationed: 0,
        remainingSec: null,
        maxDurationSec: null,
        townUpgrade: 'NONE',
      });
      const oldC = ai2.capitalIdx;
      const cx = oldC % engine.gridW;
      const cy = (oldC / engine.gridW) | 0;
      engine.godMode.brush = 'ANNEX';
      engine.godMode.brushRealmId = player.id;
      engine.godMode.brushRadius = 1;
      engine.godApplyBrush(cx, cy, false);
      if (ai2.alive) {
        expect(engine.owner[ai2.capitalIdx]).toBe(ai2.id);
        expect(engine.structures.find((s) => s.idx === ai2.capitalIdx)?.type).toBe('CAPITAL');
      }
    }
  });

  it('rejects naval rally waypoints on own territory and refunds 60% troops on failed landings', () => {
    const engine = createPlayingEngine(1004);
    const player = engine.getPlayer()!;
    player.gold = 999;

    // Grant player an unclaimed coastal tile and place a Port there
    let coastX = -1;
    let coastY = -1;
    for (let i = 0; i < engine.totalCells; i++) {
      if (engine.map.isCoast[i] === 1 && engine.owner[i] === 0) {
        const cx = i % engine.gridW;
        const cy = (i / engine.gridW) | 0;
        engine.owner[i] = player.id;
        player.tileCount++;
        if (engine.canPlaceStructure(player.id, 'PORT', cx, cy)) {
          coastX = cx;
          coastY = cy;
          break;
        }
      }
    }
    expect(coastX).toBeGreaterThanOrEqual(0);
    const port = engine.buildStructure(player.id, 'PORT', coastX, coastY, 0.25)!;
    expect(port).not.toBeNull();

    const capX = player.capitalIdx % engine.gridW;
    const capY = (player.capitalIdx / engine.gridW) | 0;
    expect(engine.setPortRallyWaypoint(port.id, capX, capY)).toBe(false);
    expect(port.rallyX).toBeNull();

    // Give enemy a clean coastal beachhead >= 6 tiles from existing structures so we can legally fortify it
    const enemy = engine.realms.find((r) => !r.isPlayer && r.alive)!;
    enemy.gold = 999;
    let targetX = -1;
    let targetY = -1;
    for (let i = 0; i < engine.totalCells; i++) {
      if (engine.map.isCoast[i] === 1 && engine.owner[i] === 0) {
        const tx = i % engine.gridW;
        const ty = (i / engine.gridW) | 0;
        if (
          Math.hypot(tx - coastX, ty - coastY) >= 8 &&
          engine.structures.every((s) => Math.hypot(s.x - tx, s.y - ty) > 6)
        ) {
          targetX = tx;
          targetY = ty;
          break;
        }
      }
    }
    expect(targetX).toBeGreaterThanOrEqual(0);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = targetX + dx;
        const ny = targetY + dy;
        if (nx < 0 || nx >= engine.gridW || ny < 0 || ny >= engine.gridH) continue;
        const nIdx = ny * engine.gridW + nx;
        if (engine.map.terrain[nIdx] !== TerrainType.Ocean && engine.owner[nIdx] !== player.id) {
          engine.owner[nIdx] = enemy.id;
          enemy.tileCount++;
          engine.map.terrain[nIdx] = TerrainType.Highlands;
        }
      }
    }
    expect(engine.buildStructure(enemy.id, 'FORT', targetX, targetY, 0.25)).not.toBeNull();
    engine.territoryDirty = true;
    expect(engine.setPortRallyWaypoint(port.id, targetX, targetY)).toBe(true);
    expect(engine.declareWar(player.id, enemy.id)).toBe(true);
    stepFor(engine, 20.5);
    expect(engine.areAtWar(player.id, enemy.id)).toBe(true);

    // Give enemy march_wardens (+20% fort efficiency) so Highlands + Fort => 22 * 1.5 * 1.78 = 58.74 > 55 troops
    enemy.activePolicies = ['march_wardens'];
    player.troops = 460;
    const prevPlayerTiles = player.tileCount;
    expect(engine.launchFleetFromPort(port.id, 0.12)).toBe(true); // commits floor(460 * 0.12) = 55
    const landedFleet = engine.fleets[engine.fleets.length - 1];
    const fleetTroops = landedFleet.troops;
    const expectedRefund = Math.round(fleetTroops * 0.6);

    const preArrivalDuration = landedFleet.duration;
    stepFor(engine, Math.max(0, preArrivalDuration - 0.1));
    const troopsJustBeforeLanding = player.troops;
    stepFor(engine, 0.2);
    expect(engine.fleets.length).toBe(0);
    expect(player.tileCount).toBe(prevPlayerTiles);
    expect(player.troops).toBeGreaterThanOrEqual(troopsJustBeforeLanding + expectedRefund - 1);
  });

  it('excludes Caspian Sea interior as Ocean on afro_eurasian_heartland', () => {
    const meta = getMapMeta('afro_eurasian_heartland');
    const map = generateRegionalMap('afro_eurasian_heartland');
    expect(map.terrain[56 * meta.gridW + 129]).toBe(TerrainType.Ocean);
  });

  it('excludes Ocean from WorldSpatialCache borders and tracks recentConqueredTiles', () => {
    const engine = createPlayingEngine(1005);
    const player = engine.getPlayer()!;
    engine.recentConqueredTiles.delete(player.id);
    stepFor(engine, 0.8);
    const baselineThreat = engine.getCachedSpatialData().threatScores.get(player.id) ?? 0;

    engine.recentConqueredTiles.set(player.id, 120);
    stepFor(engine, 0.8);
    const spatial = engine.getCachedSpatialData();
    const heatThreat = spatial.threatScores.get(player.id) ?? 0;
    expect(heatThreat).toBeGreaterThan(baselineThreat);

    for (const cells of spatial.neutralBordersByRealm.values()) {
      for (const idx of cells) {
        expect(engine.map.terrain[idx]).not.toBe(TerrainType.Ocean);
      }
    }
    for (const cells of spatial.rivalBordersByPair.values()) {
      for (const idx of cells) {
        expect(engine.map.terrain[idx]).not.toBe(TerrainType.Ocean);
      }
    }
  });

  it('validates corrupted saves without wiping active match and synthesizes v1 wars', () => {
    const engine = createPlayingEngine(1006);
    const origMap = engine.mapId;
    const origTiles = engine.getPlayer()!.tileCount;

    const badSave = engine.exportSaveData('bad', 'Bad', false);
    badSave.ownerRle = [0, 10]; // mismatched cell count!
    expect(engine.importSaveData(badSave)).toBe(false);
    expect(engine.mapId).toBe(origMap);
    expect(engine.getPlayer()!.tileCount).toBe(origTiles);

    const v1Save: CampaignSaveData = {
      ...engine.exportSaveData('v1', 'V1', false),
      version: 1,
      diplomaticPairs: [],
      offensives: [
        {
          id: 500,
          attackerId: 1,
          targetOwnerId: 2,
          troopsRemaining: 120,
          initialTroops: 120,
          focusX: 10,
          focusY: 10,
          isFocused: false,
          age: 0,
          frontierCells: [],
          corridorId: null,
        },
      ],
    };
    const migrated = migrateSaveData(v1Save);
    const pair12 = migrated.diplomaticPairs?.find(
      (p) => (p.realmA === 1 && p.realmB === 2) || (p.realmA === 2 && p.realmB === 1)
    );
    expect(pair12?.state).toBe('WAR');
  });

  it('rejects unaffordable negative-gold narrative event choices', () => {
    const engine = createPlayingEngine(1007);
    const player = engine.getPlayer()!;
    engine.godMode.infiniteGold = false;
    player.gold = 15;
    engine.activeEvent = {
      uid: 99,
      templateId: 'test_costly',
      title: 'Royal Demand',
      subtitle: 'Treasury Test',
      body: 'Costs gold.',
      yearLabel: 'Spring 1340',
      choices: [
        {
          id: 'pay_lots',
          label: 'Pay 200g',
          effectText: '-200g',
          goldDelta: -200,
        },
        {
          id: 'decline',
          label: 'Decline',
          effectText: 'No change',
        },
      ],
    };

    expect(engine.resolveNarrativeEvent('pay_lots')).toBe(false);
    expect(engine.activeEvent).not.toBeNull();
    expect(engine.resolveNarrativeEvent('decline')).toBe(true);
    expect(engine.activeEvent).toBeNull();
  });
});
