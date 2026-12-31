import {
  getAvailableModApiFeatures,
  installDebugApi,
  setLastExploreDiagnostics,
} from './diagnostics';
import {
  getAllPityConditions,
  getLocations,
  inspectCurrentExplore,
  inspectLocation,
  installExploreInterceptor,
} from './interceptor';
import { installOptionsUi } from './options';

const MOD_TAG = '[LuckyAllAround]';

if (!window.__luckyAllAroundInstalled && !window.__luckyAllAroundX6Installed) {
  window.__luckyAllAroundInstalled = true;
  window.__luckyAllAroundX6Installed = true;
  const hookInstalled = installExploreInterceptor();
  installOptionsUi();
  installDebugApi(inspectCurrentExplore, inspectLocation);

  const installState = {
    capturedLocationCount: Object.keys(getLocations()).length,
    pityConditionCount: getAllPityConditions().length,
    modApiFeatures: getAvailableModApiFeatures(),
  };
  if (hookInstalled) {
    setLastExploreDiagnostics({ status: 'installed', ...installState });
    console.log(
      MOD_TAG,
      'Installed ModAPI explore hook with weighted candidate patch',
      JSON.stringify(installState),
    );
  } else {
    setLastExploreDiagnostics({
      status: 'unavailable',
      reason: 'ModAPI explore hook unavailable',
      ...installState,
    });
    console.warn(
      MOD_TAG,
      'This game version has no Explore hook; event odds are unchanged',
      JSON.stringify(installState),
    );
  }
} else {
  console.log(MOD_TAG, 'Patch already installed');
}
