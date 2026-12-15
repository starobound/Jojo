import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDestructibleDamage,
  calculateHitDamage,
  computePoseEffect,
  computeStandStats,
  flushTimeStopHits,
  getPropertyKnockbackMultiplier,
  getStyleRank,
  isLandscapeCompactLayout,
  loadProfileFromStorage,
  queueTimeStopHit,
  resolveControlMode,
  sanitizeProfile,
  saveProfileToStorage,
  swapPhysicalProperties,
  transformPointerForRotation,
} from './combatMath';
import { DEFAULT_PROFILE } from './types';

test('computeStandStats differentiates chassis and property_exchange ability', () => {
  const sovereign = computeStandStats('sovereign', 'property_exchange');
  const phantom = computeStandStats('phantom', 'time_stop');

  assert.ok(sovereign.range > phantom.range, 'property_exchange grants extra range');
  assert.ok(phantom.speed > sovereign.speed, 'phantom is faster');
});

test('swapPhysicalProperties exchanges properties cleanly and modifies combat math', () => {
  const feather = { label: 'Seagull Feather', property: 'featherlight' as const };
  const door = { label: 'Freezer Door', property: 'ultra_heavy' as const };

  const swapped = swapPhysicalProperties(feather, door);
  assert.equal(swapped.aNew, 'ultra_heavy');
  assert.equal(swapped.bNew, 'featherlight');
  assert.ok(swapped.description.includes('SWAPPED'));

  const fragileDmg = calculateHitDamage({
    basePower: 25,
    combo: 0,
    styleRank: 'D',
    targetProperty: 'fragile',
  });
  const heavyDmg = calculateHitDamage({
    basePower: 25,
    combo: 0,
    styleRank: 'D',
    targetProperty: 'ultra_heavy',
  });
  assert.ok(fragileDmg > heavyDmg * 2);
  assert.ok(getPropertyKnockbackMultiplier('bouncy') > 2);
});

test('getStyleRank and calculateHitDamage scale with combo and style', () => {
  assert.equal(getStyleRank(0), 'D');
  assert.equal(getStyleRank(300), 'A');
  assert.equal(getStyleRank(950), 'SSS REQUIEM');

  const lowDmg = calculateHitDamage({
    basePower: 25,
    combo: 0,
    styleRank: 'D',
  });
  const highDmg = calculateHitDamage({
    basePower: 25,
    combo: 30,
    styleRank: 'SSS REQUIEM',
    isHeavy: true,
    storyPowerMul: 1.25,
  });

  assert.equal(lowDmg, 25);
  assert.ok(highDmg > lowDmg * 4);
});

test('computePoseEffect returns pose-specific heal, energy, and shockwave', () => {
  const backbend = computePoseEffect('backbend', 25);
  const wryyy = computePoseEffect('wryyy_arch', 25);

  assert.ok(backbend.healAmount > wryyy.healAmount);
  assert.ok(wryyy.shockwaveDamage > backbend.shockwaveDamage);
});

test('Time Stop queue accumulates and flushes with 25% temporal burst bonus', () => {
  const buffer = new Map();
  queueTimeStopHit(buffer, 'enemy-1', 20);
  queueTimeStopHit(buffer, 'enemy-1', 30);

  const flushed = flushTimeStopHits(buffer);
  assert.equal(buffer.size, 0);
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].burstBonus, 63);
});

test('applyDestructibleDamage shatters props and triggers explosive radius', () => {
  const car = {
    id: 'car-1',
    kind: 'car',
    hp: 60,
    maxHp: 60,
    broken: false,
    explosive: true,
  };
  applyDestructibleDamage(car, 25);
  const shatterHit = applyDestructibleDamage(car, 40);
  assert.equal(shatterHit.brokenNow, true);
  assert.equal(car.broken, true);
  assert.equal(shatterHit.debrisCount, 9);
  assert.ok(shatterHit.explosionRadius > 0);
});

test('sanitizeProfile and storage roundtrip preserve highestUnlockedEpisode', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  } as Storage;

  const custom = structuredClone(DEFAULT_PROFILE);
  custom.hero.name = 'Jotaro Kujo';
  custom.stand.name = 'STAR PLATINUM';
  custom.bestScore = 24000;
  custom.highestUnlockedEpisode = 3;

  saveProfileToStorage(custom, mockStorage);
  const loaded = loadProfileFromStorage(mockStorage);
  assert.equal(loaded.hero.name, 'Jotaro Kujo');
  assert.equal(loaded.stand.name, 'STAR PLATINUM');
  assert.equal(loaded.bestScore, 24000);
  assert.equal(loaded.highestUnlockedEpisode, 3);

  const clamped = sanitizeProfile({
    highestUnlockedEpisode: 99,
    bestScore: -10,
    controlLayout: 'mobile',
    landscapeMode: true,
  });
  assert.equal(clamped.highestUnlockedEpisode, 3);
  assert.equal(clamped.bestScore, 0);
  assert.equal(clamped.controlLayout, 'mobile');
  assert.equal(clamped.landscapeMode, true);
});

test('resolveControlMode, landscape detection, and rotated joystick transform work accurately', () => {
  assert.equal(resolveControlMode('mobile', 1440, 900, false), 'mobile');
  assert.equal(resolveControlMode('desktop', 390, 844, true), 'desktop');
  assert.equal(resolveControlMode('auto', 1440, 900, false), 'desktop');
  assert.equal(resolveControlMode('auto', 844, 390, true), 'mobile');
  assert.equal(resolveControlMode('auto', 390, 844, false), 'mobile');

  assert.equal(isLandscapeCompactLayout(true, 1440, 900), true);
  assert.equal(isLandscapeCompactLayout(false, 844, 390), true);
  assert.equal(isLandscapeCompactLayout(false, 1440, 900), false);

  const flat = transformPointerForRotation(20, -10, false);
  assert.deepEqual(flat, { x: 20, y: -10 });

  const rotated = transformPointerForRotation(-15, 30, true);
  assert.deepEqual(rotated, { x: 30, y: 15 });
});
