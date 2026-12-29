/**
 * Contract for the future Android / Windows / Linux native host.
 * A native updater must verify signed/checksummed artifacts and preserve user data.
 *
 * Expected update API:
 * checkForUpdates({ manifestUrl, currentVersion }): Promise<UpdateCheck>
 * downloadAndInstallUpdate({ manifest, platform }): Promise<{ installed: boolean, restartRequired: boolean }>
 *
 * Android hosts must hand APK installation to the OS package installer (user approval
 * may be required). Desktop hosts may apply a verified update and restart the app.
 */
export function getNativeBridge() {
  if (typeof window === 'undefined') return null;
  const bridge = window.vyreNative;
  if (!bridge || typeof bridge !== 'object') return null;
  return bridge;
}

export async function getNativeCapabilities() {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.getCapabilities !== 'function') {
    return { available: false, platform: 'browser', install: false, launch: false, update: false };
  }
  const capabilities = await bridge.getCapabilities();
  return { available: true, update: typeof bridge.checkForUpdates === 'function' && typeof bridge.downloadAndInstallUpdate === 'function', ...capabilities };
}

export async function installJavaRuntimeWithNativeHost(runtimePlan, files) {\n  const bridge = getNativeBridge();\n  if (!bridge || typeof bridge.installJavaRuntime !== 'function') {\n    throw new Error('Native Java runtime installer is not connected. A native VYRE app build is required.');\n  }\n  if (!runtimePlan?.component || !Array.isArray(files) || files.length === 0) {\n    throw new Error('A valid Java runtime plan and file list are required');\n  }\n  return bridge.installJavaRuntime({ runtimePlan, files });\n}\n\nexport async function installWithNativeHost(plan) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installMinecraft !== 'function') {
    throw new Error('Native installer is not connected. Open VYRE in its Android, Windows or Linux app build.');
  }
  return bridge.installMinecraft(plan), installJavaRuntime({ runtimePlan, files });
}

export async function launchWithNativeHost(options) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.launchMinecraft !== 'function') {
    throw new Error('Java launch is not available in the browser preview. A native VYRE build is required.');
  }
  return bridge.launchMinecraft(options);
}

export async function checkNativeUpdate({ manifestUrl, currentVersion }) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.checkForUpdates !== 'function') {
    throw new Error('Automatic update checks need the native VYRE app. This browser preview cannot update installed apps.');
  }
  return bridge.checkForUpdates({ manifestUrl, currentVersion });
}

export async function installNativeUpdate({ manifest, platform }) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.downloadAndInstallUpdate !== 'function') {
    throw new Error('The native update installer is not connected in this build.');
  }
  return bridge.downloadAndInstallUpdate({ manifest, platform });
}
