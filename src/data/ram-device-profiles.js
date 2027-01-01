// RAM values are recommendations, not proof that a runtime has applied JVM flags.
export const RAM_DEVICE_PROFILES = [
 {id:'2gb',label:'2 GB',deviceRamMb:2048,gameRamMb:768,renderDistance:4,simulationDistance:3,particles:'Minimal',graphics:'Fast',profile:'lowMemory',note:'Minimum render distance, minimal particles and fast graphics.'},
 {id:'3gb',label:'3 GB',deviceRamMb:3072,gameRamMb:1024,renderDistance:6,simulationDistance:4,particles:'Decreased',graphics:'Fast',profile:'lowMemory',note:'Low render distance with reduced particles and fast graphics.'},
 {id:'4gb',label:'4 GB',deviceRamMb:4096,gameRamMb:1536,renderDistance:8,simulationDistance:5,particles:'Decreased',graphics:'Fast',profile:'balanced',note:'Balanced render distance and reduced particles.'},
 {id:'6gb',label:'6 GB',deviceRamMb:6144,gameRamMb:2048,renderDistance:12,simulationDistance:6,particles:'All',graphics:'Fancy',profile:'balanced',note:'Higher view distance while leaving memory for the operating system.'},
 {id:'8gb',label:'8 GB',deviceRamMb:8192,gameRamMb:3072,renderDistance:16,simulationDistance:8,particles:'All',graphics:'Fancy',profile:'maxFps',note:'Higher view and simulation distance for capable devices; monitor thermals.'}
];
export function getRamDeviceProfile(deviceRamMb){
 const ram=Number(deviceRamMb);
 if(!Number.isFinite(ram)||ram<2048)throw new Error('Device RAM must be at least 2 GB');
 return [...RAM_DEVICE_PROFILES].reverse().find(profile=>ram>=profile.deviceRamMb)||RAM_DEVICE_PROFILES[0];
}
export function getRamProfileById(id){const profile=RAM_DEVICE_PROFILES.find(item=>item.id===id);if(!profile)throw new Error('Unknown RAM profile');return {...profile};}
