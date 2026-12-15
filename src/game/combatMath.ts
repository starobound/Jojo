import {
  ControlLayoutMode,
  DEFAULT_PROFILE,
  PhysicalProperty,
  PlayerProfile,
  PoseId,
  StandAbilityId,
  StandChassis,
  StandStats,
  StyleRank,
} from './types';

export const PROFILE_STORAGE_KEY = 'bizarre_overdrive_profile_v2';

export function computeStandStats(
  chassis: StandChassis,
  ability: StandAbilityId,
): StandStats {
  const base: Record<StandChassis, StandStats> = {
    brawler: {
      power: 28,
      speed: 1.0,
      range: 4.2,
      chaosMultiplier: 1.15,
      cooldownMultiplier: 1.0,
    },
    phantom: {
      power: 22,
      speed: 1.32,
      range: 4.6,
      chaosMultiplier: 1.1,
      cooldownMultiplier: 0.82,
    },
    sovereign: {
      power: 26,
      speed: 1.15,
      range: 4.5,
      chaosMultiplier: 1.25,
      cooldownMultiplier: 0.9,
    },
    alchemist: {
      power: 25,
      speed: 1.08,
      range: 5.1,
      chaosMultiplier: 1.35,
      cooldownMultiplier: 0.88,
    },
  };

  const stats = { ...base[chassis] };
  if (ability === 'road_roller') {
    stats.power = Math.round(stats.power * 1.12);
    stats.chaosMultiplier += 0.15;
  } else if (ability === 'time_stop') {
    stats.cooldownMultiplier *= 0.92;
  } else if (ability === 'meteor_barrage') {
    stats.speed *= 1.08;
  } else if (ability === 'property_exchange') {
    stats.range += 0.6;
    stats.chaosMultiplier += 0.2;
  }
  return stats;
}

export function getStyleRank(stylePoints: number): StyleRank {
  if (stylePoints >= 900) return 'SSS REQUIEM';
  if (stylePoints >= 650) return 'SS';
  if (stylePoints >= 450) return 'S';
  if (stylePoints >= 300) return 'A';
  if (stylePoints >= 180) return 'B';
  if (stylePoints >= 80) return 'C';
  return 'D';
}

export function getRankDamageBonus(rank: StyleRank): number {
  switch (rank) {
    case 'SSS REQUIEM':
      return 1.6;
    case 'SS':
      return 1.4;
    case 'S':
      return 1.25;
    case 'A':
      return 1.15;
    case 'B':
      return 1.08;
    case 'C':
      return 1.03;
    default:
      return 1.0;
  }
}

export function calculateHitDamage(params: {
  basePower: number;
  combo: number;
  styleRank: StyleRank;
  isHeavy?: boolean;
  storyPowerMul?: number;
  targetProperty?: PhysicalProperty;
}): number {
  const {
    basePower,
    combo,
    styleRank,
    isHeavy = false,
    storyPowerMul = 1.0,
    targetProperty = 'normal',
  } = params;
  const comboBonus = 1 + Math.min(combo, 60) * 0.015;
  const rankBonus = getRankDamageBonus(styleRank);
  const heavyMul = isHeavy ? 2.15 : 1.0;
  const propMul = getPropertyDamageMultiplier(targetProperty);
  return Math.max(
    1,
    Math.round(basePower * comboBonus * rankBonus * heavyMul * storyPowerMul * propMul),
  );
}

export function getPropertyDamageMultiplier(prop: PhysicalProperty): number {
  switch (prop) {
    case 'fragile':
      return 2.0;
    case 'blazing':
      return 1.35;
    case 'featherlight':
      return 1.2;
    case 'ultra_heavy':
      return 0.65;
    default:
      return 1.0;
  }
}

export function getPropertyKnockbackMultiplier(prop: PhysicalProperty): number {
  switch (prop) {
    case 'featherlight':
      return 2.4;
    case 'bouncy':
      return 2.8;
    case 'ultra_heavy':
      return 0.3;
    default:
      return 1.0;
  }
}

export function swapPhysicalProperties(
  a: { label: string; property: PhysicalProperty },
  b: { label: string; property: PhysicalProperty },
): {
  aNew: PhysicalProperty;
  bNew: PhysicalProperty;
  description: string;
} {
  const aNew = b.property;
  const bNew = a.property;
  return {
    aNew,
    bNew,
    description: `SWAPPED [${a.label}] (${aNew.toUpperCase()}) ⇄ [${b.label}] (${bNew.toUpperCase()})!`,
  };
}

export interface PoseEffectResult {
  healAmount: number;
  energyGain: number;
  styleGain: number;
  shockwaveRadius: number;
  shockwaveDamage: number;
  stunSeconds: number;
}

export function computePoseEffect(
  poseId: PoseId,
  basePower: number,
): PoseEffectResult {
  const base: PoseEffectResult = {
    healAmount: 18,
    energyGain: 34,
    styleGain: 155,
    shockwaveRadius: 7.8,
    shockwaveDamage: Math.round(basePower * 1.15),
    stunSeconds: 1.6,
  };

  if (poseId === 'wryyy_arch') {
    return {
      ...base,
      shockwaveRadius: 9.5,
      shockwaveDamage: Math.round(basePower * 1.45),
      styleGain: 180,
    };
  }
  if (poseId === 'backbend') {
    return {
      ...base,
      healAmount: 26,
      energyGain: 42,
      styleGain: 170,
    };
  }
  if (poseId === 'pillar_flex') {
    return {
      ...base,
      stunSeconds: 2.3,
      shockwaveRadius: 8.6,
      styleGain: 165,
    };
  }
  return base;
}

export interface FrozenDamageEntry {
  targetId: string;
  accumulatedDamage: number;
  hitCount: number;
}

export function queueTimeStopHit(
  buffer: Map<string, FrozenDamageEntry>,
  targetId: string,
  damage: number,
): FrozenDamageEntry {
  const existing = buffer.get(targetId);
  if (existing) {
    existing.accumulatedDamage += damage;
    existing.hitCount += 1;
    return existing;
  }
  const entry: FrozenDamageEntry = {
    targetId,
    accumulatedDamage: damage,
    hitCount: 1,
  };
  buffer.set(targetId, entry);
  return entry;
}

export function flushTimeStopHits(
  buffer: Map<string, FrozenDamageEntry>,
): Array<FrozenDamageEntry & { burstBonus: number }> {
  const results: Array<FrozenDamageEntry & { burstBonus: number }> = [];
  for (const entry of buffer.values()) {
    const burstBonus = Math.round(entry.accumulatedDamage * 1.25);
    results.push({
      ...entry,
      burstBonus,
    });
  }
  buffer.clear();
  return results;
}

export interface DestructibleState {
  id: string;
  kind: string;
  hp: number;
  maxHp: number;
  broken: boolean;
  explosive: boolean;
}

export interface DestructibleHitOutcome {
  brokenNow: boolean;
  debrisCount: number;
  scoreGain: number;
  styleGain: number;
  explosionRadius: number;
  explosionDamage: number;
}

export function applyDestructibleDamage(
  prop: DestructibleState,
  damage: number,
): DestructibleHitOutcome {
  if (prop.broken) {
    return {
      brokenNow: false,
      debrisCount: 0,
      scoreGain: 0,
      styleGain: 0,
      explosionRadius: 0,
      explosionDamage: 0,
    };
  }
  prop.hp = Math.max(0, prop.hp - Math.max(1, damage));
  if (prop.hp > 0) {
    return {
      brokenNow: false,
      debrisCount: 0,
      scoreGain: 15,
      styleGain: 8,
      explosionRadius: 0,
      explosionDamage: 0,
    };
  }
  prop.broken = true;
  const isLarge =
    prop.kind === 'car' || prop.kind === 'pillar' || prop.kind === 'obelisk';
  return {
    brokenNow: true,
    debrisCount: isLarge ? 9 : 6,
    scoreGain: isLarge ? 260 : 140,
    styleGain: isLarge ? 55 : 32,
    explosionRadius: prop.explosive ? 6.5 : 0,
    explosionDamage: prop.explosive ? 68 : 0,
  };
}

export function sanitizeProfile(raw: unknown): PlayerProfile {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_PROFILE);
  }
  const obj = raw as Partial<PlayerProfile>;
  const hero = {
    ...DEFAULT_PROFILE.hero,
    ...(obj.hero && typeof obj.hero === 'object' ? obj.hero : {}),
  };
  const stand = {
    ...DEFAULT_PROFILE.stand,
    ...(obj.stand && typeof obj.stand === 'object' ? obj.stand : {}),
  };
  hero.name = String(hero.name || DEFAULT_PROFILE.hero.name).slice(0, 28);
  hero.battleCry = String(
    hero.battleCry || DEFAULT_PROFILE.hero.battleCry,
  ).slice(0, 48);
  stand.name = String(stand.name || DEFAULT_PROFILE.stand.name).slice(0, 28);
  stand.cry = String(stand.cry || DEFAULT_PROFILE.stand.cry).slice(0, 32);

  const validControlLayout: ControlLayoutMode =
    obj.controlLayout === 'mobile' || obj.controlLayout === 'desktop' || obj.controlLayout === 'auto'
      ? obj.controlLayout
      : 'auto';

  return {
    hero,
    stand,
    highestUnlockedEpisode:
      typeof obj.highestUnlockedEpisode === 'number'
        ? Math.max(0, Math.min(3, Math.floor(obj.highestUnlockedEpisode)))
        : 0,
    bestScore:
      typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore)
        ? Math.max(0, Math.floor(obj.bestScore))
        : 0,
    controlLayout: validControlLayout,
    landscapeMode: Boolean(obj.landscapeMode),
  };
}

export function resolveControlMode(
  pref: ControlLayoutMode,
  viewportWidth: number,
  viewportHeight: number,
  isCoarsePointer: boolean,
): 'mobile' | 'desktop' {
  if (pref === 'mobile') return 'mobile';
  if (pref === 'desktop') return 'desktop';
  if (isCoarsePointer || viewportWidth < 900 || viewportHeight <= 540) {
    return 'mobile';
  }
  return 'desktop';
}

export function isLandscapeCompactLayout(
  landscapeMode: boolean,
  effectiveWidth: number,
  effectiveHeight: number,
): boolean {
  if (landscapeMode) return true;
  return effectiveWidth > effectiveHeight && effectiveHeight <= 560;
}

export function transformPointerForRotation(
  dxScreen: number,
  dyScreen: number,
  rotated90Clockwise: boolean,
): { x: number; y: number } {
  if (!rotated90Clockwise) {
    return { x: dxScreen, y: dyScreen };
  }
  return { x: dyScreen, y: -dxScreen };
}

export function loadProfileFromStorage(storage?: Storage): PlayerProfile {
  try {
    const store =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return structuredClone(DEFAULT_PROFILE);
    const raw = store.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_PROFILE);
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_PROFILE);
  }
}

export function saveProfileToStorage(
  profile: PlayerProfile,
  storage?: Storage,
): void {
  try {
    const store =
      storage ??
      (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return;
    store.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify(sanitizeProfile(profile)),
    );
  } catch {
    // Ignore storage quota errors
  }
}
