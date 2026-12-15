import { useState } from 'react';
import { Check, Sparkles, Zap, User, Shield } from 'lucide-react';
import {
  ABILITY_CATALOG,
  HairStyle,
  HERO_PRESETS,
  OutfitStyle,
  PlayerProfile,
  POSE_CATALOG,
  PoseId,
  StandChassis,
  StandCrest,
  StandShoulders,
} from '../game/types';

interface WorkshopModalProps {
  profile: PlayerProfile;
  isLandscapeLayout?: boolean;
  onChange: (next: PlayerProfile, previewPose?: PoseId) => void;
  onPreviewPose: (poseId: PoseId) => void;
  onDone: () => void;
}

const HAIR_OPTIONS: Array<{ id: HairStyle; label: string }> = [
  { id: 'chain_cap', label: 'Chain Delinquent Cap' },
  { id: 'pompadour', label: 'Steak Pompadour' },
  { id: 'heart_braids', label: 'Triple Ring Braids' },
  { id: 'rockstar_mane', label: 'Spiked Mane' },
  { id: 'twin_buns', label: 'Twin Royal Buns' },
];

const OUTFIT_OPTIONS: Array<{ id: OutfitStyle; label: string }> = [
  { id: 'trench_coat', label: 'Trench & Gold Chain' },
  { id: 'heart_crop', label: 'Heart-Cutout Suit' },
  { id: 'velvet_cape', label: 'Velvet Cape Jacket' },
  { id: 'street_bomber', label: 'Bomber & Scarf' },
];

const CHASSIS_OPTIONS: Array<{ id: StandChassis; label: string; trait: string }> = [
  { id: 'brawler', label: 'Power Brawler', trait: 'Max Punch Power' },
  { id: 'phantom', label: 'Speed Phantom', trait: 'Hyper Barrage & Speed' },
  { id: 'sovereign', label: 'Chrono Sovereign', trait: 'Clock Halo & Balance' },
  { id: 'alchemist', label: 'Chaos Alchemist', trait: 'Wide Range & Chaos' },
];

const CREST_OPTIONS: Array<{ id: StandCrest; label: string }> = [
  { id: 'pharaoh', label: 'Pharaoh Crown' },
  { id: 'twin_horns', label: 'Twin Oni Horns' },
  { id: 'halo_visor', label: 'Cyber Halo Visor' },
  { id: 'jester_plume', label: 'Jester Plumes' },
];

const SHOULDER_OPTIONS: Array<{ id: StandShoulders; label: string }> = [
  { id: 'spiked_pauldrons', label: 'Spiked Pauldrons' },
  { id: 'wing_blades', label: 'Wing Blades' },
  { id: 'orbital_rings', label: 'Orbital Rings' },
  { id: 'gold_eagles', label: 'Gilded Crests' },
];

const COLOR_SWATCHES = [
  '#1e1b4b',
  '#6d28d9',
  '#be185d',
  '#dc2626',
  '#eab308',
  '#10b981',
  '#0284c7',
  '#38bdf8',
  '#f472b6',
  '#a3e635',
  '#18181b',
  '#f8fafc',
];

export function WorkshopModal({
  profile,
  isLandscapeLayout = false,
  onChange,
  onPreviewPose,
  onDone,
}: WorkshopModalProps) {
  const [tab, setTab] = useState<'hero' | 'stand' | 'powers'>('hero');

  const updateHero = <K extends keyof PlayerProfile['hero']>(
    key: K,
    val: PlayerProfile['hero'][K],
  ) => {
    const next: PlayerProfile = {
      ...profile,
      hero: { ...profile.hero, [key]: val },
    };
    onChange(next, key === 'favoritePose' ? (val as PoseId) : undefined);
  };

  const updateStand = <K extends keyof PlayerProfile['stand']>(
    key: K,
    val: PlayerProfile['stand'][K],
  ) => {
    const next: PlayerProfile = {
      ...profile,
      stand: { ...profile.stand, [key]: val },
    };
    onChange(next);
  };

  return (
    <div
      className={`absolute inset-0 z-30 pointer-events-none flex justify-end ${
        isLandscapeLayout ? 'items-center p-2.5' : 'items-end md:items-center p-2 md:p-6'
      }`}
    >
      {/* Bottom-docked on portrait mobile, side-docked on desktop & landscape so 3D turntable stays visible */}
      <aside
        aria-label="Hero and Stand Workshop"
        className={`pointer-events-auto manga-panel flex flex-col overflow-hidden text-slate-100 ${
          isLandscapeLayout
            ? 'w-[46%] max-w-[430px] max-h-[94%]'
            : 'w-full max-w-[430px] max-h-[47%] md:max-h-[92%]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 md:px-5 py-3 border-b border-yellow-400/30 bg-[#130e24]">
          <div>
            <h2 className="font-display text-xl md:text-2xl font-extrabold italic tracking-wide text-yellow-300">
              STAND & HERO WORKSHOP
            </h2>
            <p className="text-[11px] md:text-xs text-slate-300">
              Drag 3D preview to spin · Changes save automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onDone}
            className="manga-btn px-4 py-2 bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-lg font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>Save & Back</span>
          </button>
        </div>

        {/* Presets strip */}
        <div className="px-5 py-2.5 border-b border-white/10 bg-[#100b1e]">
          <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
            Archetype Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HERO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  onChange(
                    {
                      ...profile,
                      hero: structuredClone(preset.hero),
                      stand: structuredClone(preset.stand),
                    },
                    preset.hero.favoritePose,
                  )
                }
                className="px-2.5 py-1 text-xs font-semibold bg-slate-800 hover:bg-fuchsia-700 text-slate-100 border border-white/15 cursor-pointer transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-white/15 bg-[#151029]">
          <button
            type="button"
            onClick={() => setTab('hero')}
            className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'hero'
                ? 'bg-yellow-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Custom Hero</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('stand')}
            className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'stand'
                ? 'bg-fuchsia-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Custom Stand</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('powers')}
            className={`py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'powers'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Powers & Pose</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {tab === 'hero' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-300">Hero Name</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={profile.hero.name}
                    onChange={(e) => updateHero('name', e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-slate-900 border border-white/20 text-white text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-300">Battle Cry</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={profile.hero.battleCry}
                    onChange={(e) => updateHero('battleCry', e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-slate-900 border border-white/20 text-white text-sm"
                  />
                </label>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Signature Hairstyle
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {HAIR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateHero('hairStyle', opt.id)}
                      className={`px-3 py-2 text-xs font-semibold text-left border cursor-pointer ${
                        profile.hero.hairStyle === opt.id
                          ? 'bg-yellow-400 text-slate-950 border-yellow-300'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-yellow-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Outfit Silhouette
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {OUTFIT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateHero('outfitStyle', opt.id)}
                      className={`px-3 py-2 text-xs font-semibold text-left border cursor-pointer ${
                        profile.hero.outfitStyle === opt.id
                          ? 'bg-yellow-400 text-slate-950 border-yellow-300'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-yellow-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <ColorRow
                  label="Outfit Primary Color"
                  value={profile.hero.primaryColor}
                  onPick={(c) => updateHero('primaryColor', c)}
                />
                <ColorRow
                  label="Chains & Trim Color"
                  value={profile.hero.accentColor}
                  onPick={(c) => updateHero('accentColor', c)}
                />
                <ColorRow
                  label="Hair Color"
                  value={profile.hero.hairColor}
                  onPick={(c) => updateHero('hairColor', c)}
                />
              </div>
            </>
          )}

          {tab === 'stand' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-300">Stand Name</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={profile.stand.name}
                    onChange={(e) => updateStand('name', e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-slate-900 border border-white/20 text-white text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-300">Stand Rush Cry</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={profile.stand.cry}
                    onChange={(e) => updateStand('cry', e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-slate-900 border border-white/20 text-white text-sm"
                  />
                </label>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Stand Chassis Archetype
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {CHASSIS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateStand('chassis', opt.id)}
                      className={`px-3 py-2 text-left border cursor-pointer ${
                        profile.stand.chassis === opt.id
                          ? 'bg-fuchsia-500 text-white border-fuchsia-300'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-fuchsia-400/60'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[11px] opacity-80">{opt.trait}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Head Crest
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {CREST_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateStand('crest', opt.id)}
                      className={`px-3 py-2 text-xs font-semibold text-left border cursor-pointer ${
                        profile.stand.crest === opt.id
                          ? 'bg-fuchsia-500 text-white border-fuchsia-300'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-fuchsia-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Shoulder Armor
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {SHOULDER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateStand('shoulders', opt.id)}
                      className={`px-3 py-2 text-xs font-semibold text-left border cursor-pointer ${
                        profile.stand.shoulders === opt.id
                          ? 'bg-fuchsia-500 text-white border-fuchsia-300'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-fuchsia-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <ColorRow
                  label="Stand Body Color"
                  value={profile.stand.primaryColor}
                  onPick={(c) => updateStand('primaryColor', c)}
                />
                <ColorRow
                  label="Armor Metallic Color"
                  value={profile.stand.metallicColor}
                  onPick={(c) => updateStand('metallicColor', c)}
                />
                <ColorRow
                  label="Aura & Fist Glow"
                  value={profile.stand.auraColor}
                  onPick={(c) => updateStand('auraColor', c)}
                />
              </div>
            </>
          )}

          {tab === 'powers' && (
            <>
              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Stand Ultimate Power [Q]
                </span>
                <div className="space-y-2">
                  {ABILITY_CATALOG.map((ab) => (
                    <button
                      key={ab.id}
                      type="button"
                      onClick={() => updateStand('ultimateAbility', ab.id)}
                      className={`w-full p-3 text-left border cursor-pointer ${
                        profile.stand.ultimateAbility === ab.id
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                          : 'bg-slate-900 text-slate-200 border-white/15 hover:border-cyan-400/60'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold text-xs">
                        <span>{ab.name}</span>
                        <span className="opacity-80">{ab.shortTag}</span>
                      </div>
                      <p className="text-[11px] mt-1 opacity-85 leading-snug">
                        {ab.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Favorite Signature Pose [R]
                </span>
                <div className="space-y-2">
                  {POSE_CATALOG.map((pose) => (
                    <div
                      key={pose.id}
                      className={`flex items-center justify-between p-2.5 border ${
                        profile.hero.favoritePose === pose.id
                          ? 'bg-yellow-400/15 border-yellow-400'
                          : 'bg-slate-900 border-white/15'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateHero('favoritePose', pose.id)}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-bold text-white">
                          {pose.kanji} · {pose.name}
                        </div>
                        <div className="text-[11px] text-slate-300">{pose.tagline}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewPose(pose.id)}
                        className="px-2.5 py-1.5 text-xs font-bold bg-fuchsia-600 hover:bg-fuchsia-500 text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Strike</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function ColorRow({
  label,
  value,
  onPick,
}: {
  label: string;
  value: string;
  onPick: (hex: string) => void;
}) {
  return (
    <div>
      <span className="text-xs font-semibold text-slate-300 block mb-1">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {COLOR_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            aria-label={`${label} ${hex}`}
            onClick={() => onPick(hex)}
            style={{ backgroundColor: hex }}
            className={`w-6 h-6 border-2 cursor-pointer ${
              value.toLowerCase() === hex.toLowerCase()
                ? 'border-yellow-300 scale-110'
                : 'border-slate-950'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
