import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Crown,
  FolderOpen,
  Globe2,
  GraduationCap,
  KeyRound,
  Lock,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CampaignStage,
  DIFFICULTIES,
  DifficultyId,
  EXPANSION_MAPS,
  getGraphicsResolutionConfig,
  getMapMeta,
  getMapUnlockRequirementText,
  GRAPHICS_RESOLUTIONS,
  GraphicsResolutionId,
  isMapUnlocked,
  MapId,
  MAPS,
  SaveSlotSummary,
  SUPER_REGION_MAPS,
  WORLD_MAPS,
} from '../game/types';

interface TitleOverlayProps {
  selectedMap: MapId;
  selectedDifficulty: DifficultyId;
  graphicsResolution: GraphicsResolutionId;
  muted: boolean;
  crownTaps: number;
  seal1Unlocked: boolean;
  vaultUnlocked: boolean;
  vaultUnlockAll: boolean;
  latestSave: SaveSlotSummary | null;
  conqueredTheaters: MapId[];
  onSelectMap: (id: MapId) => void;
  onSelectDifficulty: (id: DifficultyId) => void;
  onSelectGraphicsResolution: (id: GraphicsResolutionId) => void;
  onStartGame: () => void;
  onContinueLatestSave: () => void;
  onOpenSaveLoad: () => void;
  onStartTutorial: () => void;
  onOpenGuide: (tab: 'rules' | 'upgrades') => void;
  onToggleMute: () => void;
  onCrownTap: () => void;
  onToggleVault: () => void;
}

const STAGE_GROUPS: Record<CampaignStage, typeof MAPS> = {
  1: MAPS,
  2: EXPANSION_MAPS,
  3: SUPER_REGION_MAPS,
  4: WORLD_MAPS,
};

export const TitleOverlay: React.FC<TitleOverlayProps> = React.memo(({
  selectedMap,
  selectedDifficulty,
  graphicsResolution,
  muted,
  crownTaps,
  seal1Unlocked,
  vaultUnlocked,
  vaultUnlockAll,
  latestSave,
  conqueredTheaters,
  onSelectMap,
  onSelectDifficulty,
  onSelectGraphicsResolution,
  onStartGame,
  onContinueLatestSave,
  onOpenSaveLoad,
  onStartTutorial,
  onOpenGuide,
  onToggleMute,
  onCrownTap,
  onToggleVault,
}) => {
  const [atlasStageTab, setAtlasStageTab] = useState<CampaignStage>(
    () => getMapMeta(selectedMap).stage
  );
  useEffect(() => {
    const stageOfSelected = getMapMeta(selectedMap).stage;
    setAtlasStageTab(stageOfSelected);
  }, [selectedMap]);

  const activeDiff = DIFFICULTIES.find((d) => d.id === selectedDifficulty) ?? DIFFICULTIES[1];
  const activeGfx = getGraphicsResolutionConfig(graphicsResolution);
  const romanGlint =
    !seal1Unlocked && crownTaps >= 5 ? (crownTaps === 5 ? 'V' : 'VI') : null;

  const visibleMaps = STAGE_GROUPS[atlasStageTab];
  const selectedMapUnlocked = isMapUnlocked(selectedMap, conqueredTheaters, vaultUnlockAll);
  const selectedMapMeta = getMapMeta(selectedMap);

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto overscroll-contain flex flex-col justify-between">
      {/* Measured directional scrim so live vector map remains clearly visible on desktop while legible on phones */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(9,17,30,0.95) 0%, rgba(9,17,30,0.86) 44%, rgba(9,17,30,0.42) 76%, rgba(9,17,30,0.22) 100%)',
        }}
      />

      {/* Top right minimal audio & save controls (and Vault trigger once unsealed) */}
      <div className="relative z-10 flex items-center justify-end gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:p-5 shrink-0">
        {vaultUnlocked && (
          <button
            type="button"
            onClick={onToggleVault}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#FDE68A] bg-[#1A160B]/95 border border-[#E5A93C]/70 rounded-md hover:border-[#FDE68A] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Open Sovereign Vault (~)"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>Vault</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSaveLoad}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-200 bg-[#111827]/90 border border-slate-700/70 rounded-md hover:text-white hover:border-[#E5A93C]/60 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
          <span className="hidden sm:inline">Saved Campaigns</span>
          <span className="sm:hidden">Saves</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="inline-flex items-center gap-2 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-300 bg-[#111827]/90 border border-slate-700/60 rounded-md hover:text-white hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{muted ? 'Audio Off' : 'Audio On'}</span>
        </button>
      </div>

      {/* Main left-anchored title lockup & match setup over calm negative space */}
      <div className="relative z-10 px-4 sm:px-14 py-2 sm:py-0 max-w-2xl w-full my-auto">
        {/* Bespoke inline SVG Crownage Atlas crest lockup (Seal I interactive sigil) */}
        <div className="flex items-center gap-3 sm:gap-4 mb-3 sm:mb-4">
          <button
            type="button"
            onClick={onCrownTap}
            aria-label="Crownage Atlas Crest"
            className={`relative shrink-0 rounded-lg transition-transform duration-150 active:scale-95 focus:outline-none cursor-pointer ${
              seal1Unlocked
                ? 'drop-shadow-[0_0_12px_rgba(229,169,60,0.65)]'
                : crownTaps > 0
                  ? 'drop-shadow-[0_0_8px_rgba(229,169,60,0.45)]'
                  : ''
            }`}
          >
            <svg
              width="52"
              height="52"
              viewBox="0 0 52 52"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <polygon
                points="26,3 46,14.5 46,37.5 26,49 6,37.5 6,14.5"
                fill="#111827"
                stroke={seal1Unlocked ? '#FDE68A' : '#E5A93C'}
                strokeWidth={seal1Unlocked ? '2.2' : '1.8'}
              />
              <polygon
                points="26,8 41.5,17 41.5,35 26,44 10.5,35 10.5,17"
                fill="none"
                stroke={
                  seal1Unlocked
                    ? 'rgba(253,230,138,0.65)'
                    : crownTaps > 0
                      ? `rgba(229,169,60,${Math.min(0.85, 0.3 + crownTaps * 0.09).toFixed(2)})`
                      : 'rgba(229,169,60,0.3)'
                }
                strokeWidth="1"
              />
              <path
                d="M15 32L14 19L21 24.5L26 15.5L31 24.5L38 19L37 32H15Z"
                fill={seal1Unlocked ? '#FDE68A' : '#E5A93C'}
              />
              <rect x="16" y="34" width="20" height="2.4" rx="1" fill="#F8FAFC" />
            </svg>
            {romanGlint && (
              <span className="pointer-events-none absolute -bottom-1.5 right-0 font-mono-num text-[9px] font-bold text-[#FDE68A] tracking-wider">
                {romanGlint}
              </span>
            )}
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-5xl font-bold tracking-wide text-[#F8FAFC] leading-none">
              CROWNAGE ATLAS
            </h1>
            <p className="hidden sm:block mt-2 text-sm text-slate-300 tracking-wide">
              Grand-Strategy Territory Simulation · Pure Vector Atlas
            </p>
          </div>
        </div>

        <p className="hidden sm:block text-sm text-slate-300/90 leading-relaxed max-w-xl mb-4">
          Unify a Stage I region across seasons, Tech &amp; Civic trees, Stability, and Influence —
          then expand ever outward through Continental, Super-Region, and World Stages.
        </p>

        {/* 4-Stage Ever-Expanding Theater Selector */}
        <div className="mb-3 sm:mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="inline-flex max-w-full overflow-x-auto no-scrollbar p-0.5 bg-[#111827]/90 border border-slate-700/70 rounded text-[11px] font-semibold gap-0.5">
              {(
                [
                  { stage: 1 as CampaignStage, label: 'I · Regional', shortLabel: 'I · Region', maps: MAPS },
                  { stage: 2 as CampaignStage, label: 'II · Continental', shortLabel: 'II · Cont.', maps: EXPANSION_MAPS },
                  { stage: 3 as CampaignStage, label: 'III · Super-Region', shortLabel: 'III · Super', maps: SUPER_REGION_MAPS },
                  { stage: 4 as CampaignStage, label: 'IV · World Stage', shortLabel: 'IV · World', maps: WORLD_MAPS },
                ]
              ).map(({ stage, label, shortLabel, maps }) => {
                const unlockedCount = maps.filter((m) =>
                  isMapUnlocked(m.id, conqueredTheaters, vaultUnlockAll)
                ).length;
                const active = atlasStageTab === stage;
                const stageLocked = unlockedCount === 0;
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => {
                      setAtlasStageTab(stage);
                      const firstUnlocked = maps.find((m) =>
                        isMapUnlocked(m.id, conqueredTheaters, vaultUnlockAll)
                      );
                      if (firstUnlocked && !maps.some((m) => m.id === selectedMap)) {
                        onSelectMap(firstUnlocked.id);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#E5A93C] text-[#09111E]'
                        : stageLocked
                          ? 'text-slate-500 hover:text-slate-300'
                          : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {stageLocked ? (
                      <Lock className="w-3 h-3 opacity-80" />
                    ) : stage >= 3 ? (
                      <Globe2 className="w-3 h-3" />
                    ) : null}
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                    {stage > 1 && (
                      <span
                        className={`font-mono-num text-[10px] ${
                          active ? 'text-[#09111E]/80' : 'text-slate-400'
                        }`}
                      >
                        {unlockedCount}/{maps.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {vaultUnlockAll ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1D1A0E] border border-[#E5A93C]/60 text-[#FDE68A]">
                <Sparkles className="w-3 h-3 text-[#E5A93C]" />
                <span>Vault Override · All Open</span>
              </span>
            ) : (
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {atlasStageTab === 1
                  ? 'Conquer a region to unlock its Stage II theater'
                  : atlasStageTab === 2
                    ? 'Conquer Stage I feeder regions to unlock'
                    : atlasStageTab === 3
                      ? 'Hi-Res 280×175 · Conquer Stage II to unlock'
                      : 'Ultra-Res 360×210 · Conquer Stage III to unlock'}
              </span>
            )}
          </div>

          <div
            className={`grid gap-2 ${
              atlasStageTab === 4 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {visibleMaps.map((m) => {
              const active = m.id === selectedMap;
              const unlocked = isMapUnlocked(m.id, conqueredTheaters, vaultUnlockAll);
              const conquered = conqueredTheaters.includes(m.id);
              const reqText = !unlocked ? getMapUnlockRequirementText(m.id) : null;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => {
                    if (unlocked) onSelectMap(m.id);
                  }}
                  title={reqText ?? m.tagline}
                  className={`text-left px-3 py-2 rounded-md border transition-colors ${
                    !unlocked
                      ? 'bg-[#0B1120]/75 border-slate-800/80 text-slate-500 cursor-not-allowed'
                      : active
                        ? 'bg-[#172033] border-[#E5A93C] text-white cursor-pointer'
                        : 'bg-[#111827]/88 border-slate-700/60 text-slate-300 hover:border-slate-500 hover:text-white cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-display text-xs sm:text-sm font-semibold leading-snug truncate">
                      {m.name}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {m.stage >= 3 && unlocked && (
                        <span className="font-mono-num text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/35">
                          {m.gridW}×{m.gridH}
                        </span>
                      )}
                      {!unlocked ? (
                        <Lock
                          className="w-3.5 h-3.5 text-slate-500 shrink-0"
                          aria-label="Locked"
                        />
                      ) : conquered ? (
                        <Crown
                          className="w-3.5 h-3.5 text-[#E5A93C] shrink-0"
                          aria-label="Conquered"
                        />
                      ) : null}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 leading-snug truncate ${
                      !unlocked ? 'text-amber-400/75 block' : 'hidden sm:block text-slate-400'
                    }`}
                  >
                    {!unlocked && reqText ? reqText : m.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Difficulty & Vector Resolution Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 mb-3.5 sm:mb-5">
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="text-[11px] sm:text-xs font-medium text-slate-400 shrink-0">AI Difficulty</span>
              <span className="hidden sm:inline text-[11px] text-slate-400 truncate">{activeDiff.summary}</span>
            </div>
            <div className="inline-flex p-1 bg-[#111827]/90 border border-slate-700/60 rounded-md gap-1">
              {DIFFICULTIES.map((d) => {
                const active = d.id === selectedDifficulty;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDifficulty(d.id)}
                    className={`px-3 sm:px-3.5 py-1.5 min-h-[34px] text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#E5A93C] text-[#09111E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <span className="text-[11px] sm:text-xs font-medium text-slate-400 shrink-0">Vector Resolution</span>
              <span className="hidden sm:inline text-[11px] text-slate-400 truncate">{activeGfx.label}</span>
            </div>
            <div className="inline-flex p-1 bg-[#111827]/90 border border-slate-700/60 rounded-md gap-1">
              {GRAPHICS_RESOLUTIONS.map((g) => {
                const active = g.id === graphicsResolution;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGraphicsResolution(g.id)}
                    title={g.summary}
                    className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-sky-400 text-[#09111E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {g.shortLabel}
                  </button>
                );
              })}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-500 mt-1 truncate">{activeGfx.summary}</div>
          </div>
        </div>

        {/* Primary Campaign CTAs + Continue Saved Campaign */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!selectedMapUnlocked}
            onClick={onStartGame}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[44px] text-sm font-semibold bg-[#E5A93C] text-[#09111E] rounded-md hover:bg-[#F2BA52] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shadow-lg shadow-black/30"
          >
            <Play className="w-4 h-4 fill-current" />
            <span className="truncate">New Campaign · {selectedMapMeta.name}</span>
          </button>

          {latestSave && (
            <button
              type="button"
              onClick={onContinueLatestSave}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] text-sm font-semibold bg-emerald-500/18 text-emerald-200 border border-emerald-400/55 rounded-md hover:bg-emerald-500/28 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title={`Resume ${latestSave.mapName} (${latestSave.yearLabel} · ${latestSave.landPct.toFixed(1)}% land)`}
            >
              <FolderOpen className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="truncate">
                Continue · {latestSave.mapName}{' '}
                <span className="font-mono-num text-xs text-emerald-300/90">
                  ({latestSave.yearLabel})
                </span>
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onStartTutorial}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] text-sm font-medium bg-[#172033]/95 text-sky-200 border border-sky-500/50 rounded-md hover:border-sky-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <GraduationCap className="w-4 h-4 text-sky-400" />
            <span>Tutorial</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenGuide('upgrades')}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] text-sm font-medium bg-[#111827]/95 text-slate-200 border border-slate-600/80 rounded-md hover:border-[#E5A93C]/70 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4 text-[#E5A93C]" />
            <span>Codex</span>
          </button>
        </div>
      </div>

      {/* Single flat control-hint line at bottom (adapts cleanly for phone touch vs desktop) */}
      <div className="relative z-10 px-4 sm:px-14 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] flex items-center justify-between text-[11px] sm:text-xs text-slate-400 shrink-0">
        <span className="hidden md:inline">
          Click / Drag Attack · Shift+Drag Multi-Select · 1–9 Orders · C Statecraft Council · G Codex
        </span>
        <span className="md:hidden">
          Tap Attack · Pinch Zoom · 2-Finger Pan · Bottom Touch Bar
        </span>
        <span className="hidden lg:inline text-slate-500">
          Pure Vector Atlas · Region → Continent → Super-Region → World Stage
        </span>
      </div>
    </div>
  );
});
TitleOverlay.displayName = 'TitleOverlay';
