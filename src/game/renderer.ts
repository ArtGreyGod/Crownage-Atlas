import { pairKey } from './ai/scoring';
import { GameEngine, pointToSegmentDist } from './engine';
import { projectLonLat } from './maps';
import {
  CommandMode,
  CORRIDOR_WIDTH,
  FORT_RADIUS,
  GARRISON_RADIUS,
  getGraphicsResolutionConfig,
  GraphicsResolutionId,
  GRID_H,
  GRID_W,
  MapId,
  OUTPOST_RADIUS,
  Realm,
  REGIMENT_SPECS,
  RegimentClass,
  TERRAIN_INFO,
  TerrainType,
} from './types';

export interface CameraState {
  cx: number;
  cy: number;
  zoom: number;
}

export type HitEntity =
  | { kind: 'REGIMENT'; id: number; sx: number; sy: number }
  | { kind: 'GARRISON'; id: number; sx: number; sy: number }
  | { kind: 'PORT'; id: number; sx: number; sy: number }
  | { kind: 'PORT_RALLY'; portId: number; sx: number; sy: number }
  | { kind: 'TOWN'; id: number; sx: number; sy: number }
  | { kind: 'CORRIDOR'; id: number };

export interface RenderInteractionState {
  commandMode: CommandMode;
  musterClass: RegimentClass;
  hoverCell: { x: number; y: number } | null;
  hoveredEntity: HitEntity | null;
  dragStartCell: { x: number; y: number } | null;
  dragCurrentCell: { x: number; y: number } | null;
  isDraggingAttack: boolean;
  isDraggingCorridor: boolean;
  selectionBox: { x0: number; y0: number; x1: number; y1: number } | null;
}

interface RealmVectorCache {
  realmId: number;
  path: Path2D;
}

interface PactBorderPaths {
  alliance: Path2D | null;
  active: Path2D | null;
  breaking: Path2D | null;
  declared: Path2D | null;
  war: Path2D | null;
}

const MS_SEGMENTS: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [],
  [[3, 2]],
  [[2, 1]],
  [[3, 1]],
  [[1, 0]],
  [[3, 2], [1, 0]],
  [[2, 0]],
  [[3, 0]],
  [[0, 3]],
  [[0, 2]],
  [[0, 3], [2, 1]],
  [[0, 1]],
  [[1, 3]],
  [[1, 2]],
  [[2, 3]],
  [],
];

function edgeMidpoint(edge: number, gx: number, gy: number): [number, number] {
  switch (edge) {
    case 0:
      return [gx + 1.0, gy + 0.5];
    case 1:
      return [gx + 1.5, gy + 1.0];
    case 2:
      return [gx + 1.0, gy + 1.5];
    default:
      return [gx + 0.5, gy + 1.0];
  }
}

function quantKey(x: number, y: number): number {
  return Math.round(x * 2) * 10000 + Math.round(y * 2);
}

function traceSmoothVectorPath(
  mask: Uint8Array,
  targetVal: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  gridW: number,
  gridH: number,
  smoothPasses = 1
): Path2D {
  const nextMap = new Map<number, Array<{ x: number; y: number; key: number }>>();
  const startKeys: Array<{ x: number; y: number; key: number }> = [];

  const x0 = Math.max(-1, minX - 1);
  const x1 = Math.min(gridW - 1, maxX);
  const y0 = Math.max(-1, minY - 1);
  const y1 = Math.min(gridH - 1, maxY);

  const sample = (cx: number, cy: number): number => {
    if (cx < 0 || cx >= gridW || cy < 0 || cy >= gridH) return 0;
    return mask[cy * gridW + cx] === targetVal ? 1 : 0;
  };

  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const code =
        (sample(gx, gy) << 3) |
        (sample(gx + 1, gy) << 2) |
        (sample(gx + 1, gy + 1) << 1) |
        sample(gx, gy + 1);
      if (code === 0 || code === 15) continue;

      const segs = MS_SEGMENTS[code];
      for (let s = 0; s < segs.length; s++) {
        const [eA, eB] = segs[s];
        const [ax, ay] = edgeMidpoint(eA, gx, gy);
        const [bx, by] = edgeMidpoint(eB, gx, gy);
        const kA = quantKey(ax, ay);
        const kB = quantKey(bx, by);
        let list = nextMap.get(kA);
        if (!list) {
          list = [];
          nextMap.set(kA, list);
          startKeys.push({ x: ax, y: ay, key: kA });
        }
        list.push({ x: bx, y: by, key: kB });
      }
    }
  }

  const path = new Path2D();

  for (let i = 0; i < startKeys.length; i++) {
    const start = startKeys[i];
    const startList = nextMap.get(start.key);
    while (startList && startList.length > 0) {
      const loop: Array<[number, number]> = [[start.x, start.y]];
      let curr = startList.pop()!;
      let safety = 0;

      while (curr.key !== start.key && safety < 20000) {
        safety++;
        loop.push([curr.x, curr.y]);
        const list = nextMap.get(curr.key);
        if (!list || list.length === 0) break;
        curr = list.pop()!;
      }

      if (loop.length < 3) continue;

      let pts = loop;
      for (let pass = 0; pass < smoothPasses; pass++) {
        const nextPts: Array<[number, number]> = [];
        const len = pts.length;
        for (let j = 0; j < len; j++) {
          const p0 = pts[j];
          const p1 = pts[(j + 1) % len];
          nextPts.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25]);
          nextPts.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
        }
        pts = nextPts;
      }

      path.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length; j++) {
        path.lineTo(pts[j][0], pts[j][1]);
      }
      path.closePath();
    }
  }

  return path;
}

export class TacticalAtlasRenderer {
  private cachedMapId: MapId | null = null;
  private activeGridW = GRID_W;
  private activeGridH = GRID_H;
  private graphicsResolution: GraphicsResolutionId = 'high';

  // Pure resolution-independent compiled SVG-grade vector paths (zero rasterized map bitmaps!)
  private landPath: Path2D = new Path2D();
  private clipPath: Path2D | null = null;
  private riversCombinedPath: Path2D | null = null;
  private forestsCombinedPath: Path2D | null = null;
  private highlandsCombinedPath: Path2D | null = null;
  private mountainChevronsPath: Path2D | null = null;

  // Incremental per-realm Path2D cache: skips Marching Squares for any realm whose tiles didn't change
  private realmPathCache = new Map<number, Path2D>();
  private prevRealmCounts = new Int32Array(256);
  private prevRealmHashes = new Int32Array(256);
  private lastSmoothPasses = -1;
  private realmVectors: RealmVectorCache[] = [];
  private pactBorderPaths: PactBorderPaths = {
    alliance: null,
    active: null,
    breaking: null,
    declared: null,
    war: null,
  };
  private territoryVersion = 0;
  private lastElapsedSec = 0;
  private playerCoastCells = new Int32Array(0);
  private playerCoastVersion = -1;
  private terrainGeoCanvas: HTMLCanvasElement | null = null;
  private terrainGeoKey = '';
  private viewportMapCanvas: HTMLCanvasElement | null = null;
  private viewportMapKey = '';
  private territoryRebuildTimer = 0;
  private time = 0;

  public syncGridSize(gridW: number, gridH: number): void {
    this.activeGridW = gridW;
    this.activeGridH = gridH;
  }

  public setGraphicsResolution(preset: GraphicsResolutionId): void {
    if (this.graphicsResolution === preset) return;
    this.graphicsResolution = preset;
    // Trigger crisp re-evaluation of border smoothing if smoothness tier changed
    this.lastSmoothPasses = -1;
    this.territoryRebuildTimer = 0;
    this.terrainGeoKey = '';
    this.viewportMapKey = '';
  }

  public getMapTransform(
    canvasW: number,
    canvasH: number,
    camera: CameraState
  ): { scale: number; offsetX: number; offsetY: number } {
    const baseScale = Math.min(canvasW / this.activeGridW, canvasH / this.activeGridH) * 0.96;
    const scale = baseScale * camera.zoom;
    const offsetX = canvasW * 0.5 - camera.cx * scale;
    const offsetY = canvasH * 0.5 - camera.cy * scale;
    return { scale, offsetX, offsetY };
  }

  public screenToGridFloat(
    screenX: number,
    screenY: number,
    canvasW: number,
    canvasH: number,
    camera: CameraState
  ): { x: number; y: number } {
    const { scale, offsetX, offsetY } = this.getMapTransform(canvasW, canvasH, camera);
    return {
      x: (screenX - offsetX) / scale,
      y: (screenY - offsetY) / scale,
    };
  }

  public screenToGrid(
    screenX: number,
    screenY: number,
    canvasW: number,
    canvasH: number,
    camera: CameraState
  ): { x: number; y: number } {
    const pt = this.screenToGridFloat(screenX, screenY, canvasW, canvasH, camera);
    return {
      x: Math.floor(pt.x),
      y: Math.floor(pt.y),
    };
  }

  public gridCenterToScreen(
    gx: number,
    gy: number,
    canvasW: number,
    canvasH: number,
    camera: CameraState
  ): { sx: number; sy: number; scale: number } {
    const { scale, offsetX, offsetY } = this.getMapTransform(canvasW, canvasH, camera);
    return {
      sx: offsetX + (gx + 0.5) * scale,
      sy: offsetY + (gy + 0.5) * scale,
      scale,
    };
  }

  /**
   * Single-source-of-truth screen-space hitbox resolver matching exact rendered icon bounds
   * with ergonomic zoom-independent pixel padding so clicks never feel tiny when zoomed out
   * or bloated when zoomed in.
   */
  public hitTestEntity(
    screenX: number,
    screenY: number,
    canvasW: number,
    canvasH: number,
    engine: GameEngine,
    camera: CameraState,
    mode: CommandMode,
    isTouch = false
  ): HitEntity | null {
    if (engine.phase !== 'PLAYING') return null;
    this.syncGridSize(engine.gridW, engine.gridH);

    const { scale, offsetX, offsetY } = this.getMapTransform(canvasW, canvasH, camera);
    const toSX = (gx: number) => offsetX + (gx + 0.5) * scale;
    const toSY = (gy: number) => offsetY + (gy + 0.5) * scale;
    const unit = Math.max(4.6, Math.min(10, scale * 0.82));
    const touchPad = isTouch ? 10 : 0;

    // 1. In CORRIDOR mode, test player corridor lanes in exact screen pixels
    if (mode === 'CORRIDOR') {
      const corridorHitPx = Math.max(12, CORRIDOR_WIDTH * 0.52 * scale + 3) + touchPad;
      let bestId = -1;
      let bestDist = corridorHitPx;
      for (let i = engine.corridors.length - 1; i >= 0; i--) {
        const c = engine.corridors[i];
        if (c.ownerId !== 1) continue;
        const { dist } = pointToSegmentDist(
          screenX,
          screenY,
          toSX(c.startX),
          toSY(c.startY),
          toSX(c.endX),
          toSY(c.endY)
        );
        if (dist <= bestDist) {
          bestDist = dist;
          bestId = c.id;
        }
      }
      return bestId >= 0 ? { kind: 'CORRIDOR', id: bestId } : null;
    }

    // Never steal clicks during pure placement / muster / diplomacy modes
    if (
      mode === 'MUSTER' ||
      mode === 'TOWN' ||
      mode === 'FORT' ||
      mode === 'OUTPOST' ||
      mode === 'PACT'
    ) {
      return null;
    }

    // 2. Selected Port's Naval Rally crosshair (18px screen radius, +touchPad on phone)
    if ((mode === 'ATTACK' || mode === 'PORT') && engine.selectedPortId !== null) {
      const selPort = engine.structures.find((s) => s.id === engine.selectedPortId);
      if (selPort && selPort.rallyX !== null && selPort.rallyY !== null) {
        const tx = toSX(selPort.rallyX);
        const ty = toSY(selPort.rallyY);
        if (Math.hypot(screenX - tx, screenY - ty) <= 18 + touchPad) {
          return { kind: 'PORT_RALLY', portId: selPort.id, sx: tx, sy: ty };
        }
      }
    }

    // 3. Player Field Regiments (exact 32x18 rendered counter + ergonomic padding + touchPad)
    if (mode === 'ATTACK') {
      let bestReg: { id: number; sx: number; sy: number; dist: number } | null = null;
      const halfW = 16 + 7 + touchPad;
      const halfH = 9 + 7 + touchPad;
      for (const reg of engine.regiments) {
        if (reg.ownerId !== 1) continue;
        const sx = toSX(reg.x);
        const sy = toSY(reg.y);
        if (Math.abs(screenX - sx) <= halfW && Math.abs(screenY - sy) <= halfH) {
          const d = Math.hypot(screenX - sx, screenY - sy);
          if (!bestReg || d < bestReg.dist) {
            bestReg = { id: reg.id, sx, sy, dist: d };
          }
        }
      }
      if (bestReg) {
        return { kind: 'REGIMENT', id: bestReg.id, sx: bestReg.sx, sy: bestReg.sy };
      }
    }

    // 4. Player Garrisons (screen-space shield + troop badge radius)
    if (mode === 'ATTACK' || mode === 'GARRISON') {
      const hitR = Math.max(15, unit * 1.15 + 5) + touchPad;
      let bestG: { id: number; sx: number; sy: number; dist: number } | null = null;
      for (const s of engine.structures) {
        if (s.ownerId !== 1 || s.type !== 'GARRISON') continue;
        const sx = toSX(s.x);
        const sy = toSY(s.y);
        const d = Math.hypot(screenX - sx, screenY - (sy + 2));
        if (d <= hitR && (!bestG || d < bestG.dist)) {
          bestG = { id: s.id, sx, sy, dist: d };
        }
      }
      if (bestG) {
        return { kind: 'GARRISON', id: bestG.id, sx: bestG.sx, sy: bestG.sy };
      }
    }

    // 5. Player Ports (screen-space anchor emblem radius)
    if (mode === 'ATTACK' || mode === 'PORT') {
      const hitR = Math.max(15, unit * 1.15 + 5) + touchPad;
      let bestP: { id: number; sx: number; sy: number; dist: number } | null = null;
      for (const s of engine.structures) {
        if (s.ownerId !== 1 || s.type !== 'PORT') continue;
        const sx = toSX(s.x);
        const sy = toSY(s.y);
        const d = Math.hypot(screenX - sx, screenY - sy);
        if (d <= hitR && (!bestP || d < bestP.dist)) {
          bestP = { id: s.id, sx, sy, dist: d };
        }
      }
      if (bestP) {
        return { kind: 'PORT', id: bestP.id, sx: bestP.sx, sy: bestP.sy };
      }
    }

    // 6. Player Towns & Capital (for Town Specialization: Market / Granary / Mint)
    if (mode === 'ATTACK') {
      const hitR = Math.max(14, unit * 1.15 + 4) + touchPad;
      let bestT: { id: number; sx: number; sy: number; dist: number } | null = null;
      for (const s of engine.structures) {
        if (s.ownerId !== 1 || (s.type !== 'TOWN' && s.type !== 'CAPITAL')) continue;
        const sx = toSX(s.x);
        const sy = toSY(s.y);
        const d = Math.hypot(screenX - sx, screenY - sy);
        if (d <= hitR && (!bestT || d < bestT.dist)) {
          bestT = { id: s.id, sx, sy, dist: d };
        }
      }
      if (bestT) {
        return { kind: 'TOWN', id: bestT.id, sx: bestT.sx, sy: bestT.sy };
      }
    }

    return null;
  }

  private buildMapVectors(engine: GameEngine): void {
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    this.activeGridW = gridW;
    this.activeGridH = gridH;
    this.realmPathCache.clear();
    this.prevRealmCounts.fill(0);
    this.prevRealmHashes.fill(0);
    this.lastSmoothPasses = -1;

    // 1. Exact resolution-independent Natural Earth vector coastline path
    const landPath = new Path2D();
    for (const ring of engine.map.landRings) {
      if (ring.length < 3) continue;
      landPath.moveTo(ring[0][0], ring[0][1]);
      for (let i = 1; i < ring.length; i++) {
        landPath.lineTo(ring[i][0], ring[i][1]);
      }
      landPath.closePath();
    }
    this.landPath = landPath;

    if (engine.map.clipPolygon && engine.map.clipPolygon.length >= 3) {
      const cp = new Path2D();
      cp.moveTo(engine.map.clipPolygon[0][0], engine.map.clipPolygon[0][1]);
      for (let i = 1; i < engine.map.clipPolygon.length; i++) {
        cp.lineTo(engine.map.clipPolygon[i][0], engine.map.clipPolygon[i][1]);
      }
      cp.closePath();
      this.clipPath = cp;
    } else {
      this.clipPath = null;
    }

    // 2. Compile ALL rivers into one single Path2D (1 GPU stroke call per frame)
    if (engine.map.rivers.length > 0) {
      const rp = new Path2D();
      for (const river of engine.map.rivers) {
        if (river.points.length < 2) continue;
        rp.moveTo(river.points[0][0], river.points[0][1]);
        for (let i = 1; i < river.points.length; i++) {
          rp.lineTo(river.points[i][0], river.points[i][1]);
        }
      }
      this.riversCombinedPath = rp;
    } else {
      this.riversCombinedPath = null;
    }

    // 3. Compile ALL forests, highlands, and mountain chevrons into 3 unified Path2D objects
    const forestPath = new Path2D();
    const highlandPath = new Path2D();
    const chevronPath = new Path2D();
    let hasForest = false;
    let hasHighland = false;
    let hasChevrons = false;

    const peakStepY = gridW >= 320 ? 6 : gridW >= 260 ? 5 : 4;
    const peakStepX = gridW >= 320 ? 7 : gridW >= 260 ? 6 : 5;
    const pk = gridW >= 320 ? 1.05 : 0.85;

    for (const z of engine.map.biomeZones) {
      if (z.polygon.length < 3) continue;
      if (z.terrain === TerrainType.Forest) {
        hasForest = true;
        forestPath.moveTo(z.polygon[0][0], z.polygon[0][1]);
        for (let i = 1; i < z.polygon.length; i++) {
          forestPath.lineTo(z.polygon[i][0], z.polygon[i][1]);
        }
        forestPath.closePath();
      } else {
        hasHighland = true;
        highlandPath.moveTo(z.polygon[0][0], z.polygon[0][1]);
        for (let i = 1; i < z.polygon.length; i++) {
          highlandPath.lineTo(z.polygon[i][0], z.polygon[i][1]);
        }
        highlandPath.closePath();

        let minX = gridW;
        let maxX = 0;
        let minY = gridH;
        let maxY = 0;
        for (const [px, py] of z.polygon) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        for (let gy = Math.max(1, Math.floor(minY)); gy < Math.min(gridH - 1, maxY); gy += peakStepY) {
          for (let gx = Math.max(1, Math.floor(minX)); gx < Math.min(gridW - 1, maxX); gx += peakStepX) {
            const jx = gx + (gy % (peakStepY * 2) === 0 ? 2 : 0);
            if (jx >= gridW) continue;
            if (engine.map.terrain[gy * gridW + jx] === TerrainType.Highlands) {
              const px = jx + 0.5;
              const py = gy + 0.5;
              chevronPath.moveTo(px - pk, py + pk * 0.65);
              chevronPath.lineTo(px, py - pk * 0.75);
              chevronPath.lineTo(px + pk, py + pk * 0.65);
              hasChevrons = true;
            }
          }
        }
      }
    }

    this.forestsCombinedPath = hasForest ? forestPath : null;
    this.highlandsCombinedPath = hasHighland ? highlandPath : null;
    this.mountainChevronsPath = hasChevrons ? chevronPath : null;
    this.cachedMapId = engine.map.id;
    this.terrainGeoKey = '';
    this.viewportMapKey = '';
    this.territoryVersion++;
  }

  private ensureTerrainGeoCanvas(engine: GameEngine): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    const key = `${this.cachedMapId}|${this.graphicsResolution}|${gridW}x${gridH}`;
    if (this.terrainGeoCanvas && this.terrainGeoKey === key) {
      return this.terrainGeoCanvas;
    }

    const geoScale = Math.max(4, Math.min(8, Math.floor(Math.min(2880 / gridW, 1680 / gridH))));
    const geoW = gridW * geoScale;
    const geoH = gridH * geoScale;

    if (!this.terrainGeoCanvas) {
      this.terrainGeoCanvas = document.createElement('canvas');
    }
    if (this.terrainGeoCanvas.width !== geoW || this.terrainGeoCanvas.height !== geoH) {
      this.terrainGeoCanvas.width = geoW;
      this.terrainGeoCanvas.height = geoH;
    }
    const gctx = this.terrainGeoCanvas.getContext('2d');
    if (!gctx) return null;

    const gfx = getGraphicsResolutionConfig(this.graphicsResolution);
    const bathyScale = gridW / 200;

    gctx.setTransform(1, 0, 0, 1, 0, 0);
    gctx.clearRect(0, 0, geoW, geoH);
    gctx.save();
    gctx.scale(geoScale, geoScale);

    if (this.clipPath) {
      gctx.clip(this.clipPath);
    }

    gctx.lineJoin = 'round';
    gctx.lineCap = 'round';

    if (gfx.bathyPasses >= 2) {
      gctx.strokeStyle = 'rgba(19, 38, 66, 0.72)';
      gctx.lineWidth = Math.max(3.6 / bathyScale, 16 / geoScale);
      gctx.stroke(this.landPath);
    }
    if (gfx.bathyPasses >= 1) {
      gctx.strokeStyle = 'rgba(28, 55, 92, 0.76)';
      gctx.lineWidth = Math.max(1.7 / bathyScale, 6.5 / geoScale);
      gctx.stroke(this.landPath);
    }

    gctx.fillStyle = '#1D2939';
    gctx.fill(this.landPath, 'evenodd');

    gctx.save();
    gctx.clip(this.landPath, 'evenodd');
    if (this.forestsCombinedPath) {
      gctx.fillStyle = '#18352E';
      gctx.fill(this.forestsCombinedPath);
      if (gfx.showCoastalHalo) {
        gctx.strokeStyle = 'rgba(52, 211, 153, 0.14)';
        gctx.lineWidth = 0.9 / geoScale;
        gctx.stroke(this.forestsCombinedPath);
      }
    }
    if (this.highlandsCombinedPath) {
      gctx.fillStyle = '#2B3A50';
      gctx.fill(this.highlandsCombinedPath);
      if (gfx.showCoastalHalo) {
        gctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        gctx.lineWidth = 1.0 / geoScale;
        gctx.stroke(this.highlandsCombinedPath);
      }
    }
    if (gfx.showMountainChevrons && this.mountainChevronsPath) {
      gctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
      gctx.lineWidth = 1.05 / geoScale;
      gctx.stroke(this.mountainChevronsPath);
    }
    gctx.restore();
    gctx.restore();

    this.terrainGeoKey = key;
    return this.terrainGeoCanvas;
  }

  private drawStaticMapStack(
    targetCtx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    engine: GameEngine,
    ox: number,
    oy: number,
    scale: number,
    zoom: number
  ): void {
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    const gfx = getGraphicsResolutionConfig(this.graphicsResolution);

    targetCtx.fillStyle = '#09111E';
    targetCtx.fillRect(0, 0, canvasW, canvasH);

    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(ox, oy, gridW * scale, gridH * scale);
    targetCtx.clip();

    this.renderGeoGraticule(targetCtx, engine, ox, oy, scale);

    targetCtx.save();
    targetCtx.translate(ox, oy);
    targetCtx.scale(scale, scale);

    if (this.clipPath) {
      targetCtx.clip(this.clipPath);
    }

    targetCtx.lineJoin = 'round';
    targetCtx.lineCap = 'round';

    const geoCanvas = zoom <= 2.2 ? this.ensureTerrainGeoCanvas(engine) : null;
    if (geoCanvas) {
      targetCtx.drawImage(geoCanvas, 0, 0, gridW, gridH);
    } else {
      const bathyScale = gridW / 200;
      if (gfx.bathyPasses >= 2) {
        targetCtx.strokeStyle = 'rgba(19, 38, 66, 0.72)';
        targetCtx.lineWidth = Math.max(3.6 / bathyScale, 16 / scale);
        targetCtx.stroke(this.landPath);
      }
      if (gfx.bathyPasses >= 1) {
        targetCtx.strokeStyle = 'rgba(28, 55, 92, 0.76)';
        targetCtx.lineWidth = Math.max(1.7 / bathyScale, 6.5 / scale);
        targetCtx.stroke(this.landPath);
      }

      targetCtx.fillStyle = '#1D2939';
      targetCtx.fill(this.landPath, 'evenodd');
    }

    targetCtx.save();
    targetCtx.clip(this.landPath, 'evenodd');

    if (!geoCanvas) {
      if (this.forestsCombinedPath) {
        targetCtx.fillStyle = '#18352E';
        targetCtx.fill(this.forestsCombinedPath);
        if (gfx.showCoastalHalo) {
          targetCtx.strokeStyle = 'rgba(52, 211, 153, 0.14)';
          targetCtx.lineWidth = 0.9 / scale;
          targetCtx.stroke(this.forestsCombinedPath);
        }
      }

      if (this.highlandsCombinedPath) {
        targetCtx.fillStyle = '#2B3A50';
        targetCtx.fill(this.highlandsCombinedPath);
        if (gfx.showCoastalHalo) {
          targetCtx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          targetCtx.lineWidth = 1.0 / scale;
          targetCtx.stroke(this.highlandsCombinedPath);
        }
      }

      if (gfx.showMountainChevrons && this.mountainChevronsPath) {
        targetCtx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
        targetCtx.lineWidth = 1.05 / scale;
        targetCtx.stroke(this.mountainChevronsPath);
      }
    }

    const borderW = (gridW >= 320 ? 1.55 : 1.85) / scale;
    for (const rv of this.realmVectors) {
      const realm = engine.getRealm(rv.realmId);
      if (!realm || !realm.alive) continue;

      const [r, g, b] = realm.color.fillRgb;
      targetCtx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.52)`;
      targetCtx.fill(rv.path, 'evenodd');

      targetCtx.strokeStyle = realm.color.border;
      targetCtx.lineWidth = borderW;
      targetCtx.stroke(rv.path);
    }

    if (this.riversCombinedPath) {
      targetCtx.strokeStyle = 'rgba(56, 152, 224, 0.44)';
      targetCtx.lineWidth = 1.35 / scale;
      targetCtx.stroke(this.riversCombinedPath);
    }

    targetCtx.restore();

    if (gfx.showCoastalHalo) {
      targetCtx.strokeStyle = 'rgba(148, 197, 255, 0.42)';
      targetCtx.lineWidth = 1.15 / scale;
      targetCtx.stroke(this.landPath);
    }

    targetCtx.restore();

    targetCtx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    targetCtx.lineWidth = 1;
    targetCtx.strokeRect(ox + 0.5, oy + 0.5, gridW * scale - 1, gridH * scale - 1);
    targetCtx.restore();
  }

  private rebuildDiplomaticBorders(engine: GameEngine): void {
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    const owner = engine.owner;

    const pairBorderType = new Map<number, 1 | 2 | 3 | 4 | 5>();
    const intKey = (a: number, b: number) => (a < b ? (a << 8) | b : (b << 8) | a);

    for (const pair of engine.diplomaticPairs.values()) {
      if (pair.state === 'WAR') pairBorderType.set(intKey(pair.realmA, pair.realmB), 5);
      else if (pair.state === 'DECLARED') pairBorderType.set(intKey(pair.realmA, pair.realmB), 4);
    }
    for (const p of engine.pacts) {
      pairBorderType.set(intKey(p.realmA, p.realmB), p.status === 'ACTIVE' ? 2 : 3);
    }
    for (const al of engine.alliances) {
      pairBorderType.set(intKey(al.realmA, al.realmB), al.status === 'ACTIVE' ? 1 : 3);
    }

    if (pairBorderType.size === 0) {
      this.pactBorderPaths = {
        alliance: null,
        active: null,
        breaking: null,
        declared: null,
        war: null,
      };
      engine.diplomacyBordersDirty = false;
      return;
    }

    let pAlliance: Path2D | null = null;
    let pActive: Path2D | null = null;
    let pBreaking: Path2D | null = null;
    let pDeclared: Path2D | null = null;
    let pWar: Path2D | null = null;

    const addSeg = (kind: 1 | 2 | 3 | 4 | 5 | undefined, x1: number, y1: number, x2: number, y2: number) => {
      if (!kind) return;
      let target: Path2D;
      if (kind === 1) target = pAlliance ?? (pAlliance = new Path2D());
      else if (kind === 2) target = pActive ?? (pActive = new Path2D());
      else if (kind === 3) target = pBreaking ?? (pBreaking = new Path2D());
      else if (kind === 4) target = pDeclared ?? (pDeclared = new Path2D());
      else target = pWar ?? (pWar = new Path2D());
      target.moveTo(x1, y1);
      target.lineTo(x2, y2);
    };

    for (let y = 0; y < gridH; y++) {
      const row = y * gridW;
      const hasDown = y + 1 < gridH;
      for (let x = 0; x < gridW; x++) {
        const o = owner[row + x];
        if (o === 0) continue;

        if (x + 1 < gridW) {
          const right = owner[row + x + 1];
          if (right > 0 && right !== o) {
            addSeg(pairBorderType.get(intKey(o, right)), x + 1, y, x + 1, y + 1);
          }
        }
        if (hasDown) {
          const down = owner[row + gridW + x];
          if (down > 0 && down !== o) {
            addSeg(pairBorderType.get(intKey(o, down)), x, y + 1, x + 1, y + 1);
          }
        }
      }
    }

    this.pactBorderPaths = {
      alliance: pAlliance,
      active: pActive,
      breaking: pBreaking,
      declared: pDeclared,
      war: pWar,
    };
    engine.diplomacyBordersDirty = false;
  }

  private rebuildTerritoryVectors(engine: GameEngine): void {
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    const gfx = getGraphicsResolutionConfig(this.graphicsResolution);
    const minX = new Int16Array(256).fill(gridW);
    const maxX = new Int16Array(256).fill(-1);
    const minY = new Int16Array(256).fill(gridH);
    const maxY = new Int16Array(256).fill(-1);
    const counts = new Int32Array(256);
    const hashes = new Int32Array(256);

    const owner = engine.owner;
    for (let y = 0; y < gridH; y++) {
      const row = y * gridW;
      for (let x = 0; x < gridW; x++) {
        const idx = row + x;
        const o = owner[idx];
        if (o > 0 && o < 256) {
          if (x < minX[o]) minX[o] = x;
          if (x > maxX[o]) maxX[o] = x;
          if (y < minY[o]) minY[o] = y;
          if (y > maxY[o]) maxY[o] = y;
          counts[o]++;
          hashes[o] = (hashes[o] + Math.imul(idx + 1, 2654435761)) | 0;
        }
      }
    }

    const smoothPasses = gfx.smoothTerritoryBorders && gridW <= 280 ? 1 : 0;
    const forceAll = this.lastSmoothPasses !== smoothPasses;
    this.lastSmoothPasses = smoothPasses;
    const nextVectors: RealmVectorCache[] = [];

    for (const r of engine.realms) {
      if (!r.alive || r.id >= 256 || maxX[r.id] < 0) continue;
      let path = this.realmPathCache.get(r.id);
      if (
        forceAll ||
        !path ||
        counts[r.id] !== this.prevRealmCounts[r.id] ||
        hashes[r.id] !== this.prevRealmHashes[r.id]
      ) {
        path = traceSmoothVectorPath(
          owner,
          r.id,
          minX[r.id],
          maxX[r.id],
          minY[r.id],
          maxY[r.id],
          gridW,
          gridH,
          smoothPasses
        );
        this.realmPathCache.set(r.id, path);
        this.prevRealmCounts[r.id] = counts[r.id];
        this.prevRealmHashes[r.id] = hashes[r.id];
      }
      nextVectors.push({ realmId: r.id, path });
    }
    this.realmVectors = nextVectors;
    this.territoryVersion++;
    this.rebuildDiplomaticBorders(engine);
    engine.territoryDirty = false;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    engine: GameEngine,
    camera: CameraState,
    interaction: RenderInteractionState,
    dt: number
  ): void {
    this.time += dt;
    this.territoryRebuildTimer = Math.max(0, this.territoryRebuildTimer - dt);
    this.activeGridW = engine.gridW;
    this.activeGridH = engine.gridH;
    const gridW = engine.gridW;
    const gridH = engine.gridH;

    const gfx = getGraphicsResolutionConfig(this.graphicsResolution);

    if (this.cachedMapId !== engine.map.id || engine.elapsedSec < this.lastElapsedSec - 0.1) {
      if (this.cachedMapId !== engine.map.id) {
        this.buildMapVectors(engine);
      } else {
        this.realmPathCache.clear();
        this.prevRealmCounts.fill(0);
        this.prevRealmHashes.fill(0);
        this.realmVectors = [];
        this.viewportMapKey = '';
        this.territoryVersion++;
      }
      engine.territoryDirty = true;
      engine.diplomacyBordersDirty = true;
      this.territoryRebuildTimer = 0;
    }
    this.lastElapsedSec = engine.elapsedSec;

    if (
      (engine.territoryDirty || this.lastSmoothPasses === -1) &&
      (this.territoryRebuildTimer <= 0 || this.realmVectors.length === 0 || engine.phase === 'FOUNDING')
    ) {
      this.rebuildTerritoryVectors(engine);
      const baseInterval = gridW >= 320 ? 0.115 : gridW >= 260 ? 0.085 : 0.055;
      this.territoryRebuildTimer = baseInterval * gfx.rebuildIntervalMult;
    } else if (engine.diplomacyBordersDirty) {
      this.rebuildDiplomaticBorders(engine);
    }

    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTime > 0 && engine.shakeMagnitude > 0) {
      shakeX = (Math.random() - 0.5) * 2 * engine.shakeMagnitude;
      shakeY = (Math.random() - 0.5) * 2 * engine.shakeMagnitude;
    }

    const { scale, offsetX: rawOx, offsetY: rawOy } = this.getMapTransform(
      canvasW,
      canvasH,
      camera
    );
    const ox = rawOx + shakeX;
    const oy = rawOy + shakeY;

    const toScreenX = (gx: number) => ox + gx * scale;
    const toScreenY = (gy: number) => oy + gy * scale;

    if (typeof document !== 'undefined') {
      const targetW = ctx.canvas.width;
      const targetH = ctx.canvas.height;
      const vpKey = `${this.cachedMapId}|${this.graphicsResolution}|${targetW}x${targetH}|${canvasW.toFixed(1)}x${canvasH.toFixed(1)}|${camera.cx.toFixed(4)}|${camera.cy.toFixed(4)}|${camera.zoom.toFixed(4)}|${this.territoryVersion}`;

      if (!this.viewportMapCanvas) {
        this.viewportMapCanvas = document.createElement('canvas');
      }
      if (this.viewportMapCanvas.width !== targetW || this.viewportMapCanvas.height !== targetH) {
        this.viewportMapCanvas.width = targetW;
        this.viewportMapCanvas.height = targetH;
        this.viewportMapKey = '';
      }
      if (this.viewportMapKey !== vpKey) {
        const vpCtx = this.viewportMapCanvas.getContext('2d');
        if (vpCtx) {
          vpCtx.setTransform(targetW / Math.max(1, canvasW), 0, 0, targetH / Math.max(1, canvasH), 0, 0);
          this.drawStaticMapStack(vpCtx, canvasW, canvasH, engine, rawOx, rawOy, scale, camera.zoom);
          this.viewportMapKey = vpKey;
        }
      }
      ctx.fillStyle = '#09111E';
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.drawImage(this.viewportMapCanvas, shakeX, shakeY, canvasW, canvasH);
    } else {
      this.drawStaticMapStack(ctx, canvasW, canvasH, engine, ox, oy, scale, camera.zoom);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, gridW * scale, gridH * scale);
    ctx.clip();

    // Draw dynamic diplomatic border highlights (war, declared war countdown, active/breaking pacts & alliances)
    const pb = this.pactBorderPaths;
    if (pb.war || pb.alliance || pb.active || pb.declared || pb.breaking) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);
      if (this.clipPath) {
        ctx.clip(this.clipPath);
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const strokeBorderPath = (
        path: Path2D | null,
        style: string,
        width: number,
        dash: number[] = []
      ) => {
        if (!path) return;
        ctx.strokeStyle = style;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.stroke(path);
        if (dash.length > 0) ctx.setLineDash([]);
      };

      const pulse = 0.55 + 0.45 * Math.sin(this.time * 10);
      strokeBorderPath(pb.war, 'rgba(239, 68, 68, 0.85)', 2.5 / scale);
      strokeBorderPath(pb.alliance, '#10B981', 3.0 / scale);
      strokeBorderPath(pb.alliance, 'rgba(251, 191, 36, 0.85)', 1.8 / scale, [5 / scale, 5 / scale]);
      strokeBorderPath(pb.active, '#34D399', 2.8 / scale, [4 / scale, 4 / scale]);
      strokeBorderPath(pb.declared, `rgba(245, 158, 11, ${pulse.toFixed(2)})`, 3.2 / scale);
      strokeBorderPath(pb.breaking, `rgba(239, 68, 68, ${pulse.toFixed(2)})`, 3.4 / scale);
      ctx.restore();
    }

    // 3. Highlight valid coastal tiles in PORT mode
    if (engine.phase === 'PLAYING' && interaction.commandMode === 'PORT') {
      this.renderValidCoastHighlights(ctx, engine, ox, oy, scale);
    }

    // 4. Assault Corridors (crisp tactical vector blitz lanes with marching chevrons!)
    this.renderCorridors(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 5. Fort, Garrison, Outpost & Mint Tactical Rings
    this.renderTacticalRings(ctx, engine, toScreenX, toScreenY, scale);

    // 5b. Economic Resource Landmarks (Trade Entrepôts, Mines, Fertile Valleys)
    this.renderResourceNodes(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 6. Visible Caravan Trade Routes & Gold Caravans
    this.renderCaravans(ctx, engine, toScreenX, toScreenY, scale);

    // 7. Maritime Trade Convoys, Naval Rally Sea-Lanes & Active Fleets
    this.renderSeaConvoys(ctx, engine, toScreenX, toScreenY, scale);
    this.renderNavalLanesAndFleets(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 8. Structures (Capitals, Towns + Upgrades, Forts, Ports, Garrisons, Timed Outposts)
    this.renderStructures(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 9. Active Offensive Frontline Sparks
    this.renderOffensives(ctx, engine, toScreenX, toScreenY, scale);

    // 10. Field Regiments (Tactical Counters, Supply Tethers, March Orders, Entrenchment)
    this.renderRegiments(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 11. Realm Labels
    this.renderRealmLabels(ctx, engine, toScreenX, toScreenY, scale);

    // 12. Interactive Previews (Founding, God Brush, Build/Muster Ring, Corridor Drag, March, Attack Target)
    this.renderInteractionOverlays(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 12b. Sovereign Vault Live Debug Overlays (Hitboxes, Supply Graph, AI Intents, Grid Coords)
    this.renderDebugOverlays(ctx, engine, interaction, toScreenX, toScreenY, scale);

    // 13. Particles, Vault Shockwave & Floating Callouts
    this.renderVaultPulse(ctx, engine, toScreenX, toScreenY, scale);
    this.renderEffects(ctx, engine, toScreenX, toScreenY, scale);

    ctx.restore();

    // 14. Shift+Drag Multi-Select Marquee Box (rendered crisp in unclipped viewport space)
    this.renderSelectionBox(ctx, engine, camera, interaction, canvasW, canvasH);

    // 15. Lightweight Seasonal Atmosphere (zero heavy paths; crisp visual cue for Winter/Autumn)
    this.renderSeasonalAtmosphere(ctx, canvasW, canvasH, engine);
  }

  private renderSeasonalAtmosphere(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    engine: GameEngine
  ): void {
    if (engine.phase === 'TITLE_MENU') return;
    const season = engine.getCalendarInfo().season;
    if (season === 'WINTER') {
      ctx.save();
      ctx.fillStyle = 'rgba(186, 230, 253, 0.045)';
      ctx.fillRect(0, 0, canvasW, canvasH);
      // 26 lightweight deterministic drifting snow motes (zero allocations)
      ctx.fillStyle = 'rgba(224, 242, 254, 0.34)';
      const t = this.time;
      for (let i = 0; i < 26; i++) {
        const seed = i * 97.31;
        const speedY = 18 + (i % 5) * 6;
        const speedX = 7 + (i % 3) * 4;
        const px = ((seed * 19.7 + t * speedX + Math.sin(t * 0.9 + i) * 14) % canvasW + canvasW) % canvasW;
        const py = ((seed * 31.3 + t * speedY) % canvasH + canvasH) % canvasH;
        const sz = (i % 3 === 0 ? 2.5 : 1.6);
        ctx.fillRect(px, py, sz, sz);
      }
      ctx.restore();
    } else if (season === 'AUTUMN') {
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.025)';
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.restore();
    }
  }

  private renderCorridors(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const hoveredCorridorId =
      interaction.hoveredEntity?.kind === 'CORRIDOR' ? interaction.hoveredEntity.id : -1;

    for (const c of engine.corridors) {
      const sx = toScreenX(c.startX + 0.5);
      const sy = toScreenY(c.startY + 0.5);
      const ex = toScreenX(c.endX + 0.5);
      const ey = toScreenY(c.endY + 0.5);
      const dx = ex - sx;
      const dy = ey - sy;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;

      const angle = Math.atan2(dy, dx);
      const halfW = CORRIDOR_WIDTH * 0.52 * scale;
      const isPlayer = c.ownerId === 1;
      const isHovered = c.id === hoveredCorridorId && !interaction.isDraggingCorridor;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);

      // Soft translucent corridor lane ribbon
      ctx.fillStyle = isHovered
        ? 'rgba(239, 68, 68, 0.22)'
        : isPlayer
          ? 'rgba(229, 169, 60, 0.11)'
          : 'rgba(248, 113, 113, 0.08)';
      ctx.fillRect(0, -halfW, len, halfW * 2);

      // Crisp dashed corridor flank rails
      ctx.strokeStyle = isHovered
        ? 'rgba(248, 113, 113, 0.92)'
        : isPlayer
          ? 'rgba(229, 169, 60, 0.52)'
          : 'rgba(248, 113, 113, 0.4)';
      ctx.lineWidth = isHovered ? 2.0 : 1.25;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -this.time * 22;
      ctx.beginPath();
      ctx.moveTo(0, -halfW);
      ctx.lineTo(len, -halfW);
      ctx.moveTo(0, halfW);
      ctx.lineTo(len, halfW);
      ctx.stroke();

      // Animated directional chevron pulses marching along the spine
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      const spacing = 22;
      const phaseOffset = (this.time * 36) % spacing;
      ctx.strokeStyle = isPlayer ? 'rgba(252, 211, 77, 0.85)' : 'rgba(252, 165, 165, 0.65)';
      ctx.lineWidth = 1.8;
      const ch = Math.min(7, halfW * 0.45);
      ctx.beginPath();
      for (let d = phaseOffset; d < len - 10; d += spacing) {
        ctx.moveTo(d - ch * 0.7, -ch);
        ctx.lineTo(d + ch * 0.6, 0);
        ctx.lineTo(d - ch * 0.7, ch);
      }
      ctx.stroke();

      // Spearhead arrowhead at corridor tip
      const head = Math.min(13, halfW * 0.75 + 4);
      ctx.fillStyle = isPlayer ? '#E5A93C' : '#F87171';
      ctx.beginPath();
      ctx.moveTo(len + 3, 0);
      ctx.lineTo(len - head, -head * 0.65);
      ctx.lineTo(len - head * 0.7, 0);
      ctx.lineTo(len - head, head * 0.65);
      ctx.closePath();
      ctx.fill();

      // Origin anchor dot
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderGeoGraticule(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    ox: number,
    oy: number,
    scale: number
  ): void {
    const { bounds } = engine.map;
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    const lonSpan = bounds.lonMax - bounds.lonMin;
    const stepDeg =
      lonSpan > 200
        ? 30
        : lonSpan > 80
          ? 15
          : lonSpan > 35
            ? 8
            : lonSpan > 22
              ? 4
              : lonSpan > 14
                ? 3
                : 2;

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = 1;
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.34)';

    const firstLon = Math.ceil(bounds.lonMin / stepDeg) * stepDeg;
    const firstLat = Math.ceil(bounds.latMin / stepDeg) * stepDeg;

    ctx.beginPath();
    for (let lon = firstLon; lon < bounds.lonMax; lon += stepDeg) {
      const [gx] = projectLonLat(lon, bounds.latMax, bounds, gridW, gridH);
      const sx = ox + gx * scale;
      ctx.moveTo(sx, oy);
      ctx.lineTo(sx, oy + gridH * scale);
    }
    for (let lat = firstLat; lat < bounds.latMax; lat += stepDeg) {
      const [, gy] = projectLonLat(bounds.lonMin, lat, bounds, gridW, gridH);
      const sy = oy + gy * scale;
      ctx.moveTo(ox, sy);
      ctx.lineTo(ox + gridW * scale, sy);
    }
    ctx.stroke();

    ctx.textAlign = 'center';
    for (let lon = firstLon; lon < bounds.lonMax; lon += stepDeg) {
      const [gx] = projectLonLat(lon, bounds.latMax, bounds, gridW, gridH);
      const sx = ox + gx * scale;
      const label = lon === 0 ? '0°' : lon > 0 ? `${lon}°E` : `${Math.abs(lon)}°W`;
      ctx.fillText(label, sx, oy + gridH * scale - 6);
    }

    ctx.textAlign = 'left';
    for (let lat = firstLat; lat < bounds.latMax; lat += stepDeg) {
      const [, gy] = projectLonLat(bounds.lonMin, lat, bounds, gridW, gridH);
      const sy = oy + gy * scale;
      const label = lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
      ctx.fillText(label, ox + 6, sy - 4);
    }
    ctx.restore();
  }

  private renderValidCoastHighlights(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    ox: number,
    oy: number,
    scale: number
  ): void {
    const gridW = engine.gridW;
    const gridH = engine.gridH;
    if (this.playerCoastVersion !== this.territoryVersion) {
      const isCoast = engine.map.isCoast;
      const owner = engine.owner;
      const cells: number[] = [];
      for (let gy = 0; gy < gridH; gy++) {
        const row = gy * gridW;
        for (let gx = 0; gx < gridW; gx++) {
          const idx = row + gx;
          if (owner[idx] === 1 && isCoast[idx] === 1) {
            cells.push(idx);
          }
        }
      }
      this.playerCoastCells = Int32Array.from(cells);
      this.playerCoastVersion = this.territoryVersion;
    }

    if (this.playerCoastCells.length === 0) return;

    const pulse = 0.48 + 0.35 * Math.sin(this.time * 5.2);
    ctx.fillStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
    const r = Math.max(2.2, scale * 0.52);

    ctx.beginPath();
    for (let i = 0; i < this.playerCoastCells.length; i++) {
      const idx = this.playerCoastCells[i];
      const sx = ox + ((idx % gridW) + 0.5) * scale;
      const sy = oy + (((idx / gridW) | 0) + 0.5) * scale;
      ctx.moveTo(sx + r, sy);
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private renderTacticalRings(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    ctx.save();
    ctx.setLineDash([5, 5]);

    for (const s of engine.structures) {
      const realm = engine.getRealm(s.ownerId);
      if (!realm) continue;
      const sx = toScreenX(s.x + 0.5);
      const sy = toScreenY(s.y + 0.5);

      if (s.type === 'FORT') {
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = realm.isPlayer
          ? 'rgba(96, 165, 250, 0.52)'
          : 'rgba(248, 250, 252, 0.22)';
        ctx.beginPath();
        ctx.arc(sx, sy, FORT_RADIUS * scale, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.type === 'GARRISON') {
        const isSel = engine.selectedGarrisonIds.includes(s.id);
        ctx.lineWidth = isSel ? 1.8 : 1.1;
        ctx.strokeStyle = realm.isPlayer
          ? isSel
            ? 'rgba(52, 211, 153, 0.88)'
            : 'rgba(52, 211, 153, 0.42)'
          : 'rgba(248, 113, 113, 0.26)';
        ctx.beginPath();
        ctx.arc(sx, sy, GARRISON_RADIUS * scale, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.type === 'OUTPOST') {
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = realm.isPlayer
          ? 'rgba(245, 158, 11, 0.5)'
          : 'rgba(251, 146, 60, 0.26)';
        ctx.beginPath();
        ctx.arc(sx, sy, OUTPOST_RADIUS * scale, 0, Math.PI * 2);
        ctx.stroke();
      } else if ((s.type === 'TOWN' || s.type === 'CAPITAL') && s.townUpgrade === 'MINT') {
        ctx.lineWidth = engine.selectedTownId === s.id ? 1.5 : 1.0;
        ctx.strokeStyle = realm.isPlayer
          ? 'rgba(252, 211, 77, 0.48)'
          : 'rgba(252, 211, 77, 0.2)';
        ctx.beginPath();
        ctx.arc(sx, sy, 6 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private renderResourceNodes(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const hover = interaction.hoverCell;
    for (const node of engine.map.resourceNodes) {
      const ownerId = engine.owner[node.y * engine.gridW + node.x];
      const ownerRealm = ownerId > 0 ? engine.getRealm(ownerId) : undefined;
      const sx = toScreenX(node.x + 0.5);
      const sy = toScreenY(node.y + 0.5);
      const isHovered = hover !== null && Math.hypot(hover.x - node.x, hover.y - node.y) <= 2.4 * (engine.gridW / 200);
      const accent =
        node.type === 'TRADE_PORT'
          ? '#F59E0B'
          : node.type === 'SILVER_MINE'
            ? '#CBD5E1'
            : '#34D399';
      const r = Math.max(4.8, Math.min(8.5, scale * 0.72));

      ctx.save();

      // Subtle ownership halo
      ctx.beginPath();
      ctx.arc(sx, sy, r + (isHovered ? 4 : 2.2), 0, Math.PI * 2);
      ctx.fillStyle = ownerRealm?.isPlayer
        ? 'rgba(229, 169, 60, 0.18)'
        : ownerRealm
          ? 'rgba(148, 163, 184, 0.12)'
          : 'rgba(252, 211, 77, 0.1)';
      ctx.fill();
      ctx.strokeStyle = ownerRealm ? ownerRealm.color.border : 'rgba(252, 211, 77, 0.52)';
      ctx.lineWidth = isHovered ? 1.8 : 1.1;
      ctx.stroke();

      // Cartographic diamond plinth
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#09111E';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.fillRect(-r * 0.65, -r * 0.65, r * 1.3, r * 1.3);
      ctx.strokeRect(-r * 0.65, -r * 0.65, r * 1.3, r * 1.3);
      ctx.rotate(-Math.PI / 4);

      // Center resource pip
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.28), 0, Math.PI * 2);
      ctx.fill();

      // Name & yield label when zoomed in or hovered
      if (isHovered || scale >= 6.4) {
        ctx.font = '600 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.94)';
        const label = isHovered
          ? `${node.name} (+${node.goldPerSec}g/s)`
          : node.name;
        ctx.strokeText(label, 0, -r - 6);
        ctx.fillStyle = isHovered ? '#FEF08A' : accent;
        ctx.fillText(label, 0, -r - 6);
      }
      ctx.restore();
    }
  }

  private renderSeaConvoys(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    for (const c of engine.seaConvoys) {
      const isPlayer = c.ownerId === 1 || c.partnerOwnerId === 1;
      const sx = toScreenX(c.startX + 0.5);
      const sy = toScreenY(c.startY + 0.5);
      const tx = toScreenX(c.targetX + 0.5);
      const ty = toScreenY(c.targetY + 0.5);
      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const lift = Math.min(9 * scale, len * 0.14) * 1.5;
      const mx = (sx + tx) * 0.5 + (-dy / len) * lift;
      const my = (sy + ty) * 0.5 + (dx / len) * lift;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = isPlayer ? 1.5 : 1.05;
      ctx.strokeStyle = c.isAlliedTrade
        ? 'rgba(52, 211, 153, 0.52)'
        : isPlayer
          ? 'rgba(56, 189, 248, 0.55)'
          : 'rgba(148, 163, 184, 0.28)';
      ctx.stroke();
      ctx.setLineDash([]);

      const cx = toScreenX(c.x + 0.5);
      const cy = toScreenY(c.y + 0.5);
      const r = Math.max(4, scale * 0.62);

      // Merchant cog sail silhouette
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.15);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.45);
      ctx.lineTo(cx - r * 0.85, cy + r * 0.45);
      ctx.closePath();
      ctx.fillStyle = c.isAlliedTrade ? '#34D399' : '#FCD34D';
      ctx.strokeStyle = '#09111E';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();

      // Hull keel
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(cx - r * 0.8, cy + r * 0.45, r * 1.6, Math.max(2, r * 0.34));

      if (isPlayer || scale >= 6.2) {
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = c.isAlliedTrade ? '#6EE7B7' : '#7DD3FC';
        ctx.fillText(`${c.goldValue}g`, cx, cy - r * 1.35 - 2);
      }
      ctx.restore();
    }
  }

  private renderCaravans(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    for (const c of engine.caravans) {
      const isPlayerOwned = c.ownerId === 1 || c.partnerOwnerId === 1;
      const isEnemyRaidable = c.ownerId !== 1 && !engine.areAllied(1, c.ownerId);

      ctx.save();
      ctx.beginPath();
      const startI = Math.max(0, c.pathIndex);
      for (let i = startI; i < c.path.length; i += 2) {
        const cell = c.path[i];
        const px = toScreenX((cell % engine.gridW) + 0.5);
        const py = toScreenY(((cell / engine.gridW) | 0) + 0.5);
        if (i === startI) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      const lastCell = c.path[c.path.length - 1];
      ctx.lineTo(
        toScreenX((lastCell % engine.gridW) + 0.5),
        toScreenY(((lastCell / engine.gridW) | 0) + 0.5)
      );

      ctx.setLineDash([4, 4]);
      ctx.lineWidth = isPlayerOwned ? 1.6 : 1.1;
      ctx.strokeStyle = c.isAlliedTrade
        ? 'rgba(52, 211, 153, 0.68)'
        : isPlayerOwned
          ? 'rgba(229, 169, 60, 0.65)'
          : 'rgba(245, 158, 11, 0.36)';
      ctx.stroke();
      ctx.restore();

      const cx = toScreenX(c.x + 0.5);
      const cy = toScreenY(c.y + 0.5);
      const r = Math.max(3.5, scale * 0.56);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = c.isAlliedTrade ? '#34D399' : '#E5A93C';
      ctx.strokeStyle = isEnemyRaidable ? '#FEF08A' : '#09111E';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();

      if (isPlayerOwned || scale >= 6.5) {
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = c.isAlliedTrade ? '#6EE7B7' : '#FCD34D';
        ctx.fillText(`${c.goldValue}g`, cx, cy - r - 4);
      }
    }
  }

  private renderNavalLanesAndFleets(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const hoveredRallyPortId =
      interaction.hoveredEntity?.kind === 'PORT_RALLY' ? interaction.hoveredEntity.portId : -1;

    for (const s of engine.structures) {
      if (s.type !== 'PORT' || s.ownerId !== 1 || s.rallyX === null || s.rallyY === null) {
        continue;
      }
      const isSelected = engine.selectedPortId === s.id;
      const isRallyHovered = hoveredRallyPortId === s.id;
      const sx = toScreenX(s.x + 0.5);
      const sy = toScreenY(s.y + 0.5);
      const tx = toScreenX(s.rallyX + 0.5);
      const ty = toScreenY(s.rallyY + 0.5);

      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.max(1, Math.hypot(dx, dy));
      const lift = Math.min(48, len * 0.16);
      const mx = (sx + tx) * 0.5 + (-dy / len) * lift;
      const my = (sy + ty) * 0.5 + (dx / len) * lift;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -this.time * 24;
      ctx.lineWidth = isSelected ? 2.2 : 1.4;
      ctx.strokeStyle = isSelected ? 'rgba(56, 189, 248, 0.92)' : 'rgba(56, 189, 248, 0.45)';
      ctx.stroke();

      const pulseR = (isRallyHovered ? 9 : 6) + Math.sin(this.time * 5) * 1.5;
      ctx.setLineDash([]);
      if (isRallyHovered) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.beginPath();
        ctx.arc(tx, ty, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = isRallyHovered ? '#E0F2FE' : '#38BDF8';
      ctx.lineWidth = isRallyHovered ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.arc(tx, ty, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(tx - 9, ty);
      ctx.lineTo(tx + 9, ty);
      ctx.moveTo(tx, ty - 9);
      ctx.lineTo(tx, ty + 9);
      ctx.stroke();

      if (isSelected) {
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isRallyHovered ? '#F8FAFC' : '#7DD3FC';
        ctx.fillText(isRallyHovered ? 'CLICK TO LAUNCH FLEET' : 'NAVAL RALLY', tx, ty - 14);
      }
      ctx.restore();
    }

    for (const f of engine.fleets) {
      const owner = engine.getRealm(f.ownerId);
      const fx = toScreenX(f.x + 0.5);
      const fy = toScreenY(f.y + 0.5);
      const tx = toScreenX(f.targetX + 0.5);
      const ty = toScreenY(f.targetY + 0.5);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(tx, ty);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = owner?.isPlayer ? 'rgba(56, 189, 248, 0.7)' : 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      const angle = Math.atan2(ty - fy, tx - fx);
      const r = Math.max(5.5, scale * 0.82);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(r * 1.35, 0);
      ctx.lineTo(-r, -r * 0.85);
      ctx.lineTo(-r * 0.55, 0);
      ctx.lineTo(-r, r * 0.85);
      ctx.closePath();
      ctx.fillStyle = owner?.color.border ?? '#38BDF8';
      ctx.strokeStyle = '#09111E';
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const eta = Math.max(0.1, (1 - f.progress) * f.duration);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(`${Math.round(f.troops)} · ${eta.toFixed(1)}s`, fx, fy - r - 6);
    }
  }

  private renderStructures(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const unit = Math.max(4.6, Math.min(10, scale * 0.82));
    const hoveredGarrisonId =
      interaction.hoveredEntity?.kind === 'GARRISON' ? interaction.hoveredEntity.id : -1;
    const hoveredPortId =
      interaction.hoveredEntity?.kind === 'PORT' ? interaction.hoveredEntity.id : -1;
    const hoveredTownId =
      interaction.hoveredEntity?.kind === 'TOWN' ? interaction.hoveredEntity.id : -1;

    for (const s of engine.structures) {
      const realm = engine.getRealm(s.ownerId);
      if (!realm || !realm.alive) continue;
      const sx = toScreenX(s.x + 0.5);
      const sy = toScreenY(s.y + 0.5);

      ctx.save();
      if (s.type === 'CAPITAL') {
        const isSel = engine.selectedTownId === s.id;
        const isHov = hoveredTownId === s.id;
        if (isSel || isHov) {
          ctx.strokeStyle = isSel ? '#E5A93C' : 'rgba(252, 211, 77, 0.78)';
          ctx.lineWidth = isSel ? 2.1 : 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, unit * 1.7 + (isSel ? Math.sin(this.time * 6) * 1.4 : 1.2), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#09111E';
        ctx.beginPath();
        ctx.arc(sx, sy, unit * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = realm.isPlayer ? '#E5A93C' : realm.color.border;
        ctx.lineWidth = 2;
        ctx.stroke();

        const r = unit * 0.65;
        ctx.fillStyle = realm.isPlayer ? '#E5A93C' : '#F8FAFC';
        ctx.beginPath();
        ctx.moveTo(sx - r, sy + r * 0.55);
        ctx.lineTo(sx - r, sy - r * 0.4);
        ctx.lineTo(sx - r * 0.35, sy + r * 0.05);
        ctx.lineTo(sx, sy - r * 0.65);
        ctx.lineTo(sx + r * 0.35, sy + r * 0.05);
        ctx.lineTo(sx + r, sy - r * 0.4);
        ctx.lineTo(sx + r, sy + r * 0.55);
        ctx.closePath();
        ctx.fill();

        if (s.townUpgrade !== 'NONE') {
          const tag = s.townUpgrade === 'MARKET' ? 'MKT' : s.townUpgrade === 'GRANARY' ? 'GRN' : 'MNT';
          const col = s.townUpgrade === 'MARKET' ? '#F59E0B' : s.townUpgrade === 'GRANARY' ? '#34D399' : '#FCD34D';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
          ctx.strokeText(tag, sx, sy + unit * 1.15 + 9);
          ctx.fillStyle = col;
          ctx.fillText(tag, sx, sy + unit * 1.15 + 9);
        }
      } else if (s.type === 'TOWN') {
        const isSel = engine.selectedTownId === s.id;
        const isHov = hoveredTownId === s.id;
        const r = unit * 0.72;
        if (isSel || isHov) {
          ctx.strokeStyle = isSel ? '#E5A93C' : 'rgba(252, 211, 77, 0.78)';
          ctx.lineWidth = isSel ? 2.0 : 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, r * 1.9 + (isSel ? Math.sin(this.time * 6) * 1.3 : 1.2), 0, Math.PI * 2);
          ctx.stroke();
        }
        const upColor =
          s.townUpgrade === 'MARKET'
            ? '#F59E0B'
            : s.townUpgrade === 'GRANARY'
              ? '#34D399'
              : s.townUpgrade === 'MINT'
                ? '#FDE047'
                : realm.isPlayer
                  ? '#E5A93C'
                  : realm.color.border;
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = upColor;
        ctx.lineWidth = s.townUpgrade !== 'NONE' ? 2 : 1.6;
        ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
        ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);

        ctx.fillStyle = upColor;
        ctx.fillRect(sx - r * 0.35, sy - r * 0.35, r * 0.7, r * 0.7);

        if (s.townUpgrade !== 'NONE') {
          const tag = s.townUpgrade === 'MARKET' ? 'MKT' : s.townUpgrade === 'GRANARY' ? 'GRN' : 'MNT';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
          ctx.strokeText(tag, sx, sy + r + 9);
          ctx.fillStyle = upColor;
          ctx.fillText(tag, sx, sy + r + 9);
        }
      } else if (s.type === 'FORT') {
        const r = unit * 0.92;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const px = sx + Math.cos(a) * r;
          const py = sy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = realm.isPlayer ? '#60A5FA' : '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(sx - 1.5, sy - r * 0.45, 3, r * 0.9);
        ctx.fillRect(sx - r * 0.45, sy - 1.5, r * 0.9, 3);
      } else if (s.type === 'GARRISON') {
        // Forward Garrison: Crisp shield emblem + live stationed regiment troop badge
        const isSelected = engine.selectedGarrisonIds.includes(s.id);
        const isHovered = hoveredGarrisonId === s.id;
        const r = unit * 0.9;
        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#34D399' : 'rgba(110, 231, 183, 0.85)';
          ctx.fillStyle = isHovered && !isSelected ? 'rgba(52, 211, 153, 0.16)' : 'transparent';
          ctx.lineWidth = isSelected ? 2.1 : 1.6;
          ctx.beginPath();
          ctx.arc(
            sx,
            sy,
            r * 1.65 + (isSelected ? Math.sin(this.time * 6) * 1.4 : 1.5),
            0,
            Math.PI * 2
          );
          if (isHovered && !isSelected) ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(sx, sy - r);
        ctx.lineTo(sx + r * 0.85, sy - r * 0.45);
        ctx.lineTo(sx + r * 0.65, sy + r * 0.55);
        ctx.lineTo(sx, sy + r);
        ctx.lineTo(sx - r * 0.65, sy + r * 0.55);
        ctx.lineTo(sx - r * 0.85, sy - r * 0.45);
        ctx.closePath();
        ctx.fillStyle = '#0D2622';
        ctx.strokeStyle = isHovered ? '#A7F3D0' : realm.isPlayer ? '#34D399' : realm.color.border;
        ctx.lineWidth = isHovered ? 2.1 : 1.8;
        ctx.fill();
        ctx.stroke();

        // Double chevron inside shield
        ctx.strokeStyle = '#ECFDF5';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx - r * 0.35, sy + r * 0.05);
        ctx.lineTo(sx, sy - r * 0.3);
        ctx.lineTo(sx + r * 0.35, sy + r * 0.05);
        ctx.stroke();

        // Live local stationed troop count
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
        const troopLabel = `${Math.floor(s.stationedTroops)}`;
        ctx.strokeText(troopLabel, sx, sy + r + 10);
        ctx.fillStyle = realm.isPlayer ? '#6EE7B7' : '#FECACA';
        ctx.fillText(troopLabel, sx, sy + r + 10);
      } else if (s.type === 'OUTPOST') {
        // Temporary Outpost: Field tent triangle + live radial countdown arc!
        const r = unit * 0.85;
        const ratio =
          s.remainingSec !== null && s.maxDurationSec
            ? Math.max(0, Math.min(1, s.remainingSec / s.maxDurationSec))
            : 1;

        // Countdown ring track
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.38, 0, Math.PI * 2);
        ctx.stroke();

        // Active radial countdown arc
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          r * 1.38,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * ratio
        );
        ctx.stroke();

        // Crisp tent silhouette
        ctx.beginPath();
        ctx.moveTo(sx, sy - r * 0.85);
        ctx.lineTo(sx + r * 0.85, sy + r * 0.65);
        ctx.lineTo(sx - r * 0.85, sy + r * 0.65);
        ctx.closePath();
        ctx.fillStyle = '#1E1B18';
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 1.6;
        ctx.fill();
        ctx.stroke();

        if (s.remainingSec !== null) {
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
          const secLabel = `${Math.ceil(s.remainingSec)}s`;
          ctx.strokeText(secLabel, sx, sy + r * 1.38 + 10);
          ctx.fillStyle = '#FDE68A';
          ctx.fillText(secLabel, sx, sy + r * 1.38 + 10);
        }
      } else if (s.type === 'PORT') {
        const isSelected = engine.selectedPortId === s.id;
        const isHovered = hoveredPortId === s.id;
        const r = unit * 0.88;
        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? '#38BDF8' : 'rgba(125, 211, 252, 0.85)';
          ctx.fillStyle = isHovered && !isSelected ? 'rgba(56, 189, 248, 0.16)' : 'transparent';
          ctx.lineWidth = isSelected ? 2.1 : 1.6;
          ctx.beginPath();
          ctx.arc(
            sx,
            sy,
            r * 1.65 + (isSelected ? Math.sin(this.time * 6) * 1.5 : 1.5),
            0,
            Math.PI * 2
          );
          if (isHovered && !isSelected) ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#0B192C';
        ctx.strokeStyle = isHovered ? '#E0F2FE' : '#38BDF8';
        ctx.lineWidth = isHovered ? 2.1 : 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy - r * 0.5);
        ctx.lineTo(sx, sy + r * 0.45);
        ctx.moveTo(sx - r * 0.35, sy - r * 0.15);
        ctx.lineTo(sx + r * 0.35, sy - r * 0.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy + r * 0.12, r * 0.38, 0.25, Math.PI - 0.25);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderOffensives(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 10);
    const r = Math.max(2, scale * 0.36);
    for (const off of engine.offensives) {
      if (off.frontierCells.length === 0) continue;
      const attacker = engine.getRealm(off.attackerId);
      if (!attacker) continue;

      ctx.fillStyle = attacker.isPlayer
        ? `rgba(229, 169, 60, ${(0.4 + pulse * 0.4).toFixed(2)})`
        : `rgba(248, 250, 252, ${(0.28 + pulse * 0.3).toFixed(2)})`;

      const stride = Math.max(1, Math.floor(off.frontierCells.length / 26));
      ctx.beginPath();
      for (let i = 0; i < off.frontierCells.length; i += stride) {
        const idx = off.frontierCells[i];
        const sx = toScreenX((idx % engine.gridW) + 0.5);
        const sy = toScreenY(((idx / engine.gridW) | 0) + 0.5);
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  private renderRegiments(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    _scale: number
  ): void {
    const hoveredRegId =
      interaction.hoveredEntity?.kind === 'REGIMENT' ? interaction.hoveredEntity.id : -1;

    for (const reg of engine.regiments) {
      const realm = engine.getRealm(reg.ownerId);
      if (!realm || !realm.alive) continue;

      const isPlayer = realm.isPlayer;
      const isSelected = engine.selectedRegimentIds.includes(reg.id);
      const isHovered = reg.id === hoveredRegId;
      const sx = toScreenX(reg.x + 0.5);
      const sy = toScreenY(reg.y + 0.5);

      ctx.save();

      // 1. Supply Line Tether (for selected/hovered player regiment or any player regiment with supply trouble)
      if (
        isPlayer &&
        reg.supplySourceX !== null &&
        reg.supplySourceY !== null &&
        (isSelected || isHovered || reg.supply !== 'SUPPLIED')
      ) {
        const hx = toScreenX(reg.supplySourceX + 0.5);
        const hy = toScreenY(reg.supplySourceY + 0.5);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(hx, hy);
        ctx.setLineDash([4, 5]);
        ctx.lineDashOffset = this.time * 18;
        ctx.lineWidth = isSelected ? 1.5 : 1.1;
        ctx.strokeStyle =
          reg.supply === 'CUT_OFF'
            ? 'rgba(239, 68, 68, 0.85)'
            : reg.supply === 'STRETCHED'
              ? 'rgba(245, 158, 11, 0.72)'
              : 'rgba(52, 211, 153, 0.52)';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
      }

      // 2. March Order Arrow (for player regiments or AI regiments in battle)
      if (reg.targetX !== null && reg.targetY !== null && (isPlayer || isSelected)) {
        const tx = toScreenX(reg.targetX + 0.5);
        const ty = toScreenY(reg.targetY + 0.5);
        const dist = Math.hypot(tx - sx, ty - sy);
        if (dist > 10) {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(tx, ty);
          ctx.setLineDash([6, 4]);
          ctx.lineDashOffset = -this.time * 28;
          ctx.lineWidth = isSelected ? 2.2 : 1.4;
          ctx.strokeStyle =
            reg.routedTimer > 0
              ? 'rgba(239, 68, 68, 0.85)'
              : reg.stance === 'RAID'
                ? 'rgba(251, 191, 36, 0.88)'
                : isSelected
                  ? 'rgba(229, 169, 60, 0.95)'
                  : 'rgba(96, 165, 250, 0.65)';
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;

          // Destination chevron/reticle
          const angle = Math.atan2(ty - sy, tx - sx);
          ctx.fillStyle = reg.routedTimer > 0 ? '#EF4444' : '#E5A93C';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - Math.cos(angle - 0.45) * 9, ty - Math.sin(angle - 0.45) * 9);
          ctx.lineTo(tx - Math.cos(angle + 0.45) * 9, ty - Math.sin(angle + 0.45) * 9);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 3. Entrenchment Arc / Palisade Ring
      if (reg.entrenchProgress > 0.1) {
        const er = 17;
        ctx.strokeStyle =
          reg.entrenchProgress >= 0.95
            ? 'rgba(52, 211, 153, 0.9)'
            : 'rgba(52, 211, 153, 0.48)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          er,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * reg.entrenchProgress
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Selection, Hover, or Combat Halo
      if (isSelected) {
        const pulse = 1.5 * Math.sin(this.time * 6);
        ctx.strokeStyle = '#E5A93C';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - 19 - pulse * 0.5, sy - 12 - pulse * 0.5, 38 + pulse, 24 + pulse);
      } else if (isHovered) {
        ctx.fillStyle = 'rgba(147, 197, 253, 0.16)';
        ctx.fillRect(sx - 20, sy - 13, 40, 26);
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(sx - 20, sy - 13, 40, 26);
      } else if (reg.inCombat) {
        const pulse = 0.45 + 0.45 * Math.sin(this.time * 12);
        ctx.strokeStyle = `rgba(249, 115, 22, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 16, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Crisp Tactical NATO-inspired Regiment Counter
      const w = isPlayer ? 32 : 28;
      const h = isPlayer ? 18 : 16;
      const left = sx - w / 2;
      const top = sy - h / 2;

      ctx.fillStyle = isPlayer ? '#0D1B2F' : '#161C28';
      ctx.fillRect(left, top, w, h);

      ctx.strokeStyle = isSelected
        ? '#E5A93C'
        : isHovered
          ? '#E0F2FE'
          : reg.routedTimer > 0
            ? '#EF4444'
            : realm.color.border;
      ctx.lineWidth = isSelected || isHovered ? 1.8 : 1.35;
      ctx.strokeRect(left, top, w, h);

      // Left emblem box (NATO symbol: X = Infantry Vanguard, / = Cavalry, ● = Siege)
      const boxW = 12;
      ctx.fillStyle = realm.color.fill;
      ctx.fillRect(left + 0.5, top + 0.5, boxW, h - 3);

      ctx.strokeStyle = '#F8FAFC';
      ctx.fillStyle = '#F8FAFC';
      ctx.lineWidth = 1.25;
      const ex0 = left + 2.5;
      const ex1 = left + boxW - 2;
      const ey0 = top + 2.5;
      const ey1 = top + h - 5;
      if (reg.unitClass === 'VANGUARD') {
        ctx.beginPath();
        ctx.moveTo(ex0, ey0);
        ctx.lineTo(ex1, ey1);
        ctx.moveTo(ex1, ey0);
        ctx.lineTo(ex0, ey1);
        ctx.stroke();
      } else if (reg.unitClass === 'CAVALRY') {
        ctx.beginPath();
        ctx.moveTo(ex0, ey1);
        ctx.lineTo(ex1, ey0);
        ctx.stroke();
      } else {
        // SIEGE artillery circle
        ctx.beginPath();
        ctx.arc((ex0 + ex1) * 0.5, (ey0 + ey1) * 0.5, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Troop count readout on right half of counter
      const countText =
        reg.troops >= 1000 ? `${(reg.troops / 1000).toFixed(1)}k` : `${Math.floor(reg.troops)}`;
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(countText, left + boxW + (w - boxW) * 0.5, top + (h - 2.5) * 0.5);

      // Morale bar along bottom edge of counter
      const moraleRatio = Math.max(0, Math.min(1, reg.morale / 100));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(left + 1, top + h - 2.6, w - 2, 2);
      ctx.fillStyle =
        moraleRatio > 0.6 ? '#34D399' : moraleRatio > 0.3 ? '#FBBF24' : '#EF4444';
      ctx.fillRect(left + 1, top + h - 2.6, (w - 2) * moraleRatio, 2);

      // Status micro-callout above counter (ROUT / CUT OFF / ENTRENCHED / RAID)
      let tagText: string | null = null;
      let tagColor = '#F8FAFC';
      if (reg.routedTimer > 0) {
        tagText = 'ROUT';
        tagColor = '#F87171';
      } else if (reg.supply === 'CUT_OFF') {
        tagText = 'CUT OFF';
        tagColor = '#F87171';
      } else if (isPlayer && reg.supply === 'STRETCHED') {
        tagText = 'LOW SUP';
        tagColor = '#FBBF24';
      } else if (reg.entrenchProgress >= 0.95) {
        tagText = 'DUG IN';
        tagColor = '#6EE7B7';
      } else if (isPlayer && reg.stance === 'RAID') {
        tagText = 'RAID';
        tagColor = '#FCD34D';
      }

      if (tagText) {
        ctx.font = '700 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
        ctx.strokeText(tagText, sx, top - 5);
        ctx.fillStyle = tagColor;
        ctx.fillText(tagText, sx, top - 5);
      } else if (isSelected) {
        const spec = REGIMENT_SPECS[reg.unitClass];
        ctx.font = '700 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.95)';
        ctx.strokeText(spec.shortTag, sx, top - 5);
        ctx.fillStyle = '#FCD34D';
        ctx.fillText(spec.shortTag, sx, top - 5);
      }

      ctx.restore();
    }
  }

  private renderRealmLabels(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    _scale: number
  ): void {
    let leader: Realm | undefined;
    for (const r of engine.realms) {
      if (r.alive && (!leader || r.tileCount > leader.tileCount)) {
        leader = r;
      }
    }

    for (const r of engine.realms) {
      if (!r.alive || r.tileCount < 22) continue;
      const sx = toScreenX(r.centroidX + 0.5);
      const sy = toScreenY(r.centroidY + 0.5);

      const fontSize = Math.max(9, Math.min(14, 8.5 + Math.sqrt(r.tileCount) * 0.11));
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const label = leader && leader.id === r.id ? `♛ ${r.name}` : r.name;
      ctx.font = `700 ${fontSize.toFixed(0)}px "Cinzel", Georgia, serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(9, 17, 30, 0.92)';
      ctx.strokeText(label, sx, sy - 6);
      ctx.fillStyle = r.isPlayer ? '#F8FAFC' : r.color.text;
      ctx.fillText(label, sx, sy - 6);

      ctx.font = `600 ${Math.max(9, fontSize - 2).toFixed(0)}px "JetBrains Mono", monospace`;
      const troopStr =
        r.troops >= 1000 ? `${(r.troops / 1000).toFixed(1)}k` : `${Math.floor(r.troops)}`;
      ctx.strokeText(troopStr, sx, sy + 8);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(troopStr, sx, sy + 8);

      if (!r.isPlayer && engine.phase === 'PLAYING') {
        const alliance = engine.getAllianceBetween(1, r.id);
        const pact = engine.getPactBetween(1, r.id);
        const pair = engine.diplomaticPairs.get(pairKey(1, r.id));
        const inCoalition = engine.coalitions.some(
          (c) => c.targetRealmId === 1 && c.memberRealmIds.includes(r.id)
        );
        let badgeText = '';
        let badgeColor = '#94A3B8';

        if (pair?.state === 'WAR') {
          badgeText = 'WAR';
          badgeColor = '#F87171';
        } else if (pair?.state === 'DECLARED') {
          badgeText = `WAR ${Math.ceil(pair.countdownSec)}s`;
          badgeColor = '#FBBF24';
        } else if (alliance) {
          badgeText =
            alliance.status === 'ACTIVE'
              ? 'ALLY'
              : `ALLY BREAK ${Math.ceil(alliance.breakCountdown)}s`;
          badgeColor = alliance.status === 'ACTIVE' ? '#10B981' : '#F87171';
        } else if (pact) {
          badgeText =
            pact.status === 'ACTIVE'
              ? `PACT ${Math.ceil(pact.remainingSec)}s`
              : `BREAK ${Math.ceil(pact.breakCountdown)}s`;
          badgeColor = pact.status === 'ACTIVE' ? '#34D399' : '#F87171';
        } else if (pair?.state === 'TRUCE') {
          badgeText = `TRUCE ${Math.ceil(pair.truceRemainingSec)}s`;
          badgeColor = '#38BDF8';
        }

        if (inCoalition) {
          badgeText = badgeText ? `${badgeText} · COALITION` : 'COALITION';
          if (badgeColor === '#94A3B8') badgeColor = '#F87171';
        }

        if (badgeText) {
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.strokeText(badgeText, sx, sy + 20);
          ctx.fillStyle = badgeColor;
          ctx.fillText(badgeText, sx, sy + 20);
        }
      }
      ctx.restore();
    }
  }

  private renderInteractionOverlays(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const hover = interaction.hoverCell;

    if (engine.phase === 'FOUNDING' && hover) {
      const resolved = engine.resolveFoundingCell(hover.x, hover.y);
      const sx = toScreenX(resolved.x + 0.5);
      const sy = toScreenY(resolved.y + 0.5);
      ctx.save();
      if (resolved.snapped) {
        ctx.strokeStyle = 'rgba(229, 169, 60, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(toScreenX(hover.x + 0.5), toScreenY(hover.y + 0.5));
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = resolved.preview.valid ? '#E5A93C' : '#EF4444';
      ctx.fillStyle = resolved.preview.valid
        ? 'rgba(229, 169, 60, 0.18)'
        : 'rgba(239, 68, 68, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (engine.phase !== 'PLAYING') return;

    // 0. Sovereign Vault Active God Brush Preview
    if (hover && engine.godMode.brush !== 'NONE') {
      const brush = engine.godMode.brush;
      const sx = toScreenX(hover.x + 0.5);
      const sy = toScreenY(hover.y + 0.5);
      ctx.save();

      if (brush === 'ANNEX' || brush === 'NEUTRALIZE' || brush === 'SMITE') {
        const radiusCells =
          brush === 'SMITE'
            ? Math.max(6, engine.godMode.brushRadius + 2)
            : Math.max(1, engine.godMode.brushRadius);
        const rPx = radiusCells * scale;
        const stroke =
          brush === 'SMITE' ? '#F97316' : brush === 'NEUTRALIZE' ? '#94A3B8' : '#E5A93C';
        const fill =
          brush === 'SMITE'
            ? 'rgba(249, 115, 22, 0.16)'
            : brush === 'NEUTRALIZE'
              ? 'rgba(148, 163, 184, 0.14)'
              : 'rgba(229, 169, 60, 0.16)';

        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.setLineDash(brush === 'SMITE' ? [6, 4] : []);
        ctx.beginPath();
        ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.94)';
        const label =
          brush === 'SMITE'
            ? 'METEOR SMITE'
            : brush === 'NEUTRALIZE'
              ? 'ERASE LAND'
              : `ANNEX (${engine.getRealm(engine.godMode.brushRealmId)?.name ?? 'REALM'})`;
        ctx.strokeText(label, sx, sy - rPx - 8);
        ctx.fillStyle = stroke;
        ctx.fillText(label, sx, sy - rPx - 8);
      } else {
        const stroke = brush === 'SPAWN_REGIMENT' ? '#FCD34D' : '#60A5FA';
        ctx.strokeStyle = stroke;
        ctx.fillStyle =
          brush === 'SPAWN_REGIMENT' ? 'rgba(229, 169, 60, 0.18)' : 'rgba(96, 165, 250, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(14, scale * 2.2), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(sx - 12, sy);
        ctx.lineTo(sx + 12, sy);
        ctx.moveTo(sx, sy - 12);
        ctx.lineTo(sx, sy + 12);
        ctx.stroke();

        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(9, 17, 30, 0.94)';
        const label =
          brush === 'SPAWN_REGIMENT'
            ? `CONJURE ${engine.godMode.brushUnitClass}`
            : 'CONJURE CITADEL';
        ctx.strokeText(label, sx, sy - 20);
        ctx.fillStyle = stroke;
        ctx.fillText(label, sx, sy - 20);
      }

      ctx.restore();
      return;
    }

    // 1. Muster Field Regiment preview (with smart snap + ghost NATO counter)
    if (hover && interaction.commandMode === 'MUSTER') {
      const resolved = engine.resolveMusterCell(1, interaction.musterClass, hover.x, hover.y);
      const sx = toScreenX(resolved.x + 0.5);
      const sy = toScreenY(resolved.y + 0.5);
      ctx.save();
      if (resolved.snapped) {
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(toScreenX(hover.x + 0.5), toScreenY(hover.y + 0.5));
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = resolved.ok ? '#60A5FA' : '#EF4444';
      ctx.fillStyle = resolved.ok ? 'rgba(96, 165, 250, 0.16)' : 'rgba(239, 68, 68, 0.14)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(16, scale * 1.9), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Ghost 32x18 Regiment counter right where unit will spawn
      const w = 32;
      const h = 18;
      const left = sx - w / 2;
      const top = sy - h / 2;
      ctx.fillStyle = resolved.ok ? 'rgba(13, 27, 47, 0.88)' : 'rgba(69, 10, 10, 0.8)';
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = resolved.ok ? '#93C5FD' : '#F87171';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(left, top, w, h);

      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = resolved.ok ? '#DBEAFE' : '#FECACA';
      ctx.fillText(REGIMENT_SPECS[interaction.musterClass].shortTag, sx, sy);
      ctx.restore();
      return;
    }

    // 2. Structure placement preview rings (TOWN, FORT, PORT, GARRISON, OUTPOST) with smart snap
    if (
      hover &&
      !interaction.hoveredEntity &&
      (interaction.commandMode === 'TOWN' ||
        interaction.commandMode === 'FORT' ||
        interaction.commandMode === 'PORT' ||
        interaction.commandMode === 'GARRISON' ||
        interaction.commandMode === 'OUTPOST')
    ) {
      const resolved = engine.resolveStructureCell(1, interaction.commandMode, hover.x, hover.y);
      const sx = toScreenX(resolved.x + 0.5);
      const sy = toScreenY(resolved.y + 0.5);
      ctx.save();
      if (resolved.snapped) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(toScreenX(hover.x + 0.5), toScreenY(hover.y + 0.5));
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (
        interaction.commandMode === 'FORT' ||
        interaction.commandMode === 'GARRISON' ||
        interaction.commandMode === 'OUTPOST'
      ) {
        const radius =
          interaction.commandMode === 'FORT'
            ? FORT_RADIUS
            : interaction.commandMode === 'GARRISON'
              ? GARRISON_RADIUS
              : OUTPOST_RADIUS;
        const ringColor =
          interaction.commandMode === 'GARRISON'
            ? 'rgba(52, 211, 153, 0.8)'
            : interaction.commandMode === 'OUTPOST'
              ? 'rgba(245, 158, 11, 0.8)'
              : 'rgba(56, 189, 248, 0.8)';
        const fillTint =
          interaction.commandMode === 'GARRISON'
            ? 'rgba(52, 211, 153, 0.1)'
            : interaction.commandMode === 'OUTPOST'
              ? 'rgba(245, 158, 11, 0.1)'
              : 'rgba(56, 189, 248, 0.1)';
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = resolved.ok ? ringColor : 'rgba(239, 68, 68, 0.5)';
        ctx.fillStyle = resolved.ok ? fillTint : 'rgba(239, 68, 68, 0.08)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, radius * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = resolved.ok ? '#22C55E' : '#EF4444';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(9, scale * 1.25), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 3. Dragging a new Assault Corridor preview
    if (
      interaction.isDraggingCorridor &&
      interaction.dragStartCell &&
      interaction.dragCurrentCell
    ) {
      const sx = toScreenX(interaction.dragStartCell.x + 0.5);
      const sy = toScreenY(interaction.dragStartCell.y + 0.5);
      const tx = toScreenX(interaction.dragCurrentCell.x + 0.5);
      const ty = toScreenY(interaction.dragCurrentCell.y + 0.5);
      const len = Math.hypot(tx - sx, ty - sy);

      if (len > 10) {
        const angle = Math.atan2(ty - sy, tx - sx);
        const halfW = CORRIDOR_WIDTH * 0.52 * scale;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.fillStyle = 'rgba(229, 169, 60, 0.18)';
        ctx.fillRect(0, -halfW, len, halfW * 2);
        ctx.strokeStyle = '#FCD34D';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(0, -halfW, len, halfW * 2);
        ctx.restore();
      }
      return;
    }

    // 4. Focused Drag-to-Attack Spearhead Arrow (snapped to resolved target!)
    if (
      interaction.isDraggingAttack &&
      interaction.dragStartCell &&
      interaction.dragCurrentCell
    ) {
      const resolved = engine.resolveAttackTarget(
        1,
        interaction.dragCurrentCell.x,
        interaction.dragCurrentCell.y,
        interaction.dragStartCell
      );
      const endX = resolved ? resolved.x : interaction.dragCurrentCell.x;
      const endY = resolved ? resolved.y : interaction.dragCurrentCell.y;
      const sx = toScreenX(interaction.dragStartCell.x + 0.5);
      const sy = toScreenY(interaction.dragStartCell.y + 0.5);
      const tx = toScreenX(endX + 0.5);
      const ty = toScreenY(endY + 0.5);
      const dist = Math.hypot(tx - sx, ty - sy);

      if (dist > 14) {
        ctx.save();
        ctx.strokeStyle = resolved ? '#E5A93C' : 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        const angle = Math.atan2(ty - sy, tx - sx);
        ctx.setLineDash([]);
        ctx.fillStyle = resolved ? '#E5A93C' : 'rgba(148, 163, 184, 0.65)';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - Math.cos(angle - 0.45) * 14, ty - Math.sin(angle - 0.45) * 14);
        ctx.lineTo(tx - Math.cos(angle + 0.45) * 14, ty - Math.sin(angle + 0.45) * 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    // 5. Selected Field Regiment(s) Live Formation March Preview (when in ATTACK mode & not hovering an entity)
    if (
      hover &&
      interaction.commandMode === 'ATTACK' &&
      engine.selectedRegimentIds.length > 0 &&
      !interaction.hoveredEntity &&
      !interaction.selectionBox
    ) {
      const dest = engine.resolveRegimentMoveTarget(hover.x, hover.y);
      if (dest) {
        const targets = engine.computeGroupFormationTargets(
          engine.selectedRegimentIds,
          dest.x,
          dest.y
        );
        ctx.save();
        for (const item of targets) {
          const reg = engine.regiments.find((r) => r.id === item.id);
          if (!reg) continue;
          const rx = toScreenX(reg.x + 0.5);
          const ry = toScreenY(reg.y + 0.5);
          const tx = toScreenX(item.x + 0.5);
          const ty = toScreenY(item.y + 0.5);

          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(tx, ty);
          ctx.setLineDash([5, 5]);
          ctx.lineDashOffset = -this.time * 24;
          ctx.strokeStyle = 'rgba(229, 169, 60, 0.78)';
          ctx.lineWidth = targets.length > 1 ? 1.5 : 1.8;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;

          ctx.strokeStyle = '#FCD34D';
          ctx.lineWidth = 1.5;
          const reticleR = targets.length > 1 ? 5.5 : 7;
          ctx.beginPath();
          ctx.arc(tx, ty, reticleR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(tx - reticleR - 3, ty);
          ctx.lineTo(tx + reticleR + 3, ty);
          ctx.moveTo(tx, ty - reticleR - 3);
          ctx.lineTo(tx, ty + reticleR + 3);
          ctx.stroke();
        }
        ctx.restore();
      }
      return;
    }

    // 6. ATTACK Mode Tile / Invasion Target Reticle + Active Frontline Border Glow
    if (
      hover &&
      interaction.commandMode === 'ATTACK' &&
      engine.selectedRegimentIds.length === 0 &&
      !interaction.hoveredEntity &&
      !interaction.selectionBox
    ) {
      const target = engine.resolveAttackTarget(1, hover.x, hover.y);
      if (!target) return;

      const idx = target.y * engine.gridW + target.x;
      const targetOwnerId = engine.owner[idx];
      const spatial = engine.getCachedSpatialData();
      let frontier: number[];
      if (targetOwnerId === 0) {
        frontier = spatial.neutralBordersByRealm.get(1) ?? [];
      } else {
        const pairList = spatial.rivalBordersByPair.get(`1:${targetOwnerId}`);
        frontier = !pairList
          ? []
          : pairList.length < 480
            ? pairList
            : engine.findBorderCells(1, targetOwnerId);
      }

      const tx = toScreenX(target.x + 0.5);
      const ty = toScreenY(target.y + 0.5);

      ctx.save();
      if (frontier.length > 0) {
        // Highlight nearby shared border cells so the player sees the exact invasion front!
        const pulse = 0.55 + 0.35 * Math.sin(this.time * 7);
        ctx.fillStyle =
          targetOwnerId === 0
            ? `rgba(56, 189, 248, ${(0.45 * pulse).toFixed(2)})`
            : `rgba(229, 169, 60, ${(0.55 * pulse).toFixed(2)})`;
        const maxDraw = 80;
        const step = Math.max(1, Math.floor(frontier.length / maxDraw));
        const r = Math.max(2.1, scale * 0.42);
        ctx.beginPath();
        for (let i = 0; i < frontier.length; i += step) {
          const fIdx = frontier[i];
          const fx = fIdx % engine.gridW;
          const fy = (fIdx / engine.gridW) | 0;
          // Prioritize highlighting border cells closer to the cursor
          if (frontier.length > 45 && Math.hypot(fx - target.x, fy - target.y) > 22) continue;
          const sx = toScreenX(fx + 0.5);
          const sy = toScreenY(fy + 0.5);
          ctx.moveTo(sx + r, sy);
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
        }
        ctx.fill();

        // Crisp tactical target reticle at resolved invasion focus point
        const color = targetOwnerId === 0 ? '#38BDF8' : '#E5A93C';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(tx, ty, 9, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(tx - 13, ty);
        ctx.lineTo(tx - 5, ty);
        ctx.moveTo(tx + 5, ty);
        ctx.lineTo(tx + 13, ty);
        ctx.moveTo(tx, ty - 13);
        ctx.lineTo(tx, ty - 5);
        ctx.moveTo(tx, ty + 5);
        ctx.lineTo(tx, ty + 13);
        ctx.stroke();
      } else if (targetOwnerId > 0) {
        // Non-bordering enemy realm across water or behind a buffer: muted cyan dashed ring
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(tx, ty, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderDebugOverlays(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    interaction: RenderInteractionState,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    const dbg = engine.godMode.debug;
    if (!dbg.showHitboxes && !dbg.showSupplyGraph && !dbg.showAiIntents && !dbg.showGridCoords) {
      return;
    }

    ctx.save();

    if (dbg.showHitboxes) {
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      const unit = Math.max(4.6, Math.min(10, scale * 0.82));
      const structR = Math.max(15, unit * 1.15 + 5);
      const townR = Math.max(14, unit * 1.15 + 4);
      const corridorHalfW = Math.max(12, CORRIDOR_WIDTH * 0.52 * scale + 3);

      for (const reg of engine.regiments) {
        if (reg.ownerId !== 1) continue;
        const sx = toScreenX(reg.x + 0.5);
        const sy = toScreenY(reg.y + 0.5);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.strokeRect(sx - 23, sy - 16, 46, 32);
      }

      for (const s of engine.structures) {
        if (s.ownerId !== 1) continue;
        const sx = toScreenX(s.x + 0.5);
        const sy = toScreenY(s.y + 0.5);
        if (s.type === 'GARRISON') {
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
          ctx.beginPath();
          ctx.arc(sx, sy + 2, structR, 0, Math.PI * 2);
          ctx.stroke();
        } else if (s.type === 'PORT') {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.beginPath();
          ctx.arc(sx, sy, structR, 0, Math.PI * 2);
          ctx.stroke();
        } else if (s.type === 'TOWN' || s.type === 'CAPITAL') {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
          ctx.beginPath();
          ctx.arc(sx, sy, townR, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (s.type === 'PORT' && s.rallyX !== null && s.rallyY !== null) {
          const rx = toScreenX(s.rallyX + 0.5);
          const ry = toScreenY(s.rallyY + 0.5);
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
          ctx.beginPath();
          ctx.arc(rx, ry, 18, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      for (const c of engine.corridors) {
        if (c.ownerId !== 1) continue;
        const sx = toScreenX(c.startX + 0.5);
        const sy = toScreenY(c.startY + 0.5);
        const ex = toScreenX(c.endX + 0.5);
        const ey = toScreenY(c.endY + 0.5);
        const len = Math.hypot(ex - sx, ey - sy);
        if (len < 6) continue;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.atan2(ey - sy, ex - sx));
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.strokeRect(0, -corridorHalfW, len, corridorHalfW * 2);
        ctx.restore();
      }
      ctx.setLineDash([]);
    }

    if (dbg.showSupplyGraph) {
      ctx.font = '600 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const reg of engine.regiments) {
        if (reg.supplySourceX === null || reg.supplySourceY === null) continue;
        const sx = toScreenX(reg.x + 0.5);
        const sy = toScreenY(reg.y + 0.5);
        const hx = toScreenX(reg.supplySourceX + 0.5);
        const hy = toScreenY(reg.supplySourceY + 0.5);
        const dist = Math.hypot(reg.x - reg.supplySourceX, reg.y - reg.supplySourceY);

        ctx.strokeStyle =
          reg.supply === 'CUT_OFF'
            ? 'rgba(239, 68, 68, 0.9)'
            : reg.supply === 'STRETCHED'
              ? 'rgba(245, 158, 11, 0.85)'
              : 'rgba(52, 211, 153, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.setLineDash([]);

        const mx = (sx + hx) * 0.5;
        const my = (sy + hy) * 0.5;
        ctx.fillStyle = '#09111E';
        ctx.fillRect(mx - 16, my - 7, 32, 13);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(`${dist.toFixed(0)}t`, mx, my + 2.5);
      }
    }

    if (dbg.showAiIntents) {
      ctx.font = '600 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const r of engine.realms) {
        if (!r.alive || r.isPlayer) continue;
        const cx = toScreenX(r.centroidX + 0.5);
        const cy = toScreenY(r.centroidY + 0.5);
        const mem = engine.aiMemory.get(r.id);
        const postureColor =
          mem?.posture === 'ATTACK' || mem?.posture === 'RAID'
            ? '#F87171'
            : mem?.posture === 'PREPARE_WAR'
              ? '#FBBF24'
              : mem?.posture === 'DEFEND'
                ? '#38BDF8'
                : '#34D399';

        if (mem && mem.intentFocusX !== null && mem.intentFocusY !== null) {
          const fx = toScreenX(mem.intentFocusX + 0.5);
          const fy = toScreenY(mem.intentFocusY + 0.5);
          ctx.strokeStyle = postureColor;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;
          ctx.fillStyle = postureColor;
          ctx.beginPath();
          ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = postureColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.stroke();

        const summary = mem ? `[${mem.posture}] ${mem.intentSummary}` : r.personality;
        const tag = `${r.personality} · ${summary}`;
        const boxW = Math.max(96, tag.length * 5.2 + 12);
        ctx.fillStyle = 'rgba(9, 17, 30, 0.9)';
        ctx.fillRect(cx - boxW / 2, cy + 23, boxW, 13);
        ctx.fillStyle = postureColor;
        ctx.fillText(tag, cx, cy + 32);
      }

      for (const off of engine.offensives) {
        const atk = engine.getRealm(off.attackerId);
        if (!atk || !atk.alive) continue;
        const sx = toScreenX(atk.centroidX + 0.5);
        const sy = toScreenY(atk.centroidY + 0.5);
        const tx = toScreenX(off.focusX + 0.5);
        const ty = toScreenY(off.focusY + 0.5);
        ctx.strokeStyle = atk.isPlayer ? 'rgba(229, 169, 60, 0.78)' : 'rgba(248, 113, 113, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    }

    if (dbg.showGridCoords && interaction.hoverCell) {
      const { x, y } = interaction.hoverCell;
      if (x >= 0 && x < engine.gridW && y >= 0 && y < engine.gridH) {
        const idx = y * engine.gridW + x;
        const terr = engine.map.terrain[idx] as TerrainType;
        const ownerId = engine.owner[idx];
        const ownerName = ownerId === 0 ? 'Neutral' : (engine.getRealm(ownerId)?.name ?? `#${ownerId}`);
        const def = engine.getCellDefenseMultiplier(idx, ownerId);
        const sx = toScreenX(x + 0.5);
        const sy = toScreenY(y + 0.5);

        // Highlight exact hovered grid cell
        ctx.strokeStyle = 'rgba(252, 211, 77, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(toScreenX(x), toScreenY(y), scale, scale);

        const line = `(${x},${y}) · ${TERRAIN_INFO[terr].label} · ${ownerName} · ${def.total.toFixed(2)}x DEF`;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const w = ctx.measureText(line).width + 14;
        const bx = sx + 14;
        const by = sy - 24;
        ctx.fillStyle = 'rgba(9, 17, 30, 0.92)';
        ctx.strokeStyle = 'rgba(229, 169, 60, 0.55)';
        ctx.lineWidth = 1;
        ctx.fillRect(bx, by, w, 19);
        ctx.strokeRect(bx, by, w, 19);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(line, bx + 7, by + 13);
      }
    }

    ctx.restore();
  }

  private renderVaultPulse(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    if (engine.vaultPulseTimer <= 0) return;
    const progress = 1 - engine.vaultPulseTimer / 1.65;
    const player = engine.getPlayer();
    const cx = toScreenX((player ? player.centroidX : engine.gridW * 0.5) + 0.5);
    const cy = toScreenY((player ? player.centroidY : engine.gridH * 0.5) + 0.5);
    const maxR = Math.hypot(engine.gridW * scale, engine.gridH * scale) * 0.72;

    ctx.save();
    for (let ring = 0; ring < 2; ring++) {
      const p = Math.max(0, Math.min(1, progress - ring * 0.14));
      if (p <= 0) continue;
      const alpha = (1 - p) * (ring === 0 ? 0.72 : 0.42);
      ctx.strokeStyle = ring === 0 ? `rgba(229, 169, 60, ${alpha.toFixed(3)})` : `rgba(253, 230, 138, ${alpha.toFixed(3)})`;
      ctx.lineWidth = ring === 0 ? 3.5 * (1 - p * 0.5) : 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, p * maxR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderEffects(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    scale: number
  ): void {
    for (const p of engine.particles) {
      const alpha = Math.max(0, 1 - p.age / p.maxAge);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(toScreenX(p.x + 0.5), toScreenY(p.y + 0.5), p.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    for (const c of engine.callouts) {
      const alpha = Math.max(0, 1 - Math.pow(c.age / c.duration, 1.6));
      ctx.globalAlpha = alpha;
      const sx = toScreenX(c.x + 0.5);
      const sy = toScreenY(c.y + 0.5) - scale * 0.4;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(9, 17, 30, 0.92)';
      ctx.strokeText(c.text, sx, sy);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, sx, sy);
    }
    ctx.restore();
  }

  private renderSelectionBox(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    camera: CameraState,
    interaction: RenderInteractionState,
    canvasW: number,
    canvasH: number
  ): void {
    const box = interaction.selectionBox;
    if (!box) return;
    const minX = Math.min(box.x0, box.x1);
    const maxX = Math.max(box.x0, box.x1);
    const minY = Math.min(box.y0, box.y1);
    const maxY = Math.max(box.y0, box.y1);
    const w = maxX - minX;
    const h = maxY - minY;
    if (w < 4 && h < 4) return;

    // Count units currently enclosed inside the marquee box
    let regCount = 0;
    let garCount = 0;
    for (const reg of engine.regiments) {
      if (reg.ownerId !== 1) continue;
      const pt = this.gridCenterToScreen(reg.x, reg.y, canvasW, canvasH, camera);
      if (pt.sx >= minX && pt.sx <= maxX && pt.sy >= minY && pt.sy <= maxY) regCount++;
    }
    if (regCount === 0) {
      for (const s of engine.structures) {
        if (s.ownerId !== 1 || s.type !== 'GARRISON') continue;
        const pt = this.gridCenterToScreen(s.x, s.y, canvasW, canvasH, camera);
        if (pt.sx >= minX && pt.sx <= maxX && pt.sy >= minY && pt.sy <= maxY) garCount++;
      }
    }

    ctx.save();
    ctx.fillStyle = 'rgba(229, 169, 60, 0.11)';
    ctx.fillRect(minX, minY, w, h);

    ctx.strokeStyle = '#E5A93C';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(minX + 0.5, minY + 0.5, w, h);
    ctx.setLineDash([]);

    // Corner ticks
    const tick = Math.min(8, w * 0.25, h * 0.25);
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(minX, minY + tick);
    ctx.lineTo(minX, minY);
    ctx.lineTo(minX + tick, minY);
    ctx.moveTo(maxX - tick, minY);
    ctx.lineTo(maxX, minY);
    ctx.lineTo(maxX, minY + tick);
    ctx.moveTo(minX, maxY - tick);
    ctx.lineTo(minX, maxY);
    ctx.lineTo(minX + tick, maxY);
    ctx.moveTo(maxX - tick, maxY);
    ctx.lineTo(maxX, maxY);
    ctx.lineTo(maxX, maxY - tick);
    ctx.stroke();

    const label =
      regCount > 0
        ? `${regCount} REGIMENT${regCount > 1 ? 'S' : ''}`
        : garCount > 0
          ? `${garCount} GARRISON${garCount > 1 ? 'S' : ''}`
          : 'SHIFT+DRAG SELECT';
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    const textW = ctx.measureText(label).width + 12;
    const lx = minX;
    const ly = Math.max(8, minY - 21);
    ctx.fillStyle = 'rgba(9, 17, 30, 0.92)';
    ctx.strokeStyle = 'rgba(229, 169, 60, 0.65)';
    ctx.lineWidth = 1;
    ctx.fillRect(lx, ly, textW, 17);
    ctx.strokeRect(lx, ly, textW, 17);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = regCount > 0 || garCount > 0 ? '#FDE68A' : '#94A3B8';
    ctx.fillText(label, lx + 6, ly + 8.5);
    ctx.restore();
  }
}
