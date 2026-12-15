import { useState } from 'react';
import { ChevronRight, FastForward } from 'lucide-react';
import { DialogueChoice, DialogueLine, PlayerProfile } from '../game/types';

export interface StoryEffects {
  bonusHp: number;
  bonusEnergy: number;
  bonusPowerMul: number;
  truthDelta: number;
  spawnLieObject: boolean;
  chosenEnding?: 'destroyed_system' | 'preserved_paradise';
}

interface StoryOverlayProps {
  title: string;
  subtitle: string;
  locationName: string;
  lines: DialogueLine[];
  profile: PlayerProfile;
  isLandscapeLayout: boolean;
  ctaLabel: string;
  isFinale?: boolean;
  onComplete: (effects: StoryEffects) => void;
}

export function StoryOverlay({
  title,
  subtitle,
  locationName,
  lines,
  profile,
  isLandscapeLayout,
  ctaLabel,
  isFinale = false,
  onComplete,
}: StoryOverlayProps) {
  const [lineIndex, setLineIndex] = useState(0);
  const [reactionText, setReactionText] = useState<string | null>(null);
  const [effects, setEffects] = useState<StoryEffects>({
    bonusHp: 0,
    bonusEnergy: 0,
    bonusPowerMul: 1.0,
    truthDelta: 0,
    spawnLieObject: false,
  });

  const line = lines[lineIndex] ?? lines[0];
  const isLast = lineIndex >= lines.length - 1;

  const speakerLabel =
    line.speaker === 'Protagonist' ? profile.hero.name : line.speaker;

  const finish = (finalEffects: StoryEffects) => {
    onComplete(finalEffects);
  };

  const advance = () => {
    if (reactionText) {
      setReactionText(null);
      if (isLast) {
        finish(effects);
      } else {
        setLineIndex((i) => i + 1);
      }
      return;
    }

    if (line.choices && line.choices.length > 0) {
      return;
    }

    if (isLast) {
      finish(effects);
    } else {
      setLineIndex((i) => i + 1);
    }
  };

  const pickChoice = (choice: DialogueChoice) => {
    const nextEffects: StoryEffects = {
      bonusHp: effects.bonusHp + (choice.bonusHp ?? 0),
      bonusEnergy: effects.bonusEnergy + (choice.bonusEnergy ?? 0),
      bonusPowerMul: effects.bonusPowerMul * (choice.bonusPowerMul ?? 1),
      truthDelta: effects.truthDelta + (choice.truthDelta ?? 0),
      spawnLieObject: effects.spawnLieObject || Boolean(choice.spawnLieObject),
      chosenEnding: isFinale
        ? (choice.truthDelta ?? 0) >= 0
          ? 'destroyed_system'
          : 'preserved_paradise'
        : effects.chosenEnding,
    };
    setEffects(nextEffects);
    setReactionText(choice.reactionLine);
  };

  return (
    <div
      className={`absolute inset-0 z-30 pointer-events-none flex flex-col justify-between ${
        isLandscapeLayout ? 'p-2.5' : 'p-3.5 md:p-8'
      }`}
    >
      {/* Top Episode / Encounter Banner */}
      <div className="flex items-start justify-between gap-2">
        <div
          className={`manga-panel pointer-events-auto max-w-2xl ${
            isLandscapeLayout ? 'px-3.5 py-2' : 'px-4 py-2.5 md:px-5 md:py-3'
          }`}
        >
          <div className="text-[11px] font-semibold text-yellow-400">
            {locationName}
          </div>
          <h2
            className={`font-display font-extrabold italic text-white leading-tight ${
              isLandscapeLayout ? 'text-xl' : 'text-xl md:text-3xl'
            }`}
          >
            {title}
          </h2>
          {!isLandscapeLayout && (
            <p className="text-xs text-slate-300 mt-0.5">{subtitle}</p>
          )}
        </div>

        {!isFinale && (
          <button
            type="button"
            onClick={() => finish(effects)}
            className="pointer-events-auto manga-btn px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-yellow-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <FastForward className="w-4 h-4" />
            <span>Skip</span>
          </button>
        )}
      </div>

      {/* Bottom Manga Dialogue Box */}
      <div
        className={`pointer-events-auto max-w-4xl w-full mx-auto manga-panel overflow-y-auto ${
          isLandscapeLayout
            ? 'p-3 max-h-[58%]'
            : 'p-4 md:p-6 max-h-[60%]'
        }`}
      >
        <div className="flex items-start gap-3 md:gap-4">
          <div
            className={`shrink-0 border-2 border-slate-950 flex items-center justify-center font-display font-extrabold italic text-slate-950 ${
              isLandscapeLayout
                ? 'w-11 h-11 text-lg'
                : 'w-12 h-12 md:w-16 md:h-16 text-xl md:text-2xl'
            }`}
            style={{ backgroundColor: line.portraitColor }}
          >
            {speakerLabel.slice(0, 2).toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-lg md:text-xl font-extrabold tracking-wide text-yellow-300">
                  {speakerLabel}
                </span>
                <span className="text-xs font-semibold text-cyan-300">
                  {line.roleTag}
                </span>
              </div>
              <span className="font-mono-num text-xs text-slate-400">
                {lineIndex + 1} / {lines.length}
              </span>
            </div>

            <p
              className={`mt-1 text-slate-100 leading-snug font-medium ${
                isLandscapeLayout ? 'text-sm' : 'text-sm md:text-lg md:leading-relaxed'
              }`}
            >
              {reactionText ?? line.text}
            </p>

            {!reactionText && line.choices && line.choices.length > 0 ? (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 gap-2 ${
                  isLandscapeLayout ? 'mt-2.5' : 'mt-3.5'
                }`}
              >
                {line.choices.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => pickChoice(c)}
                    className="manga-btn px-3 py-2 bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs md:text-sm font-bold text-left leading-snug cursor-pointer"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className={`flex justify-end ${isLandscapeLayout ? 'mt-2' : 'mt-3.5'}`}>
                <button
                  type="button"
                  onClick={advance}
                  className="manga-btn px-4 py-1.5 md:px-5 md:py-2 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-base md:text-lg font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{isLast ? ctaLabel : 'Continue'}</span>
                  <ChevronRight className="w-4 h-4 stroke-[3]" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
