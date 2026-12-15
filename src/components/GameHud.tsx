import { useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Pause,
  Palette,
  RefreshCw,
  MessageSquare,
  Zap,
  Sparkles,
  Smartphone,
  Monitor,
  RotateCw,
} from 'lucide-react';
import { transformPointerForRotation } from '../game/combatMath';
import { ABILITY_CATALOG, HudSnapshot, PlayerProfile } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  profile: PlayerProfile;
  muted: boolean;
  activeControlMode: 'mobile' | 'desktop';
  isLandscapeLayout: boolean;
  isRotatedLandscape: boolean;
  onToggleMute: () => void;
  onToggleMobileMode: () => void;
  onToggleLandscapeMode: () => void;
  onOpenWorkshop: () => void;
  onPause: () => void;
  onJoystickMove: (nx: number, ny: number) => void;
  onBarrageStart: () => void;
  onBarrageEnd: () => void;
  onTriggerHeavy: () => void;
  onTriggerUlt: () => void;
  onTriggerPose: () => void;
  onTriggerDash: () => void;
  onTriggerInteract: () => void;
  onTriggerSwap: () => void;
}

export function GameHud({
  hud,
  profile,
  muted,
  activeControlMode,
  isLandscapeLayout,
  isRotatedLandscape,
  onToggleMute,
  onToggleMobileMode,
  onToggleLandscapeMode,
  onOpenWorkshop,
  onPause,
  onJoystickMove,
  onBarrageStart,
  onBarrageEnd,
  onTriggerHeavy,
  onTriggerUlt,
  onTriggerPose,
  onTriggerDash,
  onTriggerInteract,
  onTriggerSwap,
}: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const energyPct = Math.max(
    0,
    Math.min(100, (hud.standEnergy / Math.max(1, hud.maxStandEnergy)) * 100),
  );
  const bossPct = hud.bossName
    ? Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100))
    : 0;

  const ultInfo =
    ABILITY_CATALOG.find((a) => a.id === profile.stand.ultimateAbility) ??
    ABILITY_CATALOG[0];

  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyActiveRef = useRef(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const localSize = isRotatedLandscape ? rect.height : rect.width;
    const maxR = Math.max(16, localSize * 0.36);

    const transformed = transformPointerForRotation(
      clientX - cx,
      clientY - cy,
      isRotatedLandscape,
    );
    let dx = transformed.x;
    let dy = transformed.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onJoystickMove(dx / maxR, dy / maxR);
  };

  const isMobilePad = activeControlMode === 'mobile';
  const compactTop = isLandscapeLayout || isMobilePad;

  return (
    <div
      className={`${
        isRotatedLandscape ? 'absolute inset-0' : 'fixed inset-0'
      } z-20 pointer-events-none flex flex-col justify-between ${
        isLandscapeLayout ? 'px-3 py-2' : 'p-2.5 md:p-4'
      }`}
    >
      {/* Time Stop / Clock Rewind Atmospheric Vignette */}
      {hud.timeStopRemaining > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 border-4 md:border-8 border-yellow-400/75 shadow-[inset_0_0_80px_rgba(250,204,21,0.3)] pointer-events-none"
        />
      )}
      {hud.clockAnomalyActive && hud.timeStopRemaining <= 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 border-4 border-cyan-400/70 shadow-[inset_0_0_60px_rgba(34,211,238,0.25)] pointer-events-none"
        />
      )}

      {/* TOP PERIMETER: Slim Edge-Hugging Clusters */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Compact Hero HP, Stand Energy & Style Rank */}
        <div
          className={`bg-[#0f0b1c]/88 border-2 border-yellow-400 shadow-[3px_3px_0px_#090612] ${
            compactTop
              ? 'px-2.5 py-1.5 w-[170px] sm:w-[210px]'
              : 'px-3 py-1.5 w-[225px]'
          }`}
        >
          <div className="flex items-baseline justify-between gap-1.5">
            <span className="font-display text-sm sm:text-base font-extrabold italic tracking-wide text-yellow-300 truncate">
              {profile.hero.name}
            </span>
            <span className="font-mono-num text-[11px] font-bold text-slate-200 shrink-0">
              {hud.hp}/{hud.maxHp}
            </span>
          </div>
          <div className="mt-0.5 h-2 w-full bg-slate-900 border border-slate-950 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-150"
              style={{ width: `${hpPct}%` }}
            />
          </div>

          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className="text-[10px] font-bold text-cyan-300 truncate">
              {profile.stand.name}
            </span>
            <span className="font-mono-num text-[10px] font-bold text-cyan-200 shrink-0">
              {hud.standEnergy}%
            </span>
          </div>
          <div className="mt-0.5 h-1.5 w-full bg-slate-900 border border-slate-950 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-100"
              style={{ width: `${energyPct}%` }}
            />
          </div>

          <div className="mt-1 flex items-center justify-between text-[11px] border-t border-white/10 pt-0.5">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-extrabold italic text-fuchsia-400 leading-none">
                {hud.styleRank}
              </span>
              {hud.combo > 1 && (
                <span className="font-mono-num font-bold text-yellow-300">
                  {hud.combo} HIT
                </span>
              )}
            </div>
            <div className="font-mono-num text-slate-200 font-bold">
              {hud.score.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Top-Center: Boss Bar OR Property Swap / Clock Rewind Status (only rendered when active) */}
        <div className="flex-1 flex flex-col items-center gap-1 max-w-[380px] min-w-0 mx-auto">
          {hud.bossName && (
            <div className="manga-panel-magenta px-3 py-1.5 w-full">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-sm sm:text-base font-extrabold italic text-pink-300 truncate">
                  {hud.bossName} · {hud.bossStandName}
                </span>
                <span className="font-mono-num text-[11px] text-slate-200 shrink-0">
                  {hud.bossHp}/{hud.bossMaxHp}
                </span>
              </div>
              <div className="mt-0.5 h-2 w-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-100"
                  style={{ width: `${bossPct}%` }}
                />
              </div>
            </div>
          )}

          {hud.selectedSwapSource && (
            <div className="px-2.5 py-0.5 bg-[#0b172a]/95 border border-cyan-400 text-cyan-200 text-[11px] font-bold truncate max-w-full">
              LOCKED: {hud.selectedSwapSource} · Press [X] on target!
            </div>
          )}

          {hud.lastSwapMessage && (
            <div className="px-2.5 py-0.5 bg-[#140d26]/95 border border-yellow-400 text-yellow-300 text-[11px] font-bold truncate max-w-full">
              {hud.lastSwapMessage}
            </div>
          )}

          {hud.clockAnomalyActive && (
            <div className="px-2.5 py-0.5 bg-[#0f172a]/95 border border-cyan-300 text-cyan-200 text-[11px] font-bold truncate max-w-full">
              THURSDAY ANOMALY: CLOCKS REWINDING 11M!
            </div>
          )}
        </div>

        {/* Top-Right: Compact Objective Strip & Mode/Utility Controls */}
        <div className="flex items-start gap-1.5 shrink-0">
          {/* Compact Objective Card (visible in desktop & landscape, tucked neatly on top-right) */}
          <div
            className={`bg-[#0f0b1c]/88 border-2 border-yellow-400 shadow-[3px_3px_0px_#090612] text-right ${
              isLandscapeLayout
                ? 'block px-2.5 py-1 max-w-[205px]'
                : 'hidden sm:block px-3 py-1.5 max-w-[255px]'
            }`}
          >
            <div className="flex items-center justify-end gap-1.5 text-[10px] font-bold text-yellow-300">
              <span className="truncate">{hud.locationName}</span>
              <span className="font-mono-num text-cyan-300 shrink-0">
                {hud.completedObjectives}/{hud.totalObjectives}
              </span>
            </div>
            <div className="text-xs font-bold text-white leading-tight truncate">
              {hud.currentObjectiveTitle}
            </div>
            {!isLandscapeLayout && (
              <div className="text-[10px] text-slate-300 mt-0.5 leading-tight line-clamp-2">
                {hud.currentObjectiveHint}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1">
            <button
              type="button"
              tabIndex={-1}
              data-testid="toggle-mobile-mode-btn"
              aria-label={isMobilePad ? 'Switch to Desktop HUD' : 'Switch to Mobile Touch Controls'}
              title={isMobilePad ? 'Mobile Pad: ON (Tap for Desktop HUD)' : 'Mobile Pad: OFF (Tap for Touch Controls)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMobileMode();
              }}
              className={`manga-btn ${
                compactTop ? 'w-9 h-9' : 'w-9 h-9'
              } flex items-center justify-center cursor-pointer ${
                isMobilePad
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-100'
              }`}
            >
              {isMobilePad ? <Smartphone className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="toggle-landscape-btn"
              aria-label={profile.landscapeMode ? 'Exit Landscape Mode' : 'Enable Landscape Mode'}
              title={profile.landscapeMode ? 'Landscape Mode: ON' : 'Enable Landscape Mode'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleLandscapeMode();
              }}
              className={`manga-btn w-9 h-9 flex items-center justify-center cursor-pointer ${
                profile.landscapeMode
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-100'
              }`}
            >
              <RotateCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="manga-btn w-9 h-9 bg-slate-900 hover:bg-slate-800 text-slate-100 flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Customize Hero and Stand"
              title="Workshop [C]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenWorkshop();
              }}
              className="manga-btn w-9 h-9 bg-fuchsia-700 hover:bg-fuchsia-600 text-white flex items-center justify-center cursor-pointer"
            >
              <Palette className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Game"
              title="Pause [Esc]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="manga-btn w-9 h-9 bg-yellow-400 hover:bg-yellow-300 text-slate-950 flex items-center justify-center cursor-pointer"
            >
              <Pause className="w-4 h-4 fill-slate-950" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Mobile Portrait Objective Strip (strictly single-line under top bar) */}
      {!isLandscapeLayout && (
        <div className="sm:hidden mt-1 self-start bg-[#0f0b1c]/88 border border-yellow-400 px-2.5 py-0.5 text-[11px] text-slate-100 max-w-[92%] truncate">
          <span className="font-bold text-yellow-300 mr-1.5">
            {hud.completedObjectives}/{hud.totalObjectives}
          </span>
          <span className="font-semibold">{hud.currentObjectiveTitle}</span>
        </div>
      )}

      {/* Dramatic Pose / Action Callout Banner positioned HIGH near top edge so center characters remain 100% clear */}
      {(hud.activePoseBanner || hud.activeCallout || hud.timeStopRemaining > 0) && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 pointer-events-none text-center w-[90%] max-w-xl ${
            isLandscapeLayout ? 'top-12' : 'top-16 md:top-14'
          }`}
        >
          {hud.timeStopRemaining > 0 && (
            <div className="font-display text-2xl md:text-4xl font-extrabold italic text-yellow-300 hud-text-stroke">
              ZA WARUDO · {hud.timeStopRemaining.toFixed(1)}s
            </div>
          )}
          {hud.activePoseBanner && (
            <div
              key={hud.activePoseBanner}
              className="animate-pose-banner font-display text-2xl md:text-4xl font-extrabold italic text-fuchsia-300 hud-text-stroke whitespace-nowrap"
            >
              {hud.activePoseBanner}
            </div>
          )}
          {hud.activeCallout && (
            <div className="mt-0.5 font-display text-xl md:text-2xl font-extrabold italic text-cyan-300 hud-text-stroke whitespace-nowrap">
              {hud.activeCallout}
            </div>
          )}
        </div>
      )}

      {/* Open Center Viewport — 100% unobstructed 3D Hero, Stand, Toby, Noa & Town */}
      <div className="flex-1" />

      {/* BOTTOM PERIMETER: Dedicated Mobile Pad OR Sleek Unobtrusive Desktop Bar */}
      {isMobilePad ? (
        <div className="flex items-end justify-between gap-2">
          {/* Left Thumb Zone: Compact Semi-Translucent Virtual Joystick */}
          <div className="pointer-events-auto flex flex-col items-center shrink-0">
            <div
              ref={joyRef}
              data-testid="virtual-joystick"
              onPointerDown={(e) => {
                e.stopPropagation();
                joyActiveRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Pointer capture optional
                }
                updateJoystickFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!joyActiveRef.current) return;
                updateJoystickFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                joyActiveRef.current = false;
                setKnobOffset({ x: 0, y: 0 });
                onJoystickMove(0, 0);
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                joyActiveRef.current = false;
                setKnobOffset({ x: 0, y: 0 });
                onJoystickMove(0, 0);
              }}
              className={`relative rounded-full bg-[#0f0b1c]/62 border-2 border-yellow-400/90 shadow-[3px_3px_0px_#090612] flex items-center justify-center touch-none cursor-grab active:cursor-grabbing ${
                isLandscapeLayout ? 'w-22 h-22' : 'w-24 h-24'
              }`}
            >
              <div className="w-11 h-11 rounded-full border border-white/20 pointer-events-none" />
              <div
                className="absolute w-9 h-9 rounded-full bg-yellow-400 border-2 border-slate-950 shadow-[2px_2px_0px_#090612] pointer-events-none"
                style={{
                  transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
                }}
              />
            </div>
          </div>

          {/* Center-Bottom Context Prompt & Banter (strictly pinned at bottom edge between pads) */}
          <div className="flex flex-col items-center gap-1 flex-1 min-w-0 max-w-sm mx-auto">
            {hud.nearbyPrompt && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (hud.nearbyCanInteract) onTriggerInteract();
                  else onTriggerSwap();
                }}
                className="pointer-events-auto manga-btn px-3 py-1 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-sm sm:text-base font-extrabold tracking-wide max-w-full truncate cursor-pointer"
              >
                {hud.nearbyPrompt}
              </button>
            )}
            {hud.companionBanter && !isLandscapeLayout && (
              <div className="bg-[#0f0b1c]/88 border border-yellow-400/70 px-2.5 py-0.5 text-center text-[11px] text-slate-100 font-medium max-w-full truncate">
                {hud.companionBanter}
              </div>
            )}
          </div>

          {/* Right Thumb Zone: Low-Profile Arcade Smash Cluster */}
          <div className="pointer-events-auto flex items-end gap-1.5 shrink-0">
            <div className="grid grid-cols-3 gap-1">
              <TouchActionBtn
                label="TALK"
                hotkey="E"
                active={hud.nearbyCanInteract}
                color="bg-emerald-500 text-slate-950"
                icon={<MessageSquare className="w-3.5 h-3.5" />}
                onClick={onTriggerInteract}
              />
              <TouchActionBtn
                label={hud.selectedSwapSource ? 'SWAP' : 'LOCK'}
                hotkey="X"
                active={hud.nearbyCanSwap || Boolean(hud.selectedSwapSource)}
                color="bg-cyan-400 text-slate-950"
                icon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={onTriggerSwap}
              />
              <TouchActionBtn
                label={hud.poseCooldown > 0 ? `${hud.poseCooldown.toFixed(0)}s` : 'POSE'}
                hotkey="R"
                disabled={hud.poseCooldown > 0}
                color="bg-fuchsia-600 text-white"
                icon={<Sparkles className="w-3.5 h-3.5" />}
                onClick={onTriggerPose}
              />
              <TouchActionBtn
                label={hud.ultCooldown > 0 ? `${hud.ultCooldown.toFixed(0)}s` : ultInfo.shortTag.split(' ')[0]}
                hotkey="Q"
                disabled={hud.ultCooldown > 0 || hud.standEnergy < 45}
                color="bg-indigo-700 text-yellow-300"
                icon={<Zap className="w-3.5 h-3.5" />}
                onClick={onTriggerUlt}
              />
              <TouchActionBtn
                label={hud.heavyCooldown > 0 ? `${hud.heavyCooldown.toFixed(0)}s` : 'HEAVY'}
                hotkey="K"
                disabled={hud.heavyCooldown > 0}
                color="bg-orange-500 text-slate-950"
                onClick={onTriggerHeavy}
              />
              <TouchActionBtn
                label={hud.dashCooldown > 0 ? `${hud.dashCooldown.toFixed(0)}s` : 'DASH'}
                hotkey="SPC"
                disabled={hud.dashCooldown > 0}
                color="bg-slate-800 text-slate-100"
                onClick={onTriggerDash}
              />
            </div>

            <button
              type="button"
              tabIndex={-1}
              data-testid="smash-ora-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onBarrageStart();
              }}
              onPointerUp={() => onBarrageEnd()}
              onPointerLeave={() => onBarrageEnd()}
              onPointerCancel={() => onBarrageEnd()}
              className={`manga-btn rounded-full bg-yellow-400 hover:bg-yellow-300 active:scale-95 text-slate-950 flex flex-col items-center justify-center cursor-pointer select-none touch-none ${
                isLandscapeLayout ? 'w-18 h-18' : 'w-20 h-20'
              }`}
            >
              <span className="font-display text-2xl font-extrabold italic leading-none">
                ORA!!
              </span>
              <span className="text-[9px] font-extrabold tracking-wide">
                SMASH
              </span>
            </button>
          </div>
        </div>
      ) : (
        /* DESKTOP PERIMETER HUD: Slim bottom-edge strip completely below characters */
        <div className="flex items-end justify-between gap-3">
          {/* Bottom-Left: Quiet 1-line Keyboard Hint Strip */}
          <div className="bg-[#0f0b1c]/82 border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 font-medium whitespace-nowrap">
            WASD Move · LMB/J Punch · [E] Talk · [X] Swap · [R] Pose · [Q] Ult · [Space] Dash
          </div>

          {/* Bottom-Center: Nearby Prompt + Banter */}
          <div className="flex flex-col items-center gap-1 flex-1 min-w-0 max-w-lg mx-auto">
            {hud.nearbyPrompt && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (hud.nearbyCanInteract) onTriggerInteract();
                  else onTriggerSwap();
                }}
                className="pointer-events-auto manga-btn px-4 py-1 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-base font-extrabold tracking-wide truncate max-w-full cursor-pointer"
              >
                {hud.nearbyPrompt}
              </button>
            )}
            {hud.companionBanter && (
              <div className="bg-[#0f0b1c]/85 border border-yellow-400/60 px-3 py-0.5 text-center text-[11px] text-slate-100 font-medium truncate max-w-full">
                {hud.companionBanter}
              </div>
            )}
          </div>

          {/* Bottom-Right: Single-Row Slim Action Strip (never covers Noa!) */}
          <div className="pointer-events-auto flex items-center gap-1 shrink-0">
            <DesktopMiniBtn
              hotkey="E"
              label="Talk"
              active={hud.nearbyCanInteract}
              color="bg-emerald-500 text-slate-950"
              onClick={onTriggerInteract}
            />
            <DesktopMiniBtn
              hotkey="X"
              label={hud.selectedSwapSource ? 'Swap' : 'Lock'}
              active={hud.nearbyCanSwap || Boolean(hud.selectedSwapSource)}
              color="bg-cyan-400 text-slate-950"
              onClick={onTriggerSwap}
            />
            <DesktopMiniBtn
              hotkey="R"
              label={hud.poseCooldown > 0 ? `${hud.poseCooldown.toFixed(0)}s` : 'Pose'}
              disabled={hud.poseCooldown > 0}
              color="bg-fuchsia-600 text-white"
              onClick={onTriggerPose}
            />
            <DesktopMiniBtn
              hotkey="Q"
              label={hud.ultCooldown > 0 ? `${hud.ultCooldown.toFixed(0)}s` : 'Ult'}
              disabled={hud.ultCooldown > 0 || hud.standEnergy < 45}
              color="bg-indigo-700 text-yellow-300"
              onClick={onTriggerUlt}
            />
            <button
              type="button"
              tabIndex={-1}
              data-testid="smash-ora-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onBarrageStart();
              }}
              onPointerUp={() => onBarrageEnd()}
              onPointerLeave={() => onBarrageEnd()}
              onPointerCancel={() => onBarrageEnd()}
              className="manga-btn px-3 h-9 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-sm font-extrabold italic flex items-center gap-1 cursor-pointer select-none"
            >
              <span>ORA!!</span>
              <span className="text-[10px] not-italic font-mono-num">[J]</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TouchActionBtn({
  hotkey,
  label,
  color,
  icon,
  disabled = false,
  active = false,
  onClick,
}: {
  hotkey: string;
  label: string;
  color: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={(e) => {
        e.currentTarget.blur();
        onClick();
      }}
      className={`manga-btn min-w-[46px] min-h-[44px] px-1.5 py-1 ${color} ${
        disabled ? 'opacity-50' : ''
      } ${active ? 'ring-2 ring-yellow-300' : ''} flex flex-col items-center justify-center cursor-pointer`}
    >
      <div className="flex items-center gap-0.5 text-[9px] font-mono-num font-bold leading-none opacity-85">
        {icon}
        <span>{hotkey}</span>
      </div>
      <div className="font-display text-[11px] font-extrabold leading-tight uppercase mt-0.5">
        {label}
      </div>
    </button>
  );
}

function DesktopMiniBtn({
  hotkey,
  label,
  color,
  disabled = false,
  active = false,
  onClick,
}: {
  hotkey: string;
  label: string;
  color: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={(e) => {
        e.currentTarget.blur();
        onClick();
      }}
      className={`manga-btn h-9 px-2.5 ${color} ${disabled ? 'opacity-50' : ''} ${
        active ? 'ring-2 ring-yellow-300' : ''
      } flex items-center gap-1 font-display text-xs font-extrabold uppercase cursor-pointer`}
    >
      <span className="font-mono-num text-[10px] opacity-85">[{hotkey}]</span>
      <span>{label}</span>
    </button>
  );
}
