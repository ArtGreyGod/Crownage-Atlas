import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../game/audio';
import { GameEngine } from '../game/engine';
import { CameraState, HitEntity, TacticalAtlasRenderer } from '../game/renderer';
import {
  BattleOddsPreview,
  CommandMode,
  FoundingPreview,
  getGraphicsResolutionConfig,
  GraphicsResolutionId,
  GRID_H,
  GRID_W,
  HudSnapshot,
  PACT_BREAK_WARNING_SEC,
  PACT_END_GRACE_SEC,
  PendingWarConfirmation,
  RegimentClass,
  TERRAIN_INFO,
  TerrainType,
  TouchNavMode,
} from '../game/types';

export interface HoverInfo {
  odds: BattleOddsPreview | null;
  founding: FoundingPreview | null;
  buildStatus: {
    ok: boolean;
    reason?: string;
    mode: 'TOWN' | 'FORT' | 'PORT' | 'GARRISON' | 'OUTPOST';
  } | null;
  musterStatus: {
    ok: boolean;
    reason?: string;
    unitClass: RegimentClass;
  } | null;
  regimentMarch: {
    regimentName: string;
    terrainLabel: string;
    valid: boolean;
  } | null;
  entityTip: {
    title: string;
    subtitle: string;
    tone: 'gold' | 'sky' | 'emerald' | 'crimson';
  } | null;
  noBorderTarget: {
    name: string;
  } | null;
}

export interface CameraControlHandle {
  zoomBy: (factor: number) => void;
  resetView: () => void;
}

interface GameCanvasProps {
  engineRef: React.MutableRefObject<GameEngine>;
  commandMode: CommandMode;
  musterClass: RegimentClass;
  allocationPct: number;
  graphicsResolution: GraphicsResolutionId;
  touchNavMode: TouchNavMode;
  inputBlocked?: boolean;
  cameraControlRef?: React.MutableRefObject<CameraControlHandle | null>;
  onHudUpdate: (snap: HudSnapshot) => void;
  onHoverChange: (hover: HoverInfo | null) => void;
  onHoverPosUpdate?: (pos: { x: number; y: number } | null) => void;
  onModeAutoReset: (mode: CommandMode) => void;
  onRequestDeclareWar: (req: PendingWarConfirmation) => void;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  engineRef,
  commandMode,
  musterClass,
  allocationPct,
  graphicsResolution,
  touchNavMode,
  inputBlocked = false,
  cameraControlRef,
  onHudUpdate,
  onHoverChange,
  onHoverPosUpdate,
  onModeAutoReset,
  onRequestDeclareWar,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<TacticalAtlasRenderer | null>(null);
  const resizeFnRef = useRef<(() => void) | null>(null);

  const modeRef = useRef<CommandMode>(commandMode);
  const musterClassRef = useRef<RegimentClass>(musterClass);
  const allocRef = useRef<number>(allocationPct);
  const graphicsResRef = useRef<GraphicsResolutionId>(graphicsResolution);
  const touchNavModeRef = useRef<TouchNavMode>(touchNavMode);
  const inputBlockedRef = useRef<boolean>(inputBlocked);
  const onHudRef = useRef(onHudUpdate);
  const onHoverRef = useRef(onHoverChange);
  const onHoverPosRef = useRef(onHoverPosUpdate);
  const onModeResetRef = useRef(onModeAutoReset);
  const onRequestDeclareWarRef = useRef(onRequestDeclareWar);

  modeRef.current = commandMode;
  musterClassRef.current = musterClass;
  allocRef.current = allocationPct;
  graphicsResRef.current = graphicsResolution;
  touchNavModeRef.current = touchNavMode;
  inputBlockedRef.current = inputBlocked;
  onHudRef.current = onHudUpdate;
  onHoverRef.current = onHoverChange;
  onHoverPosRef.current = onHoverPosUpdate;
  onModeResetRef.current = onModeAutoReset;
  onRequestDeclareWarRef.current = onRequestDeclareWar;

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setGraphicsResolution(graphicsResolution);
    }
    if (resizeFnRef.current) {
      resizeFnRef.current();
    }
  }, [graphicsResolution]);

  const cameraRef = useRef<CameraState>({ cx: GRID_W * 0.5, cy: GRID_H * 0.5, zoom: 1.0 });
  const heldKeysRef = useRef<Set<string>>(new Set());
  const lastRegClickRef = useRef<{ id: number; time: number }>({ id: -1, time: 0 });

  const pointerRef = useRef<{
    hoverCell: { x: number; y: number } | null;
    hoveredEntity: HitEntity | null;
    screenX: number;
    screenY: number;
    pointerOverCanvas: boolean;
    isPanning: boolean;
    panMoved: boolean;
    panStartX: number;
    panStartY: number;
    camStartCx: number;
    camStartCy: number;
    isLeftDown: boolean;
    dragStartCell: { x: number; y: number } | null;
    dragStartScreenX: number;
    dragStartScreenY: number;
    isDraggingAttack: boolean;
    isDraggingCorridor: boolean;
    isPaintingGodBrush: boolean;
    isBoxSelecting: boolean;
    boxStartX: number;
    boxStartY: number;
    boxCurrentX: number;
    boxCurrentY: number;
  }>({
    hoverCell: null,
    hoveredEntity: null,
    screenX: 0,
    screenY: 0,
    pointerOverCanvas: false,
    isPanning: false,
    panMoved: false,
    panStartX: 0,
    panStartY: 0,
    camStartCx: GRID_W * 0.5,
    camStartCy: GRID_H * 0.5,
    isLeftDown: false,
    dragStartCell: null,
    dragStartScreenX: 0,
    dragStartScreenY: 0,
    isDraggingAttack: false,
    isDraggingCorridor: false,
    isPaintingGodBrush: false,
    isBoxSelecting: false,
    boxStartX: 0,
    boxStartY: 0,
    boxCurrentX: 0,
    boxCurrentY: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    if (!rendererRef.current) {
      rendererRef.current = new TacticalAtlasRenderer();
    }
    const renderer = rendererRef.current;
    renderer.setGraphicsResolution(graphicsResRef.current);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssW = container.clientWidth || window.innerWidth;
    let cssH = container.clientHeight || window.innerHeight;

    const resize = () => {
      const gfx = getGraphicsResolutionConfig(graphicsResRef.current);
      const effectiveDpr = Math.max(
        0.5,
        Math.min(window.devicePixelRatio || 1, gfx.dprCap) * gfx.renderScale
      );
      cssW = container.clientWidth || window.innerWidth;
      cssH = container.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(cssW * effectiveDpr));
      canvas.height = Math.max(1, Math.floor(cssH * effectiveDpr));
      ctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0);
    };
    resizeFnRef.current = resize;
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Multi-touch gesture tracking for phones & tablets (Pinch-to-Zoom + 2-Finger Pan)
    const activeTouches = new Map<number, { sx: number; sy: number }>();
    const pinchState = {
      active: false,
      prevDist: 0,
      prevMidX: 0,
      prevMidY: 0,
    };
    let activePanPointerId: number | null = null;
    let lastInputWasTouch = false;

    const clampCamera = () => {
      const cam = cameraRef.current;
      const gridW = engineRef.current.gridW;
      const gridH = engineRef.current.gridH;
      cam.zoom = Math.max(0.95, Math.min(6.5, cam.zoom));
      const padX = gridW * (0.45 / cam.zoom);
      const padY = gridH * (0.45 / cam.zoom);
      const marginX = gridW * 0.09;
      const marginY = gridH * 0.11;
      cam.cx = Math.max(
        gridW * 0.5 - (gridW * 0.5 - padX + marginX),
        Math.min(gridW * 0.5 + (gridW * 0.5 - padX + marginX), cam.cx)
      );
      cam.cy = Math.max(
        gridH * 0.5 - (gridH * 0.5 - padY + marginY),
        Math.min(gridH * 0.5 + (gridH * 0.5 - padY + marginY), cam.cy)
      );
    };

    if (cameraControlRef) {
      cameraControlRef.current = {
        zoomBy: (factor: number) => {
          if (engineRef.current.phase === 'TITLE_MENU') return;
          cameraRef.current.zoom = Math.max(0.95, Math.min(6.5, cameraRef.current.zoom * factor));
          clampCamera();
        },
        resetView: () => {
          cameraRef.current.cx = engineRef.current.gridW * 0.5;
          cameraRef.current.cy = engineRef.current.gridH * 0.5;
          cameraRef.current.zoom = 1.0;
          clampCamera();
        },
      };
    }

    const updateCursor = () => {
      const ptr = pointerRef.current;
      const mode = modeRef.current;
      if (ptr.isPanning) {
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (engineRef.current.phase === 'PLAYING' && engineRef.current.godMode.brush !== 'NONE') {
        canvas.style.cursor = 'crosshair';
        return;
      }
      if (ptr.hoveredEntity) {
        canvas.style.cursor = 'pointer';
        return;
      }
      if (mode === 'ATTACK' || mode === 'CORRIDOR') {
        canvas.style.cursor = 'crosshair';
      } else if (mode === 'PACT') {
        canvas.style.cursor = 'pointer';
      } else {
        canvas.style.cursor = 'cell';
      }
    };

    const makeEmptyHover = (): HoverInfo => ({
      odds: null,
      founding: null,
      buildStatus: null,
      musterStatus: null,
      regimentMarch: null,
      entityTip: null,
      noBorderTarget: null,
    });

    let lastHoverSig: string | null = null;
    const clearHover = () => {
      ptrHoveredClear();
      if (lastHoverSig !== null) {
        lastHoverSig = null;
        onHoverRef.current(null);
      }
      onHoverPosRef.current?.(null);
    };
    function ptrHoveredClear() {
      pointerRef.current.hoveredEntity = null;
    }
    const publishHover = (info: HoverInfo) => {
      const sig = JSON.stringify(info);
      if (sig !== lastHoverSig) {
        lastHoverSig = sig;
        onHoverRef.current(info);
      }
      onHoverPosRef.current?.({ x: pointerRef.current.screenX, y: pointerRef.current.screenY });
    };

    const emitHover = () => {
      const engine = engineRef.current;
      const ptr = pointerRef.current;

      if (
        inputBlockedRef.current ||
        lastInputWasTouch ||
        !ptr.pointerOverCanvas ||
        !ptr.hoverCell ||
        engine.phase === 'TITLE_MENU' ||
        engine.phase === 'PAUSED' ||
        engine.phase === 'VICTORY' ||
        engine.phase === 'GAME_OVER'
      ) {
        clearHover();
        updateCursor();
        return;
      }

      if (engine.phase === 'PLAYING' && engine.godMode.brush !== 'NONE') {
        clearHover();
        updateCursor();
        return;
      }

      const mode = modeRef.current;
      ptr.hoveredEntity = renderer.hitTestEntity(
        ptr.screenX,
        ptr.screenY,
        cssW,
        cssH,
        engine,
        cameraRef.current,
        mode
      );
      updateCursor();

      const { x, y } = ptr.hoverCell;
      if (x < 0 || x >= engine.gridW || y < 0 || y >= engine.gridH) {
        clearHover();
        return;
      }

      // 1. Founding Phase (with smart coastal snap)
      if (engine.phase === 'FOUNDING') {
        const resolved = engine.resolveFoundingCell(x, y);
        publishHover({
          ...makeEmptyHover(),
          founding: resolved.preview,
        });
        return;
      }

      // 2. Direct entity hover feedback (Regiment / Garrison / Port / Naval Rally / Town / Corridor)
      if (ptr.hoveredEntity && !ptr.isDraggingAttack && !ptr.isDraggingCorridor && !ptr.isBoxSelecting) {
        const ent = ptr.hoveredEntity;
        if (ent.kind === 'REGIMENT') {
          const reg = engine.regiments.find((r) => r.id === ent.id);
          if (reg) {
            const isSel = engine.selectedRegimentIds.includes(reg.id);
            publishHover({
              ...makeEmptyHover(),
              entityTip: {
                title: `${reg.name} · ${Math.floor(reg.troops)} troops`,
                subtitle: isSel
                  ? `Selected (${reg.stance}) · Shift+Click toggle · Double-click all ${reg.unitClass.toLowerCase()}`
                  : `Morale ${Math.round(reg.morale)}% · Click select · Shift+Click/Drag multi-select`,
                tone: isSel ? 'gold' : 'sky',
              },
            });
            return;
          }
        } else if (ent.kind === 'GARRISON') {
          const g = engine.structures.find((s) => s.id === ent.id);
          if (g) {
            const isSel = engine.selectedGarrisonIds.includes(g.id);
            publishHover({
              ...makeEmptyHover(),
              entityTip: {
                title: `Forward Garrison · ${Math.floor(g.stationedTroops)} stationed`,
                subtitle: isSel
                  ? 'Selected · Reinforce, Sortie [E], or Shift+Click to group'
                  : '+35% entrenched front · Click select · Shift+Click multi-select',
                tone: 'emerald',
              },
            });
            return;
          }
        } else if (ent.kind === 'PORT') {
          const p = engine.structures.find((s) => s.id === ent.id);
          if (p) {
            const isSel = engine.selectedPortId === p.id;
            publishHover({
              ...makeEmptyHover(),
              entityTip: {
                title: 'Coastal Port',
                subtitle: isSel
                  ? 'Selected · Click distant shore to pin Naval Rally · Sends Sea Convoys'
                  : 'Click to select & launch fleets · Auto-sends Maritime Trade Convoys',
                tone: 'sky',
              },
            });
            return;
          }
        } else if (ent.kind === 'PORT_RALLY') {
          publishHover({
            ...makeEmptyHover(),
            entityTip: {
              title: 'Naval Rally Waypoint',
              subtitle: 'Click to launch invasion fleet now (or press F)',
              tone: 'sky',
            },
          });
          return;
        } else if (ent.kind === 'TOWN') {
          const t = engine.structures.find((s) => s.id === ent.id);
          if (t) {
            const kindLabel = t.type === 'CAPITAL' ? 'Royal Capital' : 'Town';
            const upg =
              t.townUpgrade === 'MARKET'
                ? 'Market Hub (+45% caravans & +2.5g/s)'
                : t.townUpgrade === 'GRANARY'
                  ? 'Royal Granary (+15% growth, +350 cap, +8 supply)'
                  : t.townUpgrade === 'MINT'
                    ? 'Guild Mint (+5.5g/s & +20% local def)'
                    : 'Click to commission Market, Granary, or Mint';
            publishHover({
              ...makeEmptyHover(),
              entityTip: {
                title: kindLabel,
                subtitle: upg,
                tone: 'gold',
              },
            });
            return;
          }
        } else if (ent.kind === 'CORRIDOR') {
          publishHover({
            ...makeEmptyHover(),
            entityTip: {
              title: 'Assault Corridor (+18% Attack)',
              subtitle: 'Click to clear this corridor · Drag from your land to plot a new one',
              tone: 'crimson',
            },
          });
          return;
        }
      }

      // 3. Muster Mode (with smart snap)
      if (mode === 'MUSTER') {
        const resolved = engine.resolveMusterCell(1, musterClassRef.current, x, y);
        publishHover({
          ...makeEmptyHover(),
          musterStatus: {
            ok: resolved.ok,
            reason: resolved.reason,
            unitClass: musterClassRef.current,
          },
        });
        return;
      }

      // 4. Structure Placement Modes (with smart snap)
      if (
        mode === 'TOWN' ||
        mode === 'FORT' ||
        mode === 'PORT' ||
        mode === 'GARRISON' ||
        mode === 'OUTPOST'
      ) {
        const resolved = engine.resolveStructureCell(1, mode, x, y);
        publishHover({
          ...makeEmptyHover(),
          buildStatus: { ok: resolved.ok, reason: resolved.reason, mode },
        });
        return;
      }

      if (mode === 'CORRIDOR') {
        clearHover();
        return;
      }

      // 5. Pact Mode hover feedback
      if (mode === 'PACT') {
        const target = engine.resolveDiplomacyTarget(1, x, y);
        if (target) {
          const realm = engine.getRealm(target.ownerId);
          const pact = engine.getPactBetween(1, target.ownerId);
          if (realm) {
            publishHover({
              ...makeEmptyHover(),
              entityTip: {
                title: realm.name,
                subtitle: pact
                  ? pact.status === 'ACTIVE'
                    ? `Active Pact (${Math.ceil(pact.remainingSec)}s) · Click for ${PACT_BREAK_WARNING_SEC}s break warning + ${PACT_END_GRACE_SEC}s grace`
                    : `Pact breaking (${Math.ceil(pact.breakCountdown)}s left)`
                  : 'Click to propose a 3-minute Diplomatic Pact (+40% allied trade)',
                tone: pact ? 'crimson' : 'emerald',
              },
            });
            return;
          }
        }
        clearHover();
        return;
      }

      // 6. Selected Field Regiment(s) in ATTACK mode (unless actively dragging a border spearhead)
      if (engine.selectedRegimentIds.length > 0 && !ptr.isDraggingAttack) {
        const count = engine.selectedRegimentIds.length;
        const singleReg =
          count === 1
            ? engine.regiments.find((r) => r.id === engine.selectedRegimentIds[0])
            : null;
        const unitLabel = singleReg ? singleReg.name : `${count} Regiments`;
        const dest = engine.resolveRegimentMoveTarget(x, y);
        if (dest) {
          const terr = engine.map.terrain[dest.y * engine.gridW + dest.x] as TerrainType;
          publishHover({
            ...makeEmptyHover(),
            regimentMarch: {
              regimentName: unitLabel,
              terrainLabel: TERRAIN_INFO[terr].label,
              valid: true,
            },
          });
        } else {
          publishHover({
            ...makeEmptyHover(),
            regimentMarch: {
              regimentName: unitLabel,
              terrainLabel: 'Open Sea',
              valid: false,
            },
          });
        }
        return;
      }

      // 7. ATTACK Mode Live Battle Odds (using exact same smart target resolver as launchAttack!)
      const resolvedTarget = engine.resolveAttackTarget(
        1,
        x,
        y,
        ptr.isDraggingAttack ? ptr.dragStartCell : null
      );
      if (resolvedTarget) {
        const odds = engine.evaluateBattleOdds(resolvedTarget.x, resolvedTarget.y, allocRef.current);
        if (odds) {
          publishHover({
            ...makeEmptyHover(),
            odds,
          });
          return;
        }
        const ownerId = engine.owner[resolvedTarget.y * engine.gridW + resolvedTarget.x];
        if (ownerId > 0 && ownerId !== 1) {
          const realm = engine.getRealm(ownerId);
          if (realm) {
            publishHover({
              ...makeEmptyHover(),
              noBorderTarget: { name: realm.name },
            });
            return;
          }
        }
      }

      // 8. Economic Resource Landmark hover tooltip (on owned or neutral landmarks)
      for (const node of engine.map.resourceNodes) {
        if (Math.hypot(x - node.x, y - node.y) <= 2.4 * (engine.gridW / 200)) {
          const ownerId = engine.owner[node.y * engine.gridW + node.x];
          const ownerName =
            ownerId === 1
              ? 'Controlled by You'
              : ownerId > 0
                ? `Held by ${engine.getRealm(ownerId)?.name ?? 'Rival'}`
                : 'Unclaimed Landmark';
          const kindName =
            node.type === 'TRADE_PORT'
              ? 'Trade Entrepôt'
              : node.type === 'SILVER_MINE'
                ? 'Silver Mine'
                : 'Fertile Valley';
          publishHover({
            ...makeEmptyHover(),
            entityTip: {
              title: `${node.name} · ${kindName}`,
              subtitle: `${ownerName} · +${node.goldPerSec}g/s treasury & +${node.troopCapBonus} troop cap`,
              tone: ownerId === 1 ? 'emerald' : 'gold',
            },
          });
          return;
        }
      }

      clearHover();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (inputBlockedRef.current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.shiftKey && key === 'a') return;
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        heldKeysRef.current.add(key);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      heldKeysRef.current.clear();
      activeTouches.clear();
      pinchState.active = false;
      activePanPointerId = null;
      pointerRef.current.isPanning = false;
      pointerRef.current.panMoved = false;
      pointerRef.current.isLeftDown = false;
      pointerRef.current.isDraggingAttack = false;
      pointerRef.current.isDraggingCorridor = false;
      pointerRef.current.isPaintingGodBrush = false;
      pointerRef.current.isBoxSelecting = false;
      pointerRef.current.dragStartCell = null;
      pointerRef.current.pointerOverCanvas = false;
      clearHover();
      updateCursor();
    };

    const onPointerLeave = () => {
      const ptr = pointerRef.current;
      ptr.pointerOverCanvas = false;
      if (!ptr.isLeftDown && !ptr.isPanning) {
        ptr.hoverCell = null;
      }
      clearHover();
      updateCursor();
    };

    const cancelActiveSinglePointerOps = () => {
      const ptr = pointerRef.current;
      ptr.isPanning = false;
      ptr.panMoved = false;
      ptr.isLeftDown = false;
      ptr.isDraggingAttack = false;
      ptr.isDraggingCorridor = false;
      ptr.isPaintingGodBrush = false;
      ptr.isBoxSelecting = false;
      ptr.dragStartCell = null;
      activePanPointerId = null;
    };

    const capturePointer = (pointerId: number) => {
      try {
        canvas.setPointerCapture?.(pointerId);
      } catch {
        // ignore synthetic events
      }
    };

    const releaseCapture = (pointerId: number) => {
      try {
        if (canvas.hasPointerCapture?.(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore synthetic events
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch';
      const ptr = pointerRef.current;
      releaseCapture(e.pointerId);
      if (isTouch) {
        activeTouches.delete(e.pointerId);
        if (pinchState.active) {
          if (activeTouches.size >= 2) {
            const pts = Array.from(activeTouches.values());
            pinchState.prevDist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy);
            pinchState.prevMidX = (pts[0].sx + pts[1].sx) * 0.5;
            pinchState.prevMidY = (pts[0].sy + pts[1].sy) * 0.5;
          } else {
            pinchState.active = false;
          }
        }
      }
      const wasPainting = ptr.isPaintingGodBrush;
      cancelActiveSinglePointerOps();
      if (wasPainting) {
        onHudRef.current(engineRef.current.getHudSnapshot());
      }
      clearHover();
      updateCursor();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (inputBlockedRef.current) return;
      audioEngine.unlock();
      const isTouch = e.pointerType === 'touch';
      lastInputWasTouch = isTouch;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cell = renderer.screenToGrid(sx, sy, cssW, cssH, cameraRef.current);
      const ptr = pointerRef.current;
      ptr.screenX = sx;
      ptr.screenY = sy;
      ptr.hoverCell = cell;
      ptr.pointerOverCanvas = true;

      if (isTouch) {
        activeTouches.set(e.pointerId, { sx, sy });
        if (activeTouches.size >= 2) {
          // Seamless 2-finger pinch-to-zoom & 2-finger pan
          cancelActiveSinglePointerOps();
          const pts = Array.from(activeTouches.values());
          pinchState.active = true;
          pinchState.prevDist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy);
          pinchState.prevMidX = (pts[0].sx + pts[1].sx) * 0.5;
          pinchState.prevMidY = (pts[0].sy + pts[1].sy) * 0.5;
          clearHover();
          return;
        }
      }

      if (!isTouch && (e.button === 1 || e.button === 2)) {
        if (ptr.isLeftDown) return;
        ptr.isPanning = true;
        activePanPointerId = e.pointerId;
        ptr.panMoved = false;
        ptr.panStartX = sx;
        ptr.panStartY = sy;
        ptr.camStartCx = cameraRef.current.cx;
        ptr.camStartCy = cameraRef.current.cy;
        capturePointer(e.pointerId);
        updateCursor();
        return;
      }

      if (!isTouch && e.button !== 0) return;
      if (!isTouch && ptr.isPanning) return;
      const engine = engineRef.current;

      if (engine.phase === 'FOUNDING') {
        if (engine.foundPlayerRealm(cell.x, cell.y)) {
          onHudRef.current(engine.getHudSnapshot());
          clearHover();
        }
        return;
      }

      if (engine.phase !== 'PLAYING') return;

      // Mobile 1-finger Pan mode (never wastes troops while exploring the map!)
      if (isTouch && touchNavModeRef.current === 'PAN' && engine.godMode.brush === 'NONE') {
        ptr.isPanning = true;
        activePanPointerId = e.pointerId;
        ptr.panMoved = false;
        ptr.panStartX = sx;
        ptr.panStartY = sy;
        ptr.camStartCx = cameraRef.current.cx;
        ptr.camStartCy = cameraRef.current.cy;
        return;
      }

      // Sovereign Vault active God Brush takes immediate priority
      if (engine.godMode.brush !== 'NONE') {
        engine.godApplyBrush(cell.x, cell.y, false);
        if (engine.godMode.brush === 'ANNEX' || engine.godMode.brush === 'NEUTRALIZE') {
          ptr.isPaintingGodBrush = true;
          capturePointer(e.pointerId);
        }
        onHudRef.current(engine.getHudSnapshot());
        return;
      }

      const mode = modeRef.current;
      const hit = renderer.hitTestEntity(
        sx,
        sy,
        cssW,
        cssH,
        engine,
        cameraRef.current,
        mode,
        isTouch
      );
      ptr.hoveredEntity = hit;

      // CORRIDOR mode: start potential drag (or click hovered corridor to clear on pointerup)
      if (mode === 'CORRIDOR') {
        ptr.isLeftDown = true;
        ptr.dragStartCell = cell;
        ptr.dragStartScreenX = sx;
        ptr.dragStartScreenY = sy;
        ptr.isDraggingCorridor = false;
        capturePointer(e.pointerId);
        return;
      }

      // MUSTER mode: deploy physical Field Regiment (uses smart snap, never stolen by nearby units)
      if (mode === 'MUSTER') {
        const reg = engine.musterRegiment(1, musterClassRef.current, cell.x, cell.y, allocRef.current);
        if (reg) {
          modeRef.current = 'ATTACK';
          onModeResetRef.current('ATTACK');
        }
        onHudRef.current(engine.getHudSnapshot());
        emitHover();
        return;
      }

      // Shift+Drag OR Mobile Box-Select Mode: Marquee Selection without needing a keyboard!
      const isBoxMode = e.shiftKey || (isTouch && touchNavModeRef.current === 'SELECT');
      if (
        isBoxMode &&
        mode === 'ATTACK' &&
        (!hit || (hit.kind !== 'REGIMENT' && hit.kind !== 'GARRISON'))
      ) {
        ptr.isLeftDown = true;
        ptr.isBoxSelecting = true;
        ptr.boxStartX = sx;
        ptr.boxStartY = sy;
        ptr.boxCurrentX = sx;
        ptr.boxCurrentY = sy;
        capturePointer(e.pointerId);
        clearHover();
        return;
      }

      // Exact screen-space entity hit handling (matches rendered badge/icon bounds!)
      if (hit) {
        if (hit.kind === 'PORT_RALLY') {
          engine.launchFleetFromPort(hit.portId, allocRef.current);
          onHudRef.current(engine.getHudSnapshot());
          return;
        }
        if (hit.kind === 'REGIMENT') {
          if (e.shiftKey || (isTouch && touchNavModeRef.current === 'SELECT')) {
            engine.toggleRegimentSelection(hit.id);
          } else {
            const now = performance.now();
            const isDouble =
              lastRegClickRef.current.id === hit.id && now - lastRegClickRef.current.time < 360;
            lastRegClickRef.current = { id: hit.id, time: now };

            if (isDouble) {
              const reg = engine.regiments.find((r) => r.id === hit.id);
              if (reg) engine.selectAllPlayerRegiments(reg.unitClass);
            } else if (
              engine.selectedRegimentIds.length === 1 &&
              engine.selectedRegimentIds[0] === hit.id
            ) {
              engine.clearAllSelections();
            } else {
              engine.setSelectedRegiments([hit.id]);
            }
          }
          audioEngine.playUiClick();
          onHudRef.current(engine.getHudSnapshot());
          emitHover();
          return;
        }
        if (hit.kind === 'GARRISON') {
          if (e.shiftKey || (isTouch && touchNavModeRef.current === 'SELECT')) {
            engine.toggleGarrisonSelection(hit.id);
          } else if (
            engine.selectedGarrisonIds.length === 1 &&
            engine.selectedGarrisonIds[0] === hit.id
          ) {
            engine.clearAllSelections();
          } else {
            engine.setSelectedGarrisons([hit.id]);
          }
          audioEngine.playUiClick();
          onHudRef.current(engine.getHudSnapshot());
          emitHover();
          return;
        }
        if (hit.kind === 'PORT') {
          const already = engine.selectedPortId === hit.id;
          engine.clearAllSelections();
          if (!already) engine.selectedPortId = hit.id;
          audioEngine.playUiClick();
          onHudRef.current(engine.getHudSnapshot());
          emitHover();
          return;
        }
        if (hit.kind === 'TOWN') {
          engine.selectTown(engine.selectedTownId === hit.id ? null : hit.id);
          audioEngine.playUiClick();
          onHudRef.current(engine.getHudSnapshot());
          emitHover();
          return;
        }
      }

      // If a Port is selected and player clicks a distant non-owned shoreline -> pin Naval Rally
      if (engine.selectedPortId !== null && (mode === 'ATTACK' || mode === 'PORT')) {
        const selPort = engine.structures.find((s) => s.id === engine.selectedPortId);
        if (selPort) {
          const inBounds = cell.x >= 0 && cell.x < engine.gridW && cell.y >= 0 && cell.y < engine.gridH;
          if (inBounds && engine.owner[cell.y * engine.gridW + cell.x] !== 1) {
            if (engine.setPortRallyWaypoint(selPort.id, cell.x, cell.y)) {
              onHudRef.current(engine.getHudSnapshot());
              emitHover();
              return;
            }
          }
        }
      }

      // Structure building (TOWN, FORT, PORT, GARRISON, OUTPOST) with smart snap
      if (
        mode === 'TOWN' ||
        mode === 'FORT' ||
        mode === 'PORT' ||
        mode === 'GARRISON' ||
        mode === 'OUTPOST'
      ) {
        const built = engine.buildStructure(1, mode, cell.x, cell.y, allocRef.current);
        if (built) {
          modeRef.current = 'ATTACK';
          onModeResetRef.current('ATTACK');
        }
        onHudRef.current(engine.getHudSnapshot());
        emitHover();
        return;
      }

      if (mode === 'PACT') {
        engine.interactDiplomacy(1, cell.x, cell.y);
        onHudRef.current(engine.getHudSnapshot());
        emitHover();
        return;
      }

      // On mobile in Command mode, starting a drag on empty Open Sea smoothly pans the map!
      if (
        isTouch &&
        mode === 'ATTACK' &&
        engine.selectedRegimentIds.length === 0 &&
        engine.selectedPortId === null
      ) {
        const inBounds = cell.x >= 0 && cell.x < engine.gridW && cell.y >= 0 && cell.y < engine.gridH;
        const isSea = !inBounds || engine.map.terrain[cell.y * engine.gridW + cell.x] === TerrainType.Ocean;
        if (isSea && !engine.resolveAttackTarget(1, cell.x, cell.y, null)) {
          ptr.isPanning = true;
          activePanPointerId = e.pointerId;
          ptr.panMoved = false;
          ptr.panStartX = sx;
          ptr.panStartY = sy;
          ptr.camStartCx = cameraRef.current.cx;
          ptr.camStartCy = cameraRef.current.cy;
          return;
        }
      }

      // ATTACK mode (with or without selected Regiment): start potential click or drag spearhead
      ptr.isLeftDown = true;
      ptr.dragStartCell = cell;
      ptr.dragStartScreenX = sx;
      ptr.dragStartScreenY = sy;
      ptr.isDraggingAttack = false;
      capturePointer(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (inputBlockedRef.current) return;
      const isTouch = e.pointerType === 'touch';
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const ptr = pointerRef.current;
      ptr.screenX = sx;
      ptr.screenY = sy;
      ptr.pointerOverCanvas = e.target === canvas || ptr.isLeftDown || ptr.isPanning;

      if (isTouch && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { sx, sy });
        if (pinchState.active && activeTouches.size >= 2) {
          if (engineRef.current.phase !== 'TITLE_MENU') {
            const pts = Array.from(activeTouches.values());
            const dist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy);
            const midX = (pts[0].sx + pts[1].sx) * 0.5;
            const midY = (pts[0].sy + pts[1].sy) * 0.5;
            const cam = cameraRef.current;

            const { scale: prevScale } = renderer.getMapTransform(cssW, cssH, cam);
            cam.cx -= (midX - pinchState.prevMidX) / prevScale;
            cam.cy -= (midY - pinchState.prevMidY) / prevScale;

            if (pinchState.prevDist > 12 && dist > 12) {
              const before = renderer.screenToGridFloat(midX, midY, cssW, cssH, cam);
              const zoomFactor = Math.max(0.85, Math.min(1.18, dist / pinchState.prevDist));
              cam.zoom = Math.max(0.95, Math.min(6.5, cam.zoom * zoomFactor));
              const after = renderer.screenToGridFloat(midX, midY, cssW, cssH, cam);
              cam.cx += before.x - after.x;
              cam.cy += before.y - after.y;
            }
            clampCamera();
            pinchState.prevDist = dist;
            pinchState.prevMidX = midX;
            pinchState.prevMidY = midY;
          }
          return;
        }
      }

      if (ptr.isPanning && (activePanPointerId === null || activePanPointerId === e.pointerId)) {
        const moved = Math.hypot(sx - ptr.panStartX, sy - ptr.panStartY);
        if (moved > 5) ptr.panMoved = true;
        const { scale } = renderer.getMapTransform(cssW, cssH, cameraRef.current);
        cameraRef.current.cx = ptr.camStartCx - (sx - ptr.panStartX) / scale;
        cameraRef.current.cy = ptr.camStartCy - (sy - ptr.panStartY) / scale;
        clampCamera();
        return;
      }

      const cell = renderer.screenToGrid(sx, sy, cssW, cssH, cameraRef.current);
      ptr.hoverCell = cell;

      if (ptr.isPaintingGodBrush && engineRef.current.phase === 'PLAYING') {
        engineRef.current.godApplyBrush(cell.x, cell.y, true);
        return;
      }

      if (ptr.isBoxSelecting) {
        ptr.boxCurrentX = sx;
        ptr.boxCurrentY = sy;
        return;
      }

      if (ptr.isLeftDown) {
        const moved = Math.hypot(sx - ptr.dragStartScreenX, sy - ptr.dragStartScreenY);
        if (modeRef.current === 'ATTACK' && moved > 18) {
          ptr.isDraggingAttack = true;
        } else if (modeRef.current === 'CORRIDOR' && moved > 12) {
          ptr.isDraggingCorridor = true;
        }
      }

      if (!isTouch) {
        onHoverPosRef.current?.({ x: sx, y: sy });
        emitHover();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch';
      const ptr = pointerRef.current;
      const engine = engineRef.current;
      releaseCapture(e.pointerId);

      if (isTouch) {
        activeTouches.delete(e.pointerId);
        if (pinchState.active) {
          if (activeTouches.size >= 2) {
            const pts = Array.from(activeTouches.values());
            pinchState.prevDist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy);
            pinchState.prevMidX = (pts[0].sx + pts[1].sx) * 0.5;
            pinchState.prevMidY = (pts[0].sy + pts[1].sy) * 0.5;
          } else {
            pinchState.active = false;
          }
          return;
        }
        if (ptr.isPanning && activePanPointerId === e.pointerId) {
          ptr.isPanning = false;
          ptr.panMoved = false;
          activePanPointerId = null;
          return;
        }
      }

      if (!isTouch && (e.button === 1 || e.button === 2)) {
        const wasQuickRightClick = e.button === 2 && ptr.isPanning && !ptr.panMoved;
        ptr.isPanning = false;
        ptr.panMoved = false;
        activePanPointerId = null;
        if (wasQuickRightClick && engine.phase === 'PLAYING') {
          if (engine.godMode.brush !== 'NONE') {
            engine.godMode.brush = 'NONE';
            audioEngine.playUiClick();
            onHudRef.current(engine.getHudSnapshot());
          } else if (modeRef.current !== 'ATTACK') {
            modeRef.current = 'ATTACK';
            onModeResetRef.current('ATTACK');
            audioEngine.playUiClick();
          } else if (
            engine.selectedRegimentIds.length > 0 ||
            engine.selectedGarrisonIds.length > 0 ||
            engine.selectedPortId !== null ||
            engine.selectedTownId !== null
          ) {
            engine.clearAllSelections();
            audioEngine.playUiClick();
            onHudRef.current(engine.getHudSnapshot());
          }
          emitHover();
        }
        updateCursor();
        return;
      }

      if (ptr.isPaintingGodBrush) {
        ptr.isPaintingGodBrush = false;
        onHudRef.current(engine.getHudSnapshot());
        return;
      }

      if (ptr.isBoxSelecting) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const minX = Math.min(ptr.boxStartX, sx);
        const maxX = Math.max(ptr.boxStartX, sx);
        const minY = Math.min(ptr.boxStartY, sy);
        const maxY = Math.max(ptr.boxStartY, sy);

        ptr.isBoxSelecting = false;
        ptr.isLeftDown = false;

        if (Math.hypot(maxX - minX, maxY - minY) >= 8 && engine.phase === 'PLAYING') {
          const regIds: number[] = [];
          for (const reg of engine.regiments) {
            if (reg.ownerId !== 1) continue;
            const pt = renderer.gridCenterToScreen(reg.x, reg.y, cssW, cssH, cameraRef.current);
            if (pt.sx >= minX && pt.sx <= maxX && pt.sy >= minY && pt.sy <= maxY) {
              regIds.push(reg.id);
            }
          }
          if (regIds.length > 0) {
            engine.setSelectedRegiments(regIds);
            engine.setAlert(
              `${regIds.length} Field Regiment${regIds.length > 1 ? 's' : ''} selected — click map to march in formation.`,
              'gold'
            );
            audioEngine.playUiClick();
          } else {
            const garIds: number[] = [];
            for (const s of engine.structures) {
              if (s.ownerId !== 1 || s.type !== 'GARRISON') continue;
              const pt = renderer.gridCenterToScreen(s.x, s.y, cssW, cssH, cameraRef.current);
              if (pt.sx >= minX && pt.sx <= maxX && pt.sy >= minY && pt.sy <= maxY) {
                garIds.push(s.id);
              }
            }
            if (garIds.length > 0) {
              engine.setSelectedGarrisons(garIds);
              engine.setAlert(
                `${garIds.length} Forward Garrison${garIds.length > 1 ? 's' : ''} selected — Reinforce, Sortie [E], or Recall together.`,
                'emerald'
              );
              audioEngine.playUiClick();
            } else {
              engine.clearAllSelections();
            }
          }
          onHudRef.current(engine.getHudSnapshot());
        }
        emitHover();
        return;
      }

      if (!ptr.isLeftDown) return;

      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cell = renderer.screenToGrid(sx, sy, cssW, cssH, cameraRef.current);

      const releasedOverCanvas = e.target === canvas || canvas.hasPointerCapture?.(e.pointerId);

      if (engine.phase === 'PLAYING') {
        if (modeRef.current === 'CORRIDOR') {
          if (ptr.isDraggingCorridor && ptr.dragStartCell) {
            const created = engine.createCorridor(
              1,
              ptr.dragStartCell.x,
              ptr.dragStartCell.y,
              cell.x,
              cell.y
            );
            if (created) {
              modeRef.current = 'ATTACK';
              onModeResetRef.current('ATTACK');
            }
          } else if (releasedOverCanvas) {
            // Exact screen-space corridor hit test to remove clicked corridor
            const hit = renderer.hitTestEntity(
              sx,
              sy,
              cssW,
              cssH,
              engine,
              cameraRef.current,
              'CORRIDOR'
            );
            if (hit && hit.kind === 'CORRIDOR') {
              const idx = engine.corridors.findIndex((c) => c.id === hit.id);
              if (idx >= 0) {
                engine.corridors.splice(idx, 1);
                engine.setAlert('Assault Corridor cleared.', 'gold');
                audioEngine.playUiClick();
              }
            }
          }
          onHudRef.current(engine.getHudSnapshot());
        } else if (modeRef.current === 'ATTACK') {
          const focused = ptr.isDraggingAttack;
          if (!focused && !releasedOverCanvas) {
            // Ignore clicks that drifted off canvas onto a HUD control
          } else if (!focused && engine.selectedRegimentIds.length > 0) {
            const dest = engine.resolveRegimentMoveTarget(cell.x, cell.y);
            if (dest) {
              engine.orderSelectedRegimentsMove(dest.x, dest.y);
            } else {
              // Clicking deep Open Sea cleanly deselects the regiment(s)
              engine.clearAllSelections();
              audioEngine.playUiClick();
            }
          } else {
            engine.clearAllSelections();
            const dragStart = focused ? ptr.dragStartCell : null;
            const intent = engine.inspectPlayerAttackIntent(cell.x, cell.y, dragStart);
            if (intent.status === 'READY') {
              engine.launchAttack(
                1,
                intent.resolvedX ?? cell.x,
                intent.resolvedY ?? cell.y,
                allocRef.current,
                focused,
                dragStart
              );
            } else if (intent.status === 'NEEDS_WAR_DECLARATION' && intent.targetRealmId) {
              onRequestDeclareWarRef.current({
                targetRealmId: intent.targetRealmId,
                targetName: intent.targetName ?? 'Rival Realm',
                countdownSec: intent.countdownSec ?? 20,
                hasClaim: Boolean(intent.hasClaim),
                isTruceBreak: Boolean(intent.isTruceBreak),
                truceRemainingSec: intent.truceRemainingSec ?? 0,
                defendingAllyNames: intent.defendingAllyNames ?? [],
                queuedOrder:
                  intent.resolvedX !== undefined && intent.resolvedY !== undefined
                    ? {
                        targetX: intent.resolvedX,
                        targetY: intent.resolvedY,
                        allocationPct: allocRef.current,
                        isFocused: focused,
                      }
                    : null,
              });
            } else if (intent.status === 'BLOCKED' && intent.blockReason) {
              engine.setAlert(intent.blockReason, 'crimson');
              audioEngine.playUiClick();
            }
          }
          onHudRef.current(engine.getHudSnapshot());
        }
      }

      ptr.isLeftDown = false;
      ptr.isDraggingAttack = false;
      ptr.isDraggingCorridor = false;
      ptr.dragStartCell = null;
      emitHover();
    };

    const onWheel = (e: WheelEvent) => {
      if (inputBlockedRef.current || engineRef.current.phase === 'TITLE_MENU') return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < 0.01) return;

      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;

      // Zoom smoothly toward the pointer so units & borders stay pinned under cursor
      const before = renderer.screenToGridFloat(sx, sy, cssW, cssH, cam);
      const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
      const factor = Math.exp(-clampedDelta * 0.0014);
      cam.zoom = Math.max(0.95, Math.min(6.5, cam.zoom * factor));
      const after = renderer.screenToGridFloat(sx, sy, cssW, cssH, cam);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
      clampCamera();

      pointerRef.current.screenX = sx;
      pointerRef.current.screenY = sy;
      pointerRef.current.hoverCell = renderer.screenToGrid(sx, sy, cssW, cssH, cam);
      onHoverPosRef.current?.({ x: sx, y: sy });
      emitHover();
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;
    let hoverSyncAccum = 0;
    let demoOrbit = 0;
    let lastMapId = engineRef.current.mapId;
    let lastPhase = engineRef.current.phase;
    let lastElapsedSec = engineRef.current.elapsedSec;
    let lastSyncedPhase = engineRef.current.phase;

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const engine = engineRef.current;
      renderer.syncGridSize(engine.gridW, engine.gridH);

      if (
        engine.mapId !== lastMapId ||
        (lastPhase === 'TITLE_MENU' && engine.phase === 'FOUNDING') ||
        (engine.phase !== 'TITLE_MENU' && engine.elapsedSec < lastElapsedSec - 0.1)
      ) {
        if (engine.phase !== 'TITLE_MENU') {
          cameraRef.current.cx = engine.gridW * 0.5;
          cameraRef.current.cy = engine.gridH * 0.5;
          cameraRef.current.zoom = 1.0;
        }
      }
      lastMapId = engine.mapId;
      lastPhase = engine.phase;
      lastElapsedSec = engine.elapsedSec;

      if (engine.phase === 'TITLE_MENU') {
        demoOrbit += dt * 0.14;
        cameraRef.current.cx = engine.gridW * 0.5 + Math.cos(demoOrbit) * (engine.gridW * 0.035);
        cameraRef.current.cy = engine.gridH * 0.5 + Math.sin(demoOrbit * 0.8) * (engine.gridH * 0.032);
        cameraRef.current.zoom = 1.08;
      } else if (!inputBlockedRef.current) {
        const panSpeed = ((40 * (engine.gridW / 200)) / cameraRef.current.zoom) * dt;
        const keys = heldKeysRef.current;
        if (keys.has('w') || keys.has('arrowup')) cameraRef.current.cy -= panSpeed;
        if (keys.has('s') || keys.has('arrowdown')) cameraRef.current.cy += panSpeed;
        if (keys.has('a') || keys.has('arrowleft')) cameraRef.current.cx -= panSpeed;
        if (keys.has('d') || keys.has('arrowright')) cameraRef.current.cx += panSpeed;
        if (keys.size > 0) clampCamera();
      }

      engine.step(dt);

      renderer.render(
        ctx,
        cssW,
        cssH,
        engine,
        cameraRef.current,
        {
          commandMode: modeRef.current,
          musterClass: musterClassRef.current,
          hoverCell: pointerRef.current.hoverCell,
          hoveredEntity: pointerRef.current.hoveredEntity,
          dragStartCell: pointerRef.current.dragStartCell,
          dragCurrentCell: pointerRef.current.hoverCell,
          isDraggingAttack: pointerRef.current.isDraggingAttack,
          isDraggingCorridor: pointerRef.current.isDraggingCorridor,
          selectionBox: pointerRef.current.isBoxSelecting
            ? {
                x0: pointerRef.current.boxStartX,
                y0: pointerRef.current.boxStartY,
                x1: pointerRef.current.boxCurrentX,
                y1: pointerRef.current.boxCurrentY,
              }
            : null,
        },
        dt
      );

      hudSyncAccum += dt;
      const shouldSyncHud =
        engine.phase !== lastSyncedPhase ||
        ((engine.phase === 'PLAYING' || engine.phase === 'FOUNDING') && hudSyncAccum >= 0.12);
      if (shouldSyncHud) {
        hudSyncAccum = 0;
        lastSyncedPhase = engine.phase;
        onHudRef.current(engine.getHudSnapshot());
      }

      hoverSyncAccum += dt;
      if (
        hoverSyncAccum >= 0.14 &&
        !inputBlockedRef.current &&
        !lastInputWasTouch &&
        pointerRef.current.hoverCell &&
        pointerRef.current.pointerOverCanvas
      ) {
        hoverSyncAccum = 0;
        emitHover();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      resizeFnRef.current = null;
      if (cameraControlRef) cameraControlRef.current = null;
    };
  }, [engineRef, cameraControlRef]);

  useEffect(() => {
    if (!inputBlocked) return;
    heldKeysRef.current.clear();
    const ptr = pointerRef.current;
    ptr.isPanning = false;
    ptr.panMoved = false;
    ptr.isLeftDown = false;
    ptr.isDraggingAttack = false;
    ptr.isDraggingCorridor = false;
    ptr.isPaintingGodBrush = false;
    ptr.isBoxSelecting = false;
    ptr.dragStartCell = null;
    ptr.hoveredEntity = null;
    onHoverRef.current(null);
    onHoverPosRef.current?.(null);
  }, [inputBlocked]);

  return (
    <div ref={containerRef} className="fixed inset-0 w-full h-full overflow-hidden bg-[#09111E]">
      <canvas ref={canvasRef} className="atlas-canvas block w-full h-full cursor-crosshair" />
    </div>
  );
};
