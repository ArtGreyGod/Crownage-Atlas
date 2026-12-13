import React from 'react';
import {
  Award,
  BookOpen,
  Check,
  Crown,
  Flame,
  FlaskConical,
  Handshake,
  Landmark,
  Lock,
  Scale,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  CIVIC_TREE,
  DIPLOMACY_ACTION_COSTS,
  SOCIAL_POLICIES,
  TECH_TREE,
} from '../data/simulationData';
import {
  ALLIANCE_MIN_RELATION,
  CivicId,
  DiplomacyActionType,
  HudSnapshot,
  MAX_PLAYER_ALLIANCES,
  MAX_PLAYER_PACTS,
  PolicyId,
  TechId,
} from '../game/types';

export type CouncilTab = 'RESEARCH' | 'POLICIES' | 'DIPLOMACY' | 'LEGACY';

interface StatecraftCouncilProps {
  open: boolean;
  activeTab: CouncilTab;
  onChangeTab: (tab: CouncilTab) => void;
  onClose: () => void;
  hud: HudSnapshot;
  onSelectTech: (id: TechId) => void;
  onSelectCivic: (id: CivicId) => void;
  onTogglePolicy: (id: PolicyId) => void;
  onDiplomacyAction: (realmId: number, action: DiplomacyActionType) => void;
  onRequestDeclareWar: (realmId: number) => void;
  onBreakPact: (pactId: number) => void;
  onCallAllyOffensive: (allyId: number, enemyId: number) => void;
}

const STABILITY_STYLES: Record<
  'GOLDEN' | 'STEADY' | 'UNREST' | 'CRISIS',
  { label: string; color: string; bar: string; desc: string }
> = {
  GOLDEN: {
    label: 'Golden Harmony',
    color: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50',
    bar: 'bg-emerald-400',
    desc: '+12% global tax, manpower growth, Science & Culture',
  },
  STEADY: {
    label: 'Steady Realm',
    color: 'text-sky-300 border-sky-500/40 bg-sky-950/40',
    bar: 'bg-sky-400',
    desc: 'Standard imperial efficiency across provinces',
  },
  UNREST: {
    label: 'Provincial Unrest',
    color: 'text-amber-300 border-amber-500/40 bg-amber-950/50',
    bar: 'bg-amber-400',
    desc: '-16% tax, manpower growth, Science & Culture',
  },
  CRISIS: {
    label: 'Rebellion Crisis',
    color: 'text-rose-300 border-rose-500/50 bg-rose-950/60',
    bar: 'bg-rose-500',
    desc: '-35% all yields & active reserve desertion! Lower taxes or reduce Settlement excess.',
  },
};

const RELATION_STYLE: Record<
  'Allied' | 'Cordial' | 'Neutral' | 'Wary' | 'Hostile',
  string
> = {
  Allied: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50',
  Cordial: 'text-sky-300 border-sky-500/40 bg-sky-950/40',
  Neutral: 'text-slate-300 border-slate-600/50 bg-slate-800/60',
  Wary: 'text-amber-300 border-amber-500/40 bg-amber-950/40',
  Hostile: 'text-rose-300 border-rose-500/40 bg-rose-950/50',
};

export const StatecraftCouncil: React.FC<StatecraftCouncilProps> = React.memo(({
  open,
  activeTab,
  onChangeTab,
  onClose,
  hud,
  onSelectTech,
  onSelectCivic,
  onTogglePolicy,
  onDiplomacyAction,
  onRequestDeclareWar,
  onBreakPact,
  onCallAllyOffensive,
}) => {
  if (!open || !hud.player) return null;
  const p = hud.player;
  const freeInf = hud.godModeFlags.infiniteGold;
  const forceAccept = hud.godModeFlags.forceAcceptPacts;
  const activeWars = hud.wars.filter((w) => w.state === 'WAR');
  const pactByOtherId = new Map(hud.pacts.map((pk) => [pk.otherId, pk]));
  const stabStyle = STABILITY_STYLES[p.stabilityTier];
  const openPolicySlots = Math.max(0, p.policySlots - p.activePolicies.length);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92dvh] sm:max-h-[86dvh] flex flex-col rounded-xl border border-amber-500/35 bg-[#0C121D]/96 text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-slate-800/90 bg-gradient-to-r from-slate-900/95 via-[#121B2B]/95 to-slate-900/95">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-amber-400/40 bg-amber-500/10 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                <h2 className="text-sm sm:text-base font-bold tracking-wide text-amber-100 uppercase font-serif truncate">
                  Imperial Statecraft Council
                </h2>
                <span
                  className="text-[10px] sm:text-[11px] font-mono font-semibold px-1.5 sm:px-2 py-0.5 rounded border border-slate-700 bg-slate-900/90 whitespace-nowrap"
                  style={{ color: hud.calendar.seasonAccent }}
                >
                  {hud.calendar.seasonLabel} {hud.calendar.year}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
                {hud.calendar.seasonSummary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-xs font-mono">
              <div className="flex items-center gap-1 text-sky-300" title="Science per second">
                <FlaskConical className="w-3.5 h-3.5" />
                <span>+{p.sciencePerSec.toFixed(1)}/s</span>
              </div>
              <div className="flex items-center gap-1 text-purple-300" title="Culture per second">
                <BookOpen className="w-3.5 h-3.5" />
                <span>+{p.culturePerSec.toFixed(1)}/s</span>
              </div>
              <div className="flex items-center gap-1 text-amber-300" title="Diplomatic Influence">
                <ScrollText className="w-3.5 h-3.5" />
                <span>
                  {p.influence} <span className="text-amber-400/70">(+{p.influencePerSec.toFixed(1)}/s)</span>
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 sm:p-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
              title="Close Statecraft Council (C or Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex sm:grid sm:grid-cols-4 overflow-x-auto no-scrollbar border-b border-slate-800/90 bg-slate-900/70 text-xs font-semibold shrink-0">
          {(
            [
              {
                id: 'RESEARCH',
                label: 'Tech & Civics',
                icon: FlaskConical,
                badge: `${p.completedTechs.length + p.completedCivics.length}/12`,
              },
              {
                id: 'POLICIES',
                label: 'Policies & Stability',
                icon: Scale,
                badge: openPolicySlots > 0 ? `${openPolicySlots} Open` : `${p.stability}%`,
                highlight: openPolicySlots > 0 || p.stability < 45,
              },
              {
                id: 'DIPLOMACY',
                label: 'Diplomacy',
                icon: Handshake,
                badge: `${p.influence} Inf`,
              },
              {
                id: 'LEGACY',
                label: 'Legacy Paths',
                icon: Award,
                badge: `${hud.completedLegacyCount}/4`,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onChangeTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-400 bg-amber-500/10 text-amber-200'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    'highlight' in tab && tab.highlight
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                      : 'bg-slate-800/90 text-slate-300'
                  }`}
                >
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          {/* TAB 1: TECH & CIVICS */}
          {activeTab === 'RESEARCH' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Science Technology Tree */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <div className="flex items-center gap-2 text-sky-300 font-semibold text-xs uppercase tracking-wider">
                    <FlaskConical className="w-4 h-4" />
                    Royal Technology Tree
                  </div>
                  <span className="text-xs font-mono text-sky-300">
                    +{p.sciencePerSec.toFixed(1)} Sci/s
                  </span>
                </div>

                {TECH_TREE.map((tech) => {
                  const done = p.completedTechs.includes(tech.id);
                  const active = p.activeTechId === tech.id;
                  const prereqMet = !tech.prereq || p.completedTechs.includes(tech.prereq);
                  const pct = done
                    ? 100
                    : active && tech.cost > 0
                      ? Math.min(100, Math.round((p.techProgress / tech.cost) * 100))
                      : 0;

                  return (
                    <button
                      key={tech.id}
                      disabled={done || !prereqMet}
                      onClick={() => onSelectTech(tech.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-all ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-950/25 cursor-default'
                          : active
                            ? 'border-sky-400/75 bg-sky-950/40 shadow-[0_0_16px_rgba(56,189,248,0.14)] cursor-pointer'
                            : prereqMet
                              ? 'border-slate-700/80 bg-slate-900/75 hover:border-sky-500/50 hover:bg-slate-800/80 cursor-pointer'
                              : 'border-slate-800/80 bg-slate-950/50 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            AGE {tech.age}
                          </span>
                          <span className="text-sm font-semibold text-slate-100">
                            {tech.name}
                          </span>
                        </div>
                        {done ? (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                            <Check className="w-3.5 h-3.5" /> Mastered
                          </span>
                        ) : !prereqMet ? (
                          <span className="flex items-center gap-1 text-[11px] text-slate-500">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono text-sky-300">
                            {active ? `${Math.floor(p.techProgress)}/${tech.cost}` : `${tech.cost} Sci`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300/90 mt-1.5 leading-snug">
                        {tech.effectSummary}
                      </p>
                      {active && (
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-sky-400 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Culture Civic Tree */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <div className="flex items-center gap-2 text-purple-300 font-semibold text-xs uppercase tracking-wider">
                    <BookOpen className="w-4 h-4" />
                    Imperial Civic Tree
                  </div>
                  <span className="text-xs font-mono text-purple-300">
                    +{p.culturePerSec.toFixed(1)} Cul/s
                  </span>
                </div>

                {CIVIC_TREE.map((civic) => {
                  const done = p.completedCivics.includes(civic.id);
                  const active = p.activeCivicId === civic.id;
                  const prereqMet = !civic.prereq || p.completedCivics.includes(civic.prereq);
                  const pct = done
                    ? 100
                    : active && civic.cost > 0
                      ? Math.min(100, Math.round((p.civicProgress / civic.cost) * 100))
                      : 0;

                  return (
                    <button
                      key={civic.id}
                      disabled={done || !prereqMet}
                      onClick={() => onSelectCivic(civic.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-all ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-950/25 cursor-default'
                          : active
                            ? 'border-purple-400/75 bg-purple-950/40 shadow-[0_0_16px_rgba(192,132,252,0.14)] cursor-pointer'
                            : prereqMet
                              ? 'border-slate-700/80 bg-slate-900/75 hover:border-purple-500/50 hover:bg-slate-800/80 cursor-pointer'
                              : 'border-slate-800/80 bg-slate-950/50 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            AGE {civic.age}
                          </span>
                          <span className="text-sm font-semibold text-slate-100">
                            {civic.name}
                          </span>
                        </div>
                        {done ? (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                            <Check className="w-3.5 h-3.5" /> Enacted
                          </span>
                        ) : !prereqMet ? (
                          <span className="flex items-center gap-1 text-[11px] text-slate-500">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono text-purple-300">
                            {active ? `${Math.floor(p.civicProgress)}/${civic.cost}` : `${civic.cost} Cul`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300/90 mt-1.5 leading-snug">
                        {civic.effectSummary}
                      </p>
                      {active && (
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-purple-400 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: SOCIAL POLICIES & STABILITY */}
          {activeTab === 'POLICIES' && (
            <div className="space-y-5">
              {/* Stability & Settlement Limit Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg border border-slate-700/80 bg-slate-900/75 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <Scale className="w-4 h-4 text-amber-400" />
                      Realm Stability
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${stabStyle.color}`}>
                      {stabStyle.label}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-mono font-bold text-white">{p.stability}%</span>
                    <span
                      className={`text-xs font-mono ${
                        p.stabilityDeltaPerSec >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p.stabilityDeltaPerSec >= 0 ? '+' : ''}
                      {p.stabilityDeltaPerSec.toFixed(2)}/s
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${stabStyle.bar}`}
                      style={{ width: `${Math.max(2, p.stability)}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-400 leading-snug">{stabStyle.desc}</p>
                </div>

                <div className="p-4 rounded-lg border border-slate-700/80 bg-slate-900/75 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <Landmark className="w-4 h-4 text-amber-400" />
                      Settlement Limit
                    </div>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                        p.overSettlementCap > 0
                          ? 'text-rose-300 border-rose-500/50 bg-rose-950/50'
                          : 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40'
                      }`}
                    >
                      {p.overSettlementCap > 0
                        ? `Over Cap (+${p.overSettlementCap})`
                        : 'Within Limit'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-mono font-bold text-white">
                      {p.settlementCount}{' '}
                      <span className="text-base text-slate-400">/ {p.settlementLimit}</span>
                    </span>
                    <span className="text-xs text-slate-400">Capital · Towns · Ports</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-snug">
                    {p.overSettlementCap > 0
                      ? `Exceeding Settlement Limit drains -${(p.overSettlementCap * 0.52).toFixed(2)} Stability/s. Adopt Civics or slot Crown Administration to raise your cap.`
                      : 'Expand your Settlement Limit through Civics (Feudal Charters, Provincial Estates, Sovereign Code) and Social Policies.'}
                  </p>
                </div>
              </div>

              {/* Policy Cards Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    Royal Social Policies ({p.activePolicies.length} / {p.policySlots} Slots Active)
                  </div>
                  <span className="text-xs text-slate-400">
                    Click any unlocked card to enact or swap freely
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SOCIAL_POLICIES.map((pol) => {
                    const unlocked = p.unlockedPolicies.includes(pol.id);
                    const active = p.activePolicies.includes(pol.id);
                    const catColor =
                      pol.category === 'MILITARY'
                        ? 'text-rose-300 bg-rose-950/60 border-rose-500/35'
                        : pol.category === 'ECONOMIC'
                          ? 'text-amber-300 bg-amber-950/60 border-amber-500/35'
                          : 'text-purple-300 bg-purple-950/60 border-purple-500/35';
                    const unlockingCivic = CIVIC_TREE.find((c) => c.unlocksPolicy === pol.id);

                    return (
                      <button
                        key={pol.id}
                        disabled={!unlocked}
                        onClick={() => onTogglePolicy(pol.id)}
                        className={`text-left p-3.5 rounded-lg border transition-all ${
                          active
                            ? 'border-amber-400/80 bg-amber-500/12 shadow-[0_0_14px_rgba(245,158,11,0.16)] cursor-pointer'
                            : unlocked
                              ? 'border-slate-700/80 bg-slate-900/75 hover:border-amber-500/45 hover:bg-slate-800/80 cursor-pointer'
                              : 'border-slate-800/80 bg-slate-950/50 opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100">{pol.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${catColor}`}>
                              {pol.category}
                            </span>
                            {active && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                                ACTIVE
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-300/90 mt-1.5 leading-snug">{pol.summary}</p>
                        {!unlocked && unlockingCivic && (
                          <div className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
                            <Lock className="w-3 h-3" />
                            <span>Unlocked by Civic: {unlockingCivic.name}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: DIPLOMATIC CHANCERY */}
          {activeTab === 'DIPLOMACY' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="text-xs text-slate-300">
                  Manage <span className="text-amber-300 font-semibold">Declarations, Alliances, Pacts &amp; Casus Belli</span>. Relations &amp; Reputation carry across campaign stages.
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <div
                    className={`px-2 py-1 rounded border ${
                      hud.playerReputation >= 0
                        ? 'border-sky-500/35 bg-sky-950/40 text-sky-200'
                        : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                    }`}
                  >
                    Reputation: {hud.playerReputation > 0 ? '+' : ''}
                    {hud.playerReputation}
                  </div>
                  <div className="px-2 py-1 rounded border border-emerald-500/35 bg-emerald-950/40 text-emerald-200">
                    Pacts: {hud.pactsCount}/{MAX_PLAYER_PACTS}
                  </div>
                  <div className="px-2 py-1 rounded border border-teal-500/35 bg-teal-950/40 text-teal-200">
                    Alliances: {hud.alliancesCount}/{MAX_PLAYER_ALLIANCES}
                  </div>
                  <div className="font-semibold text-amber-300 px-2.5 py-1 rounded border border-amber-500/35 bg-amber-950/40">
                    Influence: {p.influence} (+{p.influencePerSec.toFixed(1)}/s)
                  </div>
                </div>
              </div>

              {hud.coalitions.length > 0 && (
                <div className="space-y-1.5">
                  {hud.coalitions.map((coal) => (
                    <div
                      key={coal.id}
                      className={`px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                        coal.targetRealmId === 1
                          ? 'border-red-500/50 bg-red-950/40 text-red-200'
                          : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                      }`}
                    >
                      <span className="font-semibold">
                        Coalition vs {coal.targetName} (Threat {coal.threatScore})
                      </span>
                      <span className="text-slate-300">
                        Members: {coal.memberNames.join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {hud.diplomacy.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  No rival kingdoms remain in this theater.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {hud.diplomacy.map((entry) => {
                    const activePactObj = pactByOtherId.get(entry.realmId);
                    const isAtWar = entry.diplomaticState === 'WAR';
                    const isDeclared = entry.diplomaticState === 'DECLARED';
                    const isTruce = entry.diplomaticState === 'TRUCE';
                    const isBlockedFromWar =
                      entry.hasPact ||
                      entry.pactBreaking ||
                      entry.hasAlliance ||
                      entry.allianceBreaking ||
                      entry.inSameCoalition ||
                      isAtWar ||
                      isDeclared ||
                      (isTruce && entry.truceReason === 'PACT_ENDED');

                    const canExchange =
                      !isAtWar &&
                      !isDeclared &&
                      (freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.CULTURAL_EXCHANGE);
                    const canCharter =
                      !isAtWar &&
                      !isDeclared &&
                      !entry.hasTradeCharter &&
                      (freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.TRADE_CHARTER);
                    const canPact =
                      (freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.FORMAL_PACT) &&
                      !entry.hasPact &&
                      !entry.pactBreaking &&
                      !entry.hasAlliance &&
                      !entry.allianceBreaking &&
                      !isAtWar &&
                      !isDeclared &&
                      hud.pactsCount < MAX_PLAYER_PACTS;
                    const canAlliance =
                      (freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.FORM_ALLIANCE) &&
                      !entry.hasAlliance &&
                      !entry.allianceBreaking &&
                      !isAtWar &&
                      !isDeclared &&
                      (entry.relation >= ALLIANCE_MIN_RELATION || forceAccept) &&
                      hud.alliancesCount < MAX_PLAYER_ALLIANCES;
                    const canClaim =
                      (freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.FABRICATE_CLAIM) &&
                      !entry.hasClaim;
                    const canUnrest =
                      freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.INCITE_UNREST;
                    const canCallAlly =
                      freeInf || p.influence >= DIPLOMACY_ACTION_COSTS.CALL_ALLY_OFFENSIVE;
                    const callableWars = activeWars.filter((w) =>
                      entry.callableWarEnemyIds.includes(w.otherId)
                    );

                    return (
                      <div
                        key={entry.realmId}
                        className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/75 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-sm shrink-0"
                              style={{ backgroundColor: entry.color }}
                            />
                            <span className="font-semibold text-sm text-slate-100">
                              {entry.name}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              {entry.personality}
                            </span>
                            {isAtWar && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-950/80 text-red-300 border border-red-500/50">
                                AT WAR · Exh {entry.warExhaustion}%
                              </span>
                            )}
                            {isDeclared && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/50">
                                WAR IN {Math.ceil(entry.declareCountdownSec)}s
                              </span>
                            )}
                            {isTruce && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-500/35">
                                {entry.truceReason === 'PACT_ENDED' ? 'PACT GRACE' : 'TRUCE'}{' '}
                                {Math.ceil(entry.truceRemainingSec)}s
                              </span>
                            )}
                            {entry.hasAlliance && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/80 text-emerald-200 border border-emerald-400/60">
                                ALLY
                              </span>
                            )}
                            {entry.allianceBreaking && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-950/80 text-red-300 border border-red-500/50">
                                ALLY BREAKING
                              </span>
                            )}
                            {entry.bordersPlayer && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-500/30">
                                Neighbor
                              </span>
                            )}
                            {entry.hasPact && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/40">
                                Pact
                              </span>
                            )}
                            {entry.pactBreaking && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-950/70 text-red-300 border border-red-500/40">
                                Pact Breaking
                              </span>
                            )}
                            {entry.hasTradeCharter && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-500/40">
                                Trade Charter
                              </span>
                            )}
                            {entry.hasClaim && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-500/40">
                                Casus Belli
                              </span>
                            )}
                            {entry.hasClaimOnPlayer && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-950/80 text-orange-300 border border-orange-500/50">
                                CLAIM ON YOU
                              </span>
                            )}
                            {entry.inCoalitionAgainstPlayer && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-950/80 text-red-300 border border-red-500/50">
                                COALITION
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-xs font-mono">
                            <span className="text-slate-300">{entry.landPct.toFixed(1)}% land</span>
                            <span className="text-slate-400">Stab {entry.stability}%</span>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded border ${RELATION_STYLE[entry.relationLabel]}`}
                            >
                              {entry.relationLabel} ({entry.relation >= 0 ? '+' : ''}
                              {entry.relation})
                            </span>
                          </div>
                        </div>

                        {(entry.intentNote || entry.grudgeNote) && (
                          <div className="flex flex-wrap gap-3 text-[11px]">
                            {entry.intentNote && (
                              <span className="text-sky-300">{entry.intentNote}</span>
                            )}
                            {entry.grudgeNote && (
                              <span className="text-rose-300">{entry.grudgeNote}</span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {isAtWar && (
                            <button
                              onClick={() => onDiplomacyAction(entry.realmId, 'SUE_FOR_PEACE')}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-sky-400/50 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60 cursor-pointer"
                              title="Propose status-quo White Peace followed by a 120s Truce"
                            >
                              Sue for Peace (Free)
                            </button>
                          )}
                          {!isBlockedFromWar && (
                            <button
                              onClick={() => onRequestDeclareWar(entry.realmId)}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-red-500/50 bg-red-950/45 text-red-200 hover:bg-red-900/55 cursor-pointer"
                              title="Declare war with normal countdown (no Claim costs -10 global Relations & Reputation)"
                            >
                              Declare War (Free)
                            </button>
                          )}
                          {entry.hasPact && activePactObj && (
                            <>
                              {activePactObj.expiringSoon && (
                                <button
                                  onClick={() => onDiplomacyAction(entry.realmId, 'RENEW_PACT')}
                                  className="px-2.5 py-1 rounded text-[11px] font-semibold border border-emerald-400/55 bg-emerald-950/55 text-emerald-200 hover:bg-emerald-900/60 cursor-pointer"
                                  title="Extend this expiring Pact by 3 minutes (+10 Relations)"
                                >
                                  Renew Pact (Free)
                                </button>
                              )}
                              <button
                                onClick={() => onBreakPact(activePactObj.id)}
                                className="px-2.5 py-1 rounded text-[11px] font-medium border border-red-500/40 bg-red-950/40 text-red-200 hover:bg-red-900/50 cursor-pointer"
                                title="Issue break notice on this Non-Aggression Pact"
                              >
                                Break Pact
                              </button>
                            </>
                          )}
                          <button
                            disabled={!canExchange}
                            onClick={() => onDiplomacyAction(entry.realmId, 'CULTURAL_EXCHANGE')}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-sky-500/35 bg-sky-950/40 text-sky-200 hover:bg-sky-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            title="+0.55 Sci/Cul/s & +22 Relations for 140s"
                          >
                            Cultural Exchange · {DIPLOMACY_ACTION_COSTS.CULTURAL_EXCHANGE} Inf
                          </button>
                          <button
                            disabled={!canCharter}
                            onClick={() => onDiplomacyAction(entry.realmId, 'TRADE_CHARTER')}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-amber-500/35 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            title="Opens cross-border Caravan & Sea Convoy trade for 180s"
                          >
                            Trade Charter · {DIPLOMACY_ACTION_COSTS.TRADE_CHARTER} Inf
                          </button>
                          <button
                            disabled={!canPact}
                            onClick={() => onDiplomacyAction(entry.realmId, 'FORMAL_PACT')}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-emerald-500/35 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            title={`Non-aggression treaty & +40% trade bonus (max ${MAX_PLAYER_PACTS} Pacts)`}
                          >
                            Formal Pact · {DIPLOMACY_ACTION_COSTS.FORMAL_PACT} Inf
                          </button>
                          {!entry.hasAlliance ? (
                            <button
                              disabled={!canAlliance}
                              onClick={() => onDiplomacyAction(entry.realmId, 'FORM_ALLIANCE')}
                              className="px-2.5 py-1 rounded text-[11px] font-medium border border-teal-500/40 bg-teal-950/40 text-teal-200 hover:bg-teal-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              title={`Mutual defense Alliance (requires Relations ≥ +${ALLIANCE_MIN_RELATION}, max ${MAX_PLAYER_ALLIANCES})`}
                            >
                              Alliance · {DIPLOMACY_ACTION_COSTS.FORM_ALLIANCE} Inf
                            </button>
                          ) : (
                            <>
                              <button
                                onClick={() => onDiplomacyAction(entry.realmId, 'BREAK_ALLIANCE')}
                                className="px-2.5 py-1 rounded text-[11px] font-medium border border-red-500/40 bg-red-950/40 text-red-200 hover:bg-red-900/50 cursor-pointer"
                                title="Issue break notice on this Military Alliance"
                              >
                                Break Alliance
                              </button>
                              {callableWars.map((w) => (
                                <button
                                  key={`cta-${entry.realmId}-${w.otherId}`}
                                  disabled={!canCallAlly}
                                  onClick={() => onCallAllyOffensive(entry.realmId, w.otherId)}
                                  className="px-2.5 py-1 rounded text-[11px] font-medium border border-amber-500/45 bg-amber-950/45 text-amber-200 hover:bg-amber-900/55 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                  title={`Ask ally to join offensive war against ${w.otherName} (normal countdown)`}
                                >
                                  Call vs {w.otherName} · {DIPLOMACY_ACTION_COSTS.CALL_ALLY_OFFENSIVE} Inf
                                </button>
                              ))}
                            </>
                          )}
                          <button
                            disabled={!canClaim}
                            onClick={() => onDiplomacyAction(entry.realmId, 'FABRICATE_CLAIM')}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-orange-500/35 bg-orange-950/40 text-orange-200 hover:bg-orange-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            title="+10% attack force & waives claimless war penalty against this realm"
                          >
                            Fabricate Claim · {DIPLOMACY_ACTION_COSTS.FABRICATE_CLAIM} Inf
                          </button>
                          <button
                            disabled={!canUnrest}
                            onClick={() => onDiplomacyAction(entry.realmId, 'INCITE_UNREST')}
                            className="px-2.5 py-1 rounded text-[11px] font-medium border border-rose-500/35 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            title="Drains -24 Stability from target realm, crippling their yields"
                          >
                            Incite Unrest · {DIPLOMACY_ACTION_COSTS.INCITE_UNREST} Inf
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hud.diplomacyLog.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-800 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                    <span>World Diplomacy Chronicle</span>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {hud.diplomacyLog.slice(0, 25).map((log) => (
                      <div
                        key={log.id}
                        className="text-[11px] font-mono flex items-start gap-2 text-slate-300"
                      >
                        <span className="text-slate-500 shrink-0">
                          {log.yearLabel} ({Math.floor(log.elapsedSec)}s)
                        </span>
                        <span
                          className={
                            log.category === 'WAR' || log.category === 'COALITION'
                              ? 'text-red-300'
                              : log.category === 'ALLIANCE' || log.category === 'PACT'
                                ? 'text-emerald-300'
                                : log.category === 'PEACE'
                                  ? 'text-sky-300'
                                  : 'text-amber-200'
                          }
                        >
                          {log.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: LEGACY PATHS & IMPERIAL VICTORY */}
          {activeTab === 'LEGACY' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-amber-500/35 bg-gradient-to-r from-amber-950/35 via-slate-900/80 to-slate-900/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                    <Crown className="w-4 h-4" />
                    Grand Imperial Legacy Victory
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    Complete <span className="text-amber-200 font-semibold">3 of 4 Legacy Paths</span> and hold{' '}
                    <span className="text-amber-200 font-semibold">45%+ Theater Territory</span> to achieve a Grand Legacy Victory (alternative to 75% Military Domination).
                  </p>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <div className="px-3 py-1.5 rounded bg-slate-900 border border-amber-500/30 text-amber-200">
                    Paths: {hud.completedLegacyCount}/3
                  </div>
                  <div className="px-3 py-1.5 rounded bg-slate-900 border border-sky-500/30 text-sky-200">
                    Land: {p.landPct.toFixed(1)}%/45%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {hud.legacyPaths.map((lp) => {
                  const Icon =
                    lp.id === 'MILITARY'
                      ? Swords
                      : lp.id === 'ECONOMIC'
                        ? Landmark
                        : lp.id === 'SCIENTIFIC'
                          ? Shield
                          : Flame;
                  return (
                    <div
                      key={lp.id}
                      className={`p-4 rounded-lg border transition-all ${
                        lp.completed
                          ? 'border-amber-400/70 bg-amber-950/25'
                          : 'border-slate-800 bg-slate-900/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4" style={{ color: lp.accent }} />
                          <span className="text-sm font-bold text-slate-100">{lp.title}</span>
                        </div>
                        <span
                          className="text-xs font-mono font-bold"
                          style={{ color: lp.completed ? '#34D399' : lp.accent }}
                        >
                          {lp.completed ? 'COMPLETED' : `${lp.progressPct}%`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5">{lp.subtitle}</p>
                      <div className="mt-2.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${lp.progressPct}%`,
                            backgroundColor: lp.completed ? '#34D399' : lp.accent,
                          }}
                        />
                      </div>
                      <div className="mt-2.5 text-[11px] text-amber-200/90 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Permanent Reward: {lp.bonusLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
StatecraftCouncil.displayName = 'StatecraftCouncil';
