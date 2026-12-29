import { getMinecraftManifest, getMinecraftVersion } from './mojang.js';

const defaultFetchParent = async id => {
  const manifest = await getMinecraftManifest();
  return getMinecraftVersion(id, manifest);
};

function mergeObjects(parent = {}, child = {}) {
  return { ...parent, ...child };
}

function mergeVersion(parent, child) {
  const libraries = new Map();
  for (const library of [...(parent.libraries || []), ...(child.libraries || [])]) {
    const key = library?.name || JSON.stringify(library);
    libraries.set(key, library);
  }

  const parentArguments = parent.arguments || {};
  const childArguments = child.arguments || {};
  const argumentsObject = { ...parentArguments, ...childArguments };
  for (const key of ['game', 'jvm']) {
    if (Array.isArray(parentArguments[key]) || Array.isArray(childArguments[key])) {
      argumentsObject[key] = [
        ...(Array.isArray(parentArguments[key]) ? parentArguments[key] : []),
        ...(Array.isArray(childArguments[key]) ? childArguments[key] : [])
      ];
    }
  }

  return {
    ...parent,
    ...child,
    downloads: mergeObjects(parent.downloads, child.downloads),
    assetIndex: child.assetIndex || parent.assetIndex,
    javaVersion: child.javaVersion || parent.javaVersion,
    logging: child.logging || parent.logging,
    libraries: [...libraries.values()],
    arguments: argumentsObject,
    minecraftArguments: child.minecraftArguments ?? parent.minecraftArguments
  };
}

/**
 * Resolve Mojang's inheritsFrom chain into one launch-ready metadata object.
 * fetchParent receives a version ID and must return that version's raw metadata.
 */
export async function resolveMinecraftVersion(metadata, fetchParent = defaultFetchParent) {
  if (!metadata || typeof metadata !== 'object' || !metadata.id) {
    throw new Error('A valid Minecraft version metadata object is required');
  }

  const visited = new Set();
  const chain = [];

  async function visit(current) {
    if (!current || typeof current !== 'object' || !current.id) {
      throw new Error('Invalid parent Minecraft version metadata');
    }
    if (visited.has(current.id)) {
      throw new Error(`Circular Minecraft version inheritance: ${current.id}`);
    }
    visited.add(current.id);

    if (current.inheritsFrom) {
      if (typeof current.inheritsFrom !== 'string' || !current.inheritsFrom.trim()) {
        throw new Error('Invalid inheritsFrom version ID');
      }
      const parent = await fetchParent(current.inheritsFrom);
      if (!parent || parent.id !== current.inheritsFrom) {
        throw new Error(`Minecraft parent version not found: ${current.inheritsFrom}`);
      }
      const resolvedParent = await visit(parent);
      chain.push(mergeVersion(resolvedParent, current));
    } else {
      chain.push(current);
    }
  }

  await visit(metadata);
  return chain[chain.length - 1];
}
