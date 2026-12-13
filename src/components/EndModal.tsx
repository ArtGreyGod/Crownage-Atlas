import React from 'react';
import { BookOpen, Crown, Globe2, Home, Play, RotateCcw, Save, Skull } from 'lucide-react';
import {
  getGraphicsResolutionConfig,
  getStageRoman,
  GRAPHICS_RESOLUTIONS,
  GraphicsResolutionId,
  HudSnapshot,
} from '../game/types';

interface EndModalProps {
  hud: HudSnapshot;
  graphicsResolution: GraphicsResolutionId;
  onSelectGraphicsResolution: (id: GraphicsResolutionId) => void;
  onResume: () => void;
  onPlayAgain: () => void;
  onReturnTitle: () => void;
  onOpenGuide: () => void;
  onExpandAtlas: () => void;
  onOpenSaveLoad: () => void;
}

function formatDuration(sec: number): string {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem < 10 ? '0' : ''}${rem}s`;
}

export const EndModal: React.FC<EndModalProps> = React.memo(({
  hud,
  graphicsResolution,
  onSelectGraphicsResolution,
  onResume,
  onPlayAgain,
  onReturnTitle,
  onOpenGuide,
  onExpandAtlas,
  onOpenSaveLoad,
}) => {
  const isPaused = hud.phase === 'PAUSED';
  const isVictory = hud.phase === 'VICTORY';
  const isGameOver = hud.phase === 'GAME_OVER';

  if (!isPaused && !isVictory && !isGameOver) return null;

  const p = hud.player;
  const canExpand = isVictory && !hud.isTutorialMode && hud.expansionTarget !== null;
  const activeGfx = getGraphicsResolutionConfig(graphicsResolution);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-[#09111E]/80"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111827] border border-slate-700/80 rounded-lg p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-3">
            {isVictory && <Crown className="w-6 h-6 text-[#E5A93C]" />}
            {isGameOver && <Skull className="w-6 h-6 text-red-400" />}
            <h2 className="font-display text-2xl font-bold text-white tracking-wide">
              {isPaused
                ? 'Campaign Paused'
                : isVictory
                  ? hud.campaignStage === 4
                    ? 'Global Hegemony'
                    : hud.campaignStage === 3
                      ? 'Hemispheric Supremacy'
                      : hud.campaignStage === 2
                        ? 'Continental Hegemony'
                        : 'Region Unified'
                  : 'Realm Fallen'}
            </h2>
          </div>
          <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
            {hud.mapName}
          </span>
        </div>

        <p className="text-sm text-slate-400 mb-5">
          {isPaused
            ? 'Save your campaign chronicle, review telemetry, or resume command.'
            : isVictory
              ? hud.victoryReason
                ? `${hud.victoryReason} — Your dynasty’s banner commands ${hud.mapName}.`
                : `Your banner commands ${hud.mapName} with ${p?.landPct.toFixed(1) ?? 75}% territorial hegemony.`
              : 'Your final stronghold was overrun. Fortify mountain passes and protect your caravan lanes on the next campaign.'}
        </p>

        {/* Clean tabular match telemetry */}
        {p && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 py-4 mb-5 border-y border-slate-800 text-xs">
            <div>
              <div className="text-slate-400">Land Controlled</div>
              <div className="font-mono-num text-base font-semibold text-white mt-0.5">
                {p.landPct.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-slate-400">Legacy Paths</div>
              <div className="font-mono-num text-base font-semibold text-[#E5A93C] mt-0.5">
                {hud.completedLegacyCount} / 4
              </div>
            </div>
            <div>
              <div className="text-slate-400">Techs · Civics</div>
              <div className="font-mono-num text-base font-semibold text-sky-300 mt-0.5">
                {p.completedTechs.length}/6 · {p.completedCivics.length}/6
              </div>
            </div>
            <div>
              <div className="text-slate-400">Forts · Fleets</div>
              <div className="font-mono-num text-base font-semibold text-slate-200 mt-0.5">
                {p.fortsBuilt} · {p.fleetsLaunched}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Chronicle Year</div>
              <div className="font-mono-num text-sm font-medium text-slate-200 mt-0.5">
                {hud.calendar.seasonLabel} {hud.calendar.year} ({formatDuration(hud.elapsedSec)})
              </div>
            </div>
            <div>
              <div className="text-slate-400">Remaining Realms</div>
              <div className="font-mono-num text-sm font-medium text-slate-200 mt-0.5">
                {hud.aliveRealmsCount}
              </div>
            </div>
          </div>
        )}

        {/* Featured Ever-Expanding Atlas Banner (Stage I -> II -> III -> IV World) */}
        {canExpand && hud.expansionTarget && (
          <div className="mb-3.5 p-3.5 rounded-lg border border-[#E5A93C]/70 bg-gradient-to-br from-amber-950/45 via-slate-900 to-slate-900 space-y-2.5">
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[#FDE68A]">
                <span className="inline-flex items-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-[#E5A93C]" />
                  <span>
                    Stage {getStageRoman(hud.expansionTarget.nextStage)} Atlas Expansion Unlocked
                  </span>
                </span>
                {hud.expansionTarget.nextStage >= 3 && (
                  <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40">
                    {hud.expansionTarget.nextStage === 4 ? 'Ultra-Res 360×210' : 'Hi-Res 280×175'}
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {hud.expansionTarget.name}
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-snug">
                {hud.expansionTarget.preview} Your unified empire, Techs, Civics, Policies, and war chest carry forward seamlessly.
              </p>
            </div>
            <button
              type="button"
              onClick={onExpandAtlas}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold bg-[#E5A93C] text-[#09111E] rounded-md hover:bg-[#F2BA52] transition-colors cursor-pointer shadow-lg shadow-amber-950/40"
            >
              <Globe2 className="w-4 h-4" />
              <span>Expand Map & Continue Campaign</span>
            </button>
          </div>
        )}

        {/* Inline Vector Resolution Setting inside Pause Menu */}
        {isPaused && (
          <div className="mb-4 p-3 rounded-md bg-[#0B1220] border border-slate-800">
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-semibold text-slate-300">Vector Resolution</span>
              <span className="text-sky-300 font-medium">{activeGfx.label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {GRAPHICS_RESOLUTIONS.map((g) => {
                const active = g.id === graphicsResolution;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGraphicsResolution(g.id)}
                    className={`py-1.5 min-h-[34px] text-xs font-semibold rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-400 text-[#09111E]'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white'
                    }`}
                  >
                    {g.shortLabel}
                  </button>
                );
              })}
            </div>
            <div className="text-[10px] text-slate-400 mt-1.5">{activeGfx.summary}</div>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#E5A93C] text-[#09111E] rounded-md hover:bg-[#F2BA52] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume Battle</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlayAgain}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                canExpand
                  ? 'bg-slate-800 text-slate-100 border border-slate-600 hover:bg-slate-700'
                  : 'bg-[#E5A93C] text-[#09111E] hover:bg-[#F2BA52]'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          )}

          {(isPaused || isVictory || isGameOver) && !hud.isTutorialMode && (
            <button
              type="button"
              onClick={onOpenSaveLoad}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-500/12 border border-amber-500/40 hover:bg-amber-500/22 rounded-md transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>{isGameOver ? 'Load Saved Campaign' : 'Save / Load Campaign'}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>QoL & Rules</span>
            </button>

            <button
              type="button"
              onClick={onReturnTitle}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Title Menu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
EndModal.displayName = 'EndModal';
