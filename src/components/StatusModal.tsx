import {
  Play,
  RotateCcw,
  Sparkles,
  Home,
  ArrowRight,
  Smartphone,
  Monitor,
  RotateCw,
} from 'lucide-react';
import { STORY_EPISODES } from '../game/storyData';
import { HudSnapshot } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'gameover';
  hud: HudSnapshot;
  activeControlMode: 'mobile' | 'desktop';
  landscapeMode: boolean;
  isLandscapeLayout: boolean;
  onToggleMobileMode: () => void;
  onToggleLandscapeMode: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextEpisode: () => void;
  onOpenWorkshop: () => void;
  onReturnTitle: () => void;
}

export function StatusModal({
  mode,
  hud,
  activeControlMode,
  landscapeMode,
  isLandscapeLayout,
  onToggleMobileMode,
  onToggleLandscapeMode,
  onResume,
  onRestart,
  onNextEpisode,
  onOpenWorkshop,
  onReturnTitle,
}: StatusModalProps) {
  const isVictory = mode === 'gameover' && hud.outcome === 'victory';
  const isDefeat = mode === 'gameover' && hud.outcome === 'defeat';
  const ep = STORY_EPISODES[hud.episodeIndex] ?? STORY_EPISODES[0];
  const hasNextEpisode = hud.episodeIndex + 1 < STORY_EPISODES.length;

  const epilogueText =
    hud.endingChoice === 'destroyed_system'
      ? 'You shattered Arthur Valentine’s Safeguard System! Tomorrow is uncertain, fragile, and finally real—and Noa smiles beside you in the morning sunlight of Shiokaze Bay.'
      : hud.endingChoice === 'preserved_paradise'
        ? 'You stabilized the Motel Ledger. Nobody ages, nobody loses anyone, and every Thursday at sunset the clocks quietly rewind 11 minutes.'
        : ep.completionLine;

  return (
    <div className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-3">
      <div
        role="dialog"
        aria-modal="true"
        className={`manga-panel w-full max-h-[92%] overflow-y-auto text-slate-100 ${
          isLandscapeLayout ? 'max-w-xl p-4' : 'max-w-md p-5 md:p-6'
        }`}
      >
        <div className="text-xs font-bold text-yellow-400">
          {hud.episodeTitle}
        </div>
        <h2 className="font-display text-3xl md:text-4xl font-extrabold italic text-white mt-0.5">
          {mode === 'paused'
            ? 'TIME PAUSED'
            : isVictory
              ? hud.endingChoice !== 'none'
                ? 'FINALE COMPLETE!'
                : 'TO BE CONTINUED...'
              : 'RETIRED!!'}
        </h2>

        {isVictory && (
          <p className="mt-1.5 text-sm text-slate-200 leading-relaxed">
            {epilogueText}
          </p>
        )}
        {isDefeat && (
          <p className="mt-1.5 text-sm text-rose-300 leading-relaxed">
            Your Stand faltered in {hud.locationName}. Swap enemy properties with [X] or strike a pose [R] to heal!
          </p>
        )}

        {/* Tabular Metrics */}
        <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#0c0817] border border-white/15 p-3">
          <div>
            <div className="text-[11px] text-slate-400">Score / Best</div>
            <div className="font-mono-num text-sm font-bold text-yellow-300">
              {hud.score.toLocaleString()} / {hud.bestScore.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Clues & Props</div>
            <div className="font-mono-num text-sm font-bold text-orange-300">
              {hud.cluesFound} · {hud.destroyedCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Truth Insight</div>
            <div className="font-mono-num text-sm font-bold text-cyan-300">
              {hud.truthScore >= 0 ? `+${hud.truthScore}` : hud.truthScore}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Time</div>
            <div className="font-mono-num text-sm font-bold text-slate-100">
              {hud.clearTime}s
            </div>
          </div>
        </div>

        {/* Dedicated Mobile & Landscape Mode Quick Switches */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleMobileMode}
            className={`manga-btn py-2 px-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              activeControlMode === 'mobile'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-900 text-slate-100'
            }`}
          >
            {activeControlMode === 'mobile' ? (
              <Smartphone className="w-3.5 h-3.5" />
            ) : (
              <Monitor className="w-3.5 h-3.5" />
            )}
            <span>
              {activeControlMode === 'mobile' ? 'Mobile Pad: ON' : 'Desktop HUD'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleLandscapeMode}
            className={`manga-btn py-2 px-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              landscapeMode
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-900 text-slate-100'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Landscape: {landscapeMode ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {mode === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="manga-btn sm:col-span-2 py-2.5 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-xl font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>Resume Adventure</span>
            </button>
          )}

          {isVictory && hasNextEpisode && (
            <button
              type="button"
              data-start="true"
              onClick={onNextEpisode}
              className="manga-btn sm:col-span-2 py-2.5 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-xl font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Next Episode</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            data-start={mode === 'gameover' && !hasNextEpisode ? 'true' : undefined}
            onClick={onRestart}
            className="manga-btn py-2 bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-display text-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isDefeat ? 'Retry Episode' : 'Replay'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenWorkshop}
            className="manga-btn py-2 bg-indigo-900 hover:bg-indigo-800 text-cyan-300 font-display text-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Workshop</span>
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="manga-btn sm:col-span-2 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Return to Title</span>
          </button>
        </div>
      </div>
    </div>
  );
}
