const RUNTIME_BASE = 'https://piston-meta.mojang.com/v1/products/java-runtime';

const TARGETS = {
  windows: { os: 'windows', arch: { x64: 'x64', x86: 'x86', arm64: 'arm64' } },
  win32: { os: 'windows', arch: { x64: 'x64', x86: 'x86', arm64: 'arm64' } },
  linux: { os: 'linux', arch: { x64: 'x64', x86: 'x86', arm64: 'arm64' } },
  darwin: { os: 'mac-os', arch: { x64: 'x64', arm64: 'arm64' } },
  macos: { os: 'mac-os', arch: { x64: 'x64', arm64: 'arm64' } }
};

function targetPath(platform = {}) {
  const target = TARGETS[String(platform.os || '').toLowerCase()];
  const arch = String(platform.arch || 'x64').toLowerCase();
  if (!target || !target.arch[arch]) throw new Error('Unsupported Java runtime target platform');
  return { os: target.os, arch: target.arch[arch] };
}

function validSha1(value) {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
}

export async function getJavaRuntimeManifest(platform, { signal } = {}) {
  const target = targetPath(platform);
  const url = `${RUNTIME_BASE}/${target.os}/${target.arch}/all.json`;
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Java runtime metadata request failed (${response.status})`);
  return response.json();
}

export function createJavaRuntimeInstallPlan(runtimeManifest, javaVersion, platform) {
  const component = javaVersion?.component;
  const majorVersion = Number(javaVersion?.majorVersion);
  if (typeof component !== 'string' || !/^java-runtime-[a-z]+$/.test(component) ||
      !Number.isInteger(majorVersion) || majorVersion < 8 || majorVersion > 99) {
    throw new Error('Minecraft metadata does not contain a valid Java runtime requirement');
  }
  const target = targetPath(platform);
  const releases = runtimeManifest?.[component];
  if (!Array.isArray(releases) || releases.length === 0) {
    throw new Error(`Java runtime component is unavailable: ${component}`);
  }
  const release = releases.find(item =>
    item?.manifest && /^https:\/\//i.test(item.manifest.url || '') &&
    validSha1(item.manifest.sha1) && item.version?.name
  );
  if (!release) throw new Error('Java runtime manifest contains no valid release');
  return {
    component, majorVersion, platform: target,
    version: release.version.name,
    manifest: {
      url: release.manifest.url,
      sha1: release.manifest.sha1.toLowerCase()
    },
    note: 'The native installer must fetch the runtime manifest, verify its SHA-1, download each listed file, verify hashes and apply executable permissions.'
  };
}


function safeRuntimePath(value) {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\\\') ||
      value.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe Java runtime file path');
  }
  return value;
}

export function createJavaRuntimeFilesPlan(runtimeFiles) {
  if (!runtimeFiles || typeof runtimeFiles !== 'object' || Array.isArray(runtimeFiles)) {
    throw new Error('Invalid Java runtime file manifest');
  }
  const entries = [];
  for (const [rawPath, entry] of Object.entries(runtimeFiles)) {
    const path = safeRuntimePath(rawPath);
    if (!entry || !['file', 'directory', 'link'].includes(entry.type)) {
      throw new Error(`Invalid Java runtime entry type: ${path}`);
    }
    if (entry.type === 'directory') {
      entries.push({ path, type: 'directory' });
      continue;
    }
    if (entry.type === 'link') {
      const target = safeRuntimePath(entry.target);
      entries.push({ path, type: 'link', target });
      continue;
    }
    const download = entry.downloads?.raw;
    if (!download || !/^https:\/\//i.test(download.url || '') ||
        !validSha1(download.sha1) || !Number.isSafeInteger(download.size) || download.size < 0) {
      throw new Error(`Invalid Java runtime download metadata: ${path}`);
    }
    entries.push({
      path, type: 'file', url: download.url, sha1: download.sha1.toLowerCase(),
      size: download.size, executable: entry.executable === true
    });
  }
  return entries;
}
