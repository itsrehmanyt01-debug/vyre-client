/**
 * Minecraft Java compatibility policy.
 *
 * Prefer Mojang's per-version javaVersion metadata. The fallback table is only
 * for older metadata that predates the javaVersion field; it is not a list of
 * Java versions that are guaranteed to be downloadable on every platform.
 */
export const JAVA_RUNTIME_MAJOR_OPTIONS = Object.freeze([8, 16, 17, 21, 25, 26, 27]);

function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3] || 0) };
}

export function resolveMinecraftJavaRequirement(versionMetadata) {
  const declaredMetadata = versionMetadata?.javaVersion;
  if (declaredMetadata !== undefined && declaredMetadata !== null) {
    const declared = declaredMetadata?.majorVersion;
    if (!Number.isInteger(declared) || declared < 8 || declared > 99) {
      throw new Error('No safe Java compatibility fallback: Minecraft metadata contains an invalid Java runtime requirement');
    }
    return { majorVersion: declared, source: 'mojang-metadata' };
  }

  const version = parseVersion(versionMetadata?.id || versionMetadata?.version);
  if (!version) throw new Error('Minecraft version metadata does not declare a Java requirement and its version is unknown');

  if (version.major === 26 && version.minor >= 1) {
    return { majorVersion: 25, source: 'compatibility-fallback' };
  }
  if (version.major === 1 && version.minor >= 20 && (version.minor > 20 || version.patch >= 5)) {
    return { majorVersion: 21, source: 'compatibility-fallback' };
  }
  if (version.major === 1 && version.minor >= 18 && version.minor <= 20) {
    return { majorVersion: 17, source: 'compatibility-fallback' };
  }
  if (version.major === 1 && version.minor === 17) {
    return { majorVersion: 16, source: 'compatibility-fallback' };
  }
  if (version.major === 1 && version.minor >= 12 && version.minor <= 16) {
    return { majorVersion: 8, source: 'compatibility-fallback' };
  }

  throw new Error('No safe Java compatibility fallback exists for this Minecraft version; use official version metadata');
}
