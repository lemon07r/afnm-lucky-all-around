import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import type { LocationEvent } from 'afnm-types';
import { FLAG_KEYS } from './config';

type Slot = { index: number; event: LocationEvent };
type Hook = (
  location: string,
  events: LocationEvent[],
  flags: Record<string, number>,
) => LocationEvent[];
type Explored = {
  adjustments: Record<string, unknown>[];
  observedSlots: Record<string, unknown>[];
};

const nativePush = Array.prototype.push;
const globalFlags: Record<string, number> = {};
const setFlagCalls: string[] = [];
const locationState: Record<string, unknown> = {};
const player = { forename: 'Lin', surname: 'Yue' };
const hooks: Hook[] = [];
let snapshotAvailable = true;
const gameData: Record<string, unknown> = {};

/** Walks the live hook list, as the game does. */
function exploreHook(
  location: string,
  events: LocationEvent[],
  flags: Record<string, number>,
): LocationEvent[] {
  let result = events;
  for (const hook of hooks) result = hook(location, result, flags);
  return result;
}

const event = (
  condition: string,
  rarity: string,
  pity?: true,
): LocationEvent => ({ condition, rarity, pity, event: [] }) as never;

const shared = event('shared == 0', 'transcendent', true);
const locations: Record<string, { events: LocationEvent[] }> = {
  Pile: {
    events: [
      event('1', 'mundane'),
      event('flame == 0', 'transcendent', true),
      event('1', 'empowered'),
    ],
  },
  // One pity event placed in several locations, as AFNM 0.7.27 does.
  WasteA: { events: [shared] },
  WasteB: { events: [shared] },
  WasteC: { events: [shared] },
  Moor: { events: [event('garb == 0', 'transcendent', true)] },
};

beforeAll(async () => {
  Object.assign(globalThis, {
    MOD_METADATA: { name: 'lucky', version: 'test', gameVersion: 'test' },
    window: {
      modAPI: {
        gameData: Object.assign(gameData, { locations }),
        actions: {
          getGlobalFlags: () => globalFlags,
          setGlobalFlag: (flag: string) => setFlagCalls.push(flag),
          registerOptionsUI: () => undefined,
        },
        hooks: {
          onGenerateExploreEvents: (hook: Hook) => hooks.push(hook),
        },
        getGameStateSnapshot: () =>
          snapshotAvailable
            ? {
                player: { player },
                location: locationState,
                gameData: { flags: {} },
              }
            : null,
      },
    },
  });
  await import('./index');
});

beforeEach(() => {
  for (const key of Object.keys(globalFlags)) delete globalFlags[key];
  for (const key of Object.keys(locationState)) delete locationState[key];
  locationState.current = 'Pile';
});

afterAll(() => {
  delete (globalThis as Partial<{ window: Window }>).window;
});

function pushRun(pool: Slot[], index: number, item: LocationEvent, count: number) {
  for (let i = 0; i < count; i += 1) pool.push({ index, event: item });
}

/** Offers one event the way the game does and returns the slots it ends with. */
function slotsFor(
  index: number,
  item: LocationEvent,
  nativeCount: number,
  flags: Record<string, number> = {},
): number {
  exploreHook('Pile', locations.Pile.events, flags);
  const pool: Slot[] = [];
  pushRun(pool, index, item, nativeCount);
  return pool.length;
}

const lastExplore = () => window.luckyAllAroundDebug!.getLastExplore() as Explored;

test('loading writes no flags, which may not have been read from disk yet', () => {
  expect(setFlagCalls).toEqual([]);
});

test('Force gives the exact multiplier whatever tier the game used', () => {
  const pity = locations.Pile.events[1];
  for (const nativeTier of [10, 8, 4, 2, 1]) {
    expect(slotsFor(1, pity, nativeTier)).toBe(6);
  }
  // 40 failed explores put pity progress at its 5x cap.
  expect(slotsFor(1, pity, 50, { globalSpecialEventPity: 90 })).toBe(30);
});

test('Never Worse raises low tiers and keeps better ones', () => {
  globalFlags[FLAG_KEYS.mode] = 1;
  const pity = locations.Pile.events[1];
  expect([10, 8, 4, 2, 1].map((tier) => slotsFor(1, pity, tier))).toEqual([
    10, 8, 6, 6, 6,
  ]);
});

test('the repeat penalty applies but never hides an event the game offers', () => {
  const pity = locations.Pile.events[1];
  locationState.currentLocationLastEvent = 1;
  locationState.currentLocationLastEventCount = 2;
  // Some map locations are explored without becoming the current location.
  locationState.current = 'Elsewhere';
  expect(slotsFor(1, pity, 8)).toBe(4);
  globalFlags[FLAG_KEYS.multiplier] = 1;
  expect(slotsFor(1, pity, 8)).toBe(1);
});

test('rare boosts reach location events but not enemies or gifts', () => {
  globalFlags[FLAG_KEYS.empoweredMultiplier] = 3;
  expect(slotsFor(2, locations.Pile.events[2], 4)).toBe(12);
  expect(slotsFor(0, locations.Pile.events[0], 6)).toBe(6);
  expect(slotsFor(100, event('1', 'empowered'), 4)).toBe(4);
});

test('an event with an unknown rarity uses the weight the game gives it', () => {
  expect(slotsFor(3, event('x', 'custom', true), 7)).toBe(42);
});

const countSlots = (pool: Slot[], index: number) =>
  pool.filter((slot) => slot.index === index).length;

test('a later mod can add, clone or reorder events and use its own weighted list', () => {
  globalFlags[FLAG_KEYS.empoweredMultiplier] = 3;
  const pity = locations.Pile.events[1];
  const ownList: Slot[] = [];
  const laterHook: Hook = (_location, events) => {
    ownList.push({ index: 0, event: pity });
    return [pity, { ...events[2] }, event('added', 'empowered')];
  };
  // Registered after the mod's first hook but before the first Explore, like a
  // mod that loads later.
  hooks.splice(1, 0, laterHook);
  try {
    const events = exploreHook('Pile', locations.Pile.events, {});
    const pool: Slot[] = [];
    pushRun(pool, 0, events[0], 2);
    pushRun(pool, 1, events[1], 4);
    pushRun(pool, 2, events[2], 4);
    expect(ownList).toHaveLength(1);
    expect([0, 1, 2].map((index) => countSlots(pool, index))).toEqual([
      6, 12, 12,
    ]);
  } finally {
    hooks.splice(hooks.indexOf(laterHook), 1);
  }
});

test('weighted lists filled during one Explore are counted separately', () => {
  const pity = locations.Pile.events[1];
  exploreHook('Pile', locations.Pile.events, {});
  const other: Slot[] = [];
  const pool: Slot[] = [];
  pushRun(other, 1, pity, 1);
  pushRun(pool, 1, pity, 2);
  expect(pool).toHaveLength(6);
});

test('weights use the rarity table the game exposes', () => {
  const pity = event('x', 'transcendent', true);
  gameData.rarities = ['mundane', 'transcendent', 'beyond'];
  try {
    expect(slotsFor(3, pity, 2)).toBe(12);
  } finally {
    delete gameData.rarities;
  }
  expect(slotsFor(3, pity, 1)).toBe(6);
});

test('without game state the odds are left alone and the skip is reported', () => {
  snapshotAvailable = false;
  try {
    expect(slotsFor(1, locations.Pile.events[1], 2)).toBe(2);
    expect(lastExplore()).toMatchObject({ status: 'skipped' });
  } finally {
    snapshotAvailable = true;
  }
});

test('unrelated pushes during Explore are untouched', () => {
  exploreHook('Pile', locations.Pile.events, {});
  const values: unknown[] = [];
  values.push({ index: 1 });
  values.push(null);
  values.push(1, 2);
  expect(values).toEqual([{ index: 1 }, null, 1, 2]);
});

test('push is restored after Explore, even when Explore runs twice in a row', async () => {
  const pity = locations.Pile.events[1];
  expect(slotsFor(1, pity, 2)).toBe(6);
  expect(slotsFor(1, pity, 2)).toBe(6);
  await Promise.resolve();
  expect(Array.prototype.push).toBe(nativePush);
  expect(lastExplore().observedSlots).toEqual([
    {
      index: 1,
      condition: 'flame == 0',
      rarity: 'transcendent',
      isPity: true,
      nativePushes: 2,
      adjustedPushes: 6,
    },
  ]);
});

test("another mod's push wrapper survives an Explore", async () => {
  const wrapper = function (this: unknown[], ...values: unknown[]) {
    return nativePush.apply(this, values);
  };
  Array.prototype.push = wrapper;
  try {
    exploreHook('Pile', locations.Pile.events, {});
    await Promise.resolve();
    expect(Array.prototype.push).toBe(wrapper);
  } finally {
    Array.prototype.push = nativePush;
  }
});

test('the inspector ranks a pity event shared by several locations once', () => {
  // Expected tiers come from running AFNM 0.7.27's own ranking on the unique
  // conditions of this fixture for the player name "Lin Yue".
  const tiers = ['Pile', 'Moor', 'WasteA'].map(
    (name) =>
      (window.luckyAllAroundDebug!.inspectLocation(name) as Explored)
        .adjustments[0].vanillaMultiplier,
  );
  expect(tiers).toEqual([4, 8, 10]);
});
