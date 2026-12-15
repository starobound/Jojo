import { Play, Sparkles, Compass, Smartphone, Monitor, RotateCw } from 'lucide-react';
import { STORY_EPISODES } from '../game/storyData';
import { ControlLayoutMode, PlayerProfile } from '../game/types';

interface TitleScreenProps {
  profile: PlayerProfile;
  selectedEpisode: number;
  activeControlMode: 'mobile' | 'desktop';
  isLandscapeLayout: boolean;
  onSelectEpisode: (epIdx: number) => void;
  onSelectControlLayout: (mode: ControlLayoutMode) => void;
  onToggleLandscapeMode: () => void;
  onStartAdventure: () => void;
  onOpenWorkshop: () => void;
}

export function TitleScreen({
  profile,
  selectedEpisode,
  activeControlMode,
  isLandscapeLayout,
  onSelectEpisode,
  onSelectControlLayout,
  onToggleLandscapeMode,
  onStartAdventure,
  onOpenWorkshop,
}: TitleScreenProps) {
  const ep = STORY_EPISODES[selectedEpisode] ?? STORY_EPISODES[0];
  const cycleEpisode = () => {
    const next = (selectedEpisode + 1) % STORY_EPISODES.length;
    onSelectEpisode(next);
  };

  return (
    <div
      className={`absolute inset-0 z-20 pointer-events-none flex flex-col justify-between overflow-y-auto ${
        isLandscapeLayout ? 'p-4' : 'p-5 md:p-10'
      }`}
    >
      {/* Left/Upper Title Lockup leaving center-right open for the live 3D Hero + Stand */}
      <div
        className={`pointer-events-auto ${
          isLandscapeLayout ? 'max-w-lg' : 'max-w-xl'
        }`}
      >
        <svg
          viewBox="0 0 600 185"
          className={`w-full drop-shadow-[6px_6px_0px_#090612] ${
            isLandscapeLayout ? 'max-w-[360px]' : 'max-w-[520px]'
          }`}
          aria-label="JoJo's Bizarre Adventure: The World Owes You"
        >
          <defs>
            <linearGradient id="titleGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <polygon
            points="10,16 585,6 568,168 0,178"
            fill="#140d26"
            stroke="#facc15"
            strokeWidth="4"
          />
          <polygon
            points="496,18 558,16 534,68 478,68"
            fill="#ec4899"
            opacity="0.92"
          />
          <text
            x="517"
            y="50"
            textAnchor="middle"
            fill="#090612"
            fontSize="22"
            fontWeight="900"
            fontFamily="Barlow Condensed, sans-serif"
          >
            ゴゴゴ
          </text>
          <text
            x="28"
            y="52"
            fill="#38bdf8"
            fontSize="19"
            fontWeight="800"
            fontStyle="italic"
            fontFamily="Barlow Condensed, sans-serif"
            letterSpacing="1.5"
          >
            JOJO&apos;S BIZARRE ADVENTURE · 1999 SHIOKAZE BAY
          </text>
          <text
            x="28"
            y="108"
            fill="#f8fafc"
            stroke="#090612"
            strokeWidth="7"
            paintOrder="stroke fill"
            fontSize="52"
            fontWeight="800"
            fontStyle="italic"
            fontFamily="Barlow Condensed, sans-serif"
            letterSpacing="2"
          >
            THE WORLD
          </text>
          <text
            x="28"
            y="160"
            fill="url(#titleGold)"
            stroke="#090612"
            strokeWidth="8"
            paintOrder="stroke fill"
            fontSize="60"
            fontWeight="800"
            fontStyle="italic"
            fontFamily="Barlow Condensed, sans-serif"
            letterSpacing="2"
          >
            OWES YOU
          </text>
        </svg>

        <div
          className={`inline-flex flex-wrap items-center gap-2 px-3 py-1 bg-[#140d26]/95 border border-yellow-400/70 shadow-[3px_3px_0px_#090612] text-slate-100 font-semibold ${
            isLandscapeLayout ? 'mt-2 text-xs' : 'mt-3.5 text-sm'
          }`}
        >
          <span>{profile.hero.name}</span>
          <span aria-hidden="true" className="text-yellow-400">·</span>
          <span className="text-cyan-300 font-bold">{profile.stand.name}</span>
          {profile.bestScore > 0 && (
            <>
              <span aria-hidden="true" className="text-yellow-400">·</span>
              <span className="font-mono-num text-pink-300">
                Best {profile.bestScore.toLocaleString()}
              </span>
            </>
          )}
        </div>

        {/* Primary & Secondary Adventure Actions */}
        <div
          className={`flex flex-wrap items-center gap-2.5 ${
            isLandscapeLayout ? 'mt-2.5' : 'mt-4'
          }`}
        >
          <button
            type="button"
            data-start="true"
            onClick={onStartAdventure}
            className={`manga-btn bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display font-extrabold italic tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              isLandscapeLayout ? 'px-5 py-2 text-xl' : 'px-7 py-3 text-2xl'
            }`}
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>Begin Adventure</span>
          </button>

          <button
            type="button"
            onClick={onOpenWorkshop}
            className={`manga-btn bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-display font-bold tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              isLandscapeLayout ? 'px-4 py-2 text-lg' : 'px-5 py-3 text-xl'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Customize</span>
          </button>

          <button
            type="button"
            onClick={cycleEpisode}
            className={`manga-btn bg-indigo-900 hover:bg-indigo-800 text-cyan-200 font-display font-bold tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              isLandscapeLayout ? 'px-4 py-2 text-base' : 'px-5 py-3 text-lg'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>Ep {selectedEpisode + 1}: {ep.locationName.split(' ')[0]}</span>
          </button>
        </div>

        {/* Dedicated Mobile Mode & Landscape Mode Controls */}
        <div
          className={`flex flex-wrap items-center gap-2 ${
            isLandscapeLayout ? 'mt-2.5' : 'mt-3.5'
          }`}
        >
          <div
            role="group"
            aria-label="Control Layout Mode"
            className="inline-flex items-center bg-[#140d26]/95 border border-white/20 p-0.5 shadow-[3px_3px_0px_#090612]"
          >
            {(['auto', 'desktop', 'mobile'] as ControlLayoutMode[]).map((mode) => {
              const selected = profile.controlLayout === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectControlLayout(mode)}
                  className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode === 'mobile' ? (
                    <Smartphone className="w-3.5 h-3.5" />
                  ) : mode === 'desktop' ? (
                    <Monitor className="w-3.5 h-3.5" />
                  ) : null}
                  <span>
                    {mode === 'auto'
                      ? `Auto (${activeControlMode === 'mobile' ? 'Touch' : 'Keys'})`
                      : mode === 'mobile'
                        ? 'Mobile Touch'
                        : 'Desktop HUD'}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleLandscapeMode}
            className={`manga-btn px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              profile.landscapeMode
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-100'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Landscape Mode: {profile.landscapeMode ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* Flat inline control hint with high-contrast backing */}
      <div className="self-start mt-2 px-3 py-1 bg-[#140d26]/92 border border-white/15 text-[11px] sm:text-xs text-slate-100 font-medium tracking-wide">
        {activeControlMode === 'mobile'
          ? 'Left Thumbstick Move · Swipe Sky to Look · ORA!! Smash · [E] Talk · [X] Property Swap · [R] Pose'
          : 'WASD Move · LMB/J Punch · [E] Talk / Clue · [X] Property Exchange · [R] Pose · [Q] Ultimate · [Space] Dash'}
      </div>
    </div>
  );
}
