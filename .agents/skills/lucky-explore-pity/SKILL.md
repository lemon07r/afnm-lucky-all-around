---
name: lucky-explore-pity
description: Lucky All Around AFNM skill for Explore pity-event luck weighting. Activate for onGenerateExploreEvents, weighted-slot patching, global luck settings, runtime audits, validation, release notes, or any src/modContent change.
---

# Lucky Explore Pity

Lucky All Around only changes AFNM Explore pity-event weighting. Keep the patch narrow and verified against the installed runtime.

## Activate When

- Editing `src/modContent/`, mod settings, or debug helpers
- Working with `onGenerateExploreEvents`
- Investigating `globalSpecialEventPity`, `currentLocationLastEvent`, or weighted candidate pools
- Updating validation or release flow

## Current Runtime Facts

- Installed AFNM `0.7.27-4a77660` calls `onGenerateExploreEvents(locationName, events, flags)` before final weighted `{ index, event }` entries are expanded; `runtime:oracle` reports this as `explore.hookRunsBeforeWeightedExpansion`.
- After the hook the runtime may append a Life Flourishing creativity-gift event, and skips events whose `cooldown.key` flag is still in the future. Neither is a pity event, so the weighted-slot patch ignores them.
- Vanilla pity weight is `max(1, ceil(rarityWeight * tier))` then `ceil(... * min(1 + globalSpecialEventPity * 0.1, 5))`, where `tier` comes from `[10, 8, 4, 2, 1...]` shuffled by a djb2-xor hash of `${forename} ${surname}` over the unique pity conditions, sorted. One pity event is placed in several Northern Wastes locations, so the list must be de-duplicated.
- Repeat penalty bookkeeping is keyed by weighted event index via `currentLocationLastEvent` / `currentLocationLastEventCount`.
- Duplicating whole events in the hook would change native repeat behavior.
- The mod therefore uses ModAPI to arm/scope the behavior and keeps a narrow `Array.prototype.push` weighted-slot patch for the missing final-pool hook.
- The patch observes the game's own pushes: the first push of an event becomes the configured number of slots and the rest are dropped (Never Worse and rare boosts keep any above that number). It never relies on predicted vanilla tiers; those feed only the inspector.
- Enemies (index 100 and up) and the creativity gift enter the same pool after the hook. Rare boosts apply only to events the hook received.
- The runtime iterates its live hook list. The mod adds its working hook during the first Explore so it runs after hooks from mods loaded later and receives the final events.
- Rarity weights use `modAPI.gameData.rarities`, the array Explore itself uses; the list in `logic.ts` is only a fallback. Without a state snapshot the Explore is skipped and reported.

## Source Priority

1. `window.modAPI.hooks.onGenerateExploreEvents(...)` to arm the Explore lifecycle point.
2. `window.modAPI.getGameStateSnapshot()` for player/location/pity/repeat state.
3. `registerOptionsUI`, `getGlobalFlags`, `setGlobalFlag` for settings.
4. Avoid DOM listeners, React fiber scraping, and `window.gameStore` reads unless the current ModAPI path regresses.

## Scope Rules

- Do not widen this mod to unrelated deterministic systems unless a fresh installed-runtime audit proves a player-name-seeded gameplay path and active docs/skills are updated.
- Preserve numeric global flags for `luckyAllAround.mode` and `luckyAllAround.multiplier`; keep legacy string normalization. Legacy `luckyAllAroundX6.*` flags are read as a fallback, never rewritten at load, because the flags file may not have been read yet.
- Runtime debug surface is `window.luckyAllAroundDebug` with `getConfig()`, `getCompatibility()`, `inspectLocation(locationName?)`, `inspectCurrentExplore()`, and last-explore inspection.

## Documentation And Skill Stewardship

If `docs/VALIDATION.md`, this skill, or any other project doc/skill is wrong or stale, update it immediately while the context is fresh. Do not leave known inaccurate hook-order, runtime-version, debug-helper, or release-flow guidance for later agents.

## Validation

```bash
bun run release:validate
bun run runtime:grep -- "onGenerateExploreEvents|getGameStateSnapshot|globalSpecialEventPity|currentLocationLastEvent"
```

Manual live UI is opt-in only; if used, recopy the rebuilt zip, launch outside the repo with `disable_steam`, and delete the sentinel afterward.

## Gotchas

1. **Hook order is pre-expansion**: the official hook alone cannot set final weighted odds.
2. **Repeat penalty semantics are fragile**: avoid changing weighted event indexes unless intentionally updating native behavior.
3. **Force mode can lower high vanilla tiers**: `Force 6x` lowers native `8x`/`10x`; `Never Worse` is the floor mode.
4. **One confirmed name-seeded gameplay path**: current audit only supports Explore pity weighting.

## References

- `docs/VALIDATION.md`
- `src/modContent/logic.ts`
- `src/modContent/interceptor.ts`
