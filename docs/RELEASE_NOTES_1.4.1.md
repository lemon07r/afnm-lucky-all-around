# Lucky All Around 1.4.1

- Targets AFNM `0.7.17` (installed build `0.7.17-d8ae6ce`) and `afnm-types@0.7.17`.
- Revalidated the Explore pipeline against the installed runtime: the
  `onGenerateExploreEvents` hook still runs before weighted `{ index, event }`
  slots are expanded, the vanilla pity tiers are still `10x / 8x / 4x / 2x`
  seeded by the player's name, pity progress is still
  `min(1 + globalSpecialEventPity * 0.1, 5)`, and the repeat penalty is still
  keyed by weighted index. No settings or behavior changes.
- The player-name seed now matches the runtime format (`forename surname`)
  exactly, so characters with an empty surname get the same vanilla tiers the
  game uses.
- `runtime:oracle` extracts only the JS bundle from the >2 GB `app.asar`
  (the full `asar extract` overflowed), and now reports the Explore weighting
  facts this mod depends on instead of unrelated ModAPI checks.
