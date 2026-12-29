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

export async function getJavaRuntimeManifest(platform, { signal, fetchImpl = fetch } = {}) {
  const target = targetPath(platform);
  const url = `${RUNTIME_BASE}/${target.os}/${target.arch}/all.json`;
  const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Java runtime metadata request failed (${response.status})`);
  if (response.url && !/^https:\/\//i.test(response.url)) throw new Error('Java runtime metadata redirected to an insecure URL');
  const manifest = await response.json();
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Invalid Java runtime manifest');
  return manifest;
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
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\') ||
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


export async function verifyJavaRuntimeSha1(data, expectedSha1, cryptoProvider = globalThis.crypto) {
  if (!validSha1(expectedSha1) || !cryptoProvider?.subtle?.digest) {
    throw new Error('SHA-1 verification is unavailable or the expected hash is invalid');
  }
  const bytes = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  const digest = await cryptoProvider.subtle.digest('SHA-1', bytes);
  const actual = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
  if (actual !== expectedSha1.toLowerCase()) throw new Error('Java runtime SHA-1 verification failed');
  return true;
}

export async function fetchJavaRuntimeFilesManifest(runtimePlan, { signal, fetchImpl = fetch, cryptoProvider = globalThis.crypto } = {}) {
  if (!runtimePlan?.manifest?.url || !/^https:\/\//i.test(runtimePlan.manifest.url) ||
      !validSha1(runtimePlan.manifest.sha1)) {
    throw new Error('Invalid Java runtime manifest download plan');
  }
  const response = await fetchImpl(runtimePlan.manifest.url, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error(`Java runtime file manifest request failed (${response.status})`);
  const bytes = await response.arrayBuffer();
  await verifyJavaRuntimeSha1(bytes, runtimePlan.manifest.sha1, cryptoProvider);
  let manifest;
  try { manifest = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error('Java runtime file manifest is not valid JSON'); }
  if (!manifest?.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) {
    throw new Error('Java runtime file manifest has no valid files map');
  }
  return createJavaRuntimeFilesPlan(manifest.files);
}


export async function downloadVerifiedJavaRuntimeFile(file, {
  signal, fetchImpl = fetch, cryptoProvider = globalThis.crypto, onProgress
} = {}) {
  if (!file || file.type !== 'file' || !/^https:\/\//i.test(file.url || '') ||
      !validSha1(file.sha1) || !Number.isSafeInteger(file.size) || file.size < 0) {
    throw new Error('Invalid Java runtime file download request');
  }
  safeRuntimePath(file.path);
  const response = await fetchImpl(file.url, { signal });
  if (!response.ok) throw new Error(`Java runtime download failed for ${file.path} (${response.status})`);
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > 0 && declaredLength !== file.size) {
    throw new Error(`Java runtime file size mismatch for ${file.path}`);
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== file.size) throw new Error(`Java runtime file size mismatch for ${file.path}`);
  await verifyJavaRuntimeSha1(bytes, file.sha1, cryptoProvider);
  onProgress?.({ path: file.path, downloaded: bytes.byteLength, total: file.size, verified: true });
  return { path: file.path, bytes, executable: file.executable === true, verified: true };
}


function javaMajorFromRuntimeName(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(?:1\.)?(\d+)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) ? parsed : null;
}

/** Select a Mojang-managed runtime component for legacy versions without javaVersion metadata. */
export function createJavaRuntimeInstallPlanForMajor(runtimeManifest, majorVersion, platform) {
  if (!Number.isInteger(majorVersion) || majorVersion < 8 || majorVersion > 99 ||
      !runtimeManifest || typeof runtimeManifest !== 'object' || Array.isArray(runtimeManifest)) {
    throw new Error('Invalid legacy Java runtime requirement');
  }
  const candidates = Object.entries(runtimeManifest)
    .filter(([component, releases]) => /^java-runtime-[a-z]+$/.test(component) && Array.isArray(releases))
    .flatMap(([component, releases]) => releases.map(release => ({ component, release })))
    .filter(({ release }) => javaMajorFromRuntimeName(release?.version?.name) === majorVersion &&
      release?.manifest && /^https:\/\//i.test(release.manifest.url || '') && validSha1(release.manifest.sha1));
  candidates.sort((a, b) => String(b.release.version.name).localeCompare(String(a.release.version.name), undefined, { numeric: true }));
  const selected = candidates[0];
  if (!selected) throw new Error('Mojang does not publish a matching Java ' + majorVersion + ' runtime for this platform');
  return createJavaRuntimeInstallPlan({ [selected.component]: [selected.release] }, {
    component: selected.component, majorVersion
  }, platform);
}
