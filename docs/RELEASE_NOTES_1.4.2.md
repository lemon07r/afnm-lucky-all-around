# Lucky All Around 1.4.2

- Targets AFNM `0.7.23` (installed build `0.7.23-c7ce6be`) and `afnm-types@0.7.23`.
- Revalidated the Explore pipeline against the installed runtime: the
  `onGenerateExploreEvents` hook still runs before weighted `{ index, event }`
  slots are expanded, the vanilla pity tiers are still `10x / 8x / 4x / 2x`
  seeded by the player's name, pity progress is still
  `min(1 + globalSpecialEventPity * 0.1, 5)`, and the repeat penalty is still
  keyed by weighted index.
- Added a safeguard in `buildAdjustedPushItems` so that if AFNM enters its
  un-penalized empty-ballot fallback loop after `nativeCount` pushes are
  processed, fallback pushes pass through even when `Force` mode reduced
  `adjustedCount` to `0`.
- Updated `scripts/installed-game-runtime.js` regexes to allow `$`-prefixed
  minified identifiers (such as `$Od`) in the 0.7.23 bundle.
