import { describe, expect, test } from 'bun:test';
import {
  buildEventAdjustment,
  buildShuffledIndexes,
  getAppliedMultiplier,
  getPlayerName,
  getVanillaPityMultiplier,
  hashPlayerName,
  type RuntimeConfig,
} from './logic';
import {
  beginExplorePatch,
  buildAdjustedPushItems,
} from './interceptor';

const config: RuntimeConfig = {
  mode: 'force',
  multiplier: 6,
  empoweredMultiplier: 1,
  resplendentMultiplier: 1,
  incandescentMultiplier: 1,
  transcendentMultiplier: 1,
};

(globalThis as unknown as { MOD_METADATA: typeof MOD_METADATA }).MOD_METADATA = {
  name: 'afnm-lucky-all-around',
  version: '1.4.2',
  author: { name: 'test' },
  description: 'test',
  gameVersion: '0.7.23',
};

describe('0.7.23 Explore weighting', () => {
  test('player name matches the runtime seed format', () => {
    expect(getPlayerName({ forename: 'Lin', surname: 'Yue' })).toBe('Lin Yue');
    expect(getPlayerName({ forename: 'Lin', surname: '' })).toBe('Lin ');
  });

  test('player-name tier assignment is deterministic', () => {
    const conditions = ['a', 'b', 'c', 'd', 'e'];
    expect(hashPlayerName('Lin Yue')).toBe(hashPlayerName('Lin Yue'));
    expect(buildShuffledIndexes(5, hashPlayerName('Lin Yue'))).toEqual(
      buildShuffledIndexes(5, hashPlayerName('Lin Yue')),
    );
    expect(getVanillaPityMultiplier('c', 'Lin Yue', conditions)).toBe(
      getVanillaPityMultiplier('c', 'Lin Yue', conditions),
    );
  });

  test('force and never-worse modes retain their public semantics', () => {
    expect(getAppliedMultiplier(10, config)).toBe(6);
    expect(
      getAppliedMultiplier(10, { ...config, mode: 'neverWorse' }),
    ).toBe(10);
    expect(
      getAppliedMultiplier(2, { ...config, mode: 'neverWorse' }),
    ).toBe(6);
  });

  test('pity progression expands slots before repeat subtraction', () => {
    const adjusted = buildEventAdjustment(
      { condition: 'special', pity: true, rarity: 'transcendent' } as never,
      3,
      {
        config,
        playerName: 'Lin Yue',
        pityProgressMultiplier: 2,
        lastEventIndex: 3,
        lastEventCount: 2,
        allPityConditions: ['special'],
      },
    );
    expect(adjusted).not.toBeNull();
    expect(adjusted!.adjustedCount).toBe(10);
    expect(adjusted!.nativeCount).toBe(18);
  });
});

test('interceptor restoration restores Array.prototype.push', () => {
  const originalPush = Array.prototype.push;
  const restore = beginExplorePatch({
    startedAt: new Date(0).toISOString(),
    playerName: 'Lin Yue',
    locationName: 'test',
    pityProgress: 0,
    pityProgressMultiplier: 1,
    lastEventIndex: null,
    lastEventCount: 0,
    config,
    adjustments: [],
    adjustmentsByKey: new Map(),
    pushTrackingByKey: new Map(),
  });
  expect(Array.prototype.push).not.toBe(originalPush);
  restore();
  expect(Array.prototype.push).toBe(originalPush);
});

test('interceptor ignores unrelated indexed objects', () => {
  const originalPush = Array.prototype.push;
  const restore = beginExplorePatch({
    startedAt: new Date(0).toISOString(),
    playerName: 'Lin Yue',
    locationName: 'test',
    pityProgress: 0,
    pityProgressMultiplier: 1,
    lastEventIndex: null,
    lastEventCount: 0,
    config,
    adjustments: [],
    adjustmentsByKey: new Map(),
    pushTrackingByKey: new Map(),
  });
  const unrelated: Array<{ index: number }> = [];
  expect(() => unrelated.push({ index: 1 })).not.toThrow();
  expect(unrelated).toEqual([{ index: 1 }]);
  restore();
  expect(Array.prototype.push).toBe(originalPush);
});

test('interceptor passes through un-penalized fallback pushes after nativeCount', () => {
  const adjustment = {
    index: 0,
    condition: 'special',
    rarity: 'mundane',
    isPity: true,
    baseWeight: 6,
    vanillaMultiplier: 10,
    configuredMultiplier: 1,
    appliedMultiplier: 1,
    fixedMultiplier: 1,
    nativeCount: 2,
    adjustedCount: 0,
    fixedCount: 0,
    delta: -2,
  };
  const context = {
    startedAt: new Date(0).toISOString(),
    playerName: 'Lin Yue',
    locationName: 'test',
    pityProgress: 0,
    pityProgressMultiplier: 1,
    lastEventIndex: 0,
    lastEventCount: 5,
    config: { ...config, multiplier: 1 },
    adjustments: [adjustment],
    adjustmentsByKey: new Map([['0:special', adjustment]]),
    pushTrackingByKey: new Map(),
  };
  const slot = { index: 0, event: { condition: 'special', pity: true } };

  // Pushes 1..nativeCount are dropped because adjustedCount === 0.
  expect(buildAdjustedPushItems(context, slot)).toEqual([]);
  expect(buildAdjustedPushItems(context, slot)).toEqual([]);
  // Subsequent pushes come from AFNM's empty-ballot fallback loop and must pass through.
  expect(buildAdjustedPushItems(context, slot)).toEqual([slot]);
  expect(buildAdjustedPushItems(context, slot)).toEqual([slot]);
});
