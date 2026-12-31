#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_GAME_DIR = path.join(
  os.homedir(),
  '.local/share/Steam/steamapps/common/Ascend From Nine Mountains',
);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function getGameDir() {
  return process.env.AFNM_GAME_DIR || DEFAULT_GAME_DIR;
}

function getAppAsarPath(gameDir) {
  return path.join(gameDir, 'resources', 'app.asar');
}

function ensureExists(filePath, description) {
  if (!fs.existsSync(filePath)) {
    fail(`${description} not found: ${filePath}`);
  }
}

function getCacheFingerprint(asarPath) {
  const stat = fs.statSync(asarPath);
  return `${stat.size}-${Math.trunc(stat.mtimeMs)}`;
}

function getExtractDir(fingerprint) {
  return path.join(ROOT, 'tmp', 'installed-game-runtime', fingerprint);
}

function extractRuntime(asarPath, extractDir) {
  const marker = path.join(extractDir, 'dist-electron', 'main', 'index.js');
  if (fs.existsSync(marker)) {
    return extractDir;
  }

  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });

  // Extract only package.json and the JS bundle. The full app.asar is >2 GB,
  // which overflows `asar extract` (negative read length).
  const asar = require('@electron/asar');
  for (const listed of asar.listPackage(asarPath)) {
    // listPackage returns native separators (backslashes on Windows).
    const entry = listed.replace(/\\/g, '/');
    if (entry !== '/package.json' && !entry.startsWith('/dist-electron/')) continue;
    if (/\.(png|webp|jpg|jpeg|ogg|mp3|wav|webm|otf|ttf|ktx|ktx2|basis|glb|bin)$/i.test(entry)) continue;
    const rel = entry.replace(/^\//, '');
    const out = path.join(extractDir, rel);
    try {
      const buf = asar.extractFile(asarPath, rel);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, buf);
    } catch {
      // directory or non-extractable entry
    }
  }

  if (!fs.existsSync(marker)) {
    fail(`Failed to extract installed game runtime from ${asarPath}`);
  }

  return extractDir;
}

function readText(filePath) {
  ensureExists(filePath, 'Required extracted runtime file');
  return fs.readFileSync(filePath, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(readText(filePath));
}

function extractSummary(extractDir, gameDir, asarPath) {
  const packageJsonPath = path.join(extractDir, 'package.json');
  const mainIndexPath = path.join(extractDir, 'dist-electron', 'main', 'index.js');
  const gameJsPath = path.join(extractDir, 'dist-electron', 'Game.js');

  const packageJson = readJson(packageJsonPath);
  const mainIndex = readText(mainIndexPath);
  const gameJs = readText(gameJsPath);

  const buildVersion =
    mainIndex.match(/`(\d+\.\d+\.\d+-[0-9a-f]{7,})`/)?.[1] ?? null;

  return {
    gameDir,
    appAsarPath: asarPath,
    extractedDir: extractDir,
    gameVersion: packageJson.version ?? null,
    buildVersion,
    runtimeBehavior: {
      writesRelativeSettingsJson: mainIndex.includes('`./settings.json`'),
      supportsDisableSteamSentinel: mainIndex.includes('disable_steam'),
      restartsThroughSteamByDefault: mainIndex.includes(
        'Restarting app through Steam...',
      ),
    },
    modApi: {
      hasRegisterOptionsUI: gameJs.includes('registerOptionsUI'),
      hasGlobalFlags:
        gameJs.includes('setGlobalFlag') && gameJs.includes('getGlobalFlags'),
      hasGenerateExploreEventsHook: gameJs.includes('onGenerateExploreEvents'),
      hasStateSnapshot: gameJs.includes('getGameStateSnapshot'),
    },
    explore: {
      // The hook runs on the raw event list, before weighted { index, event }
      // slots are expanded, so the mod still needs its narrow push patch.
      hookRunsBeforeWeightedExpansion:
        /onGenerateExploreEvents\)try\{let [\w$]+=[\w$]+\([\w$]+\.name,[\w$]+,[\w$]+\)[\s\S]{0,1200}\.push\(\{index:[\w$]+,event:[\w$]+\}\)/.test(
          gameJs,
        ),
      vanillaPityTierWeights:
        gameJs.match(/=\[10,8,4,2\],[\w$]+=1;function/) ? [10, 8, 4, 2] : null,
      // The inspector must rank the same de-duplicated list to predict tiers.
      pityConditionsAreUnique:
        /\.filter\([\w$]+=>[\w$]+\.pity\)\.map\([\w$]+=>[\w$]+\.condition\),[\w$]+=\[\.\.\.new Set\([\w$]+\)\]\.sort\(\)/.test(
          gameJs,
        ),
      pityProgressFormula: /Math\.min\(1\+[\w$]+\*\.1,5\)/.test(gameJs)
        ? 'min(1 + globalSpecialEventPity * 0.1, 5)'
        : null,
      repeatPenaltyByWeightedIndex: /===[\w$]+\.currentLocationLastEvent&&/.test(
        gameJs,
      ),
    },
  };
}

function printUsage() {
  console.log(`Usage:
  node scripts/installed-game-runtime.js summary
  node scripts/installed-game-runtime.js extract
  node scripts/installed-game-runtime.js path
  node scripts/installed-game-runtime.js grep <pattern>

Environment:
  AFNM_GAME_DIR=/absolute/path/to/Ascend From Nine Mountains`);
}

function main() {
  const command = process.argv[2] || 'summary';
  const pattern = process.argv[3];
  const gameDir = getGameDir();
  const asarPath = getAppAsarPath(gameDir);
  ensureExists(gameDir, 'Installed game directory');
  ensureExists(asarPath, 'Installed app.asar');

  const extractDir = extractRuntime(
    asarPath,
    getExtractDir(getCacheFingerprint(asarPath)),
  );

  switch (command) {
    case 'summary': {
      const summary = extractSummary(extractDir, gameDir, asarPath);
      console.log(JSON.stringify(summary, null, 2));
      const missing = Object.entries({ ...summary.modApi, ...summary.explore })
        .filter(([, value]) => !value)
        .map(([name]) => name);
      if (missing.length > 0) {
        fail(`Re-audit the Explore code before releasing: ${missing.join(', ')}`);
      }
      return;
    }
    case 'extract':
    case 'path': {
      console.log(extractDir);
      return;
    }
    case 'grep': {
      if (!pattern) {
        fail('Missing grep pattern.');
      }
      const result = childProcess.spawnSync(
        'rg',
        ['-n', pattern, path.join(extractDir, 'dist-electron')],
        {
          cwd: ROOT,
          stdio: 'inherit',
        },
      );
      process.exit(result.status ?? 1);
    }
    case 'help':
    case '--help':
    case '-h': {
      printUsage();
      return;
    }
    default:
      fail(`Unknown command: ${command}`);
  }
}

main();
