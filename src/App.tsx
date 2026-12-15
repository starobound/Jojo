import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameViewport } from './components/GameViewport';
import { StatusModal } from './components/StatusModal';
import { StoryEffects, StoryOverlay } from './components/StoryOverlay';
import { TitleScreen } from './components/TitleScreen';
import { WorkshopModal } from './components/WorkshopModal';
import {
  isLandscapeCompactLayout,
  loadProfileFromStorage,
  resolveControlMode,
  saveProfileToStorage,
} from './game/combatMath';
import { StandGameEngine } from './game/engine';
import { STORY_EPISODES } from './game/storyData';
import {
  ControlLayoutMode,
  DialogueLine,
  GamePhase,
  HudSnapshot,
  PlayerProfile,
  PoseId,
  WorldInteractableDef,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  hp: 150,
  maxHp: 150,
  standEnergy: 100,
  maxStandEnergy: 100,
  stylePoints: 0,
  styleRank: 'D',
  combo: 0,
  maxCombo: 0,
  score: 0,
  bestScore: 0,
  destroyedCount: 0,
  totalDestructibles: 15,
  episodeIndex: 0,
  episodeTitle: STORY_EPISODES[0].title,
  locationName: STORY_EPISODES[0].locationName,
  currentObjectiveTitle: STORY_EPISODES[0].objectives[0].title,
  currentObjectiveHint: STORY_EPISODES[0].objectives[0].hint,
  completedObjectives: 0,
  totalObjectives: STORY_EPISODES[0].objectives.length,
  nearbyPrompt: null,
  nearbyCanInteract: false,
  nearbyCanSwap: false,
  selectedSwapSource: null,
  lastSwapMessage: null,
  companionBanter: null,
  enemiesRemaining: 0,
  bossName: null,
  bossStandName: null,
  bossHp: 0,
  bossMaxHp: 1,
  timeStopRemaining: 0,
  heavyCooldown: 0,
  ultCooldown: 0,
  poseCooldown: 0,
  dashCooldown: 0,
  activePoseBanner: null,
  activeCallout: null,
  clockAnomalyActive: false,
  endingChoice: 'none',
  outcome: 'none',
  clearTime: 0,
  truthScore: 0,
  cluesFound: 0,
};

export default function App() {
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    loadProfileFromStorage(),
  );
  const [phase, setPhase] = useState<GamePhase>('title');
  const [workshopReturnPhase, setWorkshopReturnPhase] = useState<GamePhase>('title');
  const [episodeIndex, setEpisodeIndex] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeWorldDialogue, setActiveWorldDialogue] = useState<{
    interactable: WorldInteractableDef;
    lines: DialogueLine[];
  } | null>(null);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
    isCoarse:
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : false,
  }));

  const engineRef = useRef<StandGameEngine | null>(null);
  const autostartDoneRef = useRef(false);

  useEffect(() => {
    const updateViewport = () => {
      setViewport({
        w: window.innerWidth,
        h: window.innerHeight,
        isCoarse:
          typeof window.matchMedia === 'function'
            ? window.matchMedia('(pointer: coarse)').matches
            : false,
      });
    };
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  const isPortraitScreen = viewport.w < viewport.h;
  const isRotatedLandscape = profile.landscapeMode && isPortraitScreen;
  const effectiveW = isRotatedLandscape ? viewport.h : viewport.w;
  const effectiveH = isRotatedLandscape ? viewport.w : viewport.h;
  const activeControlMode = resolveControlMode(
    profile.controlLayout,
    effectiveW,
    effectiveH,
    viewport.isCoarse,
  );
  const isLandscapeLayout = isLandscapeCompactLayout(
    profile.landscapeMode,
    effectiveW,
    effectiveH,
  );

  useEffect(() => {
    document.body.dataset.state = phase;
    document.body.dataset.controlMode = activeControlMode;
    document.body.dataset.landscape = isLandscapeLayout ? 'true' : 'false';
  }, [phase, activeControlMode, isLandscapeLayout]);

  useEffect(() => {
    engineRef.current?.setRotatedLandscape(isRotatedLandscape);
  }, [isRotatedLandscape]);

  const blurActive = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const handleEngineReady = useCallback(
    (engine: StandGameEngine) => {
      engineRef.current = engine;
      engine.setRotatedLandscape(isRotatedLandscape);
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !autostartDoneRef.current) {
        autostartDoneRef.current = true;
        setEpisodeIndex(0);
        setPhase('playing');
        document.body.dataset.state = 'playing';
        engine.startEpisode(0);
      }
    },
    [isRotatedLandscape],
  );

  const handleSetControlLayout = useCallback((layout: ControlLayoutMode) => {
    setProfile((prev) => {
      const next: PlayerProfile = { ...prev, controlLayout: layout };
      saveProfileToStorage(next);
      return next;
    });
  }, []);

  const handleToggleMobileMode = useCallback(() => {
    setProfile((prev) => {
      const currentEffective = resolveControlMode(
        prev.controlLayout,
        effectiveW,
        effectiveH,
        viewport.isCoarse,
      );
      const nextLayout: ControlLayoutMode =
        currentEffective === 'mobile' ? 'desktop' : 'mobile';
      const next: PlayerProfile = { ...prev, controlLayout: nextLayout };
      saveProfileToStorage(next);
      return next;
    });
  }, [effectiveW, effectiveH, viewport.isCoarse]);

  const handleToggleLandscapeMode = useCallback(() => {
    setProfile((prev) => {
      const nextLandscape = !prev.landscapeMode;
      const next: PlayerProfile = {
        ...prev,
        landscapeMode: nextLandscape,
        // Entering Landscape Mode on a touch/narrow screen ensures touch controls feel natural if set to auto
        controlLayout: prev.controlLayout,
      };
      saveProfileToStorage(next);

      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
          unlock?: () => void;
        };
        if (nextLandscape) {
          if (viewport.isCoarse && document.documentElement.requestFullscreen && !document.fullscreenElement) {
            void document.documentElement.requestFullscreen().catch(() => {});
          }
          if (orientation?.lock) {
            void orientation.lock('landscape').catch(() => {});
          }
        } else {
          if (orientation?.unlock) {
            orientation.unlock();
          }
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          }
        }
      } catch {
        // Orientation lock / fullscreen not supported in all browsers; CSS landscape layout handles the rest
      }
      return next;
    });
  }, [viewport.isCoarse]);

  const handleWorldDialogue = useCallback(
    (interactable: WorldInteractableDef, lines: DialogueLine[]) => {
      blurActive();
      setActiveWorldDialogue({ interactable, lines });
    },
    [],
  );

  const handleOutcome = useCallback(
    (outcome: 'victory' | 'defeat', snap: HudSnapshot) => {
      setHud(snap);
      setActiveWorldDialogue(null);
      setPhase('gameover');
      document.body.dataset.state = 'gameover';
      setProfile((prev) => {
        const next: PlayerProfile = {
          ...prev,
          bestScore: Math.max(prev.bestScore, snap.score),
          highestUnlockedEpisode:
            outcome === 'victory'
              ? Math.min(3, Math.max(prev.highestUnlockedEpisode, snap.episodeIndex + 1))
              : prev.highestUnlockedEpisode,
        };
        saveProfileToStorage(next);
        return next;
      });
    },
    [],
  );

  const handleProfileChange = useCallback(
    (next: PlayerProfile, previewPose?: PoseId) => {
      setProfile(next);
      saveProfileToStorage(next);
      engineRef.current?.updateProfile(next, previewPose);
    },
    [],
  );

  const enterEpisodeStory = useCallback(
    (idx = episodeIndex) => {
      blurActive();
      setActiveWorldDialogue(null);
      setEpisodeIndex(idx);
      setPhase('story');
      document.body.dataset.state = 'story';
      engineRef.current?.prepareEpisodeIntro(idx);
    },
    [episodeIndex],
  );

  const beginEpisodeGameplay = useCallback(
    (effects: StoryEffects) => {
      blurActive();
      setPhase('playing');
      document.body.dataset.state = 'playing';
      engineRef.current?.startEpisode(episodeIndex, {
        bonusHp: effects.bonusHp,
        bonusEnergy: effects.bonusEnergy,
        bonusPowerMul: effects.bonusPowerMul,
      });
    },
    [episodeIndex],
  );

  const completeWorldDialogue = useCallback(
    (effects: StoryEffects) => {
      if (!activeWorldDialogue) return;
      const id = activeWorldDialogue.interactable.id;
      setActiveWorldDialogue(null);
      engineRef.current?.resolveInteractableDialogue(id, effects);
    },
    [activeWorldDialogue],
  );

  const openWorkshop = useCallback((fromPhase: GamePhase) => {
    blurActive();
    setWorkshopReturnPhase(fromPhase);
    setPhase('customizing');
    document.body.dataset.state = 'customizing';
    engineRef.current?.setPhase('customizing');
  }, []);

  const closeWorkshop = useCallback(() => {
    blurActive();
    const target = workshopReturnPhase === 'paused' ? 'paused' : 'title';
    setPhase(target);
    document.body.dataset.state = target;
    engineRef.current?.setPhase(target);
  }, [workshopReturnPhase]);

  const pauseGame = useCallback(() => {
    if (phase !== 'playing') return;
    blurActive();
    setPhase('paused');
    document.body.dataset.state = 'paused';
    engineRef.current?.setPhase('paused');
  }, [phase]);

  const resumeGame = useCallback(() => {
    blurActive();
    setPhase('playing');
    document.body.dataset.state = 'playing';
    engineRef.current?.setPhase('playing');
  }, []);

  const restartEpisode = useCallback(() => {
    blurActive();
    setActiveWorldDialogue(null);
    setPhase('playing');
    document.body.dataset.state = 'playing';
    engineRef.current?.startEpisode(episodeIndex);
  }, [episodeIndex]);

  const nextEpisode = useCallback(() => {
    const nextIdx = Math.min(STORY_EPISODES.length - 1, episodeIndex + 1);
    enterEpisodeStory(nextIdx);
  }, [episodeIndex, enterEpisodeStory]);

  const returnToTitle = useCallback(() => {
    blurActive();
    setActiveWorldDialogue(null);
    setPhase('title');
    document.body.dataset.state = 'title';
    engineRef.current?.setPhase('title');
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        enterEpisodeStory(episodeIndex);
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (activeWorldDialogue) return;
        if (phase === 'playing') {
          e.preventDefault();
          pauseGame();
        } else if (phase === 'paused') {
          e.preventDefault();
          resumeGame();
        }
        return;
      }

      if (e.code === 'KeyM') {
        toggleMute();
      } else if (e.code === 'KeyC' && phase === 'playing' && !activeWorldDialogue) {
        openWorkshop('paused');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    episodeIndex,
    activeWorldDialogue,
    enterEpisodeStory,
    pauseGame,
    resumeGame,
    toggleMute,
    openWorkshop,
  ]);

  const currentEp = STORY_EPISODES[episodeIndex] ?? STORY_EPISODES[0];

  const mainStyle = isRotatedLandscape
    ? {
        width: '100dvh',
        height: '100dvw',
        position: 'fixed' as const,
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%) rotate(90deg)',
      }
    : undefined;

  return (
    <main
      style={mainStyle}
      data-control-mode={activeControlMode}
      data-landscape={isLandscapeLayout ? 'true' : 'false'}
      data-rotated-landscape={isRotatedLandscape ? 'true' : 'false'}
      className={
        isRotatedLandscape
          ? 'overflow-hidden bg-[#0b0914]'
          : 'relative w-screen h-dvh overflow-hidden bg-[#0b0914]'
      }
    >
      <GameViewport
        initialProfile={profile}
        onEngineReady={handleEngineReady}
        onHudUpdate={setHud}
        onOutcome={handleOutcome}
        onWorldDialogue={handleWorldDialogue}
      />

      {phase === 'title' && (
        <TitleScreen
          profile={profile}
          selectedEpisode={episodeIndex}
          activeControlMode={activeControlMode}
          isLandscapeLayout={isLandscapeLayout}
          onSelectEpisode={setEpisodeIndex}
          onSelectControlLayout={handleSetControlLayout}
          onToggleLandscapeMode={handleToggleLandscapeMode}
          onStartAdventure={() => enterEpisodeStory(episodeIndex)}
          onOpenWorkshop={() => openWorkshop('title')}
        />
      )}

      {phase === 'customizing' && (
        <WorkshopModal
          profile={profile}
          isLandscapeLayout={isLandscapeLayout}
          onChange={handleProfileChange}
          onPreviewPose={(poseId) => engineRef.current?.previewPose(poseId)}
          onDone={closeWorkshop}
        />
      )}

      {phase === 'story' && (
        <StoryOverlay
          key={`intro-${episodeIndex}`}
          title={currentEp.title}
          subtitle={currentEp.subtitle}
          locationName={currentEp.locationName}
          lines={currentEp.introDialogue}
          profile={profile}
          isLandscapeLayout={isLandscapeLayout}
          ctaLabel="Begin Episode!"
          onComplete={beginEpisodeGameplay}
        />
      )}

      {activeWorldDialogue && (
        <StoryOverlay
          key={`world-${activeWorldDialogue.interactable.id}`}
          title={activeWorldDialogue.interactable.label}
          subtitle={activeWorldDialogue.interactable.subtitle}
          locationName={currentEp.locationName}
          lines={activeWorldDialogue.lines}
          profile={profile}
          isLandscapeLayout={isLandscapeLayout}
          ctaLabel={
            activeWorldDialogue.interactable.isFinaleTrigger
              ? 'Seal Fate'
              : 'Continue Investigation'
          }
          isFinale={Boolean(activeWorldDialogue.interactable.isFinaleTrigger)}
          onComplete={completeWorldDialogue}
        />
      )}

      {phase === 'playing' && !activeWorldDialogue && (
        <GameHud
          hud={hud}
          profile={profile}
          muted={muted}
          activeControlMode={activeControlMode}
          isLandscapeLayout={isLandscapeLayout}
          isRotatedLandscape={isRotatedLandscape}
          onToggleMute={toggleMute}
          onToggleMobileMode={handleToggleMobileMode}
          onToggleLandscapeMode={handleToggleLandscapeMode}
          onOpenWorkshop={() => openWorkshop('paused')}
          onPause={pauseGame}
          onJoystickMove={(nx, ny) => engineRef.current?.setVirtualJoystick(nx, ny)}
          onBarrageStart={() => engineRef.current?.setBarrageHeld(true)}
          onBarrageEnd={() => engineRef.current?.setBarrageHeld(false)}
          onTriggerHeavy={() => engineRef.current?.triggerHeavySmash()}
          onTriggerUlt={() => engineRef.current?.triggerUltimate()}
          onTriggerPose={() => engineRef.current?.triggerPose()}
          onTriggerDash={() => engineRef.current?.triggerDash()}
          onTriggerInteract={() => engineRef.current?.triggerInteract()}
          onTriggerSwap={() => engineRef.current?.triggerPropertyExchange()}
        />
      )}

      {(phase === 'paused' || phase === 'gameover') && !activeWorldDialogue && (
        <StatusModal
          mode={phase}
          hud={hud}
          activeControlMode={activeControlMode}
          landscapeMode={profile.landscapeMode}
          isLandscapeLayout={isLandscapeLayout}
          onToggleMobileMode={handleToggleMobileMode}
          onToggleLandscapeMode={handleToggleLandscapeMode}
          onResume={resumeGame}
          onRestart={restartEpisode}
          onNextEpisode={nextEpisode}
          onOpenWorkshop={() => openWorkshop('paused')}
          onReturnTitle={returnToTitle}
        />
      )}
    </main>
  );
}
