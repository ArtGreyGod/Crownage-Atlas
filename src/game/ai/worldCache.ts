import { FORT_DEFENSE_BONUS, TERRAIN_INFO, TerrainType } from '../types';
import type { AiCachedBorderSummary, AiOwnBorderCell, AiRealmSnapshot } from './types';

export interface WorldSpatialCacheData {
  neighborsByRealm: Map<number, Set<number>>;
  neutralBordersByRealm: Map<number, number[]>;
  rivalBordersByPair: Map<string, number[]>;
  ownBorderCellsByRealm: Map<number, AiOwnBorderCell[]>;
  ownCoastCellsByRealm: Map<number, number[]>;
  ownLandSampleByRealm: Map<number, number[]>;
  pairDefenseSummary: Map<string, AiCachedBorderSummary>;
  threatScores: Map<number, number>;
  lastBuiltAtSec: number;
}

const DEFENSE_CAP = 500;
const COAST_SAMPLE_CAP = 160;
const LAND_SAMPLE_CAP = 180;

export class WorldSpatialCache {
  private data: WorldSpatialCacheData | null = null;
  private lastBuiltElapsed = -999;
  private dirty = true;

  public invalidate(): void {
    this.dirty = true;
  }

  public isFresh(elapsedSec: number, minRebuildIntervalSec = 0.75): boolean {
    return (
      !this.dirty &&
      this.data !== null &&
      Math.abs(elapsedSec - this.lastBuiltElapsed) < minRebuildIntervalSec
    );
  }

  public getCached(): WorldSpatialCacheData | null {
    return this.data;
  }

  public getOrRebuild(params: {
    elapsedSec: number;
    gridW: number;
    gridH: number;
    totalLandTiles: number;
    owner: Uint8Array;
    terrain: Uint8Array;
    isCoast?: Uint8Array;
    fortOwnerMask: Uint8Array;
    realms: readonly AiRealmSnapshot[];
    minRebuildIntervalSec?: number;
  }): WorldSpatialCacheData {
    const interval = params.minRebuildIntervalSec ?? 0.75;
    if (this.isFresh(params.elapsedSec, interval) && this.data) {
      return this.data;
    }

    const { gridW, gridH, owner, terrain, isCoast, fortOwnerMask, realms, totalLandTiles, elapsedSec } = params;
    const neighborsByRealm = new Map<number, Set<number>>();
    const neutralBordersByRealm = new Map<number, number[]>();
    const rivalBordersByPair = new Map<string, number[]>();
    const ownBorderCellsByRealm = new Map<number, AiOwnBorderCell[]>();
    const ownNeutralBorderCellsByRealm = new Map<number, AiOwnBorderCell[]>();
    const ownCoastCellsByRealm = new Map<number, number[]>();
    const ownLandSampleByRealm = new Map<number, number[]>();
    const landTileStrideSeen = new Int32Array(256);

    const pairAcc = new Map<
      number,
      {
        attackerId: number;
        defenderId: number;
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
      ownNeutralBorderCellsByRealm.set(r.id, []);
      ownCoastCellsByRealm.set(r.id, []);
      ownLandSampleByRealm.set(r.id, []);
    }

    const recordRivalNeighbor = (
      cellOwner: number,
      ao: number,
      idx: number,
      x: number,
      y: number,
      terr: TerrainType
    ): void => {
      neighborsByRealm.get(ao)?.add(cellOwner);
      neighborsByRealm.get(cellOwner)?.add(ao);

      const packed = (ao << 8) | cellOwner;
      let pairList = rivalBordersByPair.get(`${ao}:${cellOwner}`);
      if (!pairList) {
        pairList = [];
        rivalBordersByPair.set(`${ao}:${cellOwner}`, pairList);
      }
      if (pairList.length < DEFENSE_CAP) {
        pairList.push(idx);
      }

      const hasFort = fortOwnerMask[idx] === cellOwner;
      const terrDef = TERRAIN_INFO[terr]?.defenseBonus ?? 0;
      const defMult = (1 + terrDef) * (hasFort ? 1 + FORT_DEFENSE_BONUS : 1);

      let acc = pairAcc.get(packed);
      if (!acc) {
        acc = {
          attackerId: ao,
          defenderId: cellOwner,
          count: 0,
          sumDef: 0,
          fortHits: 0,
          sumX: 0,
          sumY: 0,
          weakestIdx: idx,
          weakestDef: defMult,
        };
        pairAcc.set(packed, acc);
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
    };

    for (let y = 0; y < gridH; y++) {
      const row = y * gridW;
      for (let x = 0; x < gridW; x++) {
        const idx = row + x;
        const terr = terrain[idx] as TerrainType;
        if (terr === TerrainType.Ocean) continue;

        const cellOwner = owner[idx];
        // Mask Ocean neighbors to cellOwner so coastline tiles never pollute land borders
        const left = x > 0 && terrain[idx - 1] !== TerrainType.Ocean ? owner[idx - 1] : cellOwner;
        const right = x < gridW - 1 && terrain[idx + 1] !== TerrainType.Ocean ? owner[idx + 1] : cellOwner;
        const up = y > 0 && terrain[idx - gridW] !== TerrainType.Ocean ? owner[idx - gridW] : cellOwner;
        const down = y < gridH - 1 && terrain[idx + gridW] !== TerrainType.Ocean ? owner[idx + gridW] : cellOwner;

        if (cellOwner === 0) {
          let addedA = 0;
          let addedB = 0;
          let addedC = 0;
          if (left > 0) {
            neutralBordersByRealm.get(left)?.push(idx);
            addedA = left;
          }
          if (right > 0 && right !== addedA) {
            neutralBordersByRealm.get(right)?.push(idx);
            if (addedA === 0) addedA = right;
            else addedB = right;
          }
          if (up > 0 && up !== addedA && up !== addedB) {
            neutralBordersByRealm.get(up)?.push(idx);
            if (addedA === 0) addedA = up;
            else if (addedB === 0) addedB = up;
            else addedC = up;
          }
          if (down > 0 && down !== addedA && down !== addedB && down !== addedC) {
            neutralBordersByRealm.get(down)?.push(idx);
          }
          continue;
        }

        // Sample coastal & interior land cells for O(1) AI Port/Town spot selection
        if (isCoast && isCoast[idx] === 1) {
          const coastList = ownCoastCellsByRealm.get(cellOwner);
          if (coastList && coastList.length < COAST_SAMPLE_CAP) {
            coastList.push(idx);
          }
        }
        if (cellOwner < 256) {
          const seenN = landTileStrideSeen[cellOwner]++;
          if ((seenN & 3) === 0) {
            const landList = ownLandSampleByRealm.get(cellOwner);
            if (landList && landList.length < LAND_SAMPLE_CAP) {
              landList.push(idx);
            }
          }
        }

        let foreignNeighbor = -1;
        let seen1 = 0;
        let seen2 = 0;
        let seen3 = 0;

        if (left !== cellOwner) {
          foreignNeighbor = left;
          if (left > 0) {
            seen1 = left;
            recordRivalNeighbor(cellOwner, left, idx, x, y, terr);
          }
        }
        if (right !== cellOwner) {
          if (foreignNeighbor === -1 || (foreignNeighbor === 0 && right > 0)) {
            foreignNeighbor = right;
          }
          if (right > 0 && right !== seen1) {
            if (seen1 === 0) seen1 = right;
            else seen2 = right;
            recordRivalNeighbor(cellOwner, right, idx, x, y, terr);
          }
        }
        if (up !== cellOwner) {
          if (foreignNeighbor === -1 || (foreignNeighbor === 0 && up > 0)) {
            foreignNeighbor = up;
          }
          if (up > 0 && up !== seen1 && up !== seen2) {
            if (seen1 === 0) seen1 = up;
            else if (seen2 === 0) seen2 = up;
            else seen3 = up;
            recordRivalNeighbor(cellOwner, up, idx, x, y, terr);
          }
        }
        if (down !== cellOwner) {
          if (foreignNeighbor === -1 || (foreignNeighbor === 0 && down > 0)) {
            foreignNeighbor = down;
          }
          if (down > 0 && down !== seen1 && down !== seen2 && down !== seen3) {
            recordRivalNeighbor(cellOwner, down, idx, x, y, terr);
          }
        }

        if (foreignNeighbor > 0) {
          const ownList = ownBorderCellsByRealm.get(cellOwner);
          if (ownList && ownList.length < DEFENSE_CAP) {
            ownList.push({ idx, x, y, foreignOwnerId: foreignNeighbor, terrain: terr });
          }
        } else if (foreignNeighbor === 0) {
          const neutralOwnList = ownNeutralBorderCellsByRealm.get(cellOwner);
          if (neutralOwnList && neutralOwnList.length < DEFENSE_CAP) {
            neutralOwnList.push({ idx, x, y, foreignOwnerId: 0, terrain: terr });
          }
        }
      }
    }

    // Backfill neutral land borders only after rival frontlines so enemy borders are never crowded out
    for (const [realmId, list] of ownBorderCellsByRealm) {
      if (list.length < DEFENSE_CAP) {
        const neutralList = ownNeutralBorderCellsByRealm.get(realmId);
        if (neutralList && neutralList.length > 0) {
          const remaining = DEFENSE_CAP - list.length;
          for (let i = 0; i < Math.min(remaining, neutralList.length); i++) {
            list.push(neutralList[i]);
          }
        }
      }
    }

    const pairDefenseSummary = new Map<string, AiCachedBorderSummary>();
    for (const acc of pairAcc.values()) {
      pairDefenseSummary.set(`${acc.attackerId}:${acc.defenderId}`, {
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
      ownCoastCellsByRealm,
      ownLandSampleByRealm,
      pairDefenseSummary,
      threatScores,
      lastBuiltAtSec: elapsedSec,
    };
    this.lastBuiltElapsed = elapsedSec;
    this.dirty = false;
    return this.data;
  }
}
