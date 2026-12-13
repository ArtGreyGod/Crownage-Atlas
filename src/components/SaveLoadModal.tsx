import React from 'react';
import {
  Clock,
  Crown,
  FolderOpen,
  Globe2,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AUTOSAVE_SLOT_ID, MANUAL_SLOT_IDS } from '../game/saveManager';
import { getStageRoman, SaveSlotSummary } from '../game/types';

interface SaveLoadModalProps {
  open: boolean;
  canSaveCurrent: boolean;
  currentLabel: string;
  saves: SaveSlotSummary[];
  onSaveToSlot: (slotId: string, slotName: string) => void;
  onLoadFromSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onClose: () => void;
}

function formatSavedTime(ts: number): string {
  try {
    const d = new Date(ts);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Saved';
  }
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = React.memo(({
  open,
  canSaveCurrent,
  currentLabel,
  saves,
  onSaveToSlot,
  onLoadFromSlot,
  onDeleteSlot,
  onClose,
}) => {
  if (!open) return null;

  const autoSave = saves.find((s) => s.slotId === AUTOSAVE_SLOT_ID) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#09111E]/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[85vh] flex flex-col bg-[#0F172A] border border-amber-500/40 rounded-xl shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <Save className="w-4 h-4 text-[#E5A93C]" />
            <div>
              <h2 className="font-display text-base font-bold text-white tracking-wide">
                Campaign Chronicle · Save & Load
              </h2>
              <p className="text-[11px] text-slate-400">
                {canSaveCurrent
                  ? `Active Campaign: ${currentLabel}`
                  : 'Restore any saved Regional, Continental, Super-Region, or World Stage campaign.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close Save Manager"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Auto-Save Row */}
          <div className="p-3.5 rounded-lg border border-sky-500/35 bg-sky-950/20">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-300 uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                <span>Royal Auto-Save</span>
              </div>
              {autoSave && (
                <span className="text-[11px] text-slate-400 font-mono-num">
                  {formatSavedTime(autoSave.savedAt)}
                </span>
              )}
            </div>

            {autoSave ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <span>{autoSave.mapName}</span>
                    {autoSave.campaignStage > 1 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                        <Globe2 className="w-2.5 h-2.5" /> Stage {getStageRoman(autoSave.campaignStage)} Atlas
                      </span>
                    )}
                    {autoSave.phase === 'VICTORY' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                        <Crown className="w-2.5 h-2.5" /> Conquered
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 font-mono-num">
                    {autoSave.yearLabel} · {autoSave.landPct.toFixed(1)}% Land ·{' '}
                    {autoSave.completedLegacies}/4 Legacies · {autoSave.difficultyId.toUpperCase()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadFromSlot(autoSave.slotId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/50 rounded hover:bg-sky-500/30 transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Load</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Auto-saves automatically every 45 seconds during play, on pause, and upon victory.
              </p>
            )}
          </div>

          {/* 4 Manual Save Slots */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Manual Campaign Slots
            </div>

            {MANUAL_SLOT_IDS.map((slotId, index) => {
              const existing = saves.find((s) => s.slotId === slotId) ?? null;
              const defaultLabel = `Chronicle Slot ${index + 1}`;
              return (
                <div
                  key={slotId}
                  className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/75 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-num font-bold text-[#E5A93C]">
                        0{index + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {existing ? existing.mapName : 'Empty Chronicle Slot'}
                      </span>
                      {existing && existing.campaignStage > 1 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40">
                          <Globe2 className="w-2.5 h-2.5" /> Stage {getStageRoman(existing.campaignStage)}
                        </span>
                      )}
                      {existing?.phase === 'VICTORY' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                          Victory
                        </span>
                      )}
                    </div>
                    {existing ? (
                      <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                        {existing.yearLabel} · {existing.landPct.toFixed(1)}% Land ·{' '}
                        {existing.completedLegacies}/4 Legacies · {formatSavedTime(existing.savedAt)}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Available for saving your current empire and map state
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canSaveCurrent && (
                      <button
                        type="button"
                        onClick={() => onSaveToSlot(slotId, defaultLabel)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#E5A93C] text-[#09111E] rounded hover:bg-[#F2BA52] transition-colors cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{existing ? 'Overwrite' : 'Save'}</span>
                      </button>
                    )}
                    {existing && (
                      <>
                        <button
                          type="button"
                          onClick={() => onLoadFromSlot(slotId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-800 text-slate-200 border border-slate-600/80 rounded hover:border-sky-400 hover:text-white transition-colors cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSlot(slotId)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 bg-slate-800/80 rounded border border-slate-700/70 transition-colors cursor-pointer"
                          title="Delete save slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
SaveLoadModal.displayName = 'SaveLoadModal';
