import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { EndModal } from './components/EndModal';
import { CameraControlHandle, GameCanvas, HoverInfo } from './components/GameCanvas';
import { GuideModal } from './components/GuideModal';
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

  const syncHud = useCallback(() => {
    setHud(safeEngineRef.current.getHudSnapshot());
  }, [safeEngineRef]);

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
    setCrownTaps((prev) => {
      const next = prev + 1;
      if (next >= 7) {
        audioEngine.playSealUnlocked(1);
        const updated = { ...sealState, seal1: true };
        setSealState(updated);
        writeVaultStorage(updated);
        showSealNotice(
          'Seal I Broken · The Sevenfold Crown',
          'A hidden brass mechanism stirs in the Field Codex (Guide) — seek Cartographer’s Margin · Folio IX.'
        );
        return 7;
      }
      audioEngine.playSealTap(next);
      return next;
    });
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
      setAllocationPct(0.4);
      setSimSpeed(1);
      setHoverInfo(null);
      setPendingWarConfirm(null);
      setGuideOpen(false);
      setCouncilOpen(false);
      setSaveLoadOpen(false);
      setVaultOpen(false);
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
    setAllocationPct(0.4);
    setSimSpeed(1);
    setHoverInfo(null);
    setPendingWarConfirm(null);
    setGuideOpen(false);
    setCouncilOpen(false);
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
    setHoverInfo(null);
    setPendingWarConfirm(null);
    setGuideOpen(false);
    setCouncilOpen(false);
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

  const handleRequestDeclareWar = useCallback((req: PendingWarConfirmation) => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setPendingWarConfirm(req);
  }, []);

  const handleConfirmDeclareWar = useCallback(() => {
    if (!pendingWarConfirm) return;
    safeEngineRef.current.declareWar(
      1,
      pendingWarConfirm.targetRealmId,
      pendingWarConfirm.queuedOrder ?? undefined,
      pendingWarConfirm.isTruceBreak,
      false,
      false
    );
    setPendingWarConfirm(null);
    syncHud();
  }, [pendingWarConfirm, safeEngineRef, syncHud]);

  const handleCancelDeclareWar = useCallback(() => {
    audioEngine.playUiClick();
    setPendingWarConfirm(null);
  }, []);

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
    setSaveLoadOpen(true);
  }, [refreshSaves]);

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
        setHoverInfo(null);
        setPendingWarConfirm(null);
        setGuideOpen(false);
        setCouncilOpen(false);
        setSaveLoadOpen(false);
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
      setHoverInfo(null);
      setPendingWarConfirm(null);
      setCouncilOpen(false);
      setSaveLoadOpen(false);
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

  const handleCloseGuide = useCallback(() => {
    audioEngine.playUiClick();
    setGuideOpen(false);
    const eng = safeEngineRef.current;
    if (wasPlayingBeforeGuideRef.current && eng.phase === 'PAUSED') {
      eng.phase = 'PLAYING';
      syncHud();
    }
    wasPlayingBeforeGuideRef.current = false;
  }, [safeEngineRef, syncHud]);

  const handleSetSimSpeed = useCallback(
    (speed: number) => {
      safeEngineRef.current.simSpeed = speed;
      setSimSpeed(speed);
    },
    [safeEngineRef]
  );

  const handleToggleSpeed = useCallback(() => {
    audioEngine.playUiClick();
    setSimSpeed((prev) => {
      const next = prev === 1 ? 2 : prev === 2 ? 3 : 1;
      safeEngineRef.current.simSpeed = next;
      return next;
    });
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const key = e.key.toLowerCase();
      const eng = safeEngineRef.current;

      // Toggle Sovereign Vault with ~ / ` once unsealed
      if (sealState.unlocked && (e.code === 'Backquote' || e.key === '~' || e.key === '`')) {
        e.preventDefault();
        handleToggleVault();
        return;
      }

      // Seal III Imperial Cipher listener (active once Seal I & II are broken)
      if (!guideOpen && sealState.seal1 && sealState.seal2 && !sealState.unlocked) {
        if (/^[a-z]$/.test(key)) {
          wordBufRef.current = (wordBufRef.current + key).slice(-8);
          if (wordBufRef.current.endsWith('crown')) {
            wordBufRef.current = '';
            arrowBufRef.current = [];
            e.preventDefault();
            handleUnlockVault();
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
            handleUnlockVault();
            return;
          }
        }
      }

      if (saveLoadOpen) {
        if (key === 'escape') {
          e.preventDefault();
          audioEngine.playUiClick();
          setSaveLoadOpen(false);
        }
        return;
      }

      if (guideOpen) {
        if (key === 'escape' || key === 'g') {
          e.preventDefault();
          handleCloseGuide();
        }
        return;
      }

      if (councilOpen) {
        if (key === 'escape' || key === 'c') {
          e.preventDefault();
          audioEngine.playUiClick();
          setCouncilOpen(false);
        }
        return;
      }

      if (eng.phase === 'TITLE_MENU') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleStartGame();
        } else if (key === 'g') {
          e.preventDefault();
          handleOpenGuide('upgrades');
        } else if (key === 'm') {
          handleToggleMute();
        }
        return;
      }

      if (key === 'g') {
        e.preventDefault();
        handleOpenGuide('rules');
        return;
      }
      if (key === 'm') {
        handleToggleMute();
        return;
      }

      if (eng.phase === 'PLAYING' || eng.phase === 'PAUSED') {
        if (key === 'c' && eng.phase === 'PLAYING') {
          e.preventDefault();
          handleOpenCouncil();
          return;
        }
        if (key === 'escape') {
          e.preventDefault();
          if (eng.godMode.brush !== 'NONE') {
            eng.godMode.brush = 'NONE';
            audioEngine.playUiClick();
            syncHud();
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
            syncHud();
            return;
          }
          handleTogglePause();
          return;
        }
        if (key === ' ') {
          e.preventDefault();
          handleTogglePause();
          return;
        }
      }

      if (eng.phase !== 'PLAYING') return;

      if (e.shiftKey && key === 'a') {
        e.preventDefault();
        eng.selectAllPlayerRegiments();
        setCommandMode('ATTACK');
        audioEngine.playUiClick();
        syncHud();
        return;
      }

      if (key === 'tab') {
        e.preventDefault();
        eng.cyclePlayerRegiment();
        setCommandMode('ATTACK');
        syncHud();
        return;
      }

      if (key === '1') handleSetCommandMode('ATTACK');
      else if (key === '2') handleSetCommandMode('MUSTER');
      else if (key === '3') handleSetCommandMode('CORRIDOR');
      else if (key === '4') handleSetCommandMode('GARRISON');
      else if (key === '5') handleSetCommandMode('OUTPOST');
      else if (key === '6') handleSetCommandMode('TOWN');
      else if (key === '7') handleSetCommandMode('FORT');
      else if (key === '8') handleSetCommandMode('PORT');
      else if (key === '9') handleSetCommandMode('PACT');
      else if (key === 'f') {
        if (eng.selectedPortId !== null) {
          eng.launchFleetFromPort(eng.selectedPortId, allocationPct);
          syncHud();
        }
      } else if (key === 'e' && eng.selectedGarrisonIds.length > 0) {
        eng.sortieSelectedGarrisons();
        syncHud();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    saveLoadOpen,
    guideOpen,
    councilOpen,
    allocationPct,
    sealState,
    safeEngineRef,
    handleCloseGuide,
    handleOpenGuide,
    handleOpenCouncil,
    handleStartGame,
    handleToggleMute,
    handleTogglePause,
    handleToggleVault,
    handleUnlockVault,
    handleSetCommandMode,
    syncHud,
  ]);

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

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#09111E]">
      <GameCanvas
        engineRef={safeEngineRef}
        commandMode={commandMode}
        musterClass={musterClass}
        allocationPct={allocationPct}
        graphicsResolution={graphicsResolution}
        touchNavMode={touchNavMode}
        cameraControlRef={cameraControlRef}
        onHudUpdate={setHud}
        onHoverChange={setHoverInfo}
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
        <TacticalHud
          hud={hud}
          commandMode={commandMode}
          musterClass={musterClass}
          allocationPct={allocationPct}
          simSpeed={simSpeed}
          muted={muted}
          graphicsResolution={graphicsResolution}
          touchNavMode={touchNavMode}
          hoverInfo={hoverInfo}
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
          pendingWarConfirm={pendingWarConfirm}
          onConfirmDeclareWar={handleConfirmDeclareWar}
          onCancelDeclareWar={handleCancelDeclareWar}
          onResolveDiplomaticDispatch={handleResolveDiplomaticDispatch}
          onRenewPact={handleRenewPact}
          onBreakAlliance={handleBreakAlliance}
          onSueForPeace={handleSueForPeace}
        />
      )}

      <StatecraftCouncil
        open={councilOpen}
        activeTab={councilTab}
        onChangeTab={setCouncilTab}
        onClose={() => setCouncilOpen(false)}
        hud={hud}
        onSelectTech={handleSelectTech}
        onSelectCivic={handleSelectCivic}
        onTogglePolicy={handleTogglePolicy}
        onDiplomacyAction={handleDiplomacyAction}
        onCallAllyOffensive={handleCallAllyOffensive}
      />

      {!guideOpen && !councilOpen && !saveLoadOpen && (
        <EndModal
          hud={hud}
          graphicsResolution={graphicsResolution}
          onSelectGraphicsResolution={handleSelectGraphicsResolution}
          onResume={handleTogglePause}
          onPlayAgain={hud.isTutorialMode ? handleStartTutorial : handleStartGame}
          onReturnTitle={handleReturnTitle}
          onOpenGuide={() => handleOpenGuide('rules')}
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
        onClose={() => setSaveLoadOpen(false)}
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
        onOpenVault={() => setVaultOpen(true)}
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
          onClose={() => setVaultOpen(false)}
          onResealVault={handleResealVault}
        />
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
