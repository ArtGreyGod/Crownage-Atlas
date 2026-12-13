import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KeyRound, Swords } from 'lucide-react';
import { EndModal } from './components/EndModal';
import { CameraControlHandle, GameCanvas, HoverInfo } from './components/GameCanvas';
import { GuideModal } from './components/GuideModal';
import { HoverTooltip } from './components/HoverTooltip';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SovereignVaultDrawer } from './components/SovereignVaultDrawer';
import { CouncilTab, StatecraftCouncil } from './components/StatecraftCouncil';
import { TacticalHud } from './components/TacticalHud';
import { TitleOverlay } from './components/TitleOverlay';
import { audioEngine } from './game/audio';
import { GameEngine } from './game/engine';
import {
  AUTOSAVE_SLOT_ID,
  deleteSaveSlot,
  getConqueredTheaters,
  getLatestSaveSummary,
  listSaveSummaries,
  loadCampaignFromSlot,
  recordConqueredTheater,
  saveCampaignToSlot,
} from './game/saveManager';
import {
  CivicId,
  CommandMode,
  DEFAULT_GOD_MODE,
  DifficultyId,
  DiplomacyActionType,
  getMapMeta,
  GraphicsResolutionId,
  HudSnapshot,
  isMapUnlocked,
  MapId,
  PendingWarConfirmation,
  PolicyId,
  RegimentClass,
  RegimentStance,
  SaveSlotSummary,
  TaxPolicy,
  TechId,
  TouchNavMode,
  TownUpgrade,
  TutorialMilestones,
} from './game/types';

const VAULT_STORAGE_KEY = 'crownage_vault_v1';
const GRAPHICS_STORAGE_KEY = 'crownage_graphics_v1';
const KONAMI_ARROWS = [
  'arrowup',
  'arrowup',
  'arrowdown',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'arrowleft',
  'arrowright',
];

interface VaultStorageState {
  seal1: boolean;
  seal2: boolean;
  unlocked: boolean;
  unlockAllStages: boolean;
}

function readVaultStorage(): VaultStorageState {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return { seal1: false, seal2: false, unlocked: false, unlockAllStages: false };
    const parsed = JSON.parse(raw) as Partial<VaultStorageState>;
    const unlocked = Boolean(parsed.unlocked);
    return {
      seal1: Boolean(parsed.seal1 || unlocked),
      seal2: Boolean(parsed.seal2 || unlocked),
      unlocked,
      unlockAllStages: Boolean(unlocked && parsed.unlockAllStages),
    };
  } catch {
    return { seal1: false, seal2: false, unlocked: false, unlockAllStages: false };
  }
}

function writeVaultStorage(state: VaultStorageState): void {
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage restrictions
  }
}

function readGraphicsResolution(): GraphicsResolutionId {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'ultra') {
      return raw;
    }
    const isLikelyPhone =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches);
    return isLikelyPhone ? 'medium' : 'high';
  } catch {
    return 'high';
  }
}

function writeGraphicsResolution(res: GraphicsResolutionId): void {
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, res);
  } catch {
    // ignore storage restrictions
  }
}

export default function App() {
  const [selectedMap, setSelectedMap] = useState<MapId>('iberian_strait');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>('lord');
  const [graphicsResolution, setGraphicsResolution] = useState<GraphicsResolutionId>(() =>
    readGraphicsResolution()
  );
  const [touchNavMode, setTouchNavMode] = useState<TouchNavMode>('COMMAND');
  const cameraControlRef = useRef<CameraControlHandle | null>(null);
  const [commandMode, setCommandMode] = useState<CommandMode>('ATTACK');
  const [musterClass, setMusterClass] = useState<RegimentClass>('VANGUARD');
  const [allocationPct, setAllocationPct] = useState<number>(0.35);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [guideTab, setGuideTab] = useState<'rules' | 'upgrades'>('upgrades');
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
  const [councilTab, setCouncilTab] = useState<CouncilTab>('RESEARCH');
  const [saveLoadOpen, setSaveLoadOpen] = useState<boolean>(false);
  const [savesList, setSavesList] = useState<SaveSlotSummary[]>(() => listSaveSummaries());
  const [latestSave, setLatestSave] = useState<SaveSlotSummary | null>(() => getLatestSaveSummary());
  const [conqueredTheaters, setConqueredTheaters] = useState<MapId[]>(() => getConqueredTheaters());
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [pendingWarConfirm, setPendingWarConfirm] = useState<PendingWarConfirmation | null>(null);

  // Elaborate Three-Seal Easter Egg -> Sovereign Vault state
  const [sealState, setSealState] = useState<VaultStorageState>(() => readVaultStorage());
  const vaultUnlockAll = sealState.unlocked && sealState.unlockAllStages;
  const [crownTaps, setCrownTaps] = useState<number>(0);
  const [vaultOpen, setVaultOpen] = useState<boolean>(false);
  const [sealNotice, setSealNotice] = useState<{ title: string; body: string } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const wordBufRef = useRef<string>('');
  const arrowBufRef = useRef<string[]>([]);

  const engineRef = useRef<GameEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new GameEngine('iberian_strait', 'lord');
  }
  const safeEngineRef = engineRef as React.MutableRefObject<GameEngine>;

  const [hud, setHud] = useState<HudSnapshot>(() => safeEngineRef.current.getHudSnapshot());
  const wasPlayingBeforeGuideRef = useRef<boolean>(false);
  const wasPlayingBeforeSaveLoadRef = useRef<boolean>(false);
  const wasPlayingBeforeWarConfirmRef = useRef<boolean>(false);
  const crownTapsRef = useRef<number>(0);
  crownTapsRef.current = crownTaps;
  const tooltipElRef = useRef<HTMLDivElement | null>(null);
  const hoverPosRef = useRef<{ x: number; y: number }>({ x: -9999, y: -9999 });

  const syncHud = useCallback(() => {
    setHud(safeEngineRef.current.getHudSnapshot());
  }, [safeEngineRef]);

  const applyTooltipPos = useCallback((x: number, y: number) => {
    const el = tooltipElRef.current;
    if (!el || typeof window === 'undefined') return;
    const w = el.offsetWidth || 268;
    const h = el.offsetHeight || 195;
    const tx = Math.min(window.innerWidth - w - 12, Math.max(12, x + 18));
    const ty = Math.min(window.innerHeight - h - 12, Math.max(72, y + 18));
    el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
  }, []);

  const handleHoverPosUpdate = useCallback(
    (pos: { x: number; y: number } | null) => {
      if (!pos) {
        hoverPosRef.current = { x: -9999, y: -9999 };
        if (tooltipElRef.current) {
          tooltipElRef.current.style.transform = 'translate3d(-9999px, -9999px, 0)';
        }
        return;
      }
      hoverPosRef.current = pos;
      applyTooltipPos(pos.x, pos.y);
    },
    [applyTooltipPos]
  );

  useLayoutEffect(() => {
    if (hoverInfo && hoverPosRef.current.x > -9000) {
      applyTooltipPos(hoverPosRef.current.x, hoverPosRef.current.y);
    }
  }, [hoverInfo, applyTooltipPos]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, []);

  const showSealNotice = useCallback((title: string, body: string, durationMs = 5600) => {
    setSealNotice({ title, body });
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSealNotice(null);
      noticeTimerRef.current = null;
    }, durationMs);
  }, []);

  const handleCrownTap = useCallback(() => {
    audioEngine.unlock();
    if (sealState.seal1) {
      audioEngine.playSealTap(7);
      if (!sealState.seal2) {
        showSealNotice(
          'Seal I Already Broken',
          'Open the Field Codex (Guide) and inspect Cartographer’s Margin · Folio IX at the bottom.'
        );
      } else if (!sealState.unlocked) {
        showSealNotice(
          'Seals I & II Broken · Final Cipher Awaits',
          'Open Field Codex → Folio IX to use the Touch Cipher Pad on phones, or type CROWN on keyboard.'
        );
      }
      return;
    }
    const next = crownTapsRef.current + 1;
    if (next >= 7) {
      audioEngine.playSealUnlocked(1);
      const updated = { ...sealState, seal1: true };
      setSealState(updated);
      writeVaultStorage(updated);
      showSealNotice(
        'Seal I Broken · The Sevenfold Crown',
        'A hidden brass mechanism stirs in the Field Codex (Guide) — seek Cartographer’s Margin · Folio IX.'
      );
      setCrownTaps(7);
      crownTapsRef.current = 7;
    } else {
      audioEngine.playSealTap(next);
      setCrownTaps(next);
      crownTapsRef.current = next;
    }
  }, [sealState, showSealNotice]);

  const handleBreakSeal2 = useCallback(() => {
    audioEngine.playSealUnlocked(2);
    const updated = { ...sealState, seal1: true, seal2: true };
    setSealState(updated);
    writeVaultStorage(updated);
    showSealNotice(
      'Seal II Broken · Celestial Astrolabe',
      'Use the Touch Cipher Pad right below in Folio IX (phones), or close the Codex and type CROWN / ↑ ↑ ↓ ↓ ← → ← →.',
      7000
    );
  }, [sealState, showSealNotice]);

  const handleUnlockVault = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playVaultUnlocked();
    const updated: VaultStorageState = {
      seal1: true,
      seal2: true,
      unlocked: true,
      unlockAllStages: sealState.unlockAllStages,
    };
    setSealState(updated);
    writeVaultStorage(updated);
    setVaultOpen(true);
    safeEngineRef.current.godTriggerVaultCeremony();
    syncHud();
    showSealNotice(
      'Seal III Shattered · The Sovereign Vault Unsealed',
      'God Mode, All-Stage Atlas Unlock, Live Brushes, and Debug Overlays are now yours. Press ~ anytime to toggle.',
      6500
    );
  }, [safeEngineRef, sealState.unlockAllStages, syncHud, showSealNotice]);

  const handleToggleVault = useCallback(() => {
    if (!sealState.unlocked) return;
    audioEngine.unlock();
    audioEngine.playUiClick();
    setVaultOpen((v) => !v);
  }, [sealState.unlocked]);

  const handleToggleUnlockAllStages = useCallback(() => {
    if (!sealState.unlocked) return;
    audioEngine.unlock();
    audioEngine.playUiClick();
    const nextUnlockAll = !sealState.unlockAllStages;
    const updated: VaultStorageState = { ...sealState, unlockAllStages: nextUnlockAll };
    setSealState(updated);
    writeVaultStorage(updated);
    if (!nextUnlockAll && !isMapUnlocked(selectedMap, conqueredTheaters, false)) {
      setSelectedMap('iberian_strait');
      if (safeEngineRef.current.phase === 'TITLE_MENU') {
        safeEngineRef.current.startTitleDemo('iberian_strait');
        syncHud();
      }
    }
    showSealNotice(
      nextUnlockAll ? 'All Stages & Campaigns Unlocked' : 'Standard Progression Restored',
      nextUnlockAll
        ? 'Every Stage II Continental, Stage III High-Res Super-Region, and Stage IV World Stage map is now open.'
        : 'Stage II, III, and IV theaters once again require conquering their feeder campaigns.',
      4800
    );
  }, [sealState, selectedMap, conqueredTheaters, safeEngineRef, syncHud, showSealNotice]);

  const handleQuickLaunchMap = useCallback(
    (id: MapId) => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      setSelectedMap(id);
      setCommandMode('ATTACK');
      setTouchNavMode('COMMAND');
      setAllocationPct(0.4);
      setSimSpeed(1);
      setHoverInfo(null);
      setPendingWarConfirm(null);
      setGuideOpen(false);
      setCouncilOpen(false);
      setSaveLoadOpen(false);
      setVaultOpen(false);
      wasPlayingBeforeGuideRef.current = false;
      wasPlayingBeforeSaveLoadRef.current = false;
      wasPlayingBeforeWarConfirmRef.current = false;
      safeEngineRef.current.simSpeed = 1;
      safeEngineRef.current.startNewMatch(id, selectedDifficulty);
      syncHud();
      showSealNotice(
        `Launched ${getMapMeta(id).name}`,
        `Sovereign Vault direct deployment into Stage ${getMapMeta(id).stage} (${getMapMeta(id).gridW}×${getMapMeta(id).gridH}).`,
        4000
      );
    },
    [safeEngineRef, selectedDifficulty, syncHud, showSealNotice]
  );

  const handleResealVault = useCallback(() => {
    audioEngine.playUiClick();
    const eng = safeEngineRef.current;
    eng.godMode = {
      ...DEFAULT_GOD_MODE,
      debug: { ...DEFAULT_GOD_MODE.debug },
    };
    eng.simSpeed = 1;
    setSimSpeed(1);
    setVaultOpen(false);
    setCrownTaps(0);
    const reset: VaultStorageState = {
      seal1: false,
      seal2: false,
      unlocked: false,
      unlockAllStages: false,
    };
    setSealState(reset);
    writeVaultStorage(reset);
    if (!isMapUnlocked(selectedMap, conqueredTheaters, false)) {
      setSelectedMap('iberian_strait');
      if (eng.phase === 'TITLE_MENU') {
        eng.startTitleDemo('iberian_strait');
      }
    }
    syncHud();
    showSealNotice(
      'Sovereign Vault Re-Sealed',
      'All three Cartographer’s Seals have been restored. All god-mode overrides and stage unlocks cleared.'
    );
  }, [safeEngineRef, selectedMap, conqueredTheaters, syncHud, showSealNotice]);

  const handleSelectMap = useCallback(
    (id: MapId) => {
      if (!isMapUnlocked(id, conqueredTheaters, vaultUnlockAll)) return;
      audioEngine.unlock();
      audioEngine.playUiClick();
      setSelectedMap(id);
      if (safeEngineRef.current.phase === 'TITLE_MENU') {
        safeEngineRef.current.startTitleDemo(id);
        syncHud();
      }
    },
    [conqueredTheaters, vaultUnlockAll, safeEngineRef, syncHud]
  );

  const handleSelectDifficulty = useCallback((id: DifficultyId) => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setSelectedDifficulty(id);
  }, []);

  const handleSelectGraphicsResolution = useCallback((id: GraphicsResolutionId) => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setGraphicsResolution(id);
    writeGraphicsResolution(id);
  }, []);

  const handleZoomIn = useCallback(() => {
    audioEngine.unlock();
    cameraControlRef.current?.zoomBy(1.28);
  }, []);

  const handleZoomOut = useCallback(() => {
    audioEngine.unlock();
    cameraControlRef.current?.zoomBy(0.78);
  }, []);

  const handleStartGame = useCallback(() => {
    if (!isMapUnlocked(selectedMap, conqueredTheaters, vaultUnlockAll)) return;
    audioEngine.unlock();
    audioEngine.playUiClick();
    setCommandMode('ATTACK');
    setTouchNavMode('COMMAND');
    setAllocationPct(0.4);
    setSimSpeed(1);
    setHoverInfo(null);
    setPendingWarConfirm(null);
    setGuideOpen(false);
    setCouncilOpen(false);
    safeEngineRef.current.simSpeed = 1;
    safeEngineRef.current.startNewMatch(selectedMap, selectedDifficulty);
    syncHud();
  }, [safeEngineRef, selectedMap, selectedDifficulty, conqueredTheaters, vaultUnlockAll, syncHud]);

  const handleStartTutorial = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setCommandMode('ATTACK');
    setTouchNavMode('COMMAND');
    setAllocationPct(0.4);
    setSimSpeed(1);
    setHoverInfo(null);
    setPendingWarConfirm(null);
    setGuideOpen(false);
    setCouncilOpen(false);
    wasPlayingBeforeGuideRef.current = false;
    wasPlayingBeforeSaveLoadRef.current = false;
    wasPlayingBeforeWarConfirmRef.current = false;
    safeEngineRef.current.simSpeed = 1;
    safeEngineRef.current.startTutorial(selectedMap);
    syncHud();
  }, [safeEngineRef, selectedMap, syncHud]);

  const handleSkipTutorialStep = useCallback(
    (stepKey: keyof TutorialMilestones) => {
      audioEngine.playUiClick();
      safeEngineRef.current.completeTutorialStep(stepKey);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleExitTutorialToFreePlay = useCallback(() => {
    audioEngine.playUiClick();
    safeEngineRef.current.exitTutorialToFreePlay();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleReturnTitle = useCallback(() => {
    audioEngine.playUiClick();
    setCommandMode('ATTACK');
    setTouchNavMode('COMMAND');
    setHoverInfo(null);
    setPendingWarConfirm(null);
    setGuideOpen(false);
    setCouncilOpen(false);
    setSaveLoadOpen(false);
    wasPlayingBeforeGuideRef.current = false;
    wasPlayingBeforeSaveLoadRef.current = false;
    wasPlayingBeforeWarConfirmRef.current = false;
    const targetMap: MapId = isMapUnlocked(selectedMap, conqueredTheaters, vaultUnlockAll)
      ? selectedMap
      : 'iberian_strait';
    if (targetMap !== selectedMap) setSelectedMap(targetMap);
    safeEngineRef.current.startTitleDemo(targetMap);
    syncHud();
  }, [safeEngineRef, selectedMap, conqueredTheaters, vaultUnlockAll, syncHud]);

  // Grand-Strategy Statecraft Council & Narrative Event handlers
  const handleOpenCouncil = useCallback((tab?: CouncilTab) => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    if (tab) setCouncilTab(tab);
    setCouncilOpen((prev) => (tab ? true : !prev));
  }, []);

  const handleSelectTech = useCallback(
    (id: TechId) => {
      safeEngineRef.current.setActiveTech(id);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleSelectCivic = useCallback(
    (id: CivicId) => {
      safeEngineRef.current.setActiveCivic(id);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleTogglePolicy = useCallback(
    (id: PolicyId) => {
      safeEngineRef.current.toggleSocialPolicy(id);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleDiplomacyAction = useCallback(
    (realmId: number, action: DiplomacyActionType) => {
      safeEngineRef.current.performDiplomacyAction(realmId, action);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleResolveEvent = useCallback(
    (choiceId: string) => {
      safeEngineRef.current.resolveNarrativeEvent(choiceId);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleRequestDeclareWar = useCallback(
    (req: PendingWarConfirmation) => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      const eng = safeEngineRef.current;
      wasPlayingBeforeWarConfirmRef.current = eng.phase === 'PLAYING';
      if (eng.phase === 'PLAYING') {
        eng.phase = 'PAUSED';
        setHoverInfo(null);
        syncHud();
      }
      setPendingWarConfirm(req);
    },
    [safeEngineRef, syncHud]
  );

  const handleCouncilRequestDeclareWar = useCallback(
    (realmId: number) => {
      const req = safeEngineRef.current.inspectPlayerDeclareWarTarget(realmId);
      if (req) {
        handleRequestDeclareWar(req);
      } else {
        syncHud();
      }
    },
    [safeEngineRef, handleRequestDeclareWar, syncHud]
  );

  const handleConfirmDeclareWar = useCallback(() => {
    if (!pendingWarConfirm) return;
    const eng = safeEngineRef.current;
    eng.declareWar(
      1,
      pendingWarConfirm.targetRealmId,
      pendingWarConfirm.queuedOrder ?? undefined,
      pendingWarConfirm.isTruceBreak,
      false,
      false
    );
    setPendingWarConfirm(null);
    if (
      wasPlayingBeforeWarConfirmRef.current &&
      !guideOpen &&
      !saveLoadOpen &&
      eng.phase === 'PAUSED'
    ) {
      eng.phase = 'PLAYING';
    }
    wasPlayingBeforeWarConfirmRef.current = false;
    syncHud();
  }, [pendingWarConfirm, guideOpen, saveLoadOpen, safeEngineRef, syncHud]);

  const handleCancelDeclareWar = useCallback(() => {
    audioEngine.playUiClick();
    setPendingWarConfirm(null);
    const eng = safeEngineRef.current;
    if (
      wasPlayingBeforeWarConfirmRef.current &&
      !guideOpen &&
      !saveLoadOpen &&
      eng.phase === 'PAUSED'
    ) {
      eng.phase = 'PLAYING';
    }
    wasPlayingBeforeWarConfirmRef.current = false;
    syncHud();
  }, [guideOpen, saveLoadOpen, safeEngineRef, syncHud]);

  const handleResolveDiplomaticDispatch = useCallback(
    (uid: number, choiceId: string) => {
      safeEngineRef.current.resolveDiplomaticDispatch(uid, choiceId);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleRenewPact = useCallback(
    (targetRealmId: number) => {
      safeEngineRef.current.performDiplomacyAction(targetRealmId, 'RENEW_PACT');
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleBreakAlliance = useCallback(
    (allianceId: number) => {
      safeEngineRef.current.breakAllianceById(allianceId, 1);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleSueForPeace = useCallback(
    (targetRealmId: number) => {
      safeEngineRef.current.performDiplomacyAction(targetRealmId, 'SUE_FOR_PEACE');
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleCallAllyOffensive = useCallback(
    (allyId: number, enemyId: number) => {
      safeEngineRef.current.callAllyToOffensiveWar(1, allyId, enemyId);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const refreshSaves = useCallback(() => {
    setSavesList(listSaveSummaries());
    setLatestSave(getLatestSaveSummary());
  }, []);

  const performAutoSave = useCallback(() => {
    const eng = safeEngineRef.current;
    if (
      eng.isTutorialMode ||
      (eng.phase !== 'PLAYING' && eng.phase !== 'PAUSED' && eng.phase !== 'VICTORY')
    ) {
      return;
    }
    const data = eng.exportSaveData(AUTOSAVE_SLOT_ID, 'Royal Auto-Save', true);
    if (saveCampaignToSlot(data)) {
      refreshSaves();
    }
  }, [safeEngineRef, refreshSaves]);

  const handleOpenSaveLoad = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    refreshSaves();
    const eng = safeEngineRef.current;
    wasPlayingBeforeSaveLoadRef.current = eng.phase === 'PLAYING';
    if (eng.phase === 'PLAYING') {
      eng.phase = 'PAUSED';
      setHoverInfo(null);
      syncHud();
    }
    setSaveLoadOpen(true);
  }, [refreshSaves, safeEngineRef, syncHud]);

  const handleCloseSaveLoad = useCallback(() => {
    audioEngine.playUiClick();
    setSaveLoadOpen(false);
    const eng = safeEngineRef.current;
    if (
      wasPlayingBeforeSaveLoadRef.current &&
      !guideOpen &&
      !pendingWarConfirm &&
      eng.phase === 'PAUSED'
    ) {
      eng.phase = 'PLAYING';
      syncHud();
    }
    wasPlayingBeforeSaveLoadRef.current = false;
  }, [guideOpen, pendingWarConfirm, safeEngineRef, syncHud]);

  const handleSaveToSlot = useCallback(
    (slotId: string, slotName: string) => {
      const eng = safeEngineRef.current;
      if (eng.phase === 'TITLE_MENU' || eng.phase === 'FOUNDING' || eng.isTutorialMode) return;
      const data = eng.exportSaveData(slotId, slotName, false);
      if (saveCampaignToSlot(data)) {
        audioEngine.playPactSigned();
        eng.setAlert(`Campaign saved to ${slotName}.`, 'emerald');
        refreshSaves();
        syncHud();
      } else {
        eng.setAlert(
          'Save failed — browser storage quota exceeded. Delete an old save slot and retry.',
          'crimson'
        );
        syncHud();
      }
    },
    [safeEngineRef, refreshSaves, syncHud]
  );

  const handleLoadFromSlot = useCallback(
    (slotId: string) => {
      const save = loadCampaignFromSlot(slotId);
      if (!save) return;
      audioEngine.unlock();
      audioEngine.playPactSigned();
      const eng = safeEngineRef.current;
      if (eng.importSaveData(save)) {
        setSelectedMap(save.mapId);
        setSelectedDifficulty(save.difficultyId);
        setSimSpeed(save.simSpeed || 1);
        setCommandMode('ATTACK');
        setTouchNavMode('COMMAND');
        setHoverInfo(null);
        setPendingWarConfirm(null);
        setGuideOpen(false);
        setCouncilOpen(false);
        setSaveLoadOpen(false);
        wasPlayingBeforeGuideRef.current = false;
        wasPlayingBeforeSaveLoadRef.current = false;
        wasPlayingBeforeWarConfirmRef.current = false;
        syncHud();
      }
    },
    [safeEngineRef, syncHud]
  );

  const handleContinueLatestSave = useCallback(() => {
    const latest = getLatestSaveSummary();
    if (!latest) return;
    handleLoadFromSlot(latest.slotId);
  }, [handleLoadFromSlot]);

  const handleDeleteSlot = useCallback(
    (slotId: string) => {
      audioEngine.playUiClick();
      deleteSaveSlot(slotId);
      refreshSaves();
    },
    [refreshSaves]
  );

  const handleExpandAtlas = useCallback(() => {
    const eng = safeEngineRef.current;
    const prevMapId = eng.mapId;
    if (eng.expandIntoContinentalTheater()) {
      const updated = recordConqueredTheater(prevMapId);
      setConqueredTheaters(updated);
      setSelectedMap(eng.mapId);
      setCommandMode('ATTACK');
      setTouchNavMode('COMMAND');
      setHoverInfo(null);
      setPendingWarConfirm(null);
      setCouncilOpen(false);
      setSaveLoadOpen(false);
      wasPlayingBeforeGuideRef.current = false;
      wasPlayingBeforeSaveLoadRef.current = false;
      wasPlayingBeforeWarConfirmRef.current = false;
      // Immediately auto-save the newly expanded Stage II Continental Atlas!
      const data = eng.exportSaveData(AUTOSAVE_SLOT_ID, 'Royal Auto-Save', true);
      saveCampaignToSlot(data);
      refreshSaves();
      syncHud();
    }
  }, [safeEngineRef, refreshSaves, syncHud]);

  const handleTogglePause = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.phase === 'PLAYING') {
      eng.phase = 'PAUSED';
      setHoverInfo(null);
      audioEngine.playUiClick();
      performAutoSave();
      syncHud();
    } else if (eng.phase === 'PAUSED') {
      eng.phase = 'PLAYING';
      audioEngine.playUiClick();
      syncHud();
    }
  }, [safeEngineRef, performAutoSave, syncHud]);

  const handleOpenGuide = useCallback(
    (tab: 'rules' | 'upgrades') => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      const eng = safeEngineRef.current;
      wasPlayingBeforeGuideRef.current = eng.phase === 'PLAYING';
      if (eng.phase === 'PLAYING') {
        eng.phase = 'PAUSED';
        setHoverInfo(null);
        syncHud();
      }
      setGuideTab(tab);
      setGuideOpen(true);
    },
    [safeEngineRef, syncHud]
  );

  const handleOpenGuideRules = useCallback(() => {
    handleOpenGuide('rules');
  }, [handleOpenGuide]);

  const handleCloseGuide = useCallback(() => {
    audioEngine.playUiClick();
    setGuideOpen(false);
    const eng = safeEngineRef.current;
    if (
      wasPlayingBeforeGuideRef.current &&
      !saveLoadOpen &&
      !pendingWarConfirm &&
      eng.phase === 'PAUSED'
    ) {
      eng.phase = 'PLAYING';
      syncHud();
    }
    wasPlayingBeforeGuideRef.current = false;
  }, [saveLoadOpen, pendingWarConfirm, safeEngineRef, syncHud]);

  const handleCloseCouncil = useCallback(() => {
    audioEngine.playUiClick();
    setCouncilOpen(false);
  }, []);

  const handleCloseVault = useCallback(() => {
    setVaultOpen(false);
  }, []);

  const handleOpenVaultFromGuide = useCallback(() => {
    setVaultOpen(true);
  }, []);

  const handleSetSimSpeed = useCallback(
    (speed: number) => {
      safeEngineRef.current.simSpeed = speed;
      setSimSpeed(speed);
    },
    [safeEngineRef]
  );

  const handleToggleSpeed = useCallback(() => {
    audioEngine.playUiClick();
    const cur = safeEngineRef.current.simSpeed;
    const next = cur === 1 ? 2 : cur === 2 ? 3 : 1;
    safeEngineRef.current.simSpeed = next;
    setSimSpeed(next);
  }, [safeEngineRef]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = audioEngine.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) audioEngine.playUiClick();
  }, []);

  const handleSetCommandMode = useCallback(
    (mode: CommandMode) => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (mode === 'ATTACK') {
        safeEngineRef.current.clearAllSelections();
      } else {
        setTouchNavMode('COMMAND');
      }
      setCommandMode(mode);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleSetMusterClass = useCallback((cls: RegimentClass) => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setMusterClass(cls);
  }, []);

  const handleBreakPact = useCallback(
    (pactId: number) => {
      safeEngineRef.current.breakPactById(pactId);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleLaunchSelectedFleet = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedPortId !== null) {
      eng.launchFleetFromPort(eng.selectedPortId, allocationPct);
      syncHud();
    }
  }, [safeEngineRef, allocationPct, syncHud]);

  const handleClearSelectedPort = useCallback(() => {
    safeEngineRef.current.clearAllSelections();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleReinforceGarrison = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedGarrisonIds.length > 0) {
      eng.reinforceSelectedGarrisons(allocationPct);
      syncHud();
    }
  }, [safeEngineRef, allocationPct, syncHud]);

  const handleSortieGarrison = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedGarrisonIds.length > 0) {
      eng.sortieSelectedGarrisons();
      syncHud();
    }
  }, [safeEngineRef, syncHud]);

  const handleRecallGarrison = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedGarrisonIds.length > 0) {
      eng.recallSelectedGarrisons();
      syncHud();
    }
  }, [safeEngineRef, syncHud]);

  const handleClearSelectedGarrison = useCallback(() => {
    safeEngineRef.current.clearAllSelections();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleClearCorridors = useCallback(() => {
    safeEngineRef.current.clearPlayerCorridors();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleCycleRegiment = useCallback(() => {
    safeEngineRef.current.cyclePlayerRegiment();
    setCommandMode('ATTACK');
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleSelectAllRegiments = useCallback(() => {
    safeEngineRef.current.selectAllPlayerRegiments();
    setCommandMode('ATTACK');
    audioEngine.playUiClick();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleSetRegimentStance = useCallback(
    (stance: RegimentStance) => {
      const eng = safeEngineRef.current;
      if (eng.selectedRegimentIds.length > 0) {
        eng.setSelectedRegimentsStance(stance);
        syncHud();
      }
    },
    [safeEngineRef, syncHud]
  );

  const handleReinforceRegiment = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedRegimentIds.length > 0) {
      eng.reinforceSelectedRegiments(allocationPct);
      syncHud();
    }
  }, [safeEngineRef, allocationPct, syncHud]);

  const handleDisbandRegiment = useCallback(() => {
    const eng = safeEngineRef.current;
    if (eng.selectedRegimentIds.length > 0) {
      eng.disbandSelectedRegiments();
      syncHud();
    }
  }, [safeEngineRef, syncHud]);

  const handleClearSelectedRegiment = useCallback(() => {
    safeEngineRef.current.clearAllSelections();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleSetTaxPolicy = useCallback(
    (policy: TaxPolicy) => {
      safeEngineRef.current.setPlayerTaxPolicy(policy);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleUpgradeTown = useCallback(
    (townId: number, upgrade: Exclude<TownUpgrade, 'NONE'>) => {
      safeEngineRef.current.upgradeTown(townId, upgrade);
      syncHud();
    },
    [safeEngineRef, syncHud]
  );

  const handleClearSelectedTown = useCallback(() => {
    safeEngineRef.current.clearAllSelections();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleIssueWarBond = useCallback(() => {
    safeEngineRef.current.issueWarBond();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const handleLevyMercenaries = useCallback(() => {
    safeEngineRef.current.levyMercenaries();
    syncHud();
  }, [safeEngineRef, syncHud]);

  const keyStateRef = useRef({
    saveLoadOpen,
    guideOpen,
    councilOpen,
    pendingWarConfirm,
    allocationPct,
    sealState,
    handleCloseSaveLoad,
    handleCloseGuide,
    handleOpenGuide,
    handleOpenCouncil,
    handleStartGame,
    handleToggleMute,
    handleTogglePause,
    handleToggleVault,
    handleUnlockVault,
    handleSetCommandMode,
    handleCancelDeclareWar,
    syncHud,
  });
  keyStateRef.current = {
    saveLoadOpen,
    guideOpen,
    councilOpen,
    pendingWarConfirm,
    allocationPct,
    sealState,
    handleCloseSaveLoad,
    handleCloseGuide,
    handleOpenGuide,
    handleOpenCouncil,
    handleStartGame,
    handleToggleMute,
    handleTogglePause,
    handleToggleVault,
    handleUnlockVault,
    handleSetCommandMode,
    handleCancelDeclareWar,
    syncHud,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const ks = keyStateRef.current;
      const key = e.key.toLowerCase();
      const eng = safeEngineRef.current;

      // Cancel War Confirmation modal first on Escape, and block hotkeys underneath
      if (ks.pendingWarConfirm) {
        if (key === 'escape') {
          e.preventDefault();
          ks.handleCancelDeclareWar();
        }
        return;
      }

      // Toggle Sovereign Vault with ~ / ` once unsealed
      if (ks.sealState.unlocked && (e.code === 'Backquote' || e.key === '~' || e.key === '`')) {
        e.preventDefault();
        ks.handleToggleVault();
        return;
      }

      // Seal III Imperial Cipher listener (active once Seal I & II are broken)
      if (!ks.guideOpen && ks.sealState.seal1 && ks.sealState.seal2 && !ks.sealState.unlocked) {
        if (/^[a-z]$/.test(key)) {
          wordBufRef.current = (wordBufRef.current + key).slice(-8);
          if (wordBufRef.current.endsWith('crown')) {
            wordBufRef.current = '';
            arrowBufRef.current = [];
            e.preventDefault();
            ks.handleUnlockVault();
            return;
          }
        } else if (key.startsWith('arrow')) {
          arrowBufRef.current = [...arrowBufRef.current, key].slice(-8);
          if (
            arrowBufRef.current.length === KONAMI_ARROWS.length &&
            arrowBufRef.current.every((k, idx) => k === KONAMI_ARROWS[idx])
          ) {
            wordBufRef.current = '';
            arrowBufRef.current = [];
            e.preventDefault();
            ks.handleUnlockVault();
            return;
          }
        }
      }

      if (ks.saveLoadOpen) {
        if (key === 'escape') {
          e.preventDefault();
          ks.handleCloseSaveLoad();
        }
        return;
      }

      if (ks.guideOpen) {
        if (key === 'escape' || key === 'g') {
          e.preventDefault();
          ks.handleCloseGuide();
        }
        return;
      }

      if (ks.councilOpen) {
        if (key === 'escape' || key === 'c') {
          e.preventDefault();
          audioEngine.playUiClick();
          setCouncilOpen(false);
        }
        return;
      }

      if (eng.phase === 'TITLE_MENU') {
        const isButtonFocused = document.activeElement instanceof HTMLButtonElement;
        if ((key === 'enter' || key === ' ') && !isButtonFocused) {
          e.preventDefault();
          ks.handleStartGame();
        } else if (key === 'g') {
          e.preventDefault();
          ks.handleOpenGuide('upgrades');
        } else if (key === 'm') {
          ks.handleToggleMute();
        }
        return;
      }

      if (key === 'g') {
        e.preventDefault();
        ks.handleOpenGuide('rules');
        return;
      }
      if (key === 'm') {
        ks.handleToggleMute();
        return;
      }

      if (eng.phase === 'PLAYING' || eng.phase === 'PAUSED') {
        if (key === 'c' && eng.phase === 'PLAYING') {
          e.preventDefault();
          ks.handleOpenCouncil();
          return;
        }
        if (key === 'escape') {
          e.preventDefault();
          if (eng.godMode.brush !== 'NONE') {
            eng.godMode.brush = 'NONE';
            audioEngine.playUiClick();
            ks.syncHud();
            return;
          }
          if (
            eng.phase === 'PLAYING' &&
            (eng.selectedRegimentIds.length > 0 ||
              eng.selectedGarrisonIds.length > 0 ||
              eng.selectedPortId !== null ||
              eng.selectedTownId !== null)
          ) {
            eng.clearAllSelections();
            ks.syncHud();
            return;
          }
          ks.handleTogglePause();
          return;
        }
        if (key === ' ') {
          e.preventDefault();
          ks.handleTogglePause();
          return;
        }
      }

      if (eng.phase !== 'PLAYING') return;

      if (e.shiftKey && key === 'a') {
        e.preventDefault();
        eng.selectAllPlayerRegiments();
        setCommandMode('ATTACK');
        audioEngine.playUiClick();
        ks.syncHud();
        return;
      }

      if (key === 'tab') {
        e.preventDefault();
        eng.cyclePlayerRegiment();
        setCommandMode('ATTACK');
        ks.syncHud();
        return;
      }

      if (key === '1') ks.handleSetCommandMode('ATTACK');
      else if (key === '2') ks.handleSetCommandMode('MUSTER');
      else if (key === '3') ks.handleSetCommandMode('CORRIDOR');
      else if (key === '4') ks.handleSetCommandMode('GARRISON');
      else if (key === '5') ks.handleSetCommandMode('OUTPOST');
      else if (key === '6') ks.handleSetCommandMode('TOWN');
      else if (key === '7') ks.handleSetCommandMode('FORT');
      else if (key === '8') ks.handleSetCommandMode('PORT');
      else if (key === '9') ks.handleSetCommandMode('PACT');
      else if (key === 'f') {
        if (eng.selectedPortId !== null) {
          eng.launchFleetFromPort(eng.selectedPortId, ks.allocationPct);
          ks.syncHud();
        }
      } else if (key === 'e' && eng.selectedGarrisonIds.length > 0) {
        eng.sortieSelectedGarrisons();
        ks.syncHud();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [safeEngineRef]);

  // Auto-close Council & War Confirmation when match ends
  useEffect(() => {
    if (hud.phase === 'VICTORY' || hud.phase === 'GAME_OVER') {
      setCouncilOpen(false);
      setPendingWarConfirm(null);
      wasPlayingBeforeWarConfirmRef.current = false;
    }
  }, [hud.phase]);

  // Automatic periodic auto-save every 45s during active campaigns
  useEffect(() => {
    if (hud.phase !== 'PLAYING' || hud.isTutorialMode) return;
    const timer = window.setInterval(() => {
      performAutoSave();
    }, 45000);
    return () => window.clearInterval(timer);
  }, [hud.phase, hud.isTutorialMode, performAutoSave]);

  // Automatically record conquered theater & auto-save when Victory is reached
  const lastRecordedVictoryRef = useRef<string | null>(null);
  useEffect(() => {
    if (hud.phase === 'VICTORY' && !hud.isTutorialMode) {
      const key = `${hud.mapId}_${Math.floor(hud.elapsedSec)}`;
      if (lastRecordedVictoryRef.current !== key) {
        lastRecordedVictoryRef.current = key;
        const updated = recordConqueredTheater(hud.mapId);
        setConqueredTheaters(updated);
        performAutoSave();
      }
    }
  }, [hud.phase, hud.isTutorialMode, hud.mapId, hud.elapsedSec, performAutoSave]);

  const inputBlocked = guideOpen || councilOpen || saveLoadOpen || Boolean(pendingWarConfirm);

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#09111E]">
      <GameCanvas
        engineRef={safeEngineRef}
        commandMode={commandMode}
        musterClass={musterClass}
        allocationPct={allocationPct}
        graphicsResolution={graphicsResolution}
        touchNavMode={touchNavMode}
        inputBlocked={inputBlocked}
        cameraControlRef={cameraControlRef}
        onHudUpdate={setHud}
        onHoverChange={setHoverInfo}
        onHoverPosUpdate={handleHoverPosUpdate}
        onModeAutoReset={setCommandMode}
        onRequestDeclareWar={handleRequestDeclareWar}
      />

      {hud.phase === 'TITLE_MENU' && (
        <TitleOverlay
          selectedMap={selectedMap}
          selectedDifficulty={selectedDifficulty}
          graphicsResolution={graphicsResolution}
          muted={muted}
          crownTaps={crownTaps}
          seal1Unlocked={sealState.seal1}
          vaultUnlocked={sealState.unlocked}
          vaultUnlockAll={vaultUnlockAll}
          latestSave={latestSave}
          conqueredTheaters={conqueredTheaters}
          onSelectMap={handleSelectMap}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectGraphicsResolution={handleSelectGraphicsResolution}
          onStartGame={handleStartGame}
          onContinueLatestSave={handleContinueLatestSave}
          onOpenSaveLoad={handleOpenSaveLoad}
          onStartTutorial={handleStartTutorial}
          onOpenGuide={handleOpenGuide}
          onToggleMute={handleToggleMute}
          onCrownTap={handleCrownTap}
          onToggleVault={handleToggleVault}
        />
      )}

      {hud.phase !== 'TITLE_MENU' && (
        <>
          <TacticalHud
            hud={hud}
            commandMode={commandMode}
            musterClass={musterClass}
            allocationPct={allocationPct}
            simSpeed={simSpeed}
            muted={muted}
            graphicsResolution={graphicsResolution}
            touchNavMode={touchNavMode}
            vaultUnlocked={sealState.unlocked}
            vaultOpen={vaultOpen}
            seal1Unlocked={sealState.seal1}
            onSetCommandMode={handleSetCommandMode}
            onSetMusterClass={handleSetMusterClass}
            onSetAllocationPct={setAllocationPct}
            onSelectGraphicsResolution={handleSelectGraphicsResolution}
            onSetTouchNavMode={setTouchNavMode}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onToggleSpeed={handleToggleSpeed}
            onTogglePause={handleTogglePause}
            onToggleMute={handleToggleMute}
            onOpenGuide={handleOpenGuide}
            onCrownTap={handleCrownTap}
            onToggleVault={handleToggleVault}
            onSkipTutorialStep={handleSkipTutorialStep}
            onExitTutorialToFreePlay={handleExitTutorialToFreePlay}
            onStartFullCampaign={handleStartGame}
            onBreakPact={handleBreakPact}
            onLaunchSelectedFleet={handleLaunchSelectedFleet}
            onClearSelectedPort={handleClearSelectedPort}
            onReinforceGarrison={handleReinforceGarrison}
            onSortieGarrison={handleSortieGarrison}
            onRecallGarrison={handleRecallGarrison}
            onClearSelectedGarrison={handleClearSelectedGarrison}
            onClearCorridors={handleClearCorridors}
            onCycleRegiment={handleCycleRegiment}
            onSelectAllRegiments={handleSelectAllRegiments}
            onSetRegimentStance={handleSetRegimentStance}
            onReinforceRegiment={handleReinforceRegiment}
            onDisbandRegiment={handleDisbandRegiment}
            onClearSelectedRegiment={handleClearSelectedRegiment}
            onSetTaxPolicy={handleSetTaxPolicy}
            onUpgradeTown={handleUpgradeTown}
            onClearSelectedTown={handleClearSelectedTown}
            onIssueWarBond={handleIssueWarBond}
            onLevyMercenaries={handleLevyMercenaries}
            onOpenCouncil={handleOpenCouncil}
            onResolveEvent={handleResolveEvent}
            onOpenSaveLoad={handleOpenSaveLoad}
            onResolveDiplomaticDispatch={handleResolveDiplomaticDispatch}
            onRenewPact={handleRenewPact}
            onBreakAlliance={handleBreakAlliance}
            onSueForPeace={handleSueForPeace}
          />
          <HoverTooltip
            hoverInfo={hoverInfo}
            allocationPct={allocationPct}
            effectiveCosts={hud.effectiveCosts}
            tooltipElRef={tooltipElRef}
          />
        </>
      )}

      <StatecraftCouncil
        open={councilOpen}
        activeTab={councilTab}
        onChangeTab={setCouncilTab}
        onClose={handleCloseCouncil}
        hud={hud}
        onSelectTech={handleSelectTech}
        onSelectCivic={handleSelectCivic}
        onTogglePolicy={handleTogglePolicy}
        onDiplomacyAction={handleDiplomacyAction}
        onRequestDeclareWar={handleCouncilRequestDeclareWar}
        onBreakPact={handleBreakPact}
        onCallAllyOffensive={handleCallAllyOffensive}
      />

      {!guideOpen && !councilOpen && !saveLoadOpen && !pendingWarConfirm && (
        <EndModal
          hud={hud}
          graphicsResolution={graphicsResolution}
          onSelectGraphicsResolution={handleSelectGraphicsResolution}
          onResume={handleTogglePause}
          onPlayAgain={hud.isTutorialMode ? handleStartTutorial : handleStartGame}
          onReturnTitle={handleReturnTitle}
          onOpenGuide={handleOpenGuideRules}
          onExpandAtlas={handleExpandAtlas}
          onOpenSaveLoad={handleOpenSaveLoad}
        />
      )}

      <SaveLoadModal
        open={saveLoadOpen}
        canSaveCurrent={
          !hud.isTutorialMode &&
          (hud.phase === 'PLAYING' || hud.phase === 'PAUSED' || hud.phase === 'VICTORY')
        }
        currentLabel={`${hud.mapName} · ${hud.calendar.seasonShort} ${hud.calendar.year}`}
        saves={savesList}
        onSaveToSlot={handleSaveToSlot}
        onLoadFromSlot={handleLoadFromSlot}
        onDeleteSlot={handleDeleteSlot}
        onClose={handleCloseSaveLoad}
      />

      <GuideModal
        open={guideOpen}
        activeTab={guideTab}
        isInMatch={hud.phase !== 'TITLE_MENU'}
        seal1Unlocked={sealState.seal1}
        seal2Unlocked={sealState.seal2}
        vaultUnlocked={sealState.unlocked}
        onChangeTab={setGuideTab}
        onBreakSeal2={handleBreakSeal2}
        onUnlockVault={handleUnlockVault}
        onOpenVault={handleOpenVaultFromGuide}
        onClose={handleCloseGuide}
      />

      {sealState.unlocked && (
        <SovereignVaultDrawer
          open={vaultOpen}
          engine={safeEngineRef.current}
          simSpeed={simSpeed}
          unlockAllStages={vaultUnlockAll}
          onToggleUnlockAllStages={handleToggleUnlockAllStages}
          onQuickLaunchMap={handleQuickLaunchMap}
          onSetSimSpeed={handleSetSimSpeed}
          onSyncHud={syncHud}
          onClose={handleCloseVault}
          onResealVault={handleResealVault}
        />
      )}

      {/* Top-Level War Declaration Confirmation Modal (works over Council or Map) */}
      {pendingWarConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4"
          role="dialog"
          aria-modal="true"
          onClick={handleCancelDeclareWar}
        >
          <div
            className="w-full max-w-md bg-[#0F172A] border border-amber-500/60 rounded-lg shadow-2xl p-4 sm:p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-amber-300">
              <Swords className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Declare War?</h3>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">
              Declare war on <span className="font-semibold text-white">{pendingWarConfirm.targetName}</span>?{' '}
              {pendingWarConfirm.queuedOrder
                ? 'Your queued attack begins automatically in '
                : 'Hostilities open automatically in '}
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
                onClick={handleCancelDeclareWar}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeclareWar}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded shadow cursor-pointer"
              >
                Declare War ({pendingWarConfirm.countdownSec}s)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top-Level Live Event Alert Toast (visible above modals & HUD) */}
      {hud.recentAlert && hud.phase !== 'TITLE_MENU' && (
        <div
          key={hud.recentAlert.id}
          className="fixed top-20 left-1/2 -translate-x-1/2 pointer-events-none z-[60]"
          role="status"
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

      {/* Ceremonial Three-Seal Toast Banner */}
      {sealNotice && (
        <div
          className="fixed top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none max-w-md w-[90vw]"
          role="status"
        >
          <div className="px-4 py-3 bg-[#121622]/96 border border-[#E5A93C]/80 rounded-md shadow-2xl shadow-black/70">
            <div className="flex items-center gap-2 font-display text-xs font-bold text-[#FDE68A] tracking-wide">
              <KeyRound className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
              <span>{sealNotice.title}</span>
            </div>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">{sealNotice.body}</p>
          </div>
        </div>
      )}
    </main>
  );
}
