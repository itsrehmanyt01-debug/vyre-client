const NAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

export function validateProfileName(name) {
  const value = String(name ?? '').trim();
  if (!NAME_PATTERN.test(value)) {
    throw new Error('Minecraft names must be 3–16 characters using only letters, numbers and underscores.');
  }
  return value;
}

export function addOfflineProfile(profiles, name, id) {
  const cleanName = validateProfileName(name);
  if (!Array.isArray(profiles)) throw new Error('Profile list is invalid');
  if (profiles.some(profile => profile.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error('A profile with this name already exists.');
  }
  if (typeof id !== 'string' || !id) throw new Error('A profile ID is required');
  return [...profiles, { id, name: cleanName, type: 'offline', createdAt: new Date().toISOString() }];
}

export function removeOfflineProfile(profiles, id) {
  if (!Array.isArray(profiles)) return [];
  return profiles.filter(profile => profile.id !== id);
}

export function getActiveProfile(profiles, activeId) {
  if (!Array.isArray(profiles) || !profiles.length) return null;
  return profiles.find(profile => profile.id === activeId) || profiles[0];
}
