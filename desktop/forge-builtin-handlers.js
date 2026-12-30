import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile, link } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extractNativeArchive } from './native-archive.js';
import path from 'node:path';

const INSTALLER_TOOLS = new Set(['net.minecraftforge:installertools', 'net.neoforged:installertools']);

function parseFlag(args, flag) {
  const values = [];
  for (let i = 0; i < args.length; i += 1) {
    const item = args[i];
    if (item === flag) {
      if (typeof args[i + 1] !== 'string') throw new Error('Missing value for Forge ' + flag);
      values.push(args[++i]);
    } else if (item.startsWith(flag + '=')) {
      values.push(item.slice(flag.length + 1));
    }
  }
  if (values.length !== 1 || !values[0]) throw new Error('Forge task requires exactly one ' + flag);
  return values[0];
}

function parseRepeatedFlag(args, flag) {
  const values = [];
  for (let i = 0; i < args.length; i += 1) {
    const item = args[i];
    if (item === flag) {
      if (typeof args[i + 1] !== 'string' || !args[i + 1]) throw new Error('Missing value for Forge ' + flag);
      values.push(args[++i]);
    } else if (item.startsWith(flag + '=')) {
      const value = item.slice(flag.length + 1);
      if (!value) throw new Error('Missing value for Forge ' + flag);
      values.push(value);
    }
  }
  return values;
}

function resolveManagedPath(root, raw) {
  if (typeof raw !== 'string' || !raw.startsWith('{ROOT}/')) {
    throw new Error('Forge built-in task path must be rooted at {ROOT}');
  }
  const relative = raw.slice(7);
  const parts = relative.split('/');
  if (!relative || relative.length > 1024 || relative.includes('\\') ||
      parts.some(part => !part || part === '.' || part === '..') ||
      /^[a-z]:/i.test(relative) || relative.startsWith('/')) {
    throw new Error('Unsafe Forge built-in task path');
  }
  const target = path.resolve(root, ...parts);
  const relation = path.relative(root, target);
  if (!relation || relation.startsWith('..') || path.isAbsolute(relation)) {
    throw new Error('Forge built-in task path escapes its instance');
  }
  return { target, parts };
}

async function createManagedDirectories(root, parts) {
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error('Forge built-in task encountered an unsafe existing path component');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      try {
        await mkdir(current);
      } catch (mkdirError) {
        if (mkdirError.code !== 'EEXIST') throw mkdirError;
      }
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error('Forge built-in task created or encountered an unsafe path component');
      }
    }
  }
}

/**
 * Executes only VYRE-owned, deterministic directory operations.
 * It never launches a third-party JAR or a shell command.
 */
export async function runForgeBuiltinProcessorTask({
  toolCoordinate,
  args,
  instanceDirectory,
  fetchImpl = globalThis.fetch
} = {}) {
  if (typeof toolCoordinate !== 'string' ||
      !INSTALLER_TOOLS.has(toolCoordinate.split(':').slice(0, 2).join(':'))) {
    throw new Error('Forge built-in handler only accepts the official InstallerTools artifact');
  }
  if (!Array.isArray(args) || args.length > 500 ||
      args.some(value => typeof value !== 'string' || value.length > 4096)) {
    throw new Error('Invalid Forge built-in task arguments');
  }
  if (typeof instanceDirectory !== 'string' || !path.isAbsolute(instanceDirectory)) {
    throw new Error('A managed absolute Forge instance directory is required');
  }
  const root = path.resolve(instanceDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('Forge instance root must be a real directory');
  }

  const task = parseFlag(args, '--task');
  let rawPath;
  if (task === 'CREATE_DIR') rawPath = parseFlag(args, '--target');
  else if (task === 'CREATE_PARENTS') rawPath = parseFlag(args, '--target');
  else if (task === 'EXTRACT_FILES') {
    const archiveRaw = parseFlag(args, '--archive');
    const from = parseRepeatedFlag(args, '--from');
    const to = parseRepeatedFlag(args, '--to');
    const optionalRaw = parseRepeatedFlag(args, '--optional');
    const execRaw = parseRepeatedFlag(args, '--execs');
    if (!from.length || from.length !== to.length || from.length > 200 || optionalRaw.length > 200 || execRaw.length > 200) {
      throw new Error('Forge EXTRACT_FILES requires matching bounded --from/--to lists');
    }
    const archive = resolveManagedPath(root, archiveRaw);
    const archiveInfo = await lstat(archive.target);
    if (archiveInfo.isSymbolicLink() || !archiveInfo.isFile() || archiveInfo.size > 256 * 1024 * 1024) {
      throw new Error('Forge EXTRACT_FILES archive must be a managed regular ZIP file');
    }
    const destinations = to.map(raw => resolveManagedPath(root, raw));
    const optional = new Set(optionalRaw.map(raw => resolveManagedPath(root, raw).target));
    const executables = execRaw.map(raw => resolveManagedPath(root, raw));
    const sourceNames = from.map(value => {
      if (typeof value !== 'string' || !value || value.length > 1024 || value.includes(String.fromCharCode(92)) ||
          value.startsWith('/') || /^[a-z]:/i.test(value) ||
          value.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('Unsafe Forge EXTRACT_FILES archive entry path');
      }
      return value;
    });
    if (new Set(sourceNames).size !== sourceNames.length) throw new Error('Forge EXTRACT_FILES contains duplicate archive entries');
    if (new Set(destinations.map(item => item.target)).size !== destinations.length) {
      throw new Error('Forge EXTRACT_FILES contains duplicate output paths');
    }
    for (const target of optional) {
      if (!destinations.some(item => item.target === target)) {
        throw new Error('Forge EXTRACT_FILES optional path must match a declared destination');
      }
    }
    const staging = await mkdtemp(path.join(root, '.vyre-extract-files-'));
    const promoted = [];
    const skipped = [];
    try {
      const staged = await extractNativeArchive({
        archivePath: archive.target,
        outputDirectory: path.join(staging, 'archive'),
        includes: sourceNames,
        maxArchiveBytes: 256 * 1024 * 1024
      });
      const extracted = new Set(staged.files.map(file => file.path));
      for (let i = 0; i < sourceNames.length; i += 1) {
        if (!extracted.has(sourceNames[i])) throw new Error('Forge EXTRACT_FILES archive is missing required entry: ' + sourceNames[i]);
        const destination = destinations[i];
        try {
          const existing = await lstat(destination.target);
          if (existing.isSymbolicLink() || !existing.isFile()) throw new Error('Forge EXTRACT_FILES destination is not a regular file');
          if (optional.has(destination.target)) {
            skipped.push(to[i]);
            continue;
          }
          throw new Error('Forge EXTRACT_FILES refuses to overwrite an existing output');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        await createManagedDirectories(root, destination.parts.slice(0, -1));
        const stagedFile = path.join(staging, 'archive', ...sourceNames[i].split('/'));
        const stagedInfo = await lstat(stagedFile);
        if (stagedInfo.isSymbolicLink() || !stagedInfo.isFile()) throw new Error('Forge EXTRACT_FILES selected archive entry is not a regular file');
        await rename(stagedFile, destination.target);
        promoted.push(destination.target);
      }
      for (const executable of executables) {
        const info = await lstat(executable.target);
        if (info.isSymbolicLink() || !info.isFile()) throw new Error('Forge EXTRACT_FILES executable target must be a managed regular file');
        await chmod(executable.target, info.mode | 0o111);
      }
      return {
        task, archive: archiveRaw, extracted: promoted.length, skipped,
        outputs: promoted.map(target => path.relative(root, target).split(path.sep).join('/')),
        executableFiles: execRaw, thirdPartyCodeExecuted: false
      };
    } catch (error) {
      for (const target of promoted.reverse()) await rm(target, { force: true }).catch(() => {});
      throw error;
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  } else if (task === 'BUNDLER_EXTRACT') {
    const inputRaw = parseFlag(args, '--input');
    const outputRaw = parseFlag(args, '--output');
    const jarOnly = args.includes('--jar-only');
    const all = args.includes('--all');
    const libraries = args.includes('--libraries');
    if (Number(jarOnly) + Number(all) + Number(libraries) !== 1 || !jarOnly) {
      throw new Error('Forge BUNDLER_EXTRACT currently supports the safe --jar-only mode only');
    }
    const input = resolveManagedPath(root, inputRaw);
    const output = resolveManagedPath(root, outputRaw);
    if (input.target === output.target) throw new Error('Forge BUNDLER_EXTRACT input and output must be different files');
    const inputInfo = await lstat(input.target);
    if (inputInfo.isSymbolicLink() || !inputInfo.isFile() || inputInfo.size > 256 * 1024 * 1024) {
      throw new Error('Forge BUNDLER_EXTRACT input must be a managed regular bundle ZIP file');
    }
    const staging = await mkdtemp(path.join(root, '.vyre-bundler-extract-'));
    try {
      const metadataDir = path.join(staging, 'metadata');
      await extractNativeArchive({
        archivePath: input.target,
        outputDirectory: metadataDir,
        includes: ['META-INF/MANIFEST.MF', 'META-INF/versions.list'],
        maxArchiveBytes: 256 * 1024 * 1024
      });
      const manifestPath = path.join(metadataDir, 'META-INF', 'MANIFEST.MF');
      const listPath = path.join(metadataDir, 'META-INF', 'versions.list');
      const manifestInfo = await lstat(manifestPath).catch(() => null);
      const listInfo = await lstat(listPath).catch(() => null);
      if (!manifestInfo?.isFile() || manifestInfo.isSymbolicLink() || manifestInfo.size > 64 * 1024 ||
          !listInfo?.isFile() || listInfo.isSymbolicLink() || listInfo.size > 1024 * 1024) {
        throw new Error('Forge BUNDLER_EXTRACT bundle is missing valid manifest or versions.list metadata');
      }
      const manifest = await readFile(manifestPath, 'utf8');
      const format = manifest.split(/\\r?\\n/).find(line => /^Bundler-Format:/i.test(line));
      if (!format || format.split(':').slice(1).join(':').trim() !== '1.0') {
        throw new Error('Forge BUNDLER_EXTRACT only supports Bundler-Format 1.0');
      }
      const rows = (await readFile(listPath, 'utf8')).split(/\\r?\\n/).filter(Boolean);
      if (!rows.length || rows.length > 1000) throw new Error('Forge BUNDLER_EXTRACT versions.list is empty or too large');
      const entries = rows.map(line => {
        const fields = line.split('\\t');
        if (fields.length !== 3 || !/^[a-f0-9]{64}$/i.test(fields[0]) ||
            !/^[A-Za-z0-9_.+-]{1,256}$/.test(fields[1])) {
          throw new Error('Forge BUNDLER_EXTRACT contains an invalid versions.list row');
        }
        const archivePath = fields[2];
        if (!archivePath || archivePath.length > 1024 || archivePath.includes('\\\\') ||
            archivePath.startsWith('/') || /^[a-z]:/i.test(archivePath) ||
            archivePath.split('/').some(part => !part || part === '.' || part === '..')) {
          throw new Error('Forge BUNDLER_EXTRACT contains an unsafe bundled JAR path');
        }
        return { hash: fields[0].toLowerCase(), id: fields[1], archivePath };
      });
      const jars = entries.filter(entry => entry.archivePath.endsWith('.jar'));
      if (!jars.length) throw new Error('Forge BUNDLER_EXTRACT could not find the main version JAR');
      if (jars.length !== 1) throw new Error('Forge BUNDLER_EXTRACT found ambiguous main version JAR entries');
      const selected = jars[0];
      const jarDir = path.join(staging, 'selected');
      const extracted = await extractNativeArchive({
        archivePath: input.target,
        outputDirectory: jarDir,
        includes: ['META-INF/versions/' + selected.archivePath],
        maxArchiveBytes: 256 * 1024 * 1024
      });
      if (extracted.extracted !== 1) throw new Error('Forge BUNDLER_EXTRACT selected version JAR is missing from the bundle');
      const stagedJar = path.join(jarDir, 'META-INF', 'versions', ...selected.archivePath.split('/'));
      const stagedInfo = await lstat(stagedJar);
      if (stagedInfo.isSymbolicLink() || !stagedInfo.isFile() || stagedInfo.size < 1 || stagedInfo.size > 128 * 1024 * 1024) {
        throw new Error('Forge BUNDLER_EXTRACT selected version JAR is not a valid regular file');
      }
      const digest = createHash('sha256').update(await readFile(stagedJar)).digest('hex');
      if (digest !== selected.hash) throw new Error('Forge BUNDLER_EXTRACT selected version JAR SHA-256 verification failed');
      try {
        const existing = await lstat(output.target);
        if (existing.isSymbolicLink() || !existing.isFile()) throw new Error('Forge BUNDLER_EXTRACT output is not a regular file');
        const existingDigest = createHash('sha256').update(await readFile(output.target)).digest('hex');
        if (existingDigest === selected.hash) {
          return { task, input: inputRaw, output: outputRaw, bundledVersion: selected.id, sha256: digest, alreadyPresent: true, thirdPartyCodeExecuted: false };
        }
        throw new Error('Forge BUNDLER_EXTRACT refuses to overwrite an existing output');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await createManagedDirectories(root, output.parts.slice(0, -1));
      await link(stagedJar, output.target);
      return { task, input: inputRaw, output: outputRaw, bundledVersion: selected.id, size: stagedInfo.size, sha256: digest, alreadyPresent: false, thirdPartyCodeExecuted: false };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  } else if (task === 'DOWNLOAD_MOJMAPS') {
    const version = parseFlag(args, '--version');
    const side = parseFlag(args, '--side');
    const outputRaw = parseFlag(args, '--output');
    if (!/^[0-9]+\.[0-9]+(?:\.[0-9]+)?(?:-pre[0-9]+)?(?:-rc[0-9]+)?$/.test(version) ||
        !['client', 'server'].includes(side)) {
      throw new Error('Forge DOWNLOAD_MOJMAPS requires a valid Minecraft version and client/server side');
    }
    if (typeof fetchImpl !== 'function') throw new Error('Secure Mojang metadata fetch is unavailable');
    const output = resolveManagedPath(root, outputRaw);
    const fetchOfficial = async (url, allowedHosts, maxBytes, label) => {
      const requested = new URL(url);
      if (requested.protocol !== 'https:' || !allowedHosts.includes(requested.hostname) ||
          requested.username || requested.password || requested.port) {
        throw new Error('Forge DOWNLOAD_MOJMAPS rejected untrusted ' + label + ' URL');
      }
      const response = await fetchImpl(requested.href, { redirect: 'follow' });
      if (!response?.ok) throw new Error('Forge DOWNLOAD_MOJMAPS could not fetch ' + label);
      const finalUrl = new URL(response.url || requested.href);
      if (finalUrl.protocol !== 'https:' || !allowedHosts.includes(finalUrl.hostname) ||
          finalUrl.username || finalUrl.password || finalUrl.port) {
        throw new Error('Forge DOWNLOAD_MOJMAPS rejected redirected ' + label + ' URL');
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > maxBytes) throw new Error('Forge DOWNLOAD_MOJMAPS ' + label + ' exceeds size limits');
      return bytes;
    };
    const manifestBytes = await fetchOfficial(
      'https://launchermeta.mojang.com/mc/game/version_manifest.json',
      ['launchermeta.mojang.com'], 16 * 1024 * 1024, 'version manifest'
    );
    const manifest = JSON.parse(manifestBytes.toString('utf8'));
    if (!Array.isArray(manifest.versions) || manifest.versions.length > 10000) {
      throw new Error('Forge DOWNLOAD_MOJMAPS received an invalid version manifest');
    }
    const versionEntry = manifest.versions.find(item => item?.id === version);
    if (!versionEntry || typeof versionEntry.url !== 'string') {
      throw new Error('Forge DOWNLOAD_MOJMAPS requires a valid Minecraft version present in the official manifest');
    }
    const versionBytes = await fetchOfficial(
      versionEntry.url, ['launchermeta.mojang.com', 'piston-meta.mojang.com'], 16 * 1024 * 1024, 'version metadata'
    );
    const metadata = JSON.parse(versionBytes.toString('utf8'));
    if (metadata?.id !== version) throw new Error('Forge DOWNLOAD_MOJMAPS version metadata identity mismatch');
    const mapping = metadata?.downloads?.[side + '_mappings'];
    if (!mapping || typeof mapping.url !== 'string' ||
        !Number.isSafeInteger(mapping.size) || mapping.size < 1 || mapping.size > 64 * 1024 * 1024 ||
        typeof mapping.sha1 !== 'string' || !/^[a-f0-9]{40}$/i.test(mapping.sha1)) {
      throw new Error('Forge DOWNLOAD_MOJMAPS mapping metadata is missing valid SHA-1/size information');
    }
    const mappingBytes = await fetchOfficial(
      mapping.url, ['launcher.mojang.com', 'piston-data.mojang.com'], 64 * 1024 * 1024, side + ' mappings'
    );
    const digest = createHash('sha1').update(mappingBytes).digest('hex');
    if (mappingBytes.length !== mapping.size || digest.toLowerCase() !== mapping.sha1.toLowerCase()) {
      throw new Error('Forge DOWNLOAD_MOJMAPS mapping size or SHA-1 verification failed');
    }
    await createManagedDirectories(root, output.parts.slice(0, -1));
    try {
      await lstat(output.target);
      throw new Error('Forge DOWNLOAD_MOJMAPS refuses to overwrite an existing output');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const staging = await mkdtemp(path.join(root, '.vyre-mojmaps-'));
    const stagedFile = path.join(staging, 'mappings.txt');
    try {
      await writeFile(stagedFile, mappingBytes, { flag: 'wx', mode: 0o600 });
      const stagedInfo = await lstat(stagedFile);
      if (stagedInfo.isSymbolicLink() || !stagedInfo.isFile() || stagedInfo.size !== mapping.size) {
        throw new Error('Forge DOWNLOAD_MOJMAPS staged output failed validation');
      }
      await link(stagedFile, output.target);
      await rm(stagedFile, { force: true });
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
    return {
      task, version, side, output: outputRaw, size: mappingBytes.length,
      sha1: digest, source: 'official-mojang', thirdPartyCodeExecuted: false
    };
  } else if (task === 'MCP_DATA') {
    const inputRaw = parseFlag(args, '--input');
    const outputRaw = parseFlag(args, '--output');
    const key = parseFlag(args, '--key');
    if (!/^[A-Za-z0-9_.-]{1,256}$/.test(key) || key.split('.').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Unsafe Forge MCP_DATA config key');
    }
    const input = resolveManagedPath(root, inputRaw);
    const output = resolveManagedPath(root, outputRaw);
    if (input.target === output.target) throw new Error('Forge MCP_DATA input and output must be different files');
    const inputInfo = await lstat(input.target);
    if (inputInfo.isSymbolicLink() || !inputInfo.isFile() || inputInfo.size > 256 * 1024 * 1024) {
      throw new Error('Forge MCP_DATA input must be a managed regular ZIP file');
    }
    const staging = await mkdtemp(path.join(root, '.vyre-mcp-data-'));
    try {
      const configDir = path.join(staging, 'config');
      await extractNativeArchive({ archivePath: input.target, outputDirectory: configDir, includes: ['config.json'], maxArchiveBytes: 256 * 1024 * 1024 });
      const config = JSON.parse(await readFile(path.join(configDir, 'config.json'), 'utf8'));
      let value = config?.data;
      for (const part of key.split('.')) value = value && typeof value === 'object' && !Array.isArray(value) ? value[part] : undefined;
      if (typeof value !== 'string' || !value) {
        throw new Error('Forge MCP_DATA key must resolve to a ZIP file or directory entry');
      }
      const selected = value;
      const directoryValue = selected.endsWith('/');
      const selectedPath = directoryValue ? selected.slice(0, -1) : selected;
      if (!selectedPath || selectedPath.includes('\\\\') || selectedPath.startsWith('/') || /^[a-z]:/i.test(selectedPath) || selectedPath.split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('Unsafe Forge MCP_DATA ZIP entry path');
      }
      const extractedDir = path.join(staging, 'selected');
      const extracted = await extractNativeArchive({
        archivePath: input.target,
        outputDirectory: extractedDir,
        ...(directoryValue ? { includePrefixes: [selectedPath] } : { includes: [selectedPath] }),
        maxArchiveBytes: 256 * 1024 * 1024
      });
      if (!directoryValue && extracted.extracted !== 1) throw new Error('Forge MCP_DATA archive is missing the selected file entry');
      try {
        await lstat(output.target);
        throw new Error('Forge MCP_DATA refuses to overwrite an existing output path');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (directoryValue) {
        const files = extracted.files.filter(file => file.path.startsWith(selectedPath + '/'));
        if (files.length === 0) throw new Error('Forge MCP_DATA selected directory contains no files');
        await createManagedDirectories(root, output.parts.slice(0, -1));
        const stagedDirectory = path.join(extractedDir, ...selectedPath.split('/'));
        const stagedInfo = await lstat(stagedDirectory);
        if (stagedInfo.isSymbolicLink() || !stagedInfo.isDirectory()) {
          throw new Error('Forge MCP_DATA staged directory is not a safe directory');
        }
        await rename(stagedDirectory, output.target);
      } else {
        await createManagedDirectories(root, output.parts.slice(0, -1));
        await rename(path.join(extractedDir, ...selectedPath.split('/')), output.target);
      }
      return { task, input: inputRaw, output: outputRaw, key, extractedEntry: selected, extractedFiles: extracted.extracted, executable: false, thirdPartyCodeExecuted: false };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  } else throw new Error('Forge processor task is not implemented by a VYRE built-in handler: ' + task);

  const { target, parts } = resolveManagedPath(root, rawPath);
  const directoryParts = task === 'CREATE_PARENTS' ? parts.slice(0, -1) : parts;
  if (directoryParts.length) await createManagedDirectories(root, directoryParts);
  if (task === 'CREATE_DIR') {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error('Forge CREATE_DIR target is not a safe directory');
    }
  }
  return { task, path: rawPath, createdOrPresent: true, executable: false, thirdPartyCodeExecuted: false };
}
