import { isMojangLibraryAllowed } from './mojang.js';

const OS_NAMES = { windows: 'windows', win32: 'windows', linux: 'linux', darwin: 'osx', macos: 'osx' };

function targetPlatform(platform = {}) {
  const os = OS_NAMES[String(platform.os || '').toLowerCase()];
  if (!os) throw new Error('A supported target OS is required to build Minecraft launch arguments');
  const arch = String(platform.arch || 'x64').toLowerCase();
  if (!['x64', 'x86', 'arm64'].includes(arch)) throw new Error('Unsupported target architecture');
  return { ...platform, os, arch };
}

function safeToken(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing required launch value: ${name}`);
  return value;
}

function tokenizeLegacyArguments(value) {
  const result = [];
  const pattern = /"([^"]*)"|'([^']*)'|\S+/g;
  let match;
  while ((match = pattern.exec(value)) !== null) result.push(match[1] ?? match[2] ?? match[0]);
  return result;
}

function featureRulesMatch(rules, platform, features) {
  if (!Array.isArray(rules) || !rules.length) return true;
  let allowed = false;
  for (const rule of rules) {
    if (!rule || !['allow', 'disallow'].includes(rule.action)) continue;
    if (!isMojangLibraryAllowed({ rules: [rule] }, platform)) continue;
    const required = rule.features || {};
    if (Object.entries(required).some(([key, value]) => features[key] !== value)) continue;
    allowed = rule.action === 'allow';
  }
  return allowed;
}

function expandArgumentValue(value, placeholders) {
  const values = Array.isArray(value) ? value : [value];
  return values.map(item => {
    if (typeof item !== 'string') throw new Error('Minecraft launch arguments must resolve to strings');
    return item.replace(/\$\{([^}]+)\}/g, (token, key) => {
      if (!(key in placeholders)) throw new Error(`Missing Minecraft launch placeholder: ${key}`);
      return String(placeholders[key]);
    });
  });
}

function resolveArgumentList(entries, platform, features, placeholders) {
  const result = [];
  for (const entry of entries || []) {
    if (typeof entry === 'string') {
      result.push(...expandArgumentValue(entry, placeholders));
      continue;
    }
    if (!entry || typeof entry !== 'object' || !featureRulesMatch(entry.rules, platform, features)) continue;
    result.push(...expandArgumentValue(entry.value, placeholders));
  }
  return result;
}

/**
 * Build a shell-free JVM/game argument vector and classpath from resolved Mojang metadata.
 * Paths are supplied by the native host; this function never starts a process.
 */
export function createMinecraftLaunchConfig(metadata, options = {}) {
  if (!metadata || typeof metadata !== 'object' || !metadata.id) {
    throw new Error('Resolved Minecraft version metadata is required');
  }
  const platform = targetPlatform(options.platform);
  const gameDirectory = safeToken(options.gameDirectory, 'gameDirectory');
  const assetsDirectory = safeToken(options.assetsDirectory, 'assetsDirectory');
  const nativesDirectory = safeToken(options.nativesDirectory, 'nativesDirectory');
  const clientJar = safeToken(options.clientJar, 'clientJar');
  const librariesDirectory = safeToken(options.librariesDirectory, 'librariesDirectory');
  const javaExecutable = safeToken(options.javaExecutable, 'javaExecutable');
  const separator = platform.os === 'windows' ? ';' : ':';
  const libraries = [];

  for (const library of metadata.libraries || []) {
    if (!library || !isMojangLibraryAllowed(library, platform)) continue;
    const artifact = library.downloads?.artifact;
    if (artifact?.path) {
      if (artifact.path.startsWith('/') || artifact.path.includes('\\') || artifact.path.split('/').includes('..')) {
        throw new Error(`Unsafe Minecraft library path: ${artifact.path}`);
      }
      libraries.push(`${librariesDirectory}/${artifact.path}`);
    }
  }
  const classpath = [...new Set([...libraries, clientJar])].join(separator);
  if (!classpath) throw new Error('Minecraft classpath is empty');

  const placeholders = {
    auth_player_name: safeToken(options.playerName, 'playerName'),
    version_name: metadata.id,
    game_directory: gameDirectory,
    assets_root: assetsDirectory,
    assets_index_name: metadata.assetIndex?.id || options.assetIndex || metadata.assets || 'legacy',
    auth_uuid: safeToken(options.uuid, 'uuid'),
    auth_access_token: safeToken(options.accessToken, 'accessToken'),
    clientid: options.clientId || '',
    auth_xuid: options.xuid || '',
    user_type: options.userType || 'msa',
    version_type: options.versionType || metadata.type || 'release',
    natives_directory: nativesDirectory,
    launcher_name: options.launcherName || 'VYRE',
    launcher_version: options.launcherVersion || '0.1.0',
    library_directory: librariesDirectory,
    classpath: classpath,
    classpath_separator: separator,
    auth_session: options.accessToken,
    user_properties: JSON.stringify(options.userProperties ?? {})
  };
  if (options.resolutionWidth) placeholders.resolution_width = String(options.resolutionWidth);
  if (options.resolutionHeight) placeholders.resolution_height = String(options.resolutionHeight);

  const features = options.features || {};
  const modernGameArgs = resolveArgumentList(metadata.arguments?.game, platform, features, placeholders);
  const legacyGameArgs = metadata.minecraftArguments
    ? tokenizeLegacyArguments(metadata.minecraftArguments).flatMap(arg => expandArgumentValue(arg, placeholders))
    : [];
  const gameArgs = metadata.arguments?.game ? [...legacyGameArgs, ...modernGameArgs] : legacyGameArgs;
  const jvmArgs = resolveArgumentList(metadata.arguments?.jvm, platform, features, placeholders);
  const hasClasspathArgument = jvmArgs.some((argument, index) =>
    (argument === '-cp' || argument === '-classpath') && index < jvmArgs.length - 1
  );
  const args = [
    ...jvmArgs,
    `-Djava.library.path=${nativesDirectory}`,
    ...(hasClasspathArgument ? [] : ['-cp', classpath]),
    safeToken(metadata.mainClass, 'mainClass'),
    ...gameArgs
  ];

  return {
    javaExecutable,
    args,
    classpath,
    gameArgs,
    jvmArgs,
    mainClass: metadata.mainClass,
    platform,
    warnings: ['This creates an argument vector only; the native host must launch Java without a shell and manage process output and exit status.']
  };
}
