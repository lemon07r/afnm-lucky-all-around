# Lucky All Around 1.5.0

For AFNM `0.7.27`.

- Fixed wrong odds for some characters. `Force` could make an exclusive event
  more or less likely than the multiplier you chose, and `Never Worse` could
  miss it too. You may notice different odds after updating.
- Your luck settings now also apply correctly to Explore events that other mods
  add or reorder.
- An event the game still offers after you have just seen it is no longer
  removed by a low `Force` multiplier.
- Settings are saved shortly after you stop changing them, and the mod no longer
  writes to the shared mod settings file while loading. Your existing settings
  are kept.
- Removed the loot-drop log (`getLastLootDrop()`) from the debug helper. It
  worked, but had nothing to do with Explore. Loot is not affected.
- The separate luck system for mine vaults and chambers is not changed.
