# Validation

Validation snapshot: `2026-12-31`

Default parity target:

- installed runtime `0.7.27-4a77660`
- `afnm-types` `0.7.27`

## Default Validation Flow

For runtime-sensitive work, the default validation path is the installed-runtime oracle below, not launching the live UI.

1. Run local checks:
   - `bun run release:validate`
2. Verify the installed runtime surface:
   - `bun run runtime:oracle`
   - `bun run runtime:grep -- "onGenerateExploreEvents|getGameStateSnapshot|globalSpecialEventPity|currentLocationLastEvent"`
3. If you need the extracted bundle path:
   - `bun run runtime:extract`

This is the preferred path because it validates against the real shipped code without launching Steam or the desktop client.

## Installed Runtime Oracle

`bun run runtime:oracle` extracts only `package.json` and the `dist-electron` JS bundle from `app.asar` (the full archive is over 2 GB and overflows `asar extract`) and reports:

- installed game version, build id, and extracted runtime path
- Steam restart behavior and `disable_steam` sentinel support
- the ModAPI surface this mod uses: `registerOptionsUI`, global flags, `onGenerateExploreEvents`, `getGameStateSnapshot`
- the Explore weighting facts the interceptor depends on:
  - `hookRunsBeforeWeightedExpansion`: the hook still receives the raw event list before `{ index, event }` slots are pushed
  - `vanillaPityTierWeights`: `[10, 8, 4, 2]`
  - `pityConditionsAreUnique`: tiers are ranked over de-duplicated pity conditions
  - `pityProgressFormula`: `min(1 + globalSpecialEventPity * 0.1, 5)`
  - `repeatPenaltyByWeightedIndex`: repeat penalty keyed by `currentLocationLastEvent`

The command fails if any ModAPI or Explore fact is missing. When it does, re-audit the Explore code with `runtime:grep` before releasing.

When docs, types, and live behavior disagree, prefer the installed runtime.

## Build And Install

1. `bun run typecheck`
2. `bun run build`
3. Copy `builds/afnm-lucky-all-around.zip` into the installed game's `mods/` directory.

   Default local install path:

   ```text
   ~/.local/share/Steam/steamapps/common/Ascend From Nine Mountains/mods/
   ```

4. If the live client still reports an older Lucky All Around version after a rebuild, remove the older local zip from the installed `mods/` directory and copy the new one again before relaunching.

## Optional Manual Live UI Verification

Live UI launch is manual and opt-in only.

Reasons:

- direct app launch is disruptive on the desktop
- the installed app restarts through Steam by default unless a `disable_steam` sentinel file exists beside the binary
- default validation for this repo does not need the live UI

If manual launch is explicitly needed later:

1. create an empty `disable_steam` file next to `AscendFromNineMountains`
2. launch from the installed game directory, not from this repo
3. use the native launcher:

   ```bash
   "$HOME/.local/share/Steam/steamapps/common/Ascend From Nine Mountains/launch-native.sh"
   ```

4. keep the working directory outside this repo so the game does not write its own `./settings.json` here
5. the title-screen Mod Manager does not apply its enabled/disabled state until you press its own `CONTINUE` button
6. after the Mod Manager apply step completes, use the save-level `CONTINUE` button to load the intended character save
7. **CRITICAL:** When finished testing, delete the `disable_steam` file so the game can communicate with Steam again. If left behind, workshop mods will not load.

Do not use this path for routine automated validation.

## Latest Manual Live UI Pass

The last live pass was `2026-04-06`, on a much older game version. It confirmed that the mod loads, that a real `EXPLORE (1 DAY)` click at `Bone Pile` completes, and that the pity event received its configured slots. Later releases, including 1.5.0, were checked against the installed runtime bundle only.

## In-Game Settings

- Open the mod loading dialog.
- Use the settings button beside `afnm-lucky-all-around`.
- Choose:
  - `Force`: exact replacement with the chosen multiplier.
  - `Never Worse`: floor behavior that preserves any better vanilla tier.
- Set the slider between `1x` and `10x`.

Settings are stored globally through ModAPI global flags, so they apply across saves.

## Live Inspector

After the mod is loaded, use the runtime helper in the real client:

```js
window.luckyAllAroundDebug.getConfig()
window.luckyAllAroundDebug.inspectLocation('Bone Pile')
window.luckyAllAroundDebug.inspectCurrentExplore()
window.luckyAllAroundDebug.getLastExplore()
```

Important fields:

- `config`: current saved mode and multiplier
- `vanillaMultiplier`: the unmodded deterministic tier for that pity event
- `configuredMultiplier`: the raw slider value
- `appliedMultiplier`: the multiplier actually used after mode rules
- `nativeCount`: predicted vanilla candidate count after pity progression and repeat penalty
- `adjustedCount`: modded candidate count after the same modifiers
- `delta`: `adjustedCount - nativeCount`
- `observedSlots` (last Explore only): slots the game really pushed per event and slots the mod produced. If `nativePushes` differs from the predicted `nativeCount`, re-check the vanilla tier code; the applied odds do not depend on that prediction.

## Real-Game Notes

- `Force 6x` is not a universal buff. It lowers native `8x` and `10x` pity tiers to `6x`.
- `Never Worse 6x` behaves like a floor and avoids reducing better vanilla tiers.
- Hand-editing a save's `location.current` is not enough to synthesize a trustworthy `Explore` state. For end-to-end button validation, use a save that already lives in a real combat location with pity events.
