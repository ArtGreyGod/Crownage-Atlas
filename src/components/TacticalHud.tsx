import React, { useState } from 'react';
import {
  Anchor,
  BookOpen,
  BoxSelect,
  Check,
  ChevronDown,
  Clock,
  Coins,
  Crosshair,
  Crown,
  FastForward,
  Flag,
  FlaskConical,
  GraduationCap,
  Hand,
  Handshake,
  KeyRound,
  Landmark,
  Minus,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Route,
  Save,
  Scale,
  ScrollText,
  Shield,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Tent,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HoverInfo } from './GameCanvas';
import {
  CommandMode,
  getGraphicsResolutionConfig,
  GRAPHICS_RESOLUTIONS,
  GraphicsResolutionId,
  HudSnapshot,
  MAX_CORRIDORS_PER_REALM,
  MERCENARY_LEVY_COST,
  MERCENARY_LEVY_TROOPS,
  OddsVerdict,
  PACT_BREAK_WARNING_SEC,
  PendingWarConfirmation,
  REGIMENT_SPECS,
  RegimentClass,
  RegimentStance,
  STRUCTURE_COSTS,
  TAX_POLICIES,
  TaxPolicy,
  TouchNavMode,
  TOWN_UPGRADES,
  TownUpgrade,
  TutorialMilestones,
  WAR_BOND_DEBT_PER_SEC,
  WAR_BOND_DURATION_SEC,
  WAR_BOND_GRANT,
  WAR_BOND_MAX_STACKS,
} from '../game/types';

interface TacticalHudProps {
  hud: HudSnapshot;
  commandMode: CommandMode;
  musterClass: RegimentClass;
  allocationPct: number;
  simSpeed: number;
  muted: boolean;
  graphicsResolution: GraphicsResolutionId;
  touchNavMode: TouchNavMode;
  hoverInfo: HoverInfo | null;
  vaultUnlocked: boolean;
  vaultOpen: boolean;
  seal1Unlocked: boolean;
  onSetCommandMode: (mode: CommandMode) => void;
  onSetMusterClass: (cls: RegimentClass) => void;
  onSetAllocationPct: (val: number) => void;
  onSelectGraphicsResolution: (id: GraphicsResolutionId) => void;
  onSetTouchNavMode: (mode: TouchNavMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleSpeed: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onOpenGuide: (tab: 'rules' | 'upgrades') => void;
  onCrownTap: () => void;
  onToggleVault: () => void;
  onSkipTutorialStep: (key: keyof TutorialMilestones) => void;
  onExitTutorialToFreePlay: () => void;
  onStartFullCampaign: () => void;
  onBreakPact: (pactId: number) => void;
  onLaunchSelectedFleet: () => void;
  onClearSelectedPort: () => void;
  onReinforceGarrison: () => void;
  onSortieGarrison: () => void;
  onRecallGarrison: () => void;
  onClearSelectedGarrison: () => void;
  onClearCorridors: () => void;
  onCycleRegiment: () => void;
  onSelectAllRegiments: () => void;
  onSetRegimentStance: (stance: RegimentStance) => void;
  onReinforceRegiment: () => void;
  onDisbandRegiment: () => void;
  onClearSelectedRegiment: () => void;
  onSetTaxPolicy: (policy: TaxPolicy) => void;
  onUpgradeTown: (townId: number, upgrade: Exclude<TownUpgrade, 'NONE'>) => void;
  onClearSelectedTown: () => void;
  onIssueWarBond: () => void;
  onLevyMercenaries: () => void;
  onOpenCouncil: (tab?: 'RESEARCH' | 'POLICIES' | 'DIPLOMACY' | 'LEGACY') => void;
  onResolveEvent: (choiceId: string) => void;
  onOpenSaveLoad: () => void;
  pendingWarConfirm: PendingWarConfirmation | null;
  onConfirmDeclareWar: () => void;
  onCancelDeclareWar: () => void;
  onResolveDiplomaticDispatch: (uid: number, choiceId: string) => void;
  onRenewPact: (targetRealmId: number) => void;
  onBreakAlliance: (allianceId: number) => void;
  onSueForPeace: (targetRealmId: number) => void;
}

const VERDICT_META: Record<
  OddsVerdict,
  { label: string; colorClass: string; borderClass: string }
> = {
  DECISIVE: {
    label: 'DECISIVE VICTORY',
    colorClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/60',
  },
  FAVORED: {
    label: 'FAVORED PUSH',
    colorClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/40',
  },
  EVEN: {
    label: 'CONTESTED / EVEN',
    colorClass: 'text-amber-300',
    borderClass: 'border-amber-500/50',
  },
  RISKY: {
    label: 'RISKY ASSAULT',
    colorClass: 'text-orange-400',
    borderClass: 'border-orange-500/60',
  },
  SUICIDAL: {
    label: 'SUICIDAL PUSH',
    colorClass: 'text-red-400',
    borderClass: 'border-red-500/70',
  },
  UNCLAIMED: {
    label: 'UNCLAIMED LAND',
    colorClass: 'text-sky-300',
    borderClass: 'border-sky-500/50',
  },
  ALLY_PACT: {
    label: 'ACTIVE PACT',
    colorClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/50',
  },
  PACT_BREAKING: {
    label: 'PACT BREAKING',
    colorClass: 'text-red-400',
    borderClass: 'border-red-500/70',
  },
  ALLIANCE: {
    label: 'MILITARY ALLY',
    colorClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/70',
  },
  PEACE_CONFIRM: {
    label: 'AT PEACE · DECLARE WAR',
    colorClass: 'text-amber-300',
    borderClass: 'border-amber-400/70',
  },
  WAR_DECLARED: {
    label: 'WAR COUNTDOWN',
    colorClass: 'text-orange-400',
    borderClass: 'border-orange-500/70',
  },
  TRUCE: {
    label: 'TRUCE ACTIVE',
    colorClass: 'text-sky-300',
    borderClass: 'border-sky-400/60',
  },
};

const TUTORIAL_STEPS: Array<{
  key: keyof TutorialMilestones;
  title: string;
  instruction: string;
  hint: string;
}> = [
  {
    key: 'founded',
    title: 'Found Your Capital',
    instruction: 'Click any unclaimed land tile on the map to found your realm.',
    hint: 'Coastal plains near a Highland Ridge give both naval reach and natural defense.',
  },
  {
    key: 'expanded',
    title: 'Expand & Watch the Campaign Era',
    instruction: 'Click or drag into adjacent neutral land to establish your opening border.',
    hint: 'Campaigns pace for ~30 min: Phase I Slow Opening (0–4m), Phase II Steady War (4–22m), Phase III Endgame Surge (22m+).',
  },
  {
    key: 'musteredRegiment',
    title: 'Muster & March a Field Regiment',
    instruction:
      'Press 2 (Muster), pick Vanguard, Cavalry, or Siege, and click owned land to deploy a controllable division.',
    hint: 'Click a Regiment (or press Tab) to march it, switch stances (Assault / Entrench / Raid), and guard its Supply Line.',
  },
  {
    key: 'drewCorridor',
    title: 'Plot an Assault Corridor',
    instruction:
      'Press 3 (Corridor) and drag from inside your land toward your border to plot a +18% blitz lane.',
    hint: 'Border pushes near a Corridor channel tightly along its axis.',
  },
  {
    key: 'builtGarrisonOrOutpost',
    title: 'Station a Garrison or Supply Outpost',
    instruction:
      'Press 4 (Garrison) for a +35% entrenched front, or 5 (Outpost) for a 2-minute forward Siege & Supply Depot.',
    hint: 'Outposts keep distant Regiments supplied and grant +25% nearby attack power.',
  },
  {
    key: 'builtTown',
    title: 'Found a Town & Supply Hub',
    instruction: 'Press 6 (Town) and click inside your territory to raise troop cap and extend supply.',
    hint: 'Towns dispatch visible gold caravans along dashed roads and supply nearby Field Regiments.',
  },
  {
    key: 'builtFortOrPort',
    title: 'Build a Border Fort or Coastal Port',
    instruction:
      'Build a Border Fort (7) for +65% defense, or a Coastal Port (8) on a glowing shoreline to pin naval rallies.',
    hint: 'Ports launch amphibious invasion fleets across straits with hotkey F.',
  },
  {
    key: 'checkedOddsOrPact',
    title: 'Live Battle Odds & Timed Pact',
    instruction:
      'Hover a rival border to read Live Battle Odds, or press 9 (Pact) and click a rival for a 3-minute truce.',
    hint: `Pacts boost allied caravan trade +40% and guarantee a ${PACT_BREAK_WARNING_SEC}s betrayal warning plus post-pact grace.`,
  },
  {
    key: 'declaredWar',
    title: 'Declare War & Countdown',
    instruction:
      'Click an adjacent peaceful rival in Attack mode (1) or Diplomacy Council and confirm Declare War.',
    hint: 'Both player and AI must wait through a War Declaration countdown unless counter-attacking.',
  },
  {
    key: 'suedForPeace',
    title: 'Sue for White Peace',
    instruction:
      'Open Statecraft Council → Diplomacy (or click Sue Peace on an active War) to end fighting in a 120s Truce.',
    hint: 'White Peace preserves current borders and stops ruinous War Exhaustion.',
  },
];

function formatCompact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}k`;
  return `${Math.floor(n)}`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export const TacticalHud: React.FC<TacticalHudProps> = ({
  hud,
  commandMode,
  musterClass,
  allocationPct,
  simSpeed,
  muted,
  graphicsResolution,
  touchNavMode,
  hoverInfo,
  vaultUnlocked,
  vaultOpen,
  seal1Unlocked,
  onSetCommandMode,
  onSetMusterClass,
  onSetAllocationPct,
  onSelectGraphicsResolution,
  onSetTouchNavMode,
  onZoomIn,
  onZoomOut,
  onToggleSpeed,
  onTogglePause,
  onToggleMute,
  onOpenGuide,
  onCrownTap,
  onToggleVault,
  onSkipTutorialStep,
  onExitTutorialToFreePlay,
  onStartFullCampaign,
  onBreakPact,
  onLaunchSelectedFleet,
  onClearSelectedPort,
  onReinforceGarrison,
  onSortieGarrison,
  onRecallGarrison,
  onClearSelectedGarrison,
  onClearCorridors,
  onCycleRegiment,
  onSelectAllRegiments,
  onSetRegimentStance,
  onReinforceRegiment,
  onDisbandRegiment,
  onClearSelectedRegiment,
  onSetTaxPolicy,
  onUpgradeTown,
  onClearSelectedTown,
  onIssueWarBond,
  onLevyMercenaries,
  onOpenCouncil,
  onResolveEvent,
  onOpenSaveLoad,
  pendingWarConfirm,
  onConfirmDeclareWar,
  onCancelDeclareWar,
  onResolveDiplomaticDispatch,
  onRenewPact,
  onBreakAlliance,
  onSueForPeace,
}) => {
  const [hoveredTip, setHoveredTip] = useState<string | null>(null);
  const [standingsOpen, setStandingsOpen] = useState(false);
  const [economyOpen, setEconomyOpen] = useState(false);
  const [gfxOpen, setGfxOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const player = hud.player;
  const isPlaying = hud.phase === 'PLAYING' || hud.phase === 'PAUSED';
  const activeGfx = getGraphicsResolutionConfig(graphicsResolution);

  const completedCount = TUTORIAL_STEPS.filter((s) => hud.milestones[s.key]).length;
  const currentTutStep = TUTORIAL_STEPS.find((s) => !hud.milestones[s.key]) ?? null;
  const tutorialComplete = hud.isTutorialMode && currentTutStep === null;

  const eraColorClass =
    hud.growthEra.id === 'OPENING'
      ? 'text-sky-300'
      : hud.growthEra.id === 'ENDGAME'
        ? 'text-[#E5A93C]'
        : 'text-emerald-300';

  const tooltipStyle = hoverInfo
    ? {
        left: Math.min(
          typeof window !== 'undefined' ? window.innerWidth - 280 : hoverInfo.screenX + 18,
          Math.max(12, hoverInfo.screenX + 18)
        ),
        top: Math.min(
          typeof window !== 'undefined' ? window.innerHeight - 215 : hoverInfo.screenY + 18,
          Math.max(72, hoverInfo.screenY + 18)
        ),
      }
    : undefined;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-4 p-2 pt-[max(0.45rem,env(safe-area-inset-top))] sm:p-4 pointer-events-none">
        {/* Top-Left Realm Telemetry Strip (Single slim icon+num row on phones, rich bar on desktop) */}
        <div className="flex flex-col gap-1.5 sm:gap-2 pointer-events-none min-w-0 max-w-[calc(100vw-124px)] sm:max-w-[74vw]">
          {isPlaying && player ? (
            <div className="pointer-events-auto max-w-full inline-flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar items-center gap-x-2.5 sm:gap-x-4 gap-y-1.5 sm:gap-y-2 px-2 py-1.5 sm:px-4 sm:py-2.5 bg-[#111827]/95 border border-slate-700/70 rounded-md shadow-lg shadow-black/35">
              {/* Campaign Calendar, Season & Territory Control */}
              <div
                className="flex flex-col shrink-0 cursor-help"
                onMouseEnter={() =>
                  setHoveredTip(
                    `${hud.calendar.seasonLabel} ${hud.calendar.year} — ${hud.calendar.seasonSummary}. Win via ${hud.victoryTargetPct}% land OR 3/4 Legacy Paths + 45% land.`
                  )
                }
                onMouseLeave={() => setHoveredTip(null)}
              >
                <span className="hidden sm:flex text-[11px] text-slate-400 items-center gap-1.5">
                  <span
                    className="font-mono-num font-semibold"
                    style={{ color: hud.calendar.seasonAccent }}
                  >
                    {hud.calendar.year} · {hud.calendar.seasonShort}
                  </span>
                  <span className="font-mono-num text-slate-500 inline-flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" />
                    {formatClock(hud.elapsedSec)}
                  </span>
                </span>
                <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono-num text-xs sm:text-sm font-semibold text-white">
                  <span>{player.landPct.toFixed(1)}%</span>
                  <span className="hidden sm:inline text-[11px] font-normal text-slate-400">
                    / {hud.victoryTargetPct}%
                  </span>
                </div>
              </div>

              <div className="h-5 sm:h-7 w-px bg-slate-700/70 shrink-0" />

              {/* Troops + Growth Sweet-Spot & 3-Phase Era */}
              <div
                className="flex flex-col w-[58px] sm:w-auto sm:min-w-[200px] shrink-0 cursor-help"
                onMouseEnter={() =>
                  setHoveredTip(
                    `Phase ${hud.growthEra.phaseNumber} · ${hud.growthEra.label} (${hud.growthEra.multiplier.toFixed(2)}x): ${hud.growthEra.description}`
                  )
                }
                onMouseLeave={() => setHoveredTip(null)}
              >
                <div className="flex items-center justify-between gap-1 sm:gap-2 text-[10px] sm:text-[11px]">
                  <span className="hidden sm:inline text-slate-400">
                    <span
                      className={
                        player.inSweetSpot ? 'text-[#E5A93C] font-semibold' : 'text-slate-300'
                      }
                    >
                      +{Math.round(player.growthRatePerSec)}/s
                    </span>
                    <span className="text-slate-500"> · </span>
                    <span className={`font-medium ${eraColorClass}`}>
                      P{hud.growthEra.phaseNumber} {hud.growthEra.label}
                    </span>
                  </span>
                  <span className="font-mono-num text-[11px] sm:text-xs font-semibold text-white truncate">
                    {formatCompact(player.troops)}
                    {player.fieldedTroops + player.stationedTotal > 0 && (
                      <span className="hidden sm:inline text-sky-300 font-normal">
                        +{formatCompact(player.fieldedTroops + player.stationedTotal)}
                      </span>
                    )}
                    <span className="hidden sm:inline text-slate-500">
                      /{formatCompact(player.maxTroops)}
                    </span>
                  </span>
                </div>
                <div className="relative h-1.5 sm:h-2 mt-0.5 sm:mt-1 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="absolute inset-y-0 bg-[#E5A93C]/22 border-x border-[#E5A93C]/70"
                    style={{ left: '35%', width: '30%' }}
                  />
                  <div
                    className={`h-full transition-transform duration-150 origin-left ${
                      player.inSweetSpot ? 'bg-[#E5A93C]' : 'bg-sky-400'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(2, player.troopRatio * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="h-5 sm:h-7 w-px bg-slate-700/70 shrink-0" />

              {/* Field Regiments Counter */}
              <button
                type="button"
                onClick={onCycleRegiment}
                className="flex flex-row sm:flex-col items-center sm:items-start gap-1 sm:gap-0 text-left hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                onMouseEnter={() =>
                  setHoveredTip(
                    'Active Field Regiments on the map (click or press Tab to cycle). Keep Regiments supplied via Towns & Outposts.'
                  )
                }
                onMouseLeave={() => setHoveredTip(null)}
                aria-label="Cycle Field Regiments"
              >
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-sky-400" />
                  <span className="hidden sm:inline">Regiments</span>
                </span>
                <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono-num text-xs sm:text-sm font-semibold text-white">
                  <span>
                    {player.regimentCount}
                    <span className="text-slate-500 text-[10px] sm:text-xs font-normal">
                      /{player.maxRegiments}
                    </span>
                  </span>
                  {player.cutOffRegiments > 0 && (
                    <span className="hidden sm:inline text-[10px] font-semibold text-red-400">
                      {player.cutOffRegiments} CUT OFF
                    </span>
                  )}
                </div>
              </button>

              <div className="h-5 sm:h-7 w-px bg-slate-700/70 shrink-0" />

              {/* Gold & Royal Treasury Toggle Button */}
              <button
                type="button"
                onClick={() => setEconomyOpen((v) => !v)}
                className={`flex flex-row sm:flex-col items-center sm:items-start gap-1 sm:gap-0 text-left rounded px-1 sm:px-1.5 py-0.5 sm:-mx-1.5 sm:-my-0.5 transition-colors cursor-pointer shrink-0 ${
                  economyOpen ? 'bg-[#E5A93C]/15' : 'hover:bg-slate-800/70'
                }`}
                onMouseEnter={() =>
                  setHoveredTip(
                    'Click to open Royal Treasury Ledger: adjust Tax Policy, issue War Bonds, raise Levies, and inspect Resource Landmarks & Trade.'
                  )
                }
                onMouseLeave={() => setHoveredTip(null)}
                aria-label="Royal Treasury"
              >
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-[#E5A93C]" />
                  <span className="hidden sm:inline">Treasury</span>
                  <ChevronDown
                    className={`hidden sm:block w-3 h-3 text-slate-400 transition-transform ${
                      economyOpen ? 'rotate-180 text-[#E5A93C]' : ''
                    }`}
                  />
                </span>
                <div className="flex items-baseline gap-1 sm:gap-1.5 font-mono-num text-xs sm:text-sm font-semibold text-[#E5A93C]">
                  <span>{formatCompact(player.gold)}g</span>
                  <span
                    className={`hidden sm:inline text-[11px] font-normal ${
                      player.netGoldPerSec >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {player.netGoldPerSec >= 0 ? '+' : ''}
                    {player.netGoldPerSec.toFixed(1)}/s
                  </span>
                </div>
              </button>

              <div className="h-5 sm:h-7 w-px bg-slate-700/70 hidden sm:block" />

              {/* Stability, Settlement Limit & Statecraft Council Trigger */}
              <button
                type="button"
                onClick={() =>
                  onOpenCouncil(
                    player.policySlots > player.activePolicies.length || player.stability < 45
                      ? 'POLICIES'
                      : 'RESEARCH'
                  )
                }
                className="hidden sm:flex flex-col text-left rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
                onMouseEnter={() =>
                  setHoveredTip(
                    `Statecraft Council (C): Stability ${player.stability}% (${player.stabilityTier}) · Settlements ${player.settlementCount}/${player.settlementLimit} · +${player.sciencePerSec.toFixed(1)} Sci/s · +${player.culturePerSec.toFixed(1)} Cul/s · ${player.influence} Inf.`
                  )
                }
                onMouseLeave={() => setHoveredTip(null)}
              >
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-purple-300" />
                  <span>Stability</span>
                  {(player.policySlots > player.activePolicies.length || player.stability < 45) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  )}
                </span>
                <div className="flex items-baseline gap-1.5 font-mono-num text-sm font-semibold">
                  <span
                    className={
                      player.stabilityTier === 'GOLDEN'
                        ? 'text-emerald-300'
                        : player.stabilityTier === 'STEADY'
                          ? 'text-sky-200'
                          : player.stabilityTier === 'UNREST'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                    }
                  >
                    {player.stability}%
                  </span>
                  <span
                    className={`text-[11px] font-normal ${
                      player.overSettlementCap > 0 ? 'text-rose-400 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {player.settlementCount}/{player.settlementLimit} Set
                  </span>
                </div>
              </button>

              <div className="h-7 w-px bg-slate-700/70 hidden lg:block" />

              {/* Crown Leader & Standings toggle (Crown sigil also progresses Seal I!) */}
              {hud.crownLeader && (
                <div className="hidden lg:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onCrownTap}
                    className={`p-1 rounded transition-transform active:scale-90 cursor-pointer ${
                      seal1Unlocked
                        ? 'text-[#FDE68A] drop-shadow-[0_0_6px_rgba(229,169,60,0.7)]'
                        : 'text-[#E5A93C] hover:text-[#FDE68A]'
                    }`}
                    aria-label="Crown Sigil"
                  >
                    <Crown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStandingsOpen((v) => !v)}
                    className="flex flex-col text-left hover:opacity-90 transition-opacity cursor-pointer"
                    onMouseEnter={() => setHoveredTip('Click to toggle live kingdom standings.')}
                    onMouseLeave={() => setHoveredTip(null)}
                  >
                    <span className="text-[11px] text-slate-400">Crown Leader</span>
                    <div className="flex items-baseline gap-1.5 text-xs font-semibold text-slate-100">
                      <span style={{ color: hud.crownLeader.color }}>{hud.crownLeader.name}</span>
                      <span className="font-mono-num text-slate-400">
                        {hud.crownLeader.landPct.toFixed(1)}%
                      </span>
                    </div>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="pointer-events-auto px-3 py-2 sm:px-4 sm:py-2.5 bg-[#111827]/95 border border-[#E5A93C]/70 rounded-md shadow-lg shadow-black/40">
              <div className="text-xs sm:text-sm font-semibold text-[#F8FAFC]">
                <span className="sm:hidden">Tap any land to found your Capital</span>
                <span className="hidden sm:inline">
                  Found Your Realm — Click any unclaimed land tile
                </span>
              </div>
              <div className="hidden sm:block text-xs text-slate-400 mt-0.5">
                Look for coastline access for Ports and Highland Ridges (+50% defense) to guard your flank.
              </div>
            </div>
          )}

          {/* Contextual Live Rule Tooltip Bar */}
          {hoveredTip && (
            <div className="hidden sm:block px-3 py-1.5 bg-[#0F172A]/95 border border-slate-700/70 rounded text-xs text-slate-200 max-w-lg shadow-md">
              {hoveredTip}
            </div>
          )}

          {/* ROYAL TREASURY & ECONOMY LEDGER DRAWER */}
          {economyOpen && isPlaying && player && (
            <div className="pointer-events-auto w-[min(332px,calc(100vw-16px))] px-3 sm:px-3.5 py-2.5 sm:py-3 bg-[#111827]/96 border border-[#E5A93C]/55 rounded-md shadow-xl text-xs">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#FDE68A]">
                  <Landmark className="w-3.5 h-3.5 text-[#E5A93C]" />
                  <span>Royal Treasury & Economy</span>
                </div>
                <button
                  type="button"
                  onClick={() => setEconomyOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close treasury ledger"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Tax Policy Selector */}
              <div className="mb-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span>Tax Policy</span>
                  <span className="text-slate-300">{TAX_POLICIES[player.taxPolicy].summary}</span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#09111E] border border-slate-700/70 rounded">
                  {(['LOW', 'BALANCED', 'WAR_TAX'] as TaxPolicy[]).map((pol) => {
                    const active = player.taxPolicy === pol;
                    return (
                      <button
                        key={pol}
                        type="button"
                        onClick={() => onSetTaxPolicy(pol)}
                        className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#E5A93C] text-[#09111E]'
                            : 'text-slate-300 hover:text-white hover:bg-slate-800'
                        }`}
                      >
                        {TAX_POLICIES[pol].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Cashflow Ledger */}
              <div className="space-y-1 py-2 border-y border-slate-800 text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span>Realm Land Tax</span>
                  <span className="font-mono-num text-emerald-400">
                    +{player.taxGoldPerSec.toFixed(1)}g/s
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>
                    Economic Landmarks ({player.controlledNodesCount}/{player.totalNodesCount})
                  </span>
                  <span className="font-mono-num text-[#FCD34D]">
                    +{player.nodeGoldPerSec.toFixed(1)}g/s
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>
                    Towns ({player.marketCount} Mkt · {player.granaryCount} Grn · {player.mintCount} Mnt)
                  </span>
                  <span className="font-mono-num text-[#FCD34D]">
                    +{player.townGoldPerSec.toFixed(1)}g/s
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Caravans & Sea Convoys</span>
                  <span className="font-mono-num text-sky-300">
                    +{player.caravanIncomePerMin}/m · +{player.seaTradeIncomePerMin}/m
                  </span>
                </div>
                {player.upkeepPerSec > 0 && (
                  <div className="flex justify-between text-slate-400">
                    <span>Regiment Upkeep ({player.regimentCount})</span>
                    <span className="font-mono-num text-orange-300">
                      -{player.upkeepPerSec.toFixed(1)}g/s
                    </span>
                  </div>
                )}
                {player.debtPerSec > 0 && (
                  <div className="flex justify-between text-red-300">
                    <span>
                      War Bond Debt ({player.warBondStacks}/{WAR_BOND_MAX_STACKS} ·{' '}
                      {Math.ceil(player.warBondDebtSec)}s)
                    </span>
                    <span className="font-mono-num text-red-400">
                      -{player.debtPerSec.toFixed(1)}g/s
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-white pt-1 border-t border-slate-800/80">
                  <span>Net Treasury Flow</span>
                  <span
                    className={`font-mono-num ${
                      player.netGoldPerSec >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {player.netGoldPerSec >= 0 ? '+' : ''}
                    {player.netGoldPerSec.toFixed(1)}g/s
                  </span>
                </div>
              </div>

              {/* Active Fiscal Decrees */}
              <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                <button
                  type="button"
                  disabled={player.gold < MERCENARY_LEVY_COST || player.troops >= player.maxTroops - 20}
                  onClick={onLevyMercenaries}
                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/50 rounded hover:bg-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  Levy +{MERCENARY_LEVY_TROOPS} ({MERCENARY_LEVY_COST}g)
                </button>
                <button
                  type="button"
                  disabled={player.warBondStacks >= WAR_BOND_MAX_STACKS}
                  onClick={onIssueWarBond}
                  title={`Receive +${WAR_BOND_GRANT}g now; repay -${WAR_BOND_DEBT_PER_SEC}g/s for ${WAR_BOND_DURATION_SEC}s`}
                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#E5A93C]/20 text-[#FDE68A] border border-[#E5A93C]/60 rounded hover:bg-[#E5A93C]/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  War Bond +{WAR_BOND_GRANT}g
                </button>
              </div>
              <div className="text-[10px] text-slate-400 mt-1.5">
                Tip: Click any of your Towns or Capital on the map to commission a Market, Granary, or Mint.
              </div>
            </div>
          )}

          {/* Optional Kingdom Standings Drawer */}
          {standingsOpen && isPlaying && (
            <div className="pointer-events-auto w-[min(16rem,calc(100vw-16px))] px-3.5 py-2.5 bg-[#111827]/95 border border-slate-700/70 rounded-md shadow-lg">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-200">Realm Standings</span>
                <button
                  type="button"
                  onClick={() => setStandingsOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {hud.standings.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate font-medium" style={{ color: s.color }}>
                      {s.name}
                      {s.atWarWithPlayer && (
                        <span className="text-red-400 font-normal"> · War</span>
                      )}
                      {!s.atWarWithPlayer && s.declaringOnPlayer && (
                        <span className="text-amber-300 font-normal"> · Declaring</span>
                      )}
                      {s.hasAllianceWithPlayer && (
                        <span className="text-emerald-300 font-normal"> · Ally</span>
                      )}
                      {!s.hasAllianceWithPlayer && s.hasPactWithPlayer && (
                        <span className="text-emerald-400 font-normal"> · Pact</span>
                      )}
                      {s.pactBreaking && (
                        <span className="text-red-400 font-normal"> · Breaking</span>
                      )}
                    </span>
                    <span className="font-mono-num text-slate-300 shrink-0">
                      {s.landPct.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* DEDICATED OPTIONAL INTERACTIVE TUTORIAL PANEL */}
          {hud.isTutorialMode && (
            <div className="pointer-events-auto w-[min(348px,calc(100vw-16px))] px-3.5 sm:px-4 py-3 sm:py-3.5 bg-[#0F1B2E]/96 border border-sky-400/55 rounded-md shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <GraduationCap className="w-4 h-4" />
                  <span>
                    {tutorialComplete
                      ? 'Tutorial Complete'
                      : `Interactive Tutorial · Step ${completedCount + 1}/${TUTORIAL_STEPS.length}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onExitTutorialToFreePlay}
                  className="text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Skip Tutorial
                </button>
              </div>

              <div className="grid grid-cols-10 gap-1 mb-3">
                {TUTORIAL_STEPS.map((st) => (
                  <div
                    key={st.key}
                    className={`h-1 rounded-full ${
                      hud.milestones[st.key]
                        ? 'bg-emerald-400'
                        : currentTutStep?.key === st.key
                          ? 'bg-sky-400'
                          : 'bg-slate-700'
                    }`}
                  />
                ))}
              </div>

              {tutorialComplete ? (
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300 mb-1">
                    <Check className="w-4 h-4" />
                    <span>You have mastered the Atlas!</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed mb-3">
                    You know how to plot Corridors, station Garrisons, drop Outposts, run caravans,
                    and command naval ports.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onStartFullCampaign}
                      className="flex-1 px-3 py-1.5 text-xs font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Start Full Campaign
                    </button>
                    <button
                      type="button"
                      onClick={onExitTutorialToFreePlay}
                      className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Keep Playing
                    </button>
                  </div>
                </div>
              ) : (
                currentTutStep && (
                  <div>
                    <div className="text-sm font-semibold text-white mb-1">
                      {currentTutStep.title}
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {currentTutStep.instruction}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                      {currentTutStep.hint}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => onSkipTutorialStep(currentTutStep.key)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        <SkipForward className="w-3 h-3" />
                        <span>Skip Step</span>
                      </button>
                      <button
                        type="button"
                        onClick={onExitTutorialToFreePlay}
                        className="text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
                      >
                        Skip All → Free Play
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* Top-Right Utility Controls & Active Pacts Rail */}
        <div className="relative flex flex-col items-end pointer-events-none shrink-0">
          {/* Compact Phone Top-Right Bar: Council + Pause + Overflow Menu */}
          <div className="flex sm:hidden pointer-events-auto items-center gap-1 bg-[#111827]/95 border border-slate-700/70 rounded-md p-1 shadow-lg shadow-black/35">
            {isPlaying && player && (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onOpenCouncil();
                }}
                className="relative inline-flex items-center justify-center w-8 h-7 text-amber-200 bg-amber-500/12 border border-amber-500/35 rounded cursor-pointer"
                aria-label="Statecraft Council"
              >
                <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
                {(player.policySlots > player.activePolicies.length || player.stability < 45) && (
                  <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
                )}
              </button>
            )}

            {isPlaying && (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onTogglePause();
                }}
                className="inline-flex items-center justify-center w-8 h-7 text-slate-200 hover:bg-slate-800 rounded cursor-pointer"
                aria-label={hud.phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
              >
                {hud.phase === 'PAUSED' ? (
                  <Play className="w-3.5 h-3.5 text-[#E5A93C]" />
                ) : (
                  <Pause className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              className={`inline-flex items-center justify-center w-8 h-7 rounded cursor-pointer ${
                mobileMoreOpen
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                  : 'text-slate-200 hover:bg-slate-800'
              }`}
              aria-label="More options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop & Tablet Top-Right Utility Controls */}
          <div className="hidden sm:flex pointer-events-auto items-center gap-1.5 bg-[#111827]/95 border border-slate-700/70 rounded-md p-1 shadow-lg shadow-black/35">
            {vaultUnlocked && (
              <button
                type="button"
                onClick={onToggleVault}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  vaultOpen
                    ? 'bg-[#E5A93C] text-[#09111E]'
                    : 'bg-[#E5A93C]/15 text-[#FDE68A] hover:bg-[#E5A93C]/25'
                }`}
                title="Toggle Sovereign Vault (~)"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Vault</span>
              </button>
            )}

            {isPlaying && player && (
              <button
                type="button"
                onClick={() => onOpenCouncil()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-amber-200 bg-amber-500/12 border border-amber-500/35 hover:bg-amber-500/22 rounded transition-colors cursor-pointer whitespace-nowrap"
                title="Open Imperial Statecraft Council (C): Tech Tree, Civics, Policies, Diplomacy & Legacy Paths"
              >
                <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
                <span>Council</span>
                <span className="font-mono-num text-[10px] text-amber-300/90">
                  {hud.completedLegacyCount}/4
                </span>
              </button>
            )}

            {isPlaying && !hud.isTutorialMode && (
              <button
                type="button"
                onClick={onOpenSaveLoad}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                title="Save or Load Campaign Progress"
              >
                <Save className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span className="hidden md:inline">Save</span>
              </button>
            )}

            {/* Live Vector Resolution Popover Button */}
            <button
              type="button"
              onClick={() => setGfxOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                gfxOpen
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                  : 'text-slate-200 hover:text-white hover:bg-slate-800'
              }`}
              title={`Vector Map Resolution: ${activeGfx.label} — adjust for smoother performance on weaker devices`}
              aria-label="Vector map resolution settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden md:inline font-mono-num text-[11px]">{activeGfx.shortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenGuide('rules')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
              title="Open QoL & Rules Guide (G)"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Guide</span>
            </button>

            {isPlaying && (
              <>
                <button
                  type="button"
                  onClick={onToggleSpeed}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono-num font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    simSpeed !== 1
                      ? 'bg-[#E5A93C]/20 text-[#E5A93C]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                  title="Cycle simulation speed (1x / 2x / 3x)"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>{simSpeed}x</span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePause}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                  title="Pause / Resume (Space or Esc)"
                >
                  {hud.phase === 'PAUSED' ? (
                    <Play className="w-3.5 h-3.5 text-[#E5A93C]" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                  <span>{hud.phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Toggle audio (M)"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Right-Anchored Dropdowns & Rail Cards (out of flex-row flow so opening never clips off-screen) */}
          <div className="absolute right-0 top-full mt-1.5 sm:mt-2 flex flex-col items-end gap-1.5 sm:gap-2 pointer-events-none z-30">
            {/* Mobile Overflow Menu Popover */}
            {mobileMoreOpen && (
              <div className="sm:hidden pointer-events-auto w-[min(15rem,calc(100vw-16px))] max-h-[calc(100dvh-76px)] overflow-y-auto bg-[#111827]/96 border border-slate-700/80 rounded-md p-2.5 shadow-2xl space-y-2 text-xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <span className="font-mono-num text-[11px] font-semibold" style={{ color: hud.calendar.seasonAccent }}>
                    {hud.calendar.year} · {hud.calendar.seasonShort}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMoreOpen(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close menu"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

              {/* Speed & Quick Actions Icons */}
              <div className="grid grid-cols-4 gap-1">
                {isPlaying && (
                  <button
                    type="button"
                    onClick={onToggleSpeed}
                    className={`flex flex-col items-center justify-center py-1.5 rounded border text-[10px] font-mono-num font-semibold cursor-pointer ${
                      simSpeed !== 1
                        ? 'bg-[#E5A93C]/20 border-[#E5A93C]/50 text-[#E5A93C]'
                        : 'bg-slate-800/80 border-slate-700 text-slate-200'
                    }`}
                  >
                    <FastForward className="w-3.5 h-3.5 mb-0.5" />
                    <span>{simSpeed}x</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onOpenGuide('rules');
                  }}
                  className="flex flex-col items-center justify-center py-1.5 rounded border border-slate-700 bg-slate-800/80 text-slate-200 text-[10px] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#E5A93C] mb-0.5" />
                  <span>Guide</span>
                </button>

                {isPlaying && !hud.isTutorialMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      onOpenSaveLoad();
                    }}
                    className="flex flex-col items-center justify-center py-1.5 rounded border border-slate-700 bg-slate-800/80 text-slate-200 text-[10px] cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#E5A93C] mb-0.5" />
                    <span>Save</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleMute}
                  className="flex flex-col items-center justify-center py-1.5 rounded border border-slate-700 bg-slate-800/80 text-slate-200 text-[10px] cursor-pointer"
                >
                  {muted ? (
                    <VolumeX className="w-3.5 h-3.5 mb-0.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-300 mb-0.5" />
                  )}
                  <span>{muted ? 'Muted' : 'Audio'}</span>
                </button>
              </div>

              {isPlaying && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setStandingsOpen((v) => !v);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded border border-slate-700 bg-slate-800/70 text-[11px] text-slate-200 cursor-pointer"
                  >
                    <Crown className="w-3 h-3 text-[#E5A93C]" />
                    <span>Realms</span>
                  </button>
                  {vaultUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        onToggleVault();
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded border border-[#E5A93C]/60 bg-[#E5A93C]/15 text-[11px] font-semibold text-[#FDE68A] cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Vault</span>
                    </button>
                  )}
                </div>
              )}

              {/* Resolution Preset Selector */}
              <div className="pt-1 border-t border-slate-800">
                <div className="text-[10px] text-slate-400 mb-1">Vector Resolution</div>
                <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#09111E] border border-slate-700/70 rounded">
                  {GRAPHICS_RESOLUTIONS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectGraphicsResolution(preset.id)}
                      className={`py-1 text-[10px] font-semibold rounded cursor-pointer ${
                        graphicsResolution === preset.id
                          ? 'bg-sky-400 text-[#09111E]'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Live Vector Resolution Popover */}
          {gfxOpen && (
            <div className="pointer-events-auto w-[min(276px,calc(100vw-16px))] max-h-[calc(100dvh-76px)] overflow-y-auto bg-[#111827]/96 border border-sky-400/50 rounded-md p-3 shadow-xl text-xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 font-semibold text-sky-200">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                  <span>Vector Map Resolution</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGfxOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close resolution settings"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#09111E] border border-slate-700/70 rounded">
                {GRAPHICS_RESOLUTIONS.map((preset) => {
                  const active = graphicsResolution === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectGraphicsResolution(preset.id)}
                      className={`py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-sky-400 text-[#09111E]'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-300 mt-2 leading-snug">
                <span className="font-semibold text-white">{activeGfx.label}:</span>{' '}
                {activeGfx.summary}
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Lower resolution improves frame rate on phones and older laptops while keeping crisp vector coastlines.
              </p>
            </div>
          )}

          {(hud.pacts.length > 0 ||
            hud.alliances.length > 0 ||
            hud.wars.length > 0 ||
            hud.coalitions.some((c) => c.targetRealmId === 1)) && (
            <div className="pointer-events-auto w-[min(17.5rem,calc(100vw-16px))] max-h-[42vh] overflow-y-auto bg-[#111827]/95 border border-slate-700/70 rounded-md px-3 py-2.5 shadow-lg space-y-2.5">
              {hud.coalitions
                .filter((c) => c.targetRealmId === 1)
                .map((c) => (
                  <div
                    key={`coal-${c.id}`}
                    className="px-2 py-1.5 rounded bg-red-950/60 border border-red-500/50 text-[11px]"
                  >
                    <div className="font-semibold text-red-300">
                      Coalition Against You ({c.threatScore} threat)
                    </div>
                    <div className="text-slate-300 truncate">{c.memberNames.join(', ')}</div>
                  </div>
                ))}

              {hud.wars.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-red-300">Active Wars</div>
                  {hud.wars.map((w) => (
                    <div
                      key={`war-${w.otherId}`}
                      className="flex items-center justify-between gap-2 pb-1.5 last:pb-0 border-b last:border-b-0 border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: w.otherColor }}>
                          {w.otherName}
                        </div>
                        <div className="text-[11px] font-mono-num">
                          {w.state === 'DECLARED' ? (
                            <span className="text-amber-300 font-semibold">
                              WAR IN {Math.ceil(w.countdownSec)}s
                            </span>
                          ) : (
                            <span className="text-red-300">
                              WAR · Exh {w.warExhaustion}% / Enemy {w.enemyWarExhaustion}%
                            </span>
                          )}
                        </div>
                      </div>
                      {w.state === 'WAR' && (
                        <button
                          type="button"
                          onClick={() => onSueForPeace(w.otherId)}
                          className="px-2 py-1 text-[11px] font-medium text-sky-300 border border-sky-500/40 rounded hover:bg-sky-500/15 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Sue Peace
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {hud.alliances.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-emerald-300">
                    Military Alliances
                  </div>
                  {hud.alliances.map((a) => (
                    <div
                      key={`ally-${a.id}`}
                      className="flex items-center justify-between gap-2 pb-1.5 last:pb-0 border-b last:border-b-0 border-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: a.otherColor }}>
                          {a.otherName}
                        </div>
                        <div className="text-[11px] font-mono-num">
                          {a.status === 'ACTIVE' ? (
                            <span className="text-emerald-300">Allied · Mutual Defense</span>
                          ) : (
                            <span className="text-red-400 font-semibold">
                              {a.brokenByOther ? 'ALLY BREAKING' : 'BREAKING'} · {Math.ceil(a.breakCountdown)}s
                            </span>
                          )}
                        </div>
                      </div>
                      {a.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => onBreakAlliance(a.id)}
                          className="px-2 py-1 text-[11px] font-medium text-red-300 border border-red-500/40 rounded hover:bg-red-500/15 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Break ({PACT_BREAK_WARNING_SEC}s)
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {hud.pacts.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">Diplomatic Pacts</div>
                  {hud.pacts.map((p) => (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 pb-1.5 last:pb-0 border-b last:border-b-0 border-slate-800 ${
                        p.status === 'BREAKING' ? 'text-red-300' : 'text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate" style={{ color: p.otherColor }}>
                          {p.otherName}
                        </div>
                        <div className="text-[11px] font-mono-num">
                          {p.status === 'ACTIVE' ? (
                            <span className={p.expiringSoon ? 'text-amber-300 font-semibold' : 'text-emerald-400'}>
                              Pact · {formatClock(p.remainingSec)}
                            </span>
                          ) : (
                            <span className="text-red-400 font-semibold">
                              {p.brokenByOther ? 'BETRAYAL' : 'BREAKING'} · {Math.ceil(p.breakCountdown)}s
                            </span>
                          )}
                        </div>
                      </div>
                      {p.status === 'ACTIVE' && (
                        <div className="flex items-center gap-1 shrink-0">
                          {p.expiringSoon && (
                            <button
                              type="button"
                              onClick={() => onRenewPact(p.otherId)}
                              className="px-2 py-1 text-[11px] font-medium text-emerald-300 border border-emerald-500/50 rounded hover:bg-emerald-500/15 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Renew
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onBreakPact(p.id)}
                            className="px-2 py-1 text-[11px] font-medium text-red-300 border border-red-500/40 rounded hover:bg-red-500/15 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Break ({PACT_BREAK_WARNING_SEC}s)
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Floating Royal Dispatch (Civ VII-style Historical Narrative Choice) */}
          {isPlaying && hud.activeEvent && (
            <div className="pointer-events-auto w-[min(20rem,calc(100vw-16px))] max-h-[calc(100dvh-84px)] overflow-y-auto bg-[#0F172A]/96 border border-amber-400/70 rounded-lg p-3 sm:p-3.5 shadow-2xl shadow-black/70 space-y-2 sm:space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                    <span>Royal Dispatch · {hud.activeEvent.yearLabel}</span>
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5 leading-snug">
                    {hud.activeEvent.title}
                  </div>
                  <div className="text-[11px] text-slate-400">{hud.activeEvent.subtitle}</div>
                </div>
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">{hud.activeEvent.body}</p>

              <div className="space-y-1.5 pt-1">
                {hud.activeEvent.choices.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onResolveEvent(ch.id)}
                    className="w-full text-left px-3 py-2 rounded border border-slate-700/90 bg-slate-900/90 hover:border-amber-400/75 hover:bg-amber-500/12 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-amber-100">{ch.label}</div>
                    <div className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                      {ch.effectText}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Floating Diplomatic Dispatch (Peace offers, pact renewals, coalition & intent warnings) */}
          {isPlaying && !hud.activeEvent && hud.diplomaticDispatch && (
            <div className="pointer-events-auto w-[min(20rem,calc(100vw-16px))] max-h-[calc(100dvh-84px)] overflow-y-auto bg-[#0F172A]/96 border border-sky-400/70 rounded-lg p-3 sm:p-3.5 shadow-2xl shadow-black/70 space-y-2 sm:space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                    <Handshake className="w-3.5 h-3.5 text-sky-400" />
                    <span>Diplomatic Dispatch</span>
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5 leading-snug">
                    {hud.diplomaticDispatch.title}
                  </div>
                  <div className="text-[11px] text-slate-400">{hud.diplomaticDispatch.subtitle}</div>
                </div>
                <ScrollText className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">{hud.diplomaticDispatch.body}</p>

              <div className="space-y-1.5 pt-1">
                {hud.diplomaticDispatch.choices.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onResolveDiplomaticDispatch(hud.diplomaticDispatch!.uid, ch.id)}
                    className="w-full text-left px-3 py-2 rounded border border-slate-700/90 bg-slate-900/90 hover:border-sky-400/75 hover:bg-sky-500/12 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-sky-100">{ch.label}</div>
                    <div className="text-[11px] font-mono-num text-slate-300 mt-0.5">
                      {ch.effectText}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isPlaying && (
            <div className="hidden lg:flex items-center gap-3 px-3 py-1.5 bg-[#111827]/88 border border-slate-700/60 rounded text-[11px] text-slate-400">
              <span>Timber +25%</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-200">Highlands +50%</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">Garrison +35%</span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300">Fort +65%</span>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Live Event Alert Toast */}
      {hud.recentAlert && isPlaying && (
        <div
          key={hud.recentAlert.id}
          className="fixed top-20 left-1/2 -translate-x-1/2 pointer-events-none z-20"
        >
          <div
            className={`px-4 py-1.5 rounded-md border text-xs font-medium bg-[#111827]/95 shadow-lg whitespace-nowrap ${
              hud.recentAlert.tone === 'crimson'
                ? 'border-red-500/70 text-red-200'
                : hud.recentAlert.tone === 'gold'
                  ? 'border-[#E5A93C]/70 text-[#FDE68A]'
                  : hud.recentAlert.tone === 'emerald'
                    ? 'border-emerald-500/70 text-emerald-200'
                    : 'border-sky-500/70 text-sky-200'
            }`}
          >
            {hud.recentAlert.text}
          </div>
        </div>
      )}

      {/* LIVE BATTLE ODDS / FOUNDING / BUILD CURSOR TOOLTIP */}
      {hoverInfo && tooltipStyle && (
        <div className="fixed z-20 pointer-events-none w-64" style={tooltipStyle}>
          {hoverInfo.founding && (
            <div
              className={`px-3 py-2.5 bg-[#111827]/95 border rounded-md shadow-xl ${
                hoverInfo.founding.valid ? 'border-[#E5A93C]/70' : 'border-red-500/60'
              }`}
            >
              <div className="text-xs font-semibold text-white">
                {hoverInfo.founding.valid
                  ? `Found Capital · ${hoverInfo.founding.terrainLabel}`
                  : hoverInfo.founding.terrainLabel}
              </div>
              {hoverInfo.founding.valid && (
                <div className="mt-1 space-y-0.5 text-[11px] text-slate-300">
                  <div>{hoverInfo.founding.openSpaceRating}</div>
                  <div className="text-slate-400">
                    {[
                      hoverInfo.founding.hasCoastNearby ? 'Coastal Port access' : 'Inland',
                      hoverInfo.founding.hasHighlandsNearby ? 'Highland ridge nearby' : null,
                      hoverInfo.founding.hasForestNearby ? 'Timber cover' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              )}
            </div>
          )}

          {hoverInfo.entityTip && (
            <div
              className={`px-3 py-2 bg-[#111827]/96 border rounded-md shadow-xl ${
                hoverInfo.entityTip.tone === 'gold'
                  ? 'border-[#E5A93C]/75'
                  : hoverInfo.entityTip.tone === 'emerald'
                    ? 'border-emerald-400/70'
                    : hoverInfo.entityTip.tone === 'crimson'
                      ? 'border-red-400/70'
                      : 'border-sky-400/70'
              }`}
            >
              <div className="text-xs font-semibold text-white">{hoverInfo.entityTip.title}</div>
              <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                {hoverInfo.entityTip.subtitle}
              </div>
            </div>
          )}

          {hoverInfo.regimentMarch && (
            <div
              className={`px-3 py-2 bg-[#111827]/96 border rounded-md shadow-xl ${
                hoverInfo.regimentMarch.valid ? 'border-[#E5A93C]/75' : 'border-slate-600/80'
              }`}
            >
              <div className="text-xs font-semibold text-white">
                {hoverInfo.regimentMarch.valid
                  ? `March ${hoverInfo.regimentMarch.regimentName}`
                  : `${hoverInfo.regimentMarch.regimentName} · Open Sea`}
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                {hoverInfo.regimentMarch.valid
                  ? `Click to march to ${hoverInfo.regimentMarch.terrainLabel} · Right-click to deselect`
                  : 'Click sea or right-click to deselect regiment'}
              </div>
            </div>
          )}

          {hoverInfo.noBorderTarget && (
            <div className="px-3 py-2 bg-[#111827]/95 border border-sky-500/50 rounded-md shadow-xl">
              <div className="text-xs font-semibold text-white">
                {hoverInfo.noBorderTarget.name}
              </div>
              <div className="text-[11px] text-sky-300 mt-0.5 leading-snug">
                No shared land border — build a Coastal Port (8) to launch a naval invasion.
              </div>
            </div>
          )}

          {hoverInfo.musterStatus && (
            <div
              className={`px-3 py-2 bg-[#111827]/95 border rounded-md shadow-xl ${
                hoverInfo.musterStatus.ok ? 'border-sky-400/70' : 'border-red-500/60'
              }`}
            >
              <div className="text-xs font-semibold text-white">
                Muster {REGIMENT_SPECS[hoverInfo.musterStatus.unitClass].label} (
                {REGIMENT_SPECS[hoverInfo.musterStatus.unitClass].goldCost}g +{' '}
                {Math.round(allocationPct * 100)}% troops)
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  hoverInfo.musterStatus.ok ? 'text-sky-300' : 'text-red-300'
                }`}
              >
                {hoverInfo.musterStatus.ok
                  ? REGIMENT_SPECS[hoverInfo.musterStatus.unitClass].summary
                  : hoverInfo.musterStatus.reason}
              </div>
            </div>
          )}

          {hoverInfo.buildStatus && (
            <div
              className={`px-3 py-2 bg-[#111827]/95 border rounded-md shadow-xl ${
                hoverInfo.buildStatus.ok ? 'border-emerald-500/70' : 'border-red-500/60'
              }`}
            >
              <div className="text-xs font-semibold text-white">
                {hoverInfo.buildStatus.mode === 'GARRISON'
                  ? `Station Garrison (${STRUCTURE_COSTS.GARRISON}g + ${Math.round(allocationPct * 100)}% troops)`
                  : hoverInfo.buildStatus.mode === 'OUTPOST'
                    ? `Deploy Supply Outpost (${STRUCTURE_COSTS.OUTPOST}g · 2m)`
                    : hoverInfo.buildStatus.mode === 'TOWN'
                      ? `Place Town (${STRUCTURE_COSTS.TOWN}g)`
                      : hoverInfo.buildStatus.mode === 'FORT'
                        ? `Build Border Fort (${STRUCTURE_COSTS.FORT}g)`
                        : `Build Coastal Port (${STRUCTURE_COSTS.PORT}g)`}
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  hoverInfo.buildStatus.ok ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                {hoverInfo.buildStatus.ok
                  ? hoverInfo.buildStatus.mode === 'GARRISON'
                    ? 'Valid — entrenched regiment (+35% def) shields this front'
                    : hoverInfo.buildStatus.mode === 'OUTPOST'
                      ? 'Valid — forward Supply Depot +25% nearby attack for 2 minutes'
                      : hoverInfo.buildStatus.mode === 'FORT'
                        ? 'Valid — permanent +65% garrison defense ring'
                        : hoverInfo.buildStatus.mode === 'PORT'
                          ? 'Valid shoreline — unlocks naval rally lanes'
                          : 'Valid — boosts cap, dispatches caravans & supplies Regiments'
                  : hoverInfo.buildStatus.reason}
              </div>
            </div>
          )}

          {hoverInfo.odds && (
            <div
              className={`px-3 py-2.5 bg-[#111827]/96 border rounded-md shadow-xl ${
                VERDICT_META[hoverInfo.odds.verdict].borderClass
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">
                  {hoverInfo.odds.targetName}
                </span>
                <span className="font-mono-num text-[11px] text-slate-300 shrink-0">
                  {hoverInfo.odds.estimatedRatioText}
                </span>
              </div>

              <div
                className={`text-[11px] font-bold tracking-wide mt-0.5 ${
                  VERDICT_META[hoverInfo.odds.verdict].colorClass
                }`}
              >
                {VERDICT_META[hoverInfo.odds.verdict].label}
              </div>

              {hoverInfo.odds.pactWarningText ? (
                <div className="text-[11px] text-slate-300 mt-1.5 leading-snug">
                  {hoverInfo.odds.pactWarningText}
                </div>
              ) : (
                <div className="mt-1.5 pt-1.5 border-t border-slate-800 space-y-1 text-[11px]">
                  <div className="flex justify-between text-slate-300">
                    <span>Your Push</span>
                    <span className="font-mono-num text-white">
                      {formatCompact(hoverInfo.odds.committedTroops)} troops
                    </span>
                  </div>
                  {(hoverInfo.odds.attackerCorridorBonusPct > 0 ||
                    hoverInfo.odds.attackerOutpostBonusPct > 0) && (
                    <div className="flex justify-between text-[#E5A93C]">
                      <span>Tactical Boost</span>
                      <span className="font-mono-num font-semibold">
                        {[
                          hoverInfo.odds.attackerCorridorBonusPct > 0
                            ? `Corridor +${hoverInfo.odds.attackerCorridorBonusPct}%`
                            : null,
                          hoverInfo.odds.attackerOutpostBonusPct > 0
                            ? `Outpost +${hoverInfo.odds.attackerOutpostBonusPct}%`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                  {hoverInfo.odds.targetOwnerId > 0 && (
                    <div className="flex justify-between text-slate-300">
                      <span>Est. Front Defense</span>
                      <span className="font-mono-num text-slate-200">
                        {formatCompact(hoverInfo.odds.defenderLocalStrength)} eff.
                      </span>
                    </div>
                  )}
                  {hoverInfo.odds.garrisonTroopsBlocking > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Enemy Garrison</span>
                      <span className="font-mono-num">
                        {hoverInfo.odds.garrisonTroopsBlocking} (+35% def)
                      </span>
                    </div>
                  )}
                  {hoverInfo.odds.enemyRegimentTroops > 0 && (
                    <div className="flex justify-between text-orange-300">
                      <span>Enemy Field Armies</span>
                      <span className="font-mono-num">
                        {hoverInfo.odds.enemyRegimentTroops} active
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-400">
                    <span>Terrain & Fort</span>
                    <span className="font-mono-num text-slate-200">
                      {hoverInfo.odds.terrainLabel}
                      {hoverInfo.odds.terrainDefensePct > 0
                        ? ` +${hoverInfo.odds.terrainDefensePct}%`
                        : ''}
                      {hoverInfo.odds.fortDefensePct > 0
                        ? ` · Fort +${hoverInfo.odds.fortDefensePct}%`
                        : ''}
                    </span>
                  </div>
                  {hoverInfo.odds.canRaidCaravan && (
                    <div className="text-[#E5A93C] font-semibold pt-0.5">
                      Enemy Caravan in raid range — push to loot gold!
                    </div>
                  )}
                </div>
              )}
              {(hoverInfo.odds.aiIntentNote || hoverInfo.odds.grudgeNote) && (
                <div className="mt-1.5 pt-1.5 border-t border-slate-800 space-y-0.5 text-[11px]">
                  {hoverInfo.odds.aiIntentNote && (
                    <div className="text-sky-300 leading-snug">{hoverInfo.odds.aiIntentNote}</div>
                  )}
                  {hoverInfo.odds.grudgeNote && (
                    <div className="text-red-300 leading-snug">{hoverInfo.odds.grudgeNote}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* BOTTOM COMMAND DECK */}
      {isPlaying && player && (
        <div className="fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] sm:bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 sm:gap-2 pointer-events-none w-[calc(100vw-12px)] sm:w-auto max-w-[98vw]">
          {/* Muster Field Regiment Class Selector Strip */}
          {commandMode === 'MUSTER' && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-2 px-3 sm:px-3.5 py-2 bg-[#0F1B2E]/96 border border-sky-400/65 rounded-md shadow-xl text-xs">
              <span className="text-sky-300 font-semibold flex items-center gap-1.5 mr-1">
                <Users className="w-3.5 h-3.5" />
                <span>Muster Class:</span>
              </span>
              {(['VANGUARD', 'CAVALRY', 'SIEGE'] as RegimentClass[]).map((cls) => {
                const spec = REGIMENT_SPECS[cls];
                const active = musterClass === cls;
                const unaffordable = player.gold < spec.goldCost;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => onSetMusterClass(cls)}
                    onMouseEnter={() => setHoveredTip(spec.summary)}
                    onMouseLeave={() => setHoveredTip(null)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-sky-400 text-[#09111E]'
                        : unaffordable
                          ? 'bg-slate-800/60 text-slate-500'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <span className="font-mono-num text-[10px] opacity-80">{spec.shortTag}</span>
                    <span>{spec.label}</span>
                    <span
                      className={`font-mono-num text-[10px] ${
                        active ? 'text-[#09111E]/85' : 'text-[#E5A93C]'
                      }`}
                    >
                      {spec.goldCost}g
                    </span>
                  </button>
                );
              })}
              <span className="text-[11px] text-slate-400 hidden xl:inline ml-1">
                Click owned land to deploy ({Math.round(allocationPct * 100)}% reserve)
              </span>
            </div>
          )}

          {/* Selected Field Regiment(s) Command Strip (Single or Multi-Select Group!) */}
          {hud.selectedRegiments.length > 0 && hud.selectedRegiment && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#0E1A2D]/96 border border-[#E5A93C]/70 rounded-md shadow-xl text-xs">
              {hud.selectedRegiments.length === 1 ? (
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 bg-sky-500/20 text-sky-300 border border-sky-400/40 rounded">
                    {REGIMENT_SPECS[hud.selectedRegiment.unitClass].shortTag}
                  </span>
                  <span className="hidden sm:inline font-semibold text-white">{hud.selectedRegiment.name}</span>
                  <span className="font-mono-num text-slate-200">
                    {hud.selectedRegiment.troops}/{hud.selectedRegiment.maxTroops}
                  </span>
                  <span
                    className={`font-mono-num text-[11px] ${
                      hud.selectedRegiment.morale > 60
                        ? 'text-emerald-300'
                        : hud.selectedRegiment.morale > 30
                          ? 'text-amber-300'
                          : 'text-red-400 font-semibold'
                    }`}
                  >
                    <span className="hidden sm:inline">Morale </span>
                    {hud.selectedRegiment.morale}%
                  </span>
                  <span
                    className={`hidden sm:inline text-[11px] font-medium ${
                      hud.selectedRegiment.supply === 'CUT_OFF'
                        ? 'text-red-400 font-semibold'
                        : hud.selectedRegiment.supply === 'STRETCHED'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {hud.selectedRegiment.supply === 'CUT_OFF'
                      ? 'CUT OFF'
                      : hud.selectedRegiment.supply === 'STRETCHED'
                        ? 'Stretched Supply'
                        : 'Supplied'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 bg-[#E5A93C]/20 text-[#FDE68A] border border-[#E5A93C]/50 rounded">
                    GROUP ×{hud.selectedRegiments.length}
                  </span>
                  <span className="font-semibold text-white">
                    {hud.selectedRegiments.length} Regiments
                  </span>
                  <span className="font-mono-num text-slate-200">
                    {formatCompact(
                      hud.selectedRegiments.reduce((sum, r) => sum + r.troops, 0)
                    )}{' '}
                    troops
                  </span>
                  <span className="font-mono-num text-[11px] text-emerald-300">
                    Avg Morale{' '}
                    {Math.round(
                      hud.selectedRegiments.reduce((sum, r) => sum + r.morale, 0) /
                        hud.selectedRegiments.length
                    )}
                    %
                  </span>
                </div>
              )}

              <div className="h-4 w-px bg-slate-700 hidden sm:block" />

              {/* Stance Toggles */}
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'ASSAULT' as RegimentStance, label: 'Assault' },
                    { id: 'ENTRENCH' as RegimentStance, label: 'Entrench (+45%)' },
                    { id: 'RAID' as RegimentStance, label: 'Raid' },
                  ] as const
                ).map((st) => {
                  const allMatch = hud.selectedRegiments.every((r) => r.stance === st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onSetRegimentStance(st.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                        allMatch
                          ? 'bg-[#E5A93C] text-[#09111E]'
                          : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={hud.selectedRegiments.every((r) => r.supply === 'CUT_OFF')}
                onClick={onReinforceRegiment}
                className="px-2 py-1 text-[11px] font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/50 rounded hover:bg-sky-500/30 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {hud.selectedRegiments.length > 1 ? 'Reinforce All' : 'Reinforce'}
              </button>
              <button
                type="button"
                onClick={onDisbandRegiment}
                className="px-2 py-1 text-[11px] font-medium text-slate-300 border border-slate-600 rounded hover:text-white hover:border-slate-400 cursor-pointer whitespace-nowrap"
              >
                {hud.selectedRegiments.length > 1 ? 'Disband All' : 'Disband'}
              </button>
              {player.regimentCount > hud.selectedRegiments.length && (
                <button
                  type="button"
                  onClick={onSelectAllRegiments}
                  className="px-2 py-1 text-[11px] font-medium text-[#FDE68A] border border-[#E5A93C]/40 rounded hover:bg-[#E5A93C]/15 cursor-pointer whitespace-nowrap"
                  title="Select all player Regiments (Shift+A)"
                >
                  All ({player.regimentCount})
                </button>
              )}
              <span className="text-[11px] text-slate-400 hidden xl:inline">
                Click map to march · Shift+Drag box · Right-click deselect
              </span>
              <button
                type="button"
                onClick={onClearSelectedRegiment}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Deselect regiments"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Selected Town / Capital Specialization Strip */}
          {hud.selectedTown && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#1A160B]/96 border border-[#E5A93C]/70 rounded-md shadow-xl text-xs">
              <div className="flex items-center gap-1.5 text-[#FDE68A] font-semibold shrink-0">
                <Landmark className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span className="hidden sm:inline">{hud.selectedTown.type === 'CAPITAL' ? 'Royal Capital' : 'Town'}</span>
              </div>
              {hud.selectedTown.upgrade === 'NONE' ? (
                <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 shrink-0">
                  {(['MARKET', 'GRANARY', 'MINT'] as Array<Exclude<TownUpgrade, 'NONE'>>).map(
                    (upg) => {
                      const spec = TOWN_UPGRADES[upg];
                      const cantAfford = player.gold < spec.cost;
                      return (
                        <button
                          key={upg}
                          type="button"
                          disabled={cantAfford}
                          onClick={() => onUpgradeTown(hud.selectedTown!.id, upg)}
                          onMouseEnter={() => setHoveredTip(`${spec.label}: ${spec.summary}`)}
                          onMouseLeave={() => setHoveredTip(null)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                            cantAfford
                              ? 'bg-slate-800/60 border-slate-700 text-slate-500 cursor-not-allowed'
                              : upg === 'MARKET'
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                                : upg === 'GRANARY'
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
                                  : 'bg-[#E5A93C]/20 border-[#E5A93C]/70 text-[#FDE68A] hover:bg-[#E5A93C]/30'
                          }`}
                        >
                          <span>{spec.label}</span>
                          <span className="font-mono-num text-[10px] opacity-90">{spec.cost}g</span>
                        </button>
                      );
                    }
                  )}
                </div>
              ) : (
                <span className="text-slate-200">
                  <span className="font-semibold text-[#E5A93C]">
                    {TOWN_UPGRADES[hud.selectedTown.upgrade].label}
                  </span>{' '}
                  · {TOWN_UPGRADES[hud.selectedTown.upgrade].summary}
                </span>
              )}
              <button
                type="button"
                onClick={onClearSelectedTown}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Deselect town"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Corridor Mode Helper Strip */}
          {commandMode === 'CORRIDOR' && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#1B1810]/96 border border-[#E5A93C]/65 rounded-md shadow-xl text-xs">
              <div className="flex items-center gap-1.5 text-[#E5A93C] font-semibold shrink-0">
                <Route className="w-3.5 h-3.5" />
                <span>
                  <span className="sm:hidden">Corridors </span>
                  <span className="hidden sm:inline">Assault Corridors </span>
                  ({player.corridorCount}/{MAX_CORRIDORS_PER_REALM})
                </span>
              </div>
              <span className="hidden sm:inline text-slate-300">
                Drag from owned land toward a target to plot a +18% blitz lane · Click a corridor to clear it.
              </span>
              {player.corridorCount > 0 && (
                <button
                  type="button"
                  onClick={onClearCorridors}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-300 border border-red-500/40 rounded hover:bg-red-500/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              )}
            </div>
          )}

          {/* Selected Forward Garrison(s) Strip (Single or Multi-Select Group!) */}
          {hud.selectedGarrisons.length > 0 && hud.selectedGarrison && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#0D211E]/96 border border-emerald-400/60 rounded-md shadow-xl text-xs">
              <div className="flex items-center gap-1.5 text-emerald-300 font-semibold shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                {hud.selectedGarrisons.length === 1 ? (
                  <span>
                    <span className="hidden sm:inline">Garrison ·{' '}</span>
                    <span className="font-mono-num text-white">
                      {hud.selectedGarrison.stationedTroops}/{hud.selectedGarrison.maxStationed}
                    </span>
                  </span>
                ) : (
                  <span>
                    ×{hud.selectedGarrisons.length}{' '}
                    <span className="font-mono-num text-white">
                      {formatCompact(
                        hud.selectedGarrisons.reduce((sum, g) => sum + g.stationedTroops, 0)
                      )}
                    </span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onReinforceGarrison}
                className="px-2.5 py-1 font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 rounded hover:bg-emerald-500/30 transition-colors cursor-pointer whitespace-nowrap"
              >
                {hud.selectedGarrisons.length > 1
                  ? 'Reinforce All'
                  : `Reinforce (+${Math.round(allocationPct * 100)}%)`}
              </button>
              <button
                type="button"
                disabled={hud.selectedGarrisons.every((g) => g.stationedTroops < 50)}
                onClick={onSortieGarrison}
                className="px-2.5 py-1 font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                {hud.selectedGarrisons.length > 1 ? 'Sortie All [E]' : 'Launch Sortie [E]'}
              </button>
              <button
                type="button"
                onClick={onRecallGarrison}
                className="px-2.5 py-1 font-medium text-slate-300 border border-slate-600 rounded hover:text-white hover:border-slate-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                {hud.selectedGarrisons.length > 1 ? 'Recall All' : 'Recall Troops'}
              </button>
              <button
                type="button"
                onClick={onClearSelectedGarrison}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Deselect garrisons"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Selected Coastal Port Rally Bar */}
          {hud.selectedPort && (
            <div className="pointer-events-auto flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar max-w-full items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-[#0F1B2E]/96 border border-sky-400/60 rounded-md shadow-xl text-xs">
              <div className="flex items-center gap-1.5 text-sky-300 font-semibold shrink-0">
                <Anchor className="w-3.5 h-3.5" />
                <span className="sm:hidden">{hud.selectedPort.hasRally ? 'Rally Locked' : 'Tap shore'}</span>
                <span className="hidden sm:inline">Coastal Port Selected</span>
              </div>
              <span className="hidden sm:inline text-slate-300">
                {hud.selectedPort.hasRally
                  ? 'Naval Rally Waypoint locked — launch fleet or click another shore to retarget.'
                  : 'Click any distant shoreline across water to pin a Naval Rally Waypoint.'}
              </span>
              {hud.selectedPort.hasRally && (
                <button
                  type="button"
                  disabled={
                    hud.selectedPort.fleetCooldown > 0 || player.gold < STRUCTURE_COSTS.FLEET
                  }
                  onClick={onLaunchSelectedFleet}
                  className="px-3 py-1 font-semibold bg-sky-400 text-[#09111E] rounded hover:bg-sky-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {hud.selectedPort.fleetCooldown > 0
                    ? `Reloading ${hud.selectedPort.fleetCooldown.toFixed(1)}s`
                    : `Launch Fleet (${STRUCTURE_COSTS.FLEET}g) [F]`}
                </button>
              )}
              <button
                type="button"
                onClick={onClearSelectedPort}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Deselect port"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Mobile Icon-Only Touch Mode & Zoom Controls Pill (Phones & Compact Touchscreens) */}
          <div className="flex md:hidden items-center gap-1.5 pointer-events-auto px-1.5 py-1 bg-[#0F172A]/92 border border-slate-700/80 rounded-md shadow-lg max-w-full">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'COMMAND' as TouchNavMode, label: 'Order', icon: Swords },
                  { id: 'PAN' as TouchNavMode, label: 'Pan', icon: Hand },
                  { id: 'SELECT' as TouchNavMode, label: 'Box', icon: BoxSelect },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = touchNavMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSetTouchNavMode(id)}
                    aria-label={`${label} touch mode`}
                    className={`inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 min-h-[30px] rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? id === 'COMMAND'
                          ? 'bg-[#E5A93C] text-[#09111E]'
                          : 'bg-sky-400 text-[#09111E]'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="h-4 w-px bg-slate-700/70" />

            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300 px-0.5 sm:hidden">
              {touchNavMode === 'PAN'
                ? 'Pan'
                : touchNavMode === 'SELECT'
                  ? 'Box'
                  : commandMode === 'ATTACK'
                    ? 'Attack'
                    : commandMode === 'MUSTER'
                      ? 'Muster'
                      : commandMode === 'CORRIDOR'
                        ? 'Corridor'
                        : commandMode === 'GARRISON'
                          ? 'Garrison'
                          : commandMode === 'OUTPOST'
                            ? 'Outpost'
                            : commandMode === 'TOWN'
                              ? 'Town'
                              : commandMode === 'FORT'
                                ? 'Fort'
                                : commandMode === 'PORT'
                                  ? 'Port'
                                  : 'Pact'}
            </span>

            <div className="h-4 w-px bg-slate-700/70 sm:hidden" />

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onZoomOut}
                className="inline-flex items-center justify-center w-7 min-h-[30px] rounded bg-slate-800/90 text-slate-200 active:bg-slate-700 cursor-pointer"
                aria-label="Zoom out map"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                className="inline-flex items-center justify-center w-7 min-h-[30px] rounded bg-slate-800/90 text-slate-200 active:bg-slate-700 cursor-pointer"
                aria-label="Zoom in map"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Visible Single-Row Action Bar (Icon-First on Phones | Full Hotkey + Label on Tablet/Desktop) */}
          <div className="pointer-events-auto max-w-full flex flex-nowrap overflow-x-auto no-scrollbar justify-start sm:flex-wrap sm:overflow-visible sm:justify-center items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1 sm:py-2 bg-[#111827]/95 border border-slate-700/80 rounded-md shadow-2xl shadow-black/50">
            {/* Group A: Tactical Micro Warfare (1–5) */}
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  {
                    id: 'ATTACK' as CommandMode,
                    key: '1',
                    label: 'Attack',
                    cost: null,
                    icon: Swords,
                    tip: 'Click to push border, drag for a focused spearhead, or click a Field Regiment to maneuver it.',
                  },
                  {
                    id: 'MUSTER' as CommandMode,
                    key: '2',
                    label: 'Muster',
                    cost: REGIMENT_SPECS[musterClass].goldCost,
                    icon: Crosshair,
                    tip: 'Deploy a controllable Field Regiment (Infantry Vanguard, Cavalry Raiders, or Siege Corps) on owned land.',
                  },
                  {
                    id: 'CORRIDOR' as CommandMode,
                    key: '3',
                    label: 'Corridor',
                    cost: null,
                    icon: Route,
                    tip: 'Free — Drag a persistent Assault Corridor (up to 3) to channel attacks tightly with +18% punch.',
                  },
                  {
                    id: 'GARRISON' as CommandMode,
                    key: '4',
                    label: 'Garrison',
                    cost: STRUCTURE_COSTS.GARRISON,
                    icon: ShieldCheck,
                    tip: `Station a local troop regiment (${STRUCTURE_COSTS.GARRISON}g + allocated troops) with +35% entrenched defense.`,
                  },
                  {
                    id: 'OUTPOST' as CommandMode,
                    key: '5',
                    label: 'Outpost',
                    cost: STRUCTURE_COSTS.OUTPOST,
                    icon: Flag,
                    tip: `2-minute Field Outpost (${STRUCTURE_COSTS.OUTPOST}g): forward Supply Depot +25% nearby attack & +20% cover.`,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = commandMode === item.id;
                const unaffordable = item.cost !== null && player.gold < item.cost;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSetCommandMode(item.id)}
                    onMouseEnter={() => setHoveredTip(item.tip)}
                    onMouseLeave={() => setHoveredTip(null)}
                    aria-label={item.label}
                    className={`inline-flex items-center gap-0.5 sm:gap-1 px-2 sm:px-2 py-2 sm:py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93C] text-[#09111E]'
                        : unaffordable
                          ? 'bg-slate-800/60 text-slate-500 hover:text-slate-300'
                          : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <span
                      className={`hidden sm:inline font-mono-num text-[10px] ${
                        active ? 'text-[#09111E]/75' : 'text-slate-400'
                      }`}
                    >
                      {item.key}
                    </span>
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{item.label}</span>
                    {item.cost !== null && (
                      <span
                        className={`font-mono-num text-[9px] sm:text-[10px] ${
                          active
                            ? 'text-[#09111E]/85'
                            : unaffordable
                              ? 'text-red-400/80'
                              : 'text-[#E5A93C]'
                        }`}
                      >
                        {item.cost}
                        <span className="hidden sm:inline">g</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="h-5 sm:h-6 w-px bg-slate-700/70 shrink-0" />

            {/* Group B: Realm Economy, Forts, Naval & Diplomacy (6–9) */}
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  {
                    id: 'TOWN' as CommandMode,
                    key: '6',
                    label: 'Town',
                    cost: STRUCTURE_COSTS.TOWN,
                    icon: Tent,
                    tip: `Build Town (${STRUCTURE_COSTS.TOWN}g) to raise troop cap, dispatch gold caravans, and extend Supply Lines.`,
                  },
                  {
                    id: 'FORT' as CommandMode,
                    key: '7',
                    label: 'Fort',
                    cost: STRUCTURE_COSTS.FORT,
                    icon: Shield,
                    tip: `Build permanent Border Fort (${STRUCTURE_COSTS.FORT}g) projecting a +65% defense ring.`,
                  },
                  {
                    id: 'PORT' as CommandMode,
                    key: '8',
                    label: 'Port',
                    cost: STRUCTURE_COSTS.PORT,
                    icon: Anchor,
                    tip: `Build Coastal Port (${STRUCTURE_COSTS.PORT}g) on glowing shorelines to pin Naval Rally Waypoints.`,
                  },
                  {
                    id: 'PACT' as CommandMode,
                    key: '9',
                    label: 'Pact',
                    cost: null,
                    icon: Handshake,
                    tip: 'Click a rival realm to propose a 3-minute Pact (+40% allied caravan gold) or begin a 12s break warning.',
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = commandMode === item.id;
                const unaffordable = item.cost !== null && player.gold < item.cost;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSetCommandMode(item.id)}
                    onMouseEnter={() => setHoveredTip(item.tip)}
                    onMouseLeave={() => setHoveredTip(null)}
                    aria-label={item.label}
                    className={`inline-flex items-center gap-0.5 sm:gap-1 px-2 sm:px-2 py-2 sm:py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93C] text-[#09111E]'
                        : unaffordable
                          ? 'bg-slate-800/60 text-slate-500 hover:text-slate-300'
                          : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <span
                      className={`hidden sm:inline font-mono-num text-[10px] ${
                        active ? 'text-[#09111E]/75' : 'text-slate-400'
                      }`}
                    >
                      {item.key}
                    </span>
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{item.label}</span>
                    {item.cost !== null && (
                      <span
                        className={`font-mono-num text-[9px] sm:text-[10px] ${
                          active
                            ? 'text-[#09111E]/85'
                            : unaffordable
                              ? 'text-red-400/80'
                              : 'text-[#E5A93C]'
                        }`}
                      >
                        {item.cost}
                        <span className="hidden sm:inline">g</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="h-5 sm:h-6 w-px bg-slate-700/70 shrink-0" />

            {/* Compact Troop Commit Tap Cycle on Phones */}
            <button
              type="button"
              onClick={() => {
                const steps = [0.25, 0.4, 0.6, 0.75];
                const idx = steps.findIndex((s) => Math.abs(s - allocationPct) < 0.04);
                onSetAllocationPct(steps[(idx + 1) % steps.length]);
              }}
              className="sm:hidden shrink-0 px-2 py-2 rounded bg-slate-800/90 text-[10px] font-mono-num font-bold text-[#E5A93C] cursor-pointer whitespace-nowrap"
              aria-label="Cycle troop commitment percentage"
            >
              {Math.round(allocationPct * 100)}%
            </button>

            {/* Full Troop Allocation Slider (Tablet & Desktop) */}
            <div
              className="hidden sm:flex items-center gap-2 px-1 shrink-0"
              onMouseEnter={() =>
                setHoveredTip(
                  'Troop Commit controls what % of your army commits per Attack, Garrison placement, or Fleet.'
                )
              }
              onMouseLeave={() => setHoveredTip(null)}
            >
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-slate-400">Commit</span>
                  <span className="font-mono-num font-semibold text-[#E5A93C]">
                    {Math.round(allocationPct * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={80}
                  step={5}
                  value={Math.round(allocationPct * 100)}
                  onChange={(e) => onSetAllocationPct(Number(e.target.value) / 100)}
                  className="tactical-slider w-24 sm:w-28 mt-0.5"
                  aria-label="Troop commitment percentage"
                />
              </div>

              <div className="hidden xl:flex items-center gap-0.5">
                {[0.25, 0.5, 0.75].map((preset) => {
                  const isMatch = Math.abs(allocationPct - preset) < 0.03;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSetAllocationPct(preset)}
                      className={`px-1.5 py-1 text-[10px] font-mono-num rounded transition-colors cursor-pointer ${
                        isMatch
                          ? 'bg-slate-700 text-[#E5A93C] font-semibold'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {Math.round(preset * 100)}%
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WAR DECLARATION CONFIRMATION MODAL */}
      {pendingWarConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md bg-[#0F172A] border border-amber-500/60 rounded-lg shadow-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-300">
              <Swords className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Declare War?</h3>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">
              Declare war on <span className="font-semibold text-white">{pendingWarConfirm.targetName}</span>?{' '}
              Your queued attack begins automatically in{' '}
              <span className="font-mono-num font-bold text-amber-300">
                {pendingWarConfirm.countdownSec}s
              </span>
              .
            </p>

            <div className="space-y-1.5 text-xs">
              {pendingWarConfirm.hasClaim ? (
                <div className="px-2.5 py-1.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                  Fabricated Claim active: +10% assault force, and no global reputation penalty.
                </div>
              ) : (
                <div className="px-2.5 py-1.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200">
                  No Fabricated Claim: declaring war costs -10 Relations globally &amp; -10 Realm Reputation.
                </div>
              )}

              {pendingWarConfirm.isTruceBreak && (
                <div className="px-2.5 py-1.5 rounded bg-red-950/70 border border-red-500/60 text-red-200">
                  Breaking active Peace Truce ({Math.ceil(pendingWarConfirm.truceRemainingSec)}s left): -15 Relations globally &amp; -22 Realm Reputation.
                </div>
              )}

              {pendingWarConfirm.defendingAllyNames.length > 0 && (
                <div className="px-2.5 py-1.5 rounded bg-red-950/70 border border-red-500/60 text-red-200">
                  Defensive Allies will join immediately: {pendingWarConfirm.defendingAllyNames.join(', ')}.
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCancelDeclareWar}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmDeclareWar}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded shadow cursor-pointer"
              >
                Declare War ({pendingWarConfirm.countdownSec}s)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
