import { useEffect, useRef } from 'react';
import { StandGameEngine } from '../game/engine';
import {
  DialogueLine,
  HudSnapshot,
  PlayerProfile,
  WorldInteractableDef,
} from '../game/types';

interface GameViewportProps {
  initialProfile: PlayerProfile;
  onEngineReady: (engine: StandGameEngine) => void;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOutcome: (outcome: 'victory' | 'defeat', snapshot: HudSnapshot) => void;
  onWorldDialogue: (interactable: WorldInteractableDef, lines: DialogueLine[]) => void;
}

export function GameViewport({
  initialProfile,
  onEngineReady,
  onHudUpdate,
  onOutcome,
  onWorldDialogue,
}: GameViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const readyRef = useRef(onEngineReady);
  const hudRef = useRef(onHudUpdate);
  const outcomeRef = useRef(onOutcome);
  const dialogueRef = useRef(onWorldDialogue);
  const profileRef = useRef(initialProfile);

  readyRef.current = onEngineReady;
  hudRef.current = onHudUpdate;
  outcomeRef.current = onOutcome;
  dialogueRef.current = onWorldDialogue;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new StandGameEngine(
      container,
      profileRef.current,
      (snap) => hudRef.current(snap),
      (outcome, snap) => outcomeRef.current(outcome, snap),
      (inter, lines) => dialogueRef.current(inter, lines),
    );
    readyRef.current(engine);

    return () => {
      engine.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="game-canvas-container"
      className="absolute inset-0 z-0 w-full h-full overflow-hidden bg-[#0b0914]"
    />
  );
}
