import type { LocationEvent, PlayerEntity } from 'afnm-types';

export type JsonRecord = Record<string, unknown>;
export type LuckMode = 'force' | 'neverWorse';

export type RuntimeConfig = {
  mode: LuckMode;
  multiplier: number;
  empoweredMultiplier: number;
  resplendentMultiplier: number;
  incandescentMultiplier: number;
  transcendentMultiplier: number;
};

export type EventAdjustment = {
  index: number;
  condition: string | null;
  rarity: string | null;
  isPity: boolean;
  baseWeight: number;
  vanillaMultiplier: number;
  configuredMultiplier: number;
  appliedMultiplier: number;
  nativeCount: number;
  adjustedCount: number;
  delta: number;
};

export type AdjustmentInput = {
  config: RuntimeConfig;
  playerName: string;
  pityProgressMultiplier: number;
  lastEventIndex: number | null;
  lastEventCount: number;
  allPityConditions: string[];
  rarities: readonly string[];
};

export const DEFAULT_PITY_MULTIPLIER = 6;
export const MIN_PITY_MULTIPLIER = 1;
export const MAX_PITY_MULTIPLIER = 10;
export const MIN_RARITY_MULTIPLIER = 1;
export const MAX_RARITY_MULTIPLIER = 10;

const VANILLA_PITY_MULTIPLIERS = [10, 8, 4, 2];
const VANILLA_DEFAULT_PITY_MULTIPLIER = 1;
/** Used only when the game does not expose gameData.rarities. */
export const FALLBACK_RARITIES: readonly string[] = [
  'mundane',
  'qitouched',
  'empowered',
  'resplendent',
  'incandescent',
  'transcendent',
];

export function cloneForDebug<T>(value: T): T {
  if (value == null) return value;

  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // JSON cloning below is intentionally the compatibility fallback.
    }
  }

  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export function clampMultiplier(value: unknown): number {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return DEFAULT_PITY_MULTIPLIER;
  return Math.min(
    MAX_PITY_MULTIPLIER,
    Math.max(MIN_PITY_MULTIPLIER, Math.round(numericValue)),
  );
}

export function clampRarityMultiplier(value: unknown): number {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return MIN_RARITY_MULTIPLIER;
  return Math.min(
    MAX_RARITY_MULTIPLIER,
    Math.max(MIN_RARITY_MULTIPLIER, Math.round(numericValue)),
  );
}

export function normalizeMode(value: unknown): LuckMode {
  return value === 'neverWorse' || value === 1 || value === '1' || value === true
    ? 'neverWorse'
    : 'force';
}

export function serializeMode(mode: LuckMode): number {
  return mode === 'neverWorse' ? 1 : 0;
}

export function getAppliedMultiplier(
  vanillaMultiplier: number,
  config: RuntimeConfig,
): number {
  return config.mode === 'neverWorse'
    ? Math.max(vanillaMultiplier, config.multiplier)
    : config.multiplier;
}

function getConfiguredRarityMultiplier(
  rarity: string | undefined,
  config: RuntimeConfig,
): number {
  switch (rarity) {
    case 'empowered':
      return config.empoweredMultiplier;
    case 'resplendent':
      return config.resplendentMultiplier;
    case 'incandescent':
      return config.incandescentMultiplier;
    case 'transcendent':
      return config.transcendentMultiplier;
    default:
      return 1;
  }
}

export function getPlayerName(
  player: Pick<PlayerEntity, 'forename' | 'surname'>,
): string {
  // Must match the runtime seed exactly: `${forename} ${surname}`, untrimmed.
  return `${player.forename ?? ''} ${player.surname ?? ''}`;
}

export function getRarityWeight(
  rarity: string | undefined,
  rarities: readonly string[],
): number {
  // An unknown rarity weighs rarities.length + 1, exactly as in the game.
  return rarities.length - rarities.indexOf(rarity ?? '');
}

export function hashPlayerName(value: string): number {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
  }
  return hash >>> 0;
}

export function buildShuffledIndexes(length: number, seed: number): number[] {
  const indexes = Array.from({ length }, (_, index) => index);
  let state = seed;
  for (let index = length - 1; index > 0; index -= 1) {
    state = ((state * 1664525 + 1013904223) | 0) >>> 0;
    const swapIndex = state % (index + 1);
    [indexes[index], indexes[swapIndex]] = [indexes[swapIndex], indexes[index]];
  }
  return indexes;
}

export function getVanillaPityTierWeights(length: number): number[] {
  return Array.from({ length }, (_, index) =>
    index < VANILLA_PITY_MULTIPLIERS.length
      ? VANILLA_PITY_MULTIPLIERS[index]
      : VANILLA_DEFAULT_PITY_MULTIPLIER,
  );
}

export function getVanillaPityMultiplier(
  condition: string | undefined,
  playerName: string,
  allPityConditions: string[],
): number {
  if (!condition) return VANILLA_DEFAULT_PITY_MULTIPLIER;
  const conditionIndex = allPityConditions.indexOf(condition);
  if (conditionIndex === -1) return VANILLA_DEFAULT_PITY_MULTIPLIER;

  const shuffledIndexes = buildShuffledIndexes(
    allPityConditions.length,
    hashPlayerName(playerName),
  );
  return getVanillaPityTierWeights(allPityConditions.length)[
    shuffledIndexes[conditionIndex]
  ];
}

export function getPityProgress(
  flags: Record<string, number> | undefined,
): number {
  const progress = Number(flags?.globalSpecialEventPity ?? 0);
  return Number.isFinite(progress) ? progress : 0;
}

function getPitySlotCount(
  baseWeight: number,
  multiplier: number,
  pityProgressMultiplier: number,
): number {
  return Math.ceil(
    Math.max(1, Math.ceil(baseWeight * multiplier)) * pityProgressMultiplier,
  );
}

/**
 * Slots the settings ask for once the game offers an event, or null when the
 * settings leave it alone. Never below 1: the repeat penalty must not hide an
 * event the game itself still offers.
 */
export function getConfiguredSlotCount(
  event: LocationEvent,
  repeatPenalty: number,
  config: RuntimeConfig,
  pityProgressMultiplier: number,
  rarities: readonly string[],
): number | null {
  const baseWeight = getRarityWeight(event.rarity, rarities);
  if (event.pity) {
    const count = getPitySlotCount(
      baseWeight,
      config.multiplier,
      pityProgressMultiplier,
    );
    return Math.max(1, count - repeatPenalty);
  }
  const multiplier = getConfiguredRarityMultiplier(event.rarity, config);
  if (multiplier <= 1) return null;
  return Math.max(1, baseWeight * multiplier - repeatPenalty);
}

/** Predicts one event's vanilla and modded slots for the inspector. */
export function buildEventAdjustment(
  event: LocationEvent,
  index: number,
  context: AdjustmentInput,
): EventAdjustment | null {
  const repeatPenalty =
    context.lastEventIndex === index ? context.lastEventCount : 0;
  const configuredCount = getConfiguredSlotCount(
    event,
    repeatPenalty,
    context.config,
    context.pityProgressMultiplier,
    context.rarities,
  );
  if (configuredCount === null) return null;

  const baseWeight = getRarityWeight(event.rarity, context.rarities);
  const configuredMultiplier = event.pity
    ? context.config.multiplier
    : getConfiguredRarityMultiplier(event.rarity, context.config);
  const vanillaMultiplier = event.pity
    ? getVanillaPityMultiplier(
        event.condition,
        context.playerName,
        context.allPityConditions,
      )
    : 1;
  const vanillaCount = event.pity
    ? getPitySlotCount(
        baseWeight,
        vanillaMultiplier,
        context.pityProgressMultiplier,
      )
    : baseWeight;
  const nativeCount = Math.max(0, vanillaCount - repeatPenalty);
  // Slots are only rewritten when the game offers the event at all.
  let adjustedCount = nativeCount === 0 ? 0 : configuredCount;
  if (keepsExtraNativeSlots(event, context.config)) {
    adjustedCount = Math.max(nativeCount, adjustedCount);
  }

  return {
    index,
    condition: event.condition ?? null,
    rarity: event.rarity ?? null,
    isPity: Boolean(event.pity),
    baseWeight,
    vanillaMultiplier,
    configuredMultiplier,
    appliedMultiplier: event.pity
      ? getAppliedMultiplier(vanillaMultiplier, context.config)
      : configuredMultiplier,
    nativeCount,
    adjustedCount,
    delta: adjustedCount - nativeCount,
  };
}

/** Only Force mode may take slots away from an event. */
export function keepsExtraNativeSlots(
  event: LocationEvent,
  config: RuntimeConfig,
): boolean {
  return !event.pity || config.mode === 'neverWorse';
}
