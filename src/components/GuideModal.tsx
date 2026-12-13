import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Compass,
  KeyRound,
  Sparkles,
  X,
} from 'lucide-react';
import { CROWNAGE_UPGRADES, HOW_TO_PLAY_RULES } from '../data/guideData';
import { audioEngine } from '../game/audio';

interface GuideModalProps {
  open: boolean;
  activeTab: 'rules' | 'upgrades';
  isInMatch: boolean;
  seal1Unlocked: boolean;
  seal2Unlocked: boolean;
  vaultUnlocked: boolean;
  onChangeTab: (tab: 'rules' | 'upgrades') => void;
  onBreakSeal2: () => void;
  onUnlockVault: () => void;
  onOpenVault: () => void;
  onClose: () => void;
}

type Cardinal = 'N' | 'E' | 'S' | 'W';
type CipherArrow = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

const ASTROLABE_SEQUENCE: Cardinal[] = ['N', 'E', 'S', 'W', 'N'];
const KONAMI_TOUCH_SEQUENCE: CipherArrow[] = [
  'UP',
  'UP',
  'DOWN',
  'DOWN',
  'LEFT',
  'RIGHT',
  'LEFT',
  'RIGHT',
];

export const GuideModal: React.FC<GuideModalProps> = React.memo(({
  open,
  activeTab,
  isInMatch,
  seal1Unlocked,
  seal2Unlocked,
  vaultUnlocked,
  onChangeTab,
  onBreakSeal2,
  onUnlockVault,
  onOpenVault,
  onClose,
}) => {
  const [marginOpen, setMarginOpen] = useState(false);
  const [dialStep, setDialStep] = useState(0);
  const [ringAngle, setRingAngle] = useState(0);
  const [errorFlash, setErrorFlash] = useState(false);
  const [cipherWord, setCipherWord] = useState('');
  const [cipherArrowStep, setCipherArrowStep] = useState(0);
  const [cipherError, setCipherError] = useState(false);

  useEffect(() => {
    if (!open || vaultUnlocked) {
      setCipherWord('');
      setCipherArrowStep(0);
      setCipherError(false);
      setErrorFlash(false);
    }
  }, [open, vaultUnlocked]);

  if (!open) return null;

  const handleDialClick = (dir: Cardinal) => {
    if (!seal1Unlocked || seal2Unlocked) return;
    const expected = ASTROLABE_SEQUENCE[dialStep];
    if (dir === expected) {
      const nextStep = dialStep + 1;
      setDialStep(nextStep);
      setRingAngle((prev) => prev + 90);
      setErrorFlash(false);
      if (nextStep >= ASTROLABE_SEQUENCE.length) {
        onBreakSeal2();
      } else {
        audioEngine.playAstrolabeStep(nextStep);
      }
    } else {
      audioEngine.playAstrolabeError();
      setDialStep(0);
      setRingAngle(0);
      setErrorFlash(true);
      window.setTimeout(() => setErrorFlash(false), 550);
    }
  };

  const triggerCipherUnlock = () => {
    setCipherWord('');
    setCipherArrowStep(0);
    setCipherError(false);
    onUnlockVault();
    onClose();
  };

  const handleCipherWordChange = (val: string) => {
    setCipherWord(val);
    setCipherError(false);
    if (val.trim().toLowerCase().endsWith('crown')) {
      triggerCipherUnlock();
    }
  };

  const handleCipherWordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cipherWord.trim().toLowerCase() === 'crown') {
      triggerCipherUnlock();
    } else {
      audioEngine.playAstrolabeError();
      setCipherError(true);
      window.setTimeout(() => setCipherError(false), 550);
    }
  };

  const handleCipherArrowTap = (dir: CipherArrow) => {
    if (!seal2Unlocked || vaultUnlocked) return;
    const expected = KONAMI_TOUCH_SEQUENCE[cipherArrowStep];
    if (dir === expected) {
      const nextStep = cipherArrowStep + 1;
      setCipherArrowStep(nextStep);
      setCipherError(false);
      if (nextStep >= KONAMI_TOUCH_SEQUENCE.length) {
        triggerCipherUnlock();
      } else {
        audioEngine.playAstrolabeStep(Math.min(5, Math.ceil((nextStep / 8) * 5)));
      }
    } else if (dir === KONAMI_TOUCH_SEQUENCE[0]) {
      audioEngine.playAstrolabeStep(1);
      setCipherArrowStep(1);
      setCipherError(false);
    } else {
      audioEngine.playAstrolabeError();
      setCipherArrowStep(0);
      setCipherError(true);
      window.setTimeout(() => setCipherError(false), 550);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-6 bg-[#09111E]/85"
      role="dialog"
      aria-modal="true"
      aria-label="Crownage Atlas QoL and Rules Guide"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] sm:max-h-[86dvh] flex flex-col bg-[#111827] border border-slate-700/80 rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-800">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-wide truncate">
              Tactical Field Codex
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 truncate">
              {isInMatch
                ? 'Simulation paused while reviewing rules and Crownage.io design upgrades.'
                : 'Core strategy rules and researched Crownage.io quality-of-life improvements.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" />
            <span>{isInMatch ? 'Resume Match' : 'Close'}</span>
          </button>
        </div>

        {/* Interactive Tab Switcher */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#0D1526] overflow-x-auto no-scrollbar shrink-0">
          <div className="inline-flex p-1 bg-[#111827] border border-slate-700/60 rounded-md gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onChangeTab('rules')}
              className={`inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'rules'
                  ? 'bg-[#E5A93C] text-[#09111E]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>How to Play & Formulas</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('upgrades')}
              className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'upgrades'
                  ? 'bg-[#E5A93C] text-[#09111E]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Crownage.io Research & Upgrades</span>
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
            <BookOpen className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>Press G anytime to toggle</span>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto atlas-scroll px-6 py-5">
          {activeTab === 'rules' ? (
            <div>
              <div className="divide-y divide-slate-800">
                {HOW_TO_PLAY_RULES.map((rule) => (
                  <div key={rule.id} className="py-5 first:pt-1 last:pb-3">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-2">
                      <h3 className="text-base font-semibold text-white">
                        <span className="font-mono-num text-[#E5A93C] mr-2">{rule.index}.</span>
                        {rule.title}
                      </h3>
                      <span className="font-mono-num text-xs text-sky-300">
                        {rule.keyFormula}
                      </span>
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                      {rule.summary}
                    </p>
                    <p className="text-xs text-slate-400 mt-2">
                      <span className="font-semibold text-[#E5A93C]">Tactical Tip:</span>{' '}
                      {rule.proTip}
                    </p>
                  </div>
                ))}
              </div>

              {/* Subtle Cartographer's Colophon Footer (Gateway to Seal II) */}
              <div className="mt-4 pt-4 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setMarginOpen((v) => !v);
                    }}
                    className={`inline-flex items-center gap-2 text-xs tracking-wide transition-colors cursor-pointer ${
                      seal1Unlocked || marginOpen
                        ? 'text-[#E5A93C] hover:text-[#FDE68A]'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span className="font-display">Cartographer&apos;s Margin · Folio IX</span>
                  </button>
                  <span className="font-mono-num text-[11px] text-slate-600">
                    {vaultUnlocked
                      ? 'Seals I · II · III Unsealed'
                      : seal2Unlocked
                        ? 'Seals I · II Broken'
                        : seal1Unlocked
                          ? 'Seal I Broken'
                          : 'Royal Cartography Press'}
                  </span>
                </div>

                {marginOpen && (
                  <div className="mt-4 p-5 bg-[#09111E] border border-[#E5A93C]/35 rounded-md">
                    {vaultUnlocked ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <div className="font-display text-sm font-semibold text-[#FDE68A]">
                            The Sovereign Vault Stands Open
                          </div>
                          <p className="text-xs text-slate-300 mt-1">
                            All three Cartographer&apos;s Seals have been shattered. Press{' '}
                            <span className="font-mono-num text-[#E5A93C]">~</span> anytime or open
                            the Vault directly to command the live atlas.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenVault();
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Open Sovereign Vault</span>
                        </button>
                      </div>
                    ) : !seal1Unlocked ? (
                      <div>
                        <div className="font-display text-sm font-semibold text-slate-200">
                          Marginalia of the First Seal
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed mt-1.5 max-w-2xl">
                          &ldquo;No instrument in this folio will turn until the Golden Crown has
                          been struck sevenfold. Seek the hexagonal crest on the Atlas Title Screen
                          or the Crown sigil upon your War Table.&rdquo;
                        </p>
                      </div>
                    ) : !seal2Unlocked ? (
                      <div className="flex flex-col sm:flex-row items-center gap-6">
                        {/* Interactive SVG Brass Astrolabe Lock */}
                        <div className="relative w-44 h-44 shrink-0 select-none">
                          <svg
                            viewBox="0 0 180 180"
                            className="w-full h-full"
                            aria-hidden="true"
                          >
                            {/* Outer engraved brass bezel */}
                            <circle
                              cx="90"
                              cy="90"
                              r="82"
                              fill="#0D1526"
                              stroke={errorFlash ? '#EF4444' : '#E5A93C'}
                              strokeWidth="1.6"
                              strokeOpacity="0.85"
                            />
                            {/* Rotating celestial degree ring */}
                            <g
                              style={{
                                transform: `rotate(${ringAngle}deg)`,
                                transformOrigin: '90px 90px',
                                transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            >
                              <circle
                                cx="90"
                                cy="90"
                                r="64"
                                fill="none"
                                stroke="rgba(229,169,60,0.4)"
                                strokeWidth="1.2"
                                strokeDasharray="4 4"
                              />
                              <polygon
                                points="90,34 102,78 146,90 102,102 90,146 78,102 34,90 78,78"
                                fill="rgba(229,169,60,0.12)"
                                stroke="#E5A93C"
                                strokeWidth="1.1"
                              />
                              <circle cx="90" cy="34" r="3" fill="#FDE68A" />
                            </g>
                            {/* Counter-rotating inner ring */}
                            <g
                              style={{
                                transform: `rotate(${-ringAngle * 0.5}deg)`,
                                transformOrigin: '90px 90px',
                                transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            >
                              <circle
                                cx="90"
                                cy="90"
                                r="30"
                                fill="#111827"
                                stroke="rgba(229,169,60,0.65)"
                                strokeWidth="1.3"
                              />
                              <line
                                x1="90"
                                y1="62"
                                x2="90"
                                y2="118"
                                stroke="rgba(229,169,60,0.35)"
                                strokeWidth="1"
                              />
                              <line
                                x1="62"
                                y1="90"
                                x2="118"
                                y2="90"
                                stroke="rgba(229,169,60,0.35)"
                                strokeWidth="1"
                              />
                            </g>
                            <text
                              x="90"
                              y="94"
                              textAnchor="middle"
                              fill="#FDE68A"
                              fontSize="12"
                              fontFamily="JetBrains Mono, monospace"
                              fontWeight="700"
                            >
                              {dialStep}/5
                            </text>
                          </svg>

                          {/* Cardinal Compass Rune Buttons: N, E, S, W */}
                          {(
                            [
                              { dir: 'N' as Cardinal, pos: 'top-1 left-1/2 -translate-x-1/2' },
                              { dir: 'E' as Cardinal, pos: 'right-1 top-1/2 -translate-y-1/2' },
                              { dir: 'S' as Cardinal, pos: 'bottom-1 left-1/2 -translate-x-1/2' },
                              { dir: 'W' as Cardinal, pos: 'left-1 top-1/2 -translate-y-1/2' },
                            ]
                          ).map(({ dir, pos }) => {
                            const lit = ASTROLABE_SEQUENCE.slice(0, dialStep).includes(dir);
                            return (
                              <button
                                key={dir}
                                type="button"
                                onClick={() => handleDialClick(dir)}
                                className={`absolute ${pos} w-7 h-7 rounded-full font-display text-xs font-bold border transition-colors cursor-pointer ${
                                  lit
                                    ? 'bg-[#E5A93C] text-[#09111E] border-[#FDE68A]'
                                    : 'bg-[#111827] text-[#E5A93C] border-[#E5A93C]/55 hover:border-[#FDE68A] hover:text-white'
                                }`}
                                aria-label={`Turn astrolabe to ${dir}`}
                              >
                                {dir}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex-1">
                          <div className="font-display text-sm font-semibold text-[#FDE68A]">
                            Seal II · The Brass Astrolabe Lock
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed mt-1.5">
                            &ldquo;From Polar North, follow the sun&apos;s full clockwise circuit
                            around the atlas until it returns to the North Star.&rdquo;
                          </p>
                          <p className="font-mono-num text-[11px] text-slate-400 mt-2.5">
                            Alignment progress: {dialStep} of 5 bearings locked
                            {errorFlash ? ' · Misaligned — rings reset' : ''}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <div className="font-display text-sm font-semibold text-[#FDE68A]">
                            Seal II Shattered · Inscription of the Final Cipher
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed mt-1.5 max-w-2xl">
                            &ldquo;On desktop, close this codex and type{' '}
                            <span className="font-mono-num font-semibold text-[#FDE68A]">CROWN</span>{' '}
                            (or press{' '}
                            <span className="font-mono-num text-sky-300">↑ ↑ ↓ ↓ ← → ← →</span>). On
                            phones &amp; touchscreens, inscribe the word or tap the brass rune pad
                            below to unseal the Sovereign Vault.&rdquo;
                          </p>
                        </div>

                        {/* Phone & Touch Cipher Pad (Word Input OR Tappable Konami Runes) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/90">
                          {/* Option A: On-screen keyboard word inscription */}
                          <form
                            onSubmit={handleCipherWordSubmit}
                            className="flex flex-col justify-between gap-2 p-3 bg-[#111827]/90 border border-slate-700/70 rounded-md"
                          >
                            <div>
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                Inscribe Sovereign Word
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Tap to open your phone keyboard and type the word.
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={cipherWord}
                                onChange={(e) => handleCipherWordChange(e.target.value)}
                                placeholder="Type CROWN..."
                                autoCapitalize="characters"
                                autoCorrect="off"
                                spellCheck={false}
                                className={`flex-1 min-w-0 px-2.5 py-2 text-xs font-mono-num uppercase tracking-widest bg-[#09111E] border rounded text-[#FDE68A] placeholder:text-slate-500 focus:outline-none ${
                                  cipherError
                                    ? 'border-red-500'
                                    : 'border-slate-700 focus:border-[#E5A93C]'
                                }`}
                              />
                              <button
                                type="submit"
                                className="px-3 py-2 text-xs font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                              >
                                Unseal
                              </button>
                            </div>
                          </form>

                          {/* Option B: Tappable Konami Directional Rune Pad */}
                          <div className="flex flex-col justify-between gap-2 p-3 bg-[#111827]/90 border border-slate-700/70 rounded-md">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                Touch Rune Sequence
                              </span>
                              <span
                                className={`font-mono-num text-[11px] font-semibold ${
                                  cipherError ? 'text-red-400' : 'text-sky-300'
                                }`}
                              >
                                {cipherError
                                  ? 'Reset · 0/8'
                                  : `${cipherArrowStep}/8`}
                              </span>
                            </div>

                            <div className="grid grid-cols-4 gap-1.5">
                              {(
                                [
                                  { dir: 'UP' as CipherArrow, icon: ArrowUp, label: 'Up rune' },
                                  { dir: 'DOWN' as CipherArrow, icon: ArrowDown, label: 'Down rune' },
                                  { dir: 'LEFT' as CipherArrow, icon: ArrowLeft, label: 'Left rune' },
                                  {
                                    dir: 'RIGHT' as CipherArrow,
                                    icon: ArrowRight,
                                    label: 'Right rune',
                                  },
                                ] as const
                              ).map(({ dir, icon: Icon, label }) => (
                                <button
                                  key={dir}
                                  type="button"
                                  onClick={() => handleCipherArrowTap(dir)}
                                  aria-label={label}
                                  className={`flex items-center justify-center min-h-[40px] rounded border transition-colors active:scale-95 cursor-pointer ${
                                    cipherError
                                      ? 'bg-red-950/50 border-red-500/70 text-red-300'
                                      : 'bg-[#09111E] border-[#E5A93C]/45 text-[#FDE68A] hover:border-[#E5A93C] active:bg-[#E5A93C] active:text-[#09111E]'
                                  }`}
                                >
                                  <Icon className="w-4 h-4" />
                                </button>
                              ))}
                            </div>

                            <div className="grid grid-cols-8 gap-1 pt-0.5">
                              {KONAMI_TOUCH_SEQUENCE.map((_, idx) => (
                                <div
                                  key={idx}
                                  className={`h-1 rounded-full transition-colors ${
                                    idx < cipherArrowStep ? 'bg-[#E5A93C]' : 'bg-slate-700'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="pb-5 border-b border-slate-800">
                <h3 className="text-base font-semibold text-white mb-1.5">
                  What We Researched About Crownage.io
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Crownage.io combines real-time regional territory conquest (inspired by
                  Territorial.io and OpenFront.io) with medieval settlements, autonomous gold
                  caravans, naval fleets, and diplomatic pacts. Below are the seven concrete
                  quality-of-life and game mechanic upgrades designed to make those systems
                  immediately legible, deeper, and easier to command—every single one is live and
                  playable in this app.
                </p>
              </div>

              <div className="divide-y divide-slate-800">
                {CROWNAGE_UPGRADES.map((item, idx) => (
                  <div key={item.id} className="py-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                      <h4 className="text-[15px] font-semibold text-white">
                        <span className="font-mono-num text-[#E5A93C] mr-2">
                          0{idx + 1}.
                        </span>
                        {item.title}
                      </h4>
                      <span
                        className={`text-xs font-medium ${
                          item.category === 'Quality of Life'
                            ? 'text-sky-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {item.category}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
                      <div>
                        <div className="text-xs font-semibold text-slate-400 mb-1">
                          Original Crownage.io Friction
                        </div>
                        <p className="text-slate-300/90 leading-relaxed text-[13px]">
                          {item.crownageFriction}
                        </p>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-[#E5A93C] mb-1">
                          Implemented Enhancement
                        </div>
                        <p className="text-slate-200 leading-relaxed text-[13px]">
                          {item.atlasSolution}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-400 mt-2.5">
                      <span className="text-slate-300 font-medium">Player Impact:</span>{' '}
                      {item.impact}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
GuideModal.displayName = 'GuideModal';
