export type HairStyle =
  | 'pompadour'
  | 'chain_cap'
  | 'heart_braids'
  | 'rockstar_mane'
  | 'twin_buns';

export type OutfitStyle =
  | 'trench_coat'
  | 'heart_crop'
  | 'velvet_cape'
  | 'street_bomber';

export type PoseId =
  | 'backbend'
  | 'point_destiny'
  | 'hand_mask'
  | 'pillar_flex'
  | 'wryyy_arch';

export type StandChassis = 'brawler' | 'phantom' | 'sovereign' | 'alchemist';
export type StandCrest = 'pharaoh' | 'twin_horns' | 'halo_visor' | 'jester_plume';
export type StandShoulders =
  | 'spiked_pauldrons'
  | 'wing_blades'
  | 'orbital_rings'
  | 'gold_eagles';

export type StandAbilityId =
  | 'property_exchange'
  | 'time_stop'
  | 'road_roller'
  | 'meteor_barrage';

export interface HeroConfig {
  name: string;
  battleCry: string;
  hairStyle: HairStyle;
  outfitStyle: OutfitStyle;
  primaryColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  favoritePose: PoseId;
}

export interface StandConfig {
  name: string;
  cry: string;
  chassis: StandChassis;
  crest: StandCrest;
  shoulders: StandShoulders;
  primaryColor: string;
  metallicColor: string;
  auraColor: string;
  ultimateAbility: StandAbilityId;
}

export type ControlLayoutMode = 'auto' | 'mobile' | 'desktop';

export interface PlayerProfile {
  hero: HeroConfig;
  stand: StandConfig;
  highestUnlockedEpisode: number;
  bestScore: number;
  controlLayout: ControlLayoutMode;
  landscapeMode: boolean;
}

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS REQUIEM';

export type GamePhase =
  | 'title'
  | 'customizing'
  | 'story'
  | 'playing'
  | 'paused'
  | 'gameover';

export type PhysicalProperty =
  | 'normal'
  | 'featherlight'
  | 'ultra_heavy'
  | 'blazing'
  | 'frozen'
  | 'bouncy'
  | 'fragile';

export type EnemyArchetype =
  | 'regret_phantom'
  | 'casino_cheater'
  | 'funeral_doppelganger'
  | 'contract_golem'
  | 'safeguard_sentinel'
  | 'boss_arthur_valentine';

export type DestructibleKind =
  | 'car'
  | 'pillar'
  | 'vending'
  | 'cafe_table'
  | 'lamp'
  | 'obelisk'
  | 'crate'
  | 'bench';

export type NpcAppearance =
  | 'toby'
  | 'noa'
  | 'jotaro'
  | 'rohan'
  | 'polnareff'
  | 'arthur'
  | 'tenant_old_young'
  | 'chef'
  | 'takahashi';

export interface DialogueChoice {
  label: string;
  reactionLine: string;
  bonusHp?: number;
  bonusEnergy?: number;
  bonusPowerMul?: number;
  truthDelta?: number; // +1 favors freedom/truth, -1 favors preserving the artificial town
  spawnLieObject?: boolean;
}

export interface DialogueLine {
  speaker: string;
  roleTag: string;
  portraitColor: string;
  text: string;
  choices?: DialogueChoice[];
}

export interface WorldInteractableDef {
  id: string;
  kind: 'npc' | 'clue' | 'puzzle_lock' | 'building_door';
  label: string;
  subtitle: string;
  x: number;
  z: number;
  appearance?: NpcAppearance;
  property?: PhysicalProperty;
  dialogue: DialogueLine[];
  requiresObjectiveId?: string;
  completesObjectiveId?: string;
  requiresPropertyOnTarget?: PhysicalProperty;
  triggersCombatWave?: Array<{ archetype: EnemyArchetype; count: number }>;
  isFinaleTrigger?: boolean;
}

export interface ObjectiveStep {
  id: string;
  title: string;
  hint: string;
}

export interface EpisodeDef {
  id: number;
  title: string;
  subtitle: string;
  locationName: string;
  theme: 'coastal_motel' | 'honest_casino' | 'town_election' | 'clocktower_collapse';
  skyColor: string;
  fogColor: string;
  groundColor: string;
  accentGroundColor: string;
  introDialogue: DialogueLine[];
  objectives: ObjectiveStep[];
  interactables: WorldInteractableDef[];
  swappableProps: Array<{
    id: string;
    label: string;
    kind: 'feather_statue' | 'brazier' | 'ice_block' | 'bouncy_ball' | 'glass_urn' | 'steel_safe';
    property: PhysicalProperty;
    x: number;
    z: number;
  }>;
  completionLine: string;
}

export interface StandStats {
  power: number;
  speed: number;
  range: number;
  chaosMultiplier: number;
  cooldownMultiplier: number;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  standEnergy: number;
  maxStandEnergy: number;
  stylePoints: number;
  styleRank: StyleRank;
  combo: number;
  maxCombo: number;
  score: number;
  bestScore: number;
  destroyedCount: number;
  totalDestructibles: number;
  episodeIndex: number;
  episodeTitle: string;
  locationName: string;
  currentObjectiveTitle: string;
  currentObjectiveHint: string;
  completedObjectives: number;
  totalObjectives: number;
  nearbyPrompt: string | null;
  nearbyCanInteract: boolean;
  nearbyCanSwap: boolean;
  selectedSwapSource: string | null;
  lastSwapMessage: string | null;
  companionBanter: string | null;
  enemiesRemaining: number;
  bossName: string | null;
  bossStandName: string | null;
  bossHp: number;
  bossMaxHp: number;
  timeStopRemaining: number;
  heavyCooldown: number;
  ultCooldown: number;
  poseCooldown: number;
  dashCooldown: number;
  activePoseBanner: string | null;
  activeCallout: string | null;
  clockAnomalyActive: boolean;
  endingChoice: 'none' | 'destroyed_system' | 'preserved_paradise';
  outcome: 'none' | 'victory' | 'defeat';
  clearTime: number;
  truthScore: number;
  cluesFound: number;
}

export const POSE_CATALOG: Array<{
  id: PoseId;
  name: string;
  kanji: string;
  tagline: string;
}> = [
  {
    id: 'backbend',
    name: 'Golden Backbend',
    kanji: 'ゴゴゴゴ',
    tagline: 'Spine-Defying Elegance!',
  },
  {
    id: 'point_destiny',
    name: 'Point of Destiny',
    kanji: 'ドドドド',
    tagline: 'Yare Yare Daze...',
  },
  {
    id: 'hand_mask',
    name: 'Shadow Visage',
    kanji: 'ゴゴゴゴ',
    tagline: 'Your Next Line Is...',
  },
  {
    id: 'pillar_flex',
    name: 'Pillar Awakening',
    kanji: 'メメタァ',
    tagline: 'Ancient Fabulous Power!',
  },
  {
    id: 'wryyy_arch',
    name: 'WRYYYYY Overdrive',
    kanji: '無駄無駄',
    tagline: 'Reality Bends to Style!',
  },
];

export const ABILITY_CATALOG: Array<{
  id: StandAbilityId;
  name: string;
  shortTag: string;
  description: string;
}> = [
  {
    id: 'property_exchange',
    name: 'Equivalent Exchange Overdrive',
    shortTag: 'Mass Swap',
    description:
      'Swaps the physical gravity and fragility of all nearby foes and props, flinging enemies skyward before slamming them down!',
  },
  {
    id: 'time_stop',
    name: 'Star Platinum: The World',
    shortTag: 'Time Stop',
    description:
      'Halts time for 4.5s. Freeze enemies & debris mid-air, stack barrage hits, and detonate them simultaneously!',
  },
  {
    id: 'road_roller',
    name: 'DIO’s Road Roller Drop',
    shortTag: 'Road Roller',
    description:
      'Drops a gilded steamroller onto the target zone, crushing foes and shattering nearby anomalies.',
  },
  {
    id: 'meteor_barrage',
    name: 'Crazy Diamond Nova',
    shortTag: 'Star Nova',
    description:
      'Unleashes 18 cosmic Stand shockwaves in every direction, blasting crowds and props across the town.',
  },
];

export const DEFAULT_PROFILE: PlayerProfile = {
  hero: {
    name: 'Renji Higashikata',
    battleCry: 'What happens if I swap these two?!',
    hairStyle: 'pompadour',
    outfitStyle: 'trench_coat',
    primaryColor: '#1e1b4b',
    accentColor: '#facc15',
    skinColor: '#f1c29b',
    hairColor: '#18181b',
    favoritePose: 'point_destiny',
  },
  stand: {
    name: 'EQUIVALENT EXCHANGE',
    cry: 'ORA-SWAP!!',
    chassis: 'sovereign',
    crest: 'halo_visor',
    shoulders: 'orbital_rings',
    primaryColor: '#0284c7',
    metallicColor: '#facc15',
    auraColor: '#38bdf8',
    ultimateAbility: 'property_exchange',
  },
  highestUnlockedEpisode: 0,
  bestScore: 0,
  controlLayout: 'auto',
  landscapeMode: false,
};

export const HERO_PRESETS: Array<{ label: string; hero: HeroConfig; stand: StandConfig }> = [
  {
    label: 'Reluctant Heir (Canon)',
    hero: DEFAULT_PROFILE.hero,
    stand: DEFAULT_PROFILE.stand,
  },
  {
    label: 'Jotaro Kujo',
    hero: {
      name: 'Jotaro Kujo',
      battleCry: 'Yare Yare Daze...',
      hairStyle: 'chain_cap',
      outfitStyle: 'trench_coat',
      primaryColor: '#18181b',
      accentColor: '#facc15',
      skinColor: '#f1c29b',
      hairColor: '#18181b',
      favoritePose: 'point_destiny',
    },
    stand: {
      name: 'STAR PLATINUM',
      cry: 'ORAORAORA!!',
      chassis: 'brawler',
      crest: 'pharaoh',
      shoulders: 'spiked_pauldrons',
      primaryColor: '#6d28d9',
      metallicColor: '#facc15',
      auraColor: '#38bdf8',
      ultimateAbility: 'time_stop',
    },
  },
  {
    label: 'Josuke Higashikata',
    hero: {
      name: 'Josuke Higashikata',
      battleCry: 'What did you say about my hair?!',
      hairStyle: 'pompadour',
      outfitStyle: 'velvet_cape',
      primaryColor: '#1e1b4b',
      accentColor: '#f472b6',
      skinColor: '#f3c6a5',
      hairColor: '#18181b',
      favoritePose: 'pillar_flex',
    },
    stand: {
      name: 'CRAZY DIAMOND',
      cry: 'DORARARARA!!',
      chassis: 'brawler',
      crest: 'twin_horns',
      shoulders: 'wing_blades',
      primaryColor: '#ec4899',
      metallicColor: '#38bdf8',
      auraColor: '#f472b6',
      ultimateAbility: 'meteor_barrage',
    },
  },
  {
    label: 'Giorno Giovanna',
    hero: {
      name: 'Giorno Giovanna',
      battleCry: 'I, Giorno Giovanna, have a dream!',
      hairStyle: 'heart_braids',
      outfitStyle: 'heart_crop',
      primaryColor: '#be185d',
      accentColor: '#fbbf24',
      skinColor: '#f5ccb0',
      hairColor: '#facc15',
      favoritePose: 'backbend',
    },
    stand: {
      name: 'GOLD EXPERIENCE',
      cry: 'MUDAMUDAMUDA!!',
      chassis: 'sovereign',
      crest: 'halo_visor',
      shoulders: 'gold_eagles',
      primaryColor: '#eab308',
      metallicColor: '#fef08a',
      auraColor: '#f59e0b',
      ultimateAbility: 'property_exchange',
    },
  },
  {
    label: 'DIO',
    hero: {
      name: 'DIO',
      battleCry: 'WRYYYYYY!! ZA WARUDO!',
      hairStyle: 'rockstar_mane',
      outfitStyle: 'street_bomber',
      primaryColor: '#18181b',
      accentColor: '#eab308',
      skinColor: '#e8c4a8',
      hairColor: '#fde047',
      favoritePose: 'wryyy_arch',
    },
    stand: {
      name: 'THE WORLD',
      cry: 'MUDAMUDAMUDA!!',
      chassis: 'brawler',
      crest: 'pharaoh',
      shoulders: 'gold_eagles',
      primaryColor: '#eab308',
      metallicColor: '#22c55e',
      auraColor: '#fde047',
      ultimateAbility: 'road_roller',
    },
  },
];
