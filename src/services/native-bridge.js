/**
 * Contract for the future Android / Windows / Linux host.
 * The web preview never pretends it can write launcher files or spawn Java.
 *
 * Expected host API:
 * window.vyreNative = {
 *   getCapabilities(): Promise<{ platform: string, install: boolean, launch: boolean }>,
 *   installMinecraft(plan): Promise<{ installed: boolean, path?: string }>,
 *   launchMinecraft(options): Promise<{ started: boolean }>
 * }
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
    return { available: false, platform: 'browser', install: false, launch: false };
  }
  const capabilities = await bridge.getCapabilities();
  return { available: true, ...capabilities };
}

export async function installWithNativeHost(plan) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.installMinecraft !== 'function') {
    throw new Error('Native installer is not connected. Open VYRE in its Android, Windows or Linux app build.');
  }
  return bridge.installMinecraft(plan);
}

export async function launchWithNativeHost(options) {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.launchMinecraft !== 'function') {
    throw new Error('Java launch is not available in the browser preview. A native VYRE build is required.');
  }
  return bridge.launchMinecraft(options);
}
