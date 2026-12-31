import {
  clampMultiplier,
  clampRarityMultiplier,
  normalizeMode,
  serializeMode,
  type RuntimeConfig,
} from './logic';

export const FLAG_KEYS = {
  mode: 'luckyAllAround.mode',
  multiplier: 'luckyAllAround.multiplier',
  empoweredMultiplier: 'luckyAllAround.empoweredMultiplier',
  resplendentMultiplier: 'luckyAllAround.resplendentMultiplier',
  incandescentMultiplier: 'luckyAllAround.incandescentMultiplier',
  transcendentMultiplier: 'luckyAllAround.transcendentMultiplier',
} as const;

const LEGACY_MODE_FLAG_KEY = 'luckyAllAroundX6.mode';
const LEGACY_MULTIPLIER_FLAG_KEY = 'luckyAllAroundX6.multiplier';

export function getGlobalFlags(): Record<string, unknown> {
  return window.modAPI?.actions?.getGlobalFlags?.() ?? {};
}

export function getRuntimeConfigFromFlags(
  flags: Record<string, unknown>,
): RuntimeConfig {
  return {
    mode: normalizeMode(flags[FLAG_KEYS.mode] ?? flags[LEGACY_MODE_FLAG_KEY]),
    multiplier: clampMultiplier(
      flags[FLAG_KEYS.multiplier] ?? flags[LEGACY_MULTIPLIER_FLAG_KEY],
    ),
    empoweredMultiplier: clampRarityMultiplier(
      flags[FLAG_KEYS.empoweredMultiplier],
    ),
    resplendentMultiplier: clampRarityMultiplier(
      flags[FLAG_KEYS.resplendentMultiplier],
    ),
    incandescentMultiplier: clampRarityMultiplier(
      flags[FLAG_KEYS.incandescentMultiplier],
    ),
    transcendentMultiplier: clampRarityMultiplier(
      flags[FLAG_KEYS.transcendentMultiplier],
    ),
  };
}

// Every setGlobalFlag call starts a rewrite of the flags file shared by all
// mods and gives no way to wait for it. Changes are therefore held until the
// player pauses, then saved one at a time with the same gap between writes.
const SAVE_DELAY_MS = 250;
const unsavedFlags = new Map<string, number>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const [next] = unsavedFlags;
    if (!next) return;
    unsavedFlags.delete(next[0]);
    window.modAPI?.actions?.setGlobalFlag?.(next[0], next[1]);
    if (unsavedFlags.size > 0) scheduleSave();
  }, SAVE_DELAY_MS);
}

export function getRuntimeConfig(): RuntimeConfig {
  return getRuntimeConfigFromFlags({
    ...getGlobalFlags(),
    ...Object.fromEntries(unsavedFlags),
  });
}

export function updateRuntimeConfig(
  partial: Partial<RuntimeConfig>,
): RuntimeConfig {
  const next = { ...getRuntimeConfig(), ...partial };
  const normalized: RuntimeConfig = {
    mode: normalizeMode(next.mode),
    multiplier: clampMultiplier(next.multiplier),
    empoweredMultiplier: clampRarityMultiplier(next.empoweredMultiplier),
    resplendentMultiplier: clampRarityMultiplier(next.resplendentMultiplier),
    incandescentMultiplier: clampRarityMultiplier(next.incandescentMultiplier),
    transcendentMultiplier: clampRarityMultiplier(next.transcendentMultiplier),
  };
  for (const key of Object.keys(partial) as (keyof RuntimeConfig)[]) {
    unsavedFlags.set(
      FLAG_KEYS[key],
      key === 'mode' ? serializeMode(normalized.mode) : normalized[key],
    );
  }
  scheduleSave();
  return normalized;
}
