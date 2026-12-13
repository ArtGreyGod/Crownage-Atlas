import { FORT_DEFENSE_BONUS, TERRAIN_INFO, TerrainType } from '../types';
import type { AiCachedBorderSummary, AiOwnBorderCell, AiRealmSnapshot } from './types';

export interface WorldSpatialCacheData {
  neighborsByRealm: Map<number, Set<number>>;
  neutralBordersByRealm: Map<number, number[]>;
  rivalBordersByPair: Map<string, number[]>;
  ownBorderCellsByRealm: Map<number, AiOwnBorderCell[]>;
  pairDefenseSummary: Map<string, AiCachedBorderSummary>;
  threatScores: Map<number, number>;
  lastBuiltAtSec: number;
}

const DEFENSE_CAP = 500;

export class WorldSpatialCache {
  private data: WorldSpatialCacheData | null = null;
  private lastBuiltElapsed = -999;
  private dirty = true;

  public invalidate(): void {
    this.dirty = true;
  }

  public getOrRebuild(params: {
    elapsedSec: number;
    gridW: number;
    gridH: number;
    totalLandTiles: number;
    owner: Uint8Array;
    terrain: Uint8Array;
    fortOwnerMask: Uint8Array;
    realms: readonly AiRealmSnapshot[];
    minRebuildIntervalSec?: number;
  }): WorldSpatialCacheData {
    const interval = params.minRebuildIntervalSec ?? 0.75;
    if (!this.dirty && this.data && Math.abs(params.elapsedSec - this.lastBuiltElapsed) < interval) {
      return this.data;
    }

    const { gridW, gridH, owner, terrain, fortOwnerMask, realms, totalLandTiles, elapsedSec } = params;
    const neighborsByRealm = new Map<number, Set<number>>();
    const neutralBordersByRealm = new Map<number, number[]>();
    const rivalBordersByPair = new Map<string, number[]>();
    const ownBorderCellsByRealm = new Map<number, AiOwnBorderCell[]>();

    // Track per-pair accumulation for defense summaries
    const pairAcc = new Map<
      string,
      {
        count: number;
        sumDef: number;
        fortHits: number;
        sumX: number;
        sumY: number;
        weakestIdx: number;
        weakestDef: number;
      }
    >();

    for (const r of realms) {
      if (!r.alive) continue;
      neighborsByRealm.set(r.id, new Set<number>());
      neutralBordersByRealm.set(r.id, []);
      ownBorderCellsByRealm.set(r.id, []);
    }

    for (let y = 0; y < gridH; y++) {
      const row = y * gridW;
      for (let x = 0; x < gridW; x++) {
        const idx = row + x;
        const terr = terrain[idx] as TerrainType;
        if (terr === TerrainType.Ocean) continue;

        const cellOwner = owner[idx];
        const left = x > 0 ? owner[idx - 1] : cellOwner;
        const right = x < gridW - 1 ? owner[idx + 1] : cellOwner;
        const up = y > 0 ? owner[idx - gridW] : cellOwner;
        const down = y < gridH - 1 ? owner[idx + gridW] : cellOwner;

        if (cellOwner === 0) {
          // Neutral cell adjacent to up to 4 different realms
          let addedA = 0;
          let addedB = 0;
          const adj = [left, right, up, down];
          for (let k = 0; k < 4; k++) {
            const ao = adj[k];
            if (ao > 0 && ao !== addedA && ao !== addedB) {
              const list = neutralBordersByRealm.get(ao);
              if (list) list.push(idx);
              if (addedA === 0) addedA = ao;
              else addedB = ao;
            }
          }
          continue;
        }

        // Owned cell: record foreign neighbors & border defense stats
        let foreignNeighbor = -1;
        let seen1 = 0;
        let seen2 = 0;
        const adj = [left, right, up, down];
        for (let k = 0; k < 4; k++) {
          const ao = adj[k];
          if (ao === cellOwner) continue;
          if (foreignNeighbor === -1 || (foreignNeighbor === 0 && ao > 0)) {
            foreignNeighbor = ao;
          }
          if (ao <= 0) continue;
          if (ao === seen1 || ao === seen2) continue;
          if (seen1 === 0) seen1 = ao;
          else seen2 = ao;

          neighborsByRealm.get(ao)?.add(cellOwner);
          neighborsByRealm.get(cellOwner)?.add(ao);

          // `idx` belongs to `cellOwner` and borders `ao` -> attackable by `ao`!
          const pairKey = `${ao}:${cellOwner}`;
          let pairList = rivalBordersByPair.get(pairKey);
          if (!pairList) {
            pairList = [];
            rivalBordersByPair.set(pairKey, pairList);
          }
          if (pairList.length < DEFENSE_CAP) {
            pairList.push(idx);
          }

          const hasFort = fortOwnerMask[idx] === cellOwner;
          const terrDef = TERRAIN_INFO[terr]?.defenseBonus ?? 0;
          const defMult = (1 + terrDef) * (hasFort ? 1 + FORT_DEFENSE_BONUS : 1);

          let acc = pairAcc.get(pairKey);
          if (!acc) {
            acc = {
              count: 0,
              sumDef: 0,
              fortHits: 0,
              sumX: 0,
              sumY: 0,
              weakestIdx: idx,
              weakestDef: defMult,
            };
            pairAcc.set(pairKey, acc);
          }
          acc.count++;
          acc.sumDef += defMult;
          if (hasFort) acc.fortHits++;
          acc.sumX += x;
          acc.sumY += y;
          if (defMult < acc.weakestDef) {
            acc.weakestDef = defMult;
            acc.weakestIdx = idx;
          }
        }

        if (foreignNeighbor !== -1) {
          const ownList = ownBorderCellsByRealm.get(cellOwner);
          if (ownList && ownList.length < DEFENSE_CAP) {
            ownList.push({ idx, x, y, foreignOwnerId: foreignNeighbor, terrain: terr });
          }
        }
      }
    }

    const pairDefenseSummary = new Map<string, AiCachedBorderSummary>();
    for (const [key, acc] of pairAcc) {
      pairDefenseSummary.set(key, {
        borderLen: acc.count,
        avgDefenseMult: acc.sumDef / Math.max(1, acc.count),
        fortCoverage: acc.fortHits / Math.max(1, acc.count),
        weakestCellIdx: acc.weakestIdx,
        weakestScore: acc.weakestDef,
        centroidX: acc.sumX / Math.max(1, acc.count),
        centroidY: acc.sumY / Math.max(1, acc.count),
      });
    }

    const threatScores = new Map<number, number>();
    const safeTotalLand = Math.max(1, totalLandTiles);
    for (const r of realms) {
      if (!r.alive) continue;
      const landPct = (r.tileCount / safeTotalLand) * 100;
      const recentPct = (r.recentConqueredTiles / safeTotalLand) * 100;
      const threat = landPct * 1.45 + recentPct * 1.6 + Math.max(0, (r.troops - 1200) / 220);
      threatScores.set(r.id, threat);
    }

    this.data = {
      neighborsByRealm,
      neutralBordersByRealm,
      rivalBordersByPair,
      ownBorderCellsByRealm,
      pairDefenseSummary,
      threatScores,
      lastBuiltAtSec: elapsedSec,
    };
    this.lastBuiltElapsed = elapsedSec;
    this.dirty = false;
    return this.data;
  }
}
