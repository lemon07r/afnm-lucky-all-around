import type { GameLocation, LocationEvent, RootState } from 'afnm-types';
import { getRuntimeConfig } from './config';
import { setLastExploreDiagnostics } from './diagnostics';
import {
  buildEventAdjustment,
  FALLBACK_RARITIES,
  getConfiguredSlotCount,
  getPityProgress,
  getPlayerName,
  keepsExtraNativeSlots,
  type EventAdjustment,
  type JsonRecord,
  type RuntimeConfig,
} from './logic';

type SlotTracking = {
  event: LocationEvent;
  targetCount: number | null;
  nativePushes: number;
  adjustedPushes: number;
};

type ExplorePatchContext = {
  startedAt: string;
  locationName: string;
  config: RuntimeConfig;
  pityProgressMultiplier: number;
  lastEventIndex: number | null;
  lastEventCount: number;
  locationEvents: Set<LocationEvent>;
  rarities: readonly string[];
  slotsByArray: Map<unknown[], Map<number, SlotTracking>>;
  diagnostics: JsonRecord;
};

type WeightedEvent = { index: number; event: LocationEvent };
let endActivePatch: (() => void) | null = null;
let vanillaPityConditions: string[] | null = null;

export function getLocations(): Record<string, GameLocation> {
  return (window.modAPI?.gameData?.locations ?? {}) as Record<string, GameLocation>;
}

function getRarities(): readonly string[] {
  const rarities = window.modAPI?.gameData?.rarities;
  return rarities?.length ? rarities : FALLBACK_RARITIES;
}

function getSnapshot(): RootState | null {
  return window.modAPI?.getGameStateSnapshot?.() ?? null;
}

/**
 * The game ranks unique conditions: one pity event can sit in many locations.
 * It also builds its list before mods load, so the list captured at install
 * time is preferred over one that later mods may have extended.
 */
export function getAllPityConditions(): string[] {
  if (vanillaPityConditions) return vanillaPityConditions;
  const conditions = Object.values(getLocations())
    .flatMap((location) => location.events ?? [])
    .filter((event) => Boolean(event?.pity))
    .map((event) => String(event.condition ?? ''));
  return [...new Set(conditions)].sort();
}

function getPityProgressMultiplier(pityProgress: number): number {
  return Math.min(1 + pityProgress * 0.1, 5);
}

function describeLocation(
  locationName: string,
  locationEvents: LocationEvent[] | undefined,
  pityProgress: number,
  repeat: { lastEventIndex: number | null; lastEventCount: number },
): JsonRecord {
  const player = getSnapshot()?.player?.player;
  if (!player || !locationEvents) {
    return {
      ready: false,
      reason: 'missing snapshot, player, or location',
      location: locationName,
    };
  }

  const config = getRuntimeConfig();
  const playerName = getPlayerName(player);
  const pityProgressMultiplier = getPityProgressMultiplier(pityProgress);
  const allPityConditions = getAllPityConditions();
  const adjustments = locationEvents
    .map((event, index) =>
      buildEventAdjustment(event, index, {
        config,
        playerName,
        pityProgressMultiplier,
        ...repeat,
        allPityConditions,
        rarities: getRarities(),
      }),
    )
    .filter((value): value is EventAdjustment => value !== null);
  return {
    ready: true,
    config,
    playerName,
    locationName,
    pityProgress,
    pityProgressMultiplier,
    ...repeat,
    candidateEventCount: locationEvents.length,
    pityConditionCount: allPityConditions.length,
    adjustmentCount: adjustments.length,
    adjustments,
  };
}

function getRepeatState(location: RootState['location']): {
  lastEventIndex: number | null;
  lastEventCount: number;
} {
  return {
    lastEventIndex: location.currentLocationLastEvent ?? null,
    lastEventCount: location.currentLocationLastEventCount ?? 0,
  };
}

/**
 * Turns the game's run of identical pushes for one event into the configured
 * number of slots. The game's own count is observed, not predicted, so the
 * odds do not depend on reproducing its hidden per-player tiers.
 */
function rewriteWeightedPush(
  context: ExplorePatchContext,
  target: unknown[],
  value: unknown,
): unknown[] {
  const weighted = value as Partial<WeightedEvent> | null | undefined;
  if (
    !weighted ||
    typeof weighted !== 'object' ||
    typeof weighted.index !== 'number' ||
    !weighted.event ||
    typeof weighted.event !== 'object'
  ) {
    return [value];
  }
  const { index, event } = weighted;
  let slotsByIndex = context.slotsByArray.get(target);
  if (!slotsByIndex) {
    slotsByIndex = new Map();
    context.slotsByArray.set(target, slotsByIndex);
  }
  let slots = slotsByIndex.get(index);
  if (!slots || slots.event !== event) {
    // Enemies and the creativity gift share this pool but were never passed to
    // the hook, so the rare-event boosts leave them alone.
    const eligible = event.pity || context.locationEvents.has(event);
    slots = {
      event,
      targetCount: eligible
        ? getConfiguredSlotCount(
            event,
            context.lastEventIndex === index ? context.lastEventCount : 0,
            context.config,
            context.pityProgressMultiplier,
            context.rarities,
          )
        : null,
      nativePushes: 0,
      adjustedPushes: 0,
    };
    slotsByIndex.set(index, slots);
  }

  slots.nativePushes += 1;
  let copies = 1;
  if (slots.targetCount !== null) {
    if (slots.nativePushes === 1) copies = slots.targetCount;
    else if (
      slots.nativePushes <= slots.targetCount ||
      !keepsExtraNativeSlots(event, context.config)
    ) {
      copies = 0;
    }
  }
  slots.adjustedPushes += copies;
  return Array.from({ length: copies }, () => value);
}

function beginExplorePatch(context: ExplorePatchContext): void {
  endActivePatch?.();
  let active = true;
  const previousPush = Array.prototype.push;
  const patchedPush = function (this: unknown[], ...values: unknown[]): number {
    // The game pushes weighted slots one at a time.
    if (!active || values.length !== 1) {
      return previousPush.apply(this, values);
    }
    return previousPush.apply(this, rewriteWeightedPush(context, this, values[0]));
  };
  Array.prototype.push = patchedPush;

  const endPatch = () => {
    if (!active) return;
    active = false;
    endActivePatch = null;
    // If another mod has since wrapped push, leave its wrapper in place; ours
    // is now a plain pass-through.
    if (Array.prototype.push === patchedPush) {
      Array.prototype.push = previousPush;
    }
    // The game's pool is the last one filled.
    const pool = [...context.slotsByArray.values()].pop() ?? new Map();
    setLastExploreDiagnostics({
      ...context.diagnostics,
      status: 'completed',
      trigger: 'onGenerateExploreEvents',
      config: context.config,
      startedAt: context.startedAt,
      locationName: context.locationName,
      observedSlots: [...(pool as Map<number, SlotTracking>)].map(([index, slots]) => ({
        index,
        condition: slots.event.condition ?? null,
        rarity: slots.event.rarity ?? null,
        isPity: Boolean(slots.event.pity),
        nativePushes: slots.nativePushes,
        adjustedPushes: slots.adjustedPushes,
      })),
    });
  };
  endActivePatch = endPatch;
  // Explore builds its pool synchronously, so a microtask always runs after it.
  queueMicrotask(endPatch);
}

export function inspectLocation(locationName?: string): JsonRecord {
  const snapshot = getSnapshot();
  const current = snapshot?.location?.current;
  const inspected = locationName ?? current;
  if (!inspected) return { ready: false, reason: 'location not provided' };
  const location = getLocations()[inspected];
  return describeLocation(
    inspected,
    location && (location.events ?? []),
    getPityProgress(snapshot?.gameData?.flags),
    snapshot && inspected === current
      ? getRepeatState(snapshot.location)
      : { lastEventIndex: null, lastEventCount: 0 },
  );
}

export function inspectCurrentExplore(): JsonRecord {
  return inspectLocation();
}

function onExplore(
  locationName: string,
  events: LocationEvent[],
  flags: Record<string, number>,
): LocationEvent[] {
  const location = getSnapshot()?.location;
  if (!location) {
    // Without the repeat count the odds would be wrong, so leave them alone.
    setLastExploreDiagnostics({
      status: 'skipped',
      trigger: 'onGenerateExploreEvents',
      reason: 'game state snapshot unavailable; event odds unchanged',
      locationName,
    });
    return events;
  }
  const repeat = getRepeatState(location);
  const pityProgress = getPityProgress(flags);
  beginExplorePatch({
    startedAt: new Date().toISOString(),
    locationName,
    config: getRuntimeConfig(),
    pityProgressMultiplier: getPityProgressMultiplier(pityProgress),
    ...repeat,
    locationEvents: new Set(events),
    rarities: getRarities(),
    slotsByArray: new Map(),
    diagnostics: describeLocation(locationName, events, pityProgress, repeat),
  });
  return events;
}

export function installExploreInterceptor(): boolean {
  const hooks = window.modAPI?.hooks;
  if (!hooks?.onGenerateExploreEvents) return false;
  vanillaPityConditions = getAllPityConditions();
  let registered = false;
  hooks.onGenerateExploreEvents((_locationName, events) => {
    // All mods have loaded by the first Explore. The game walks its live hook
    // list, so a hook added now still runs this time, after every other mod's,
    // and sees the final events.
    if (!registered) {
      registered = true;
      hooks.onGenerateExploreEvents(onExplore);
    }
    return events;
  });
  return true;
}
