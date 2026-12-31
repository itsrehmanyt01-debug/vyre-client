// RAM values are recommendations, not proof that a runtime has applied JVM flags.
export const RAM_DEVICE_PROFILES = [
 {id:'2gb',label:'2 GB',deviceRamMb:2048,gameRamMb:768,note:'Low-memory settings; close background apps.'},
 {id:'3gb',label:'3 GB',deviceRamMb:3072,gameRamMb:1024,note:'Conservative allocation for entry-level devices.'},
 {id:'4gb',label:'4 GB',deviceRamMb:4096,gameRamMb:1536,note:'Balanced allocation for modest devices.'},
 {id:'6gb',label:'6 GB',deviceRamMb:6144,gameRamMb:2048,note:'Balanced allocation with room for the operating system.'},
 {id:'8gb',label:'8 GB',deviceRamMb:8192,gameRamMb:3072,note:'Higher allocation for larger modpacks; avoid starving the OS.'}
];
export function getRamDeviceProfile(deviceRamMb){
 const ram=Number(deviceRamMb);
 if(!Number.isFinite(ram)||ram<1024)throw new Error('Device RAM must be at least 1 GB');
 return [...RAM_DEVICE_PROFILES].reverse().find(profile=>ram>=profile.deviceRamMb)||RAM_DEVICE_PROFILES[0];
}
export function getRamProfileById(id){const profile=RAM_DEVICE_PROFILES.find(item=>item.id===id);if(!profile)throw new Error('Unknown RAM profile');return {...profile};}
