import test from 'node:test';
import assert from 'node:assert/strict';
import { getJavaRuntimeManifest, createJavaRuntimeInstallPlan, createJavaRuntimeFilesPlan, verifyJavaRuntimeSha1, fetchJavaRuntimeFilesManifest, downloadVerifiedJavaRuntimeFile } from './java-runtime.js';
import { webcrypto } from 'node:crypto';

const hash = 'a'.repeat(40);

test('resolves the Mojang Java runtime component for Windows x64', () => {
  const plan = createJavaRuntimeInstallPlan({
    'java-runtime-gamma': [{
      version: { name: '21.0.3' },
      manifest: { url: 'https://example.test/runtime.json', sha1: hash }
    }]
  }, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'windows', arch: 'x64' });
  assert.equal(plan.component, 'java-runtime-gamma');
  assert.equal(plan.majorVersion, 21);
  assert.deepEqual(plan.platform, { os: 'windows', arch: 'x64' });
  assert.equal(plan.manifest.sha1, hash);
});

test('supports macOS ARM64 runtime target mapping', () => {
  const plan = createJavaRuntimeInstallPlan({
    'java-runtime-alpha': [{
      version: { name: '17.0.8' },
      manifest: { url: 'https://example.test/runtime.json', sha1: hash }
    }]
  }, { component: 'java-runtime-alpha', majorVersion: 17 }, { os: 'darwin', arch: 'arm64' });
  assert.deepEqual(plan.platform, { os: 'mac-os', arch: 'arm64' });
});

test('rejects invalid Java requirements and unsafe runtime metadata', () => {
  assert.throws(() => createJavaRuntimeInstallPlan({}, { component: 'bad', majorVersion: 17 }, { os: 'linux', arch: 'x64' }), /valid Java runtime requirement/);
  assert.throws(() => createJavaRuntimeInstallPlan({
    'java-runtime-gamma': [{ version: { name: '21' }, manifest: { url: 'http://bad.test/runtime.json', sha1: hash } }]
  }, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'linux', arch: 'x64' }), /no valid release/);
  assert.throws(() => createJavaRuntimeInstallPlan({}, { component: 'java-runtime-gamma', majorVersion: 21 }, { os: 'linux', arch: 'x64' }), /unavailable/);
});


test('plans verified runtime files, directories and executable flags', () => {
  const files = createJavaRuntimeFilesPlan({
    bin: { type: 'directory' },
    'bin/java': { type: 'file', executable: true, downloads: { raw: { url: 'https://example.test/java', sha1: hash, size: 4096 } } }
  });
  assert.deepEqual(files[0], { path: 'bin', type: 'directory' });
  assert.deepEqual(files[1], { path: 'bin/java', type: 'file', url: 'https://example.test/java', sha1: hash, size: 4096, executable: true });
});

test('rejects traversal paths and invalid runtime downloads', () => {
  assert.throws(() => createJavaRuntimeFilesPlan({ '../outside': { type: 'directory' } }), /Unsafe Java runtime file path/);
  assert.throws(() => createJavaRuntimeFilesPlan({ 'bin/java': { type: 'file', downloads: { raw: { url: 'http://bad.test/java', sha1: hash, size: 10 } } } }), /Invalid Java runtime download metadata/);
});


test('verifies runtime manifest bytes against Mojang SHA-1', async () => {
  const bytes = new TextEncoder().encode('hello');
  assert.equal(await verifyJavaRuntimeSha1(bytes, 'aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d', webcrypto), true);
  await assert.rejects(() => verifyJavaRuntimeSha1(bytes, hash, webcrypto), /SHA-1 verification failed/);
});

test('fetches and validates the signed runtime file manifest before planning', async () => {
  const payload = JSON.stringify({ files: {
    'bin/java': { type: 'file', executable: true, downloads: { raw: { url: 'https://example.test/java', sha1: hash, size: 64 } } }
  }});
  const bytes = new TextEncoder().encode(payload);
  const digest = await webcrypto.subtle.digest('SHA-1', bytes);
  const sha1 = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
  const plan = await fetchJavaRuntimeFilesManifest({
    manifest: { url: 'https://example.test/runtime.json', sha1 }
  }, {
    cryptoProvider: webcrypto,
    fetchImpl: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
  });
  assert.equal(plan[0].path, 'bin/java');
  assert.equal(plan[0].executable, true);
});


test('downloads a Java runtime file only after exact size and SHA-1 verification', async () => {
  const bytes = new TextEncoder().encode('hello');
  const progress = [];
  const result = await downloadVerifiedJavaRuntimeFile({
    type: 'file', path: 'bin/java', url: 'https://example.test/java',
    sha1: 'aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d', size: 5, executable: true
  }, {
    cryptoProvider: webcrypto,
    fetchImpl: async () => ({ ok: true, headers: { get: () => '5' }, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }),
    onProgress: value => progress.push(value)
  });
  assert.equal(result.path, 'bin/java');
  assert.equal(result.verified, true);
  assert.equal(result.executable, true);
  assert.equal(result.bytes.byteLength, 5);
  assert.equal(progress[0].verified, true);
});

test('rejects Java runtime downloads with wrong size or checksum', async () => {
  const bytes = new TextEncoder().encode('hello');
  const file = { type: 'file', path: 'bin/java', url: 'https://example.test/java', sha1: 'aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d', size: 5 };
  await assert.rejects(() => downloadVerifiedJavaRuntimeFile({ ...file, size: 6 }, {
    cryptoProvider: webcrypto,
    fetchImpl: async () => ({ ok: true, headers: { get: () => null }, arrayBuffer: async () => bytes.buffer })
  }), /size mismatch/);
  await assert.rejects(() => downloadVerifiedJavaRuntimeFile({ ...file, sha1: hash }, {
    cryptoProvider: webcrypto,
    fetchImpl: async () => ({ ok: true, headers: { get: () => null }, arrayBuffer: async () => bytes.buffer })
  }), /SHA-1 verification failed/);
});


test('fetches the platform-specific Mojang Java runtime manifest over HTTPS', async () => {
  let requested = '';
  const result = await getJavaRuntimeManifest({ os: 'linux', arch: 'arm64' }, {
    fetchImpl: async url => {
      requested = url;
      return { ok: true, url, json: async () => ({ 'java-runtime-gamma': [] }) };
    }
  });
  assert.equal(requested, 'https://piston-meta.mojang.com/v1/products/java-runtime/linux/arm64/all.json');
  assert.ok(result['java-runtime-gamma']);
});

test('rejects insecure Java runtime manifest redirects', async () => {
  await assert.rejects(() => getJavaRuntimeManifest({ os: 'windows', arch: 'x64' }, {
    fetchImpl: async url => ({ ok: true, url: 'http://bad.example/runtime.json', json: async () => ({}) })
  }), /insecure URL/);
});


test('selects a Mojang Java 8 runtime for legacy Minecraft versions without javaVersion metadata', async () => {
  const { createJavaRuntimeInstallPlanForMajor } = await import('./java-runtime.js');
  const manifest = {
    'java-runtime-gamma': [{ version: { name: '1.8.0_382' }, manifest: { url: 'https://example.test/java8.json', sha1: hash } }],
    'java-runtime-delta': [{ version: { name: '17.0.8' }, manifest: { url: 'https://example.test/java17.json', sha1: hash } }]
  };
  const plan = createJavaRuntimeInstallPlanForMajor(manifest, 8, { os: 'linux', arch: 'x64' });
  assert.equal(plan.majorVersion, 8);
  assert.equal(plan.component, 'java-runtime-gamma');
  assert.equal(plan.version, '1.8.0_382');
});

test('rejects legacy Java runtime manifests without a matching major version', async () => {
  const { createJavaRuntimeInstallPlanForMajor } = await import('./java-runtime.js');
  assert.throws(() => createJavaRuntimeInstallPlanForMajor({
    'java-runtime-delta': [{ version: { name: '17.0.8' }, manifest: { url: 'https://example.test/java17.json', sha1: hash } }]
  }, 8, { os: 'linux', arch: 'x64' }), /does not publish a matching Java 8 runtime/);
});
