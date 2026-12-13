import React, { useState } from 'react';
import {
  Bug,
  Coins,
  Crown,
  Flame,
  Globe,
  HeartPulse,
  KeyRound,
  Lock,
  Paintbrush,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { GameEngine } from '../game/engine';
import { audioEngine } from '../game/audio';
import {
  DEFAULT_GOD_MODE,
  GodBrushMode,
  GrowthEra,
  MapId,
  RegimentClass,
} from '../game/types';

type VaultTab = 'powers' | 'brushes' | 'realms' | 'debug';

interface SovereignVaultDrawerProps {
  open: boolean;
  engine: GameEngine;
  simSpeed: number;
  unlockAllStages: boolean;
  onToggleUnlockAllStages: () => void;
  onQuickLaunchMap: (id: MapId) => void;
  onSetSimSpeed: (speed: number) => void;
  onSyncHud: () => void;
  onClose: () => void;
  onResealVault: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 2, 3, 5, 10] as const;

const BRUSH_OPTIONS: Array<{
  id: GodBrushMode;
  label: string;
  desc: string;
}> = [
  { id: 'NONE', label: 'Off', desc: 'Normal tactical map controls.' },
  { id: 'ANNEX', label: 'Annex Brush', desc: 'Paint land tiles directly to the chosen realm.' },
  { id: 'NEUTRALIZE', label: 'Erase Land', desc: 'Return painted tiles to unclaimed wilderness.' },
  { id: 'SMITE', label: 'Meteor Smite', desc: 'Vaporize enemy regiments, forts, and tiles in blast radius.' },
  { id: 'SPAWN_REGIMENT', label: 'Conjure Regiment', desc: 'Drop a free 2,500-troop full-morale division anywhere.' },
  { id: 'INSTANT_CITADEL', label: 'Conjure Citadel', desc: 'Raise a free Fort + 1,800-troop Garrison instantly.' },
];

export const SovereignVaultDrawer: React.FC<SovereignVaultDrawerProps> = React.memo(({
  open,
  engine,
  simSpeed,
  unlockAllStages,
  onToggleUnlockAllStages,
  onQuickLaunchMap,
  onSetSimSpeed,
  onSyncHud,
  onClose,
  onResealVault,
}) => {
  const [tab, setTab] = useState<VaultTab>('powers');
  const [, setTick] = useState(0);

  if (!open) return null;

  const refresh = () => {
    setTick((n) => n + 1);
    onSyncHud();
  };

  const gm = engine.godMode;
  const player = engine.getPlayer();
  const isPlaying = engine.phase === 'PLAYING' || engine.phase === 'PAUSED';
  const aliveRealms = engine.realms
    .filter((r) => r.alive)
    .sort((a, b) => (a.isPlayer ? -1 : b.isPlayer ? 1 : b.tileCount - a.tileCount));
  if (!aliveRealms.some((r) => r.id === gm.brushRealmId)) {
    gm.brushRealmId = aliveRealms[0]?.id ?? 1;
  }
  const metrics = engine.getDebugMetrics();

  const toggleFlag = (
    key:
      | 'infiniteGold'
      | 'infiniteTroops'
      | 'invincibleRegiments'
      | 'instantCooldowns'
      | 'freezeAi'
      | 'forceAcceptPacts'
  ) => {
    gm[key] = !gm[key];
    audioEngine.playUiClick();
    refresh();
  };

  const toggleDebug = (key: keyof typeof gm.debug) => {
    gm.debug[key] = !gm.debug[key];
    audioEngine.playUiClick();
    refresh();
  };

  const handleResetAllGodToggles = () => {
    engine.godMode = {
      ...DEFAULT_GOD_MODE,
      debug: { ...DEFAULT_GOD_MODE.debug },
    };
    onSetSimSpeed(1);
    audioEngine.playUiClick();
    refresh();
  };

  return (
    <aside
      className="fixed top-14 sm:top-16 right-2 sm:right-3 bottom-[max(4.75rem,env(safe-area-inset-bottom))] sm:bottom-20 z-30 w-[364px] max-w-[calc(100vw-16px)] flex flex-col bg-[#0D1526]/96 border border-[#E5A93C]/55 rounded-lg shadow-2xl shadow-black/70 overflow-hidden pointer-events-auto select-none"
      aria-label="Sovereign Vault Admin Console"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#111827] border-b border-[#E5A93C]/30">
        <div className="flex items-center gap-2 min-w-0">
          <KeyRound className="w-4 h-4 text-[#E5A93C] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[#FDE68A] tracking-wide leading-none truncate">
              THE SOVEREIGN VAULT
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {gm.brush !== 'NONE'
                ? `Active Brush: ${BRUSH_OPTIONS.find((b) => b.id === gm.brush)?.label ?? gm.brush}`
                : 'Live Atlas Override · Press ~ to toggle'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer shrink-0"
          aria-label="Close Sovereign Vault"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 4-Tab Bar */}
      <div className="grid grid-cols-4 gap-1 p-1.5 bg-[#09111E] border-b border-slate-800">
        {(
          [
            { id: 'powers' as VaultTab, label: 'Powers', icon: Sliders },
            { id: 'brushes' as VaultTab, label: 'Brushes', icon: Paintbrush },
            { id: 'realms' as VaultTab, label: 'Realms', icon: Globe },
            { id: 'debug' as VaultTab, label: 'Debug', icon: Bug },
          ]
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                audioEngine.playUiClick();
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#E5A93C] text-[#09111E]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto atlas-scroll p-3.5 space-y-4">
        {!isPlaying && (
          <div className="px-3 py-2 bg-[#172033] border border-slate-700/70 rounded text-xs text-slate-300">
            Enter a match and found your capital to use live resource grants, map brushes, and
            realm decrees. Toggles set now will carry into your campaign.
          </div>
        )}

        {/* TAB 1: POWERS */}
        {tab === 'powers' && (
          <>
            {/* Campaign Stage Progression Override */}
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Atlas Progression Override
              </div>
              <button
                type="button"
                onClick={() => {
                  onToggleUnlockAllStages();
                  refresh();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded border text-left transition-colors cursor-pointer ${
                  unlockAllStages
                    ? 'bg-[#1D1A0E] border-[#E5A93C] text-white'
                    : 'bg-[#111827] border-slate-700/80 text-slate-200 hover:border-[#E5A93C]/60'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {unlockAllStages ? (
                    <Unlock className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">
                      Unlock All Stages & Campaigns
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Open every Stage II Continental, Stage III High-Res & Stage IV World map immediately.
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                    unlockAllStages
                      ? 'bg-[#E5A93C]/20 text-[#FDE68A] border border-[#E5A93C]/50'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {unlockAllStages ? 'ALL OPEN' : 'LOCKED'}
                </span>
              </button>

              {unlockAllStages && (
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'greater_asia' as MapId, label: 'Greater Asia · III' },
                      { id: 'greater_europe_atlantic' as MapId, label: 'Greater Europe · III' },
                      { id: 'afro_eurasian_heartland' as MapId, label: 'Heartland · III' },
                      { id: 'world_atlas' as MapId, label: 'World Stage · IV' },
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onQuickLaunchMap(item.id)}
                      className={`px-2 py-1.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer truncate ${
                        item.id === 'world_atlas'
                          ? 'bg-[#1D1A0E] border-[#E5A93C]/70 text-[#FDE68A] hover:border-[#FDE68A]'
                          : 'bg-[#111827] border-slate-700/80 text-sky-200 hover:border-sky-400'
                      }`}
                      title={`Immediately launch ${item.label}`}
                    >
                      Launch {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Instant Grants */}
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Royal Treasury & Levies
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!player}
                  onClick={() => {
                    if (!player) return;
                    engine.godAddGold(player.id, 1000);
                    audioEngine.playCaravanGold(true);
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-[#E5A93C] hover:border-[#E5A93C] rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>+1,000 Gold</span>
                </button>
                <button
                  type="button"
                  disabled={!player}
                  onClick={() => {
                    if (!player) return;
                    engine.godAddGold(player.id, 5000);
                    audioEngine.playCaravanGold(true);
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-[#FDE68A] hover:border-[#E5A93C] rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>+5,000 Gold</span>
                </button>
                <button
                  type="button"
                  disabled={!player}
                  onClick={() => {
                    if (!player) return;
                    engine.godAddTroops(player.id, 2000, false);
                    audioEngine.playBuildStructure('TOWN');
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-sky-300 hover:border-sky-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>+2,000 Troops</span>
                </button>
                <button
                  type="button"
                  disabled={!player}
                  onClick={() => {
                    if (!player) return;
                    engine.godAddTroops(player.id, 0, true);
                    audioEngine.playBuildStructure('FORT');
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-sky-200 hover:border-sky-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Fill Troop Cap</span>
                </button>
                <button
                  type="button"
                  disabled={!player}
                  onClick={() => {
                    engine.godHealAllPlayerRegiments();
                    audioEngine.playPactSigned();
                    refresh();
                  }}
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-emerald-300 hover:border-emerald-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <HeartPulse className="w-3.5 h-3.5" />
                  <span>Heal & Resupply All Player Regiments</span>
                </button>
              </div>
            </div>

            {/* Persistent God Toggles */}
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Sovereign Laws
              </div>
              <div className="space-y-1.5">
                {(
                  [
                    {
                      key: 'infiniteGold' as const,
                      label: 'Infinite Gold',
                      hint: 'Zero cost for buildings, fleets & musters',
                    },
                    {
                      key: 'infiniteTroops' as const,
                      label: 'Infinite Troops',
                      hint: 'Reserves stay full & pushes lose zero troops',
                    },
                    {
                      key: 'invincibleRegiments' as const,
                      label: 'Invincible Regiments',
                      hint: 'Player divisions never lose troops, morale, or supply',
                    },
                    {
                      key: 'instantCooldowns' as const,
                      label: 'Zero Cooldowns · 24 Regs',
                      hint: 'Instant fleets, entrenching & expanded regiment cap',
                    },
                    {
                      key: 'freezeAi' as const,
                      label: 'Freeze AI Realms',
                      hint: 'Suspends all rival expansion & military orders',
                    },
                    {
                      key: 'forceAcceptPacts' as const,
                      label: 'Force Diplomatic Acceptance',
                      hint: 'AI realms always accept Pacts, Alliances, Peace, and Calls to Arms',
                    },
                  ]
                ).map(({ key, label, hint }) => {
                  const active = gm[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleFlag(key)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D1A0E] border-[#E5A93C] text-white'
                          : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-snug">{label}</div>
                        <div className="text-[11px] text-slate-400 truncate">{hint}</div>
                      </div>
                      <span
                        className={`font-mono-num text-[11px] font-bold shrink-0 ${
                          active ? 'text-[#E5A93C]' : 'text-slate-500'
                        }`}
                      >
                        {active ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Speed, Growth Multiplier & Era Override */}
            <div className="space-y-3 pt-1 border-t border-slate-800">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="font-semibold text-slate-400 uppercase tracking-wider">
                    Time Warp Speed
                  </span>
                  <span className="font-mono-num text-[#E5A93C] font-semibold">{simSpeed}x</span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {SPEED_OPTIONS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => {
                        onSetSimSpeed(spd);
                        audioEngine.playUiClick();
                        refresh();
                      }}
                      className={`py-1.5 text-xs font-mono-num font-semibold rounded border transition-colors cursor-pointer ${
                        simSpeed === spd
                          ? 'bg-[#E5A93C] text-[#09111E] border-[#E5A93C]'
                          : 'bg-[#111827] text-slate-300 border-slate-700/70 hover:border-slate-500'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold text-slate-400 uppercase tracking-wider">
                    Player Growth Multiplier
                  </span>
                  <span className="font-mono-num text-sky-300 font-semibold">
                    {gm.growthMultiplier.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={gm.growthMultiplier}
                  onChange={(e) => {
                    gm.growthMultiplier = parseFloat(e.target.value);
                    refresh();
                  }}
                  className="w-full accent-[#E5A93C] cursor-pointer"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Campaign Era Lock
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'AUTO' as const, label: 'Auto' },
                      { id: 'OPENING' as GrowthEra, label: 'Phase I' },
                      { id: 'STEADY' as GrowthEra, label: 'Phase II' },
                      { id: 'ENDGAME' as GrowthEra, label: 'Phase III' },
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        gm.forcedEra = item.id;
                        audioEngine.playUiClick();
                        refresh();
                      }}
                      className={`py-1.5 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        gm.forcedEra === item.id
                          ? 'bg-[#E5A93C] text-[#09111E] border-[#E5A93C]'
                          : 'bg-[#111827] text-slate-300 border-slate-700/70 hover:border-slate-500'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: LIVE MAP BRUSHES */}
        {tab === 'brushes' && (
          <>
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Atlas Sculpting Brush
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {BRUSH_OPTIONS.map((b) => {
                  const active = gm.brush === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        gm.brush = b.id;
                        audioEngine.playUiClick();
                        refresh();
                      }}
                      className={`px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D1A0E] border-[#E5A93C] text-[#FDE68A]'
                          : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold whitespace-nowrap">{b.label}</div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                {BRUSH_OPTIONS.find((b) => b.id === gm.brush)?.desc}{' '}
                {gm.brush !== 'NONE' && 'Left-click or drag on the map. Right-click to disarm.'}
              </p>
            </div>

            {(gm.brush === 'ANNEX' || gm.brush === 'NEUTRALIZE' || gm.brush === 'SMITE') && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold text-slate-400 uppercase tracking-wider">
                    Brush Radius
                  </span>
                  <span className="font-mono-num text-[#E5A93C] font-semibold">
                    {gm.brushRadius} tiles
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={gm.brushRadius}
                  onChange={(e) => {
                    gm.brushRadius = parseInt(e.target.value, 10);
                    refresh();
                  }}
                  className="w-full accent-[#E5A93C] cursor-pointer"
                />
              </div>
            )}

            {(gm.brush === 'ANNEX' ||
              gm.brush === 'SPAWN_REGIMENT' ||
              gm.brush === 'INSTANT_CITADEL') && (
              <div>
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Brush Target Realm
                </div>
                <div className="max-h-40 overflow-y-auto atlas-scroll space-y-1 pr-1">
                  {aliveRealms.map((r) => {
                    const active = gm.brushRealmId === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          gm.brushRealmId = r.id;
                          audioEngine.playUiClick();
                          refresh();
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#172033] border-[#E5A93C] text-white'
                            : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: r.color.border }}
                          />
                          <span className="truncate font-medium">
                            {r.name}
                            {r.isPlayer ? ' (You)' : ''}
                          </span>
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                          {((r.tileCount / Math.max(1, engine.map.totalLandTiles)) * 100).toFixed(1)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {gm.brush === 'SPAWN_REGIMENT' && (
              <div>
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Regiment Class
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['VANGUARD', 'CAVALRY', 'SIEGE'] as RegimentClass[]).map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => {
                        gm.brushUnitClass = cls;
                        audioEngine.playUiClick();
                        refresh();
                      }}
                      className={`py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer ${
                        gm.brushUnitClass === cls
                          ? 'bg-[#E5A93C] text-[#09111E] border-[#E5A93C]'
                          : 'bg-[#111827] text-slate-300 border-slate-700/70 hover:border-slate-500'
                      }`}
                    >
                      {cls === 'VANGUARD' ? 'Vanguard' : cls === 'CAVALRY' ? 'Cavalry' : 'Siege'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 3: REALMS & WORLD DECREES */}
        {tab === 'realms' && (
          <>
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                World Decrees
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!isPlaying}
                  onClick={() => {
                    engine.godWorldPeace();
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-emerald-300 hover:border-emerald-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>World Peace</span>
                </button>
                <button
                  type="button"
                  disabled={!isPlaying}
                  onClick={() => {
                    engine.godTriggerTotalWar();
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-orange-300 hover:border-orange-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Total War</span>
                </button>
                <button
                  type="button"
                  disabled={!isPlaying}
                  onClick={() => {
                    engine.godBreakAllPacts();
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#111827] border border-slate-700/80 text-red-300 hover:border-red-400 rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>Break All Pacts</span>
                </button>
                <button
                  type="button"
                  disabled={!isPlaying}
                  onClick={() => {
                    engine.godTriggerVictory();
                    refresh();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold bg-[#1D1A0E] border border-[#E5A93C]/70 text-[#FDE68A] hover:border-[#FDE68A] rounded transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Claim Victory</span>
                </button>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Active Kingdoms ({aliveRealms.length})
              </div>
              <div className="space-y-1.5">
                {aliveRealms.map((r) => {
                  const pct = (r.tileCount / Math.max(1, engine.map.totalLandTiles)) * 100;
                  return (
                    <div
                      key={r.id}
                      className="p-2.5 bg-[#111827] border border-slate-800 rounded"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: r.color.border }}
                          />
                          <span className="text-xs font-semibold text-white truncate">
                            {r.name}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {r.isPlayer ? 'Player' : r.personality}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] text-slate-300 shrink-0">
                          {pct.toFixed(1)}% · {Math.floor(r.troops)} · {Math.floor(r.gold)}g
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            engine.godAddGold(r.id, 500);
                            audioEngine.playUiClick();
                            refresh();
                          }}
                          className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-[#E5A93C] rounded cursor-pointer"
                        >
                          +500g
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            engine.godAddTroops(r.id, 1000, false);
                            audioEngine.playUiClick();
                            refresh();
                          }}
                          className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-sky-300 rounded cursor-pointer"
                        >
                          +1k
                        </button>
                        {!r.isPlayer && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                engine.godForcePact(r.id);
                                refresh();
                              }}
                              className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded cursor-pointer"
                            >
                              Pact
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                engine.godAnnexRealm(r.id);
                                refresh();
                              }}
                              className="px-2 py-1 text-[11px] font-medium bg-[#1D1A0E] border border-[#E5A93C]/40 hover:border-[#E5A93C] text-[#FDE68A] rounded cursor-pointer"
                            >
                              Annex
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                engine.godEliminateRealm(r.id);
                                refresh();
                              }}
                              className="px-2 py-1 text-[11px] font-medium bg-slate-800 hover:bg-red-950 text-red-400 rounded cursor-pointer"
                              title={`Erase ${r.name}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* TAB 4: DEBUG INSPECTOR */}
        {tab === 'debug' && (
          <>
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Canvas Diagnostic Layers
              </div>
              <div className="space-y-1.5">
                {(
                  [
                    {
                      key: 'showHitboxes' as const,
                      label: 'Entity Click Hitboxes',
                      hint: 'Cyan/emerald click envelopes for units, ports & corridors',
                    },
                    {
                      key: 'showSupplyGraph' as const,
                      label: 'All Supply Line Graphs',
                      hint: 'Show supply tethers & tile distance for every realm',
                    },
                    {
                      key: 'showAiIntents' as const,
                      label: 'AI Intents & Treasury',
                      hint: 'Show AI personality, gold & offensive focus vectors',
                    },
                    {
                      key: 'showGridCoords' as const,
                      label: 'Cursor Grid Inspector',
                      hint: 'Live (x, y), terrain, owner & exact defense multiplier',
                    },
                  ]
                ).map(({ key, label, hint }) => {
                  const active = gm.debug[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleDebug(key)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F1E33] border-sky-400 text-white'
                          : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-snug">{label}</div>
                        <div className="text-[11px] text-slate-400 truncate">{hint}</div>
                      </div>
                      <span
                        className={`font-mono-num text-[11px] font-bold shrink-0 ${
                          active ? 'text-sky-300' : 'text-slate-500'
                        }`}
                      >
                        {active ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Simulation Entities
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono-num text-xs">
                {[
                  ['Realms', metrics.aliveRealms],
                  ['Regiments', metrics.regiments],
                  ['Structures', metrics.structures],
                  ['Offensives', metrics.offensives],
                  ['Caravans', metrics.caravans],
                  ['Fleets', metrics.fleets],
                  ['Pacts', metrics.pacts],
                  ['Grid', `${engine.gridW}×${engine.gridH}`],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between px-2.5 py-1.5 bg-[#111827] border border-slate-800 rounded"
                  >
                    <span className="text-slate-400">{label}</span>
                    <span className="text-white font-semibold">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetAllGodToggles}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#111827] border border-slate-700 text-slate-200 hover:border-slate-500 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Toggles</span>
              </button>
              <button
                type="button"
                onClick={onResealVault}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#111827] border border-red-900/70 text-red-300 hover:border-red-500 rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Re-Seal Vault</span>
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
});
SovereignVaultDrawer.displayName = 'SovereignVaultDrawer';
