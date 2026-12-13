import React from 'react';
import { HoverInfo } from './GameCanvas';
import { HudSnapshot, OddsVerdict, REGIMENT_SPECS, STRUCTURE_COSTS } from '../game/types';

interface HoverTooltipProps {
  hoverInfo: HoverInfo | null;
  allocationPct: number;
  effectiveCosts?: HudSnapshot['effectiveCosts'];
  tooltipElRef: React.RefObject<HTMLDivElement | null>;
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
  COALITION: {
    label: 'COALITION PARTNER',
    colorClass: 'text-red-300',
    borderClass: 'border-red-500/70',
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

function formatCompact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}k`;
  return `${Math.floor(n)}`;
}

export const HoverTooltip: React.FC<HoverTooltipProps> = React.memo(
  ({ hoverInfo, allocationPct, effectiveCosts, tooltipElRef }) => {
    if (!hoverInfo) return null;

    const costs = effectiveCosts ?? STRUCTURE_COSTS;

    return (
      <div
        ref={tooltipElRef}
        className="fixed top-0 left-0 z-30 pointer-events-none w-64 will-change-transform"
        style={{ transform: 'translate3d(-9999px, -9999px, 0)' }}
      >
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
                ? `Station Garrison (${costs.GARRISON}g + ${Math.round(allocationPct * 100)}% troops)`
                : hoverInfo.buildStatus.mode === 'OUTPOST'
                  ? `Deploy Supply Outpost (${costs.OUTPOST}g · 2m)`
                  : hoverInfo.buildStatus.mode === 'TOWN'
                    ? `Place Town (${costs.TOWN}g)`
                    : hoverInfo.buildStatus.mode === 'FORT'
                      ? `Build Border Fort (${costs.FORT}g)`
                      : `Build Coastal Port (${costs.PORT}g)`}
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
                  <span>Terrain &amp; Fort</span>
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
    );
  }
);
HoverTooltip.displayName = 'HoverTooltip';
