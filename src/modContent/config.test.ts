import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import type { ModAPI } from 'afnm-types';
import {
  FLAG_KEYS,
  getRuntimeConfig,
  getRuntimeConfigFromFlags,
  updateRuntimeConfig,
} from './config';

function installFlags(initial: Record<string, unknown>) {
  const flags = { ...initial };
  const writes: [string, number][] = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      modAPI: {
        actions: {
          getGlobalFlags: () => flags,
          setGlobalFlag: (flag: string, value: number) => {
            writes.push([flag, value]);
            flags[flag] = value;
          },
        },
      } as unknown as ModAPI,
    } as Window,
  });
  return writes;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  delete (globalThis as Partial<{ window: Window }>).window;
});

describe('persisted Lucky All Around configuration', () => {
  test('a change writes only that setting and keeps legacy values readable', () => {
    const writes = installFlags({
      'luckyAllAroundX6.mode': '1',
      'luckyAllAroundX6.multiplier': 12,
    });
    expect(getRuntimeConfig()).toMatchObject({
      mode: 'neverWorse',
      multiplier: 10,
    });

    updateRuntimeConfig({ multiplier: 9 });
    jest.advanceTimersByTime(1000);
    expect(writes).toEqual([[FLAG_KEYS.multiplier, 9]]);
    expect(getRuntimeConfig()).toMatchObject({
      mode: 'neverWorse',
      multiplier: 9,
    });

    updateRuntimeConfig({ mode: 'force' });
    jest.advanceTimersByTime(1000);
    expect(writes).toHaveLength(2);
    expect(getRuntimeConfig()).toMatchObject({ mode: 'force', multiplier: 9 });
  });

  test('dragging sliders saves each final value once, never two together', () => {
    const writes = installFlags({});
    for (const multiplier of [7, 8, 9, 10]) updateRuntimeConfig({ multiplier });
    updateRuntimeConfig({ empoweredMultiplier: 3 });
    expect(writes).toEqual([]);
    // Unsaved values already apply to the settings panel and to Explore.
    expect(getRuntimeConfig()).toMatchObject({
      multiplier: 10,
      empoweredMultiplier: 3,
    });

    jest.advanceTimersByTime(250);
    expect(writes).toEqual([[FLAG_KEYS.multiplier, 10]]);
    jest.advanceTimersByTime(250);
    expect(writes).toEqual([
      [FLAG_KEYS.multiplier, 10],
      [FLAG_KEYS.empoweredMultiplier, 3],
    ]);
  });

  test('rounds and clamps invalid or out-of-range multipliers', () => {
    expect(
      getRuntimeConfigFromFlags({
        [FLAG_KEYS.multiplier]: 3.6,
        [FLAG_KEYS.empoweredMultiplier]: 0,
        [FLAG_KEYS.resplendentMultiplier]: 99,
        [FLAG_KEYS.incandescentMultiplier]: 'invalid',
        [FLAG_KEYS.transcendentMultiplier]: 7.5,
      }),
    ).toEqual({
      mode: 'force',
      multiplier: 4,
      empoweredMultiplier: 1,
      resplendentMultiplier: 10,
      incandescentMultiplier: 1,
      transcendentMultiplier: 8,
    });
  });
});
