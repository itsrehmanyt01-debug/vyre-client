const NEOFORGE_API='https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/';
const NEOFORGE_MAVEN='https://maven.neoforged.net/releases/';

function validateGameVersion(value){
  if(typeof value!=='string'||!/^1\.\d+(?:\.\d+)?$/.test(value))throw new Error('Invalid Minecraft version');
  return value;
}
function validateLoaderVersion(value){
  if(typeof value!=='string'||value.length>100||!/^[0-9][A-Za-z0-9.+_-]*$/.test(value))throw new Error('Invalid NeoForge version');
  return value;
}
function artifactFor(game){return game==='1.20.1'?'forge':'neoforge';}
function checkResponse(response,label,origin){
  if(!response.ok)throw new Error(label+' request failed ('+response.status+')');
  if(response.url){const url=new URL(response.url);if(url.protocol!=='https:'||url.origin!==origin)throw new Error(label+' redirected to an unexpected origin');}
}
function readVersionList(payload){
  if(Array.isArray(payload))return payload;
  if(payload&&Array.isArray(payload.versions))return payload.versions;
  if(payload&&Array.isArray(payload.items))return payload.items;
  throw new Error('Invalid official NeoForge Maven version catalogue');
}
export async function getNeoForgeVersions(minecraftVersion,{fetchImpl=fetch,signal}={}){
  const game=validateGameVersion(minecraftVersion),artifact=artifactFor(game);
  const url=NEOFORGE_API+artifact;
  const response=await fetchImpl(url,{signal,headers:{Accept:'application/json'}});
  checkResponse(response,'NeoForge version catalogue',new URL(url).origin);
  const values=readVersionList(await response.json());
  const prefix=game==='1.20.1'?'1.20.1-':game.split('.').slice(1).join('.')+'.';
  const seen=new Set();
  return values.filter(value=>typeof value==='string'&&value.startsWith(prefix)&&!seen.has(value)&&seen.add(value))
    .map(version=>({gameVersion:game,neoForgeVersion:validateLoaderVersion(version),artifact,channel:/-(?:alpha|beta|rc)/i.test(version)?'preview':'release'}))
    .reverse();
}
export function createNeoForgeInstallerDescriptor(minecraftVersion,neoForgeVersion){
  const game=validateGameVersion(minecraftVersion),version=validateLoaderVersion(neoForgeVersion),artifact=artifactFor(game);
  const filename=artifact+'-'+version+'-installer.jar';
  const url=new URL('net/neoforged/'+artifact+'/'+version+'/'+filename,NEOFORGE_MAVEN).href;
  return {gameVersion:game,neoForgeVersion:version,artifact,filename,url,sha1Url:url+'.sha1',source:'official-neoforge-maven'};
}
export async function resolveNeoForgeInstallerIntegrity(minecraftVersion,neoForgeVersion,{fetchImpl=fetch,signal}={}){
  const descriptor=createNeoForgeInstallerDescriptor(minecraftVersion,neoForgeVersion);
  const [head,checksum]=await Promise.all([
    fetchImpl(descriptor.url,{method:'HEAD',signal}),
    fetchImpl(descriptor.sha1Url,{signal,headers:{Accept:'text/plain'}})
  ]);
  const origin=new URL(descriptor.url).origin;
  checkResponse(head,'NeoForge installer',origin);checkResponse(checksum,'NeoForge checksum',origin);
  const raw=head.headers?.get?.('content-length'),size=raw&&/^\d+$/.test(raw)?Number(raw):NaN;
  if(!Number.isSafeInteger(size)||size<=0)throw new Error('NeoForge installer is missing an exact positive content length');
  const match=(await checksum.text()).trim().match(/^([a-f0-9]{40})(?:\s+\*?[^\s]+)?$/i);
  if(!match)throw new Error('NeoForge installer has an invalid SHA-1 sidecar');
  return {...descriptor,size,sha1:match[1].toLowerCase(),verifiedMetadata:true};
}
export function createNeoForgeInstallerFilePlan(integrity,{instanceId}={}){
  if(!integrity||integrity.verifiedMetadata!==true||typeof instanceId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(instanceId))throw new Error('A verified NeoForge installer and managed instance are required');
  const expected=createNeoForgeInstallerDescriptor(integrity.gameVersion,integrity.neoForgeVersion);
  if(integrity.url!==expected.url||integrity.filename!==expected.filename||! /^[a-f0-9]{40}$/i.test(integrity.sha1||'')||!Number.isSafeInteger(integrity.size)||integrity.size<=0)throw new Error('NeoForge installer descriptor does not match the selected official build');
  const url=new URL(integrity.url);
  if(url.origin!=='https://maven.neoforged.net'||url.username||url.password||url.search||url.hash)throw new Error('NeoForge installer URL is not on the official Maven origin');
  return {instanceId,gameVersion:integrity.gameVersion,files:[{type:'file',path:'neoforge-installers/'+expected.filename,url:expected.url,sha1:integrity.sha1.toLowerCase(),size:integrity.size}]};
}
const MAIN_CLASSES=new Set(['cpw.mods.bootstraplauncher.BootstrapLauncher','cpw.mods.modlauncher.Launcher','net.minecraft.launchwrapper.Launch']);
function validCoordinate(value){
  if(typeof value!=='string'||value.length>300)return false;
  const parts=value.split(':');return parts.length>=3&&parts.length<=4&&parts.every(part=>part&&part!=='.'&&part!=='..'&&/^[A-Za-z0-9_.+-]+$/.test(part));
}
function normalizeNeoForgeProcessorData(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid NeoForge processor data map');
 const entries=Object.entries(data);if(entries.length>200)throw new Error('NeoForge processor data map is too large');
 const normalized={};
 for(const [key,raw] of entries){
  if(!/^[A-Z][A-Z0-9_]{0,63}$/.test(key))throw new Error('Invalid NeoForge processor data key');
  let side='client',value=raw;
  if(Array.isArray(raw)){if(raw.length!==2||!['client','server'].includes(raw[0]))throw new Error('Invalid NeoForge processor data entry: '+key);[side,value]=raw;}
  if(typeof value!=='string'||value.length>4096||value.includes('\0'))throw new Error('Invalid NeoForge processor data value: '+key);
  normalized[key]={side,value};
 }
 return normalized;
}
export function parseNeoForgeInstallerProfile({installProfile,versionMetadata,gameVersion,neoForgeVersion}={}){
 const game=validateGameVersion(gameVersion),version=validateLoaderVersion(neoForgeVersion);
 if(!installProfile||typeof installProfile!=='object'||Array.isArray(installProfile))throw new Error('NeoForge install_profile.json is required');
 const profileMinecraft=installProfile.minecraft??installProfile.install?.minecraft;
 if(profileMinecraft!==game)throw new Error('NeoForge installer targets a different Minecraft version');
 const metadata=installProfile.versionInfo&&typeof installProfile.versionInfo==='object'?installProfile.versionInfo:versionMetadata;
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))throw new Error('NeoForge version.json is required');
 if(metadata.inheritsFrom!==game)throw new Error('NeoForge version metadata does not inherit the selected Minecraft version');
 if(!MAIN_CLASSES.has(metadata.mainClass))throw new Error('NeoForge version metadata has an unsupported client main class');
 if(typeof metadata.id!=='string'||(!metadata.id.toLowerCase().includes('neoforge')&&!metadata.id.toLowerCase().includes('forge'))||!metadata.id.includes(version))throw new Error('NeoForge version metadata ID does not match the selected loader build');
 if(!Array.isArray(metadata.libraries)||metadata.libraries.length>1000)throw new Error('NeoForge version metadata library list is missing or too large');
 const paths=new Set();
 const libraries=metadata.libraries.map(library=>{
  if(!library||typeof library!=='object'||Array.isArray(library)||!validCoordinate(library.name))throw new Error('Invalid NeoForge library coordinate');
  const artifact=library.downloads?.artifact;
  if(!artifact||typeof artifact.path!=='string'||typeof artifact.url!=='string'||artifact.path.length>1024||artifact.path.startsWith('/')||artifact.path.includes('\\')||artifact.path.split('/').some(part=>!part||part==='.'||part==='..')||!/^[a-f0-9]{40}$/i.test(artifact.sha1||'')||!Number.isSafeInteger(artifact.size)||artifact.size<=0)throw new Error('Invalid NeoForge library integrity metadata: '+library.name);
  let url;try{url=new URL(artifact.url)}catch{throw new Error('Invalid NeoForge library integrity metadata: '+library.name)}
  if(url.protocol!=='https:'||url.origin!=='https://maven.neoforged.net'||url.username||url.password||url.search||url.hash||!url.pathname.startsWith('/releases/')||url.pathname.slice('/releases/'.length)!==artifact.path)throw new Error('Invalid NeoForge library integrity metadata: '+library.name);
  if(paths.has(artifact.path))throw new Error('Duplicate NeoForge library path: '+artifact.path);paths.add(artifact.path);
  return {coordinate:library.name,path:artifact.path,url:url.href,sha1:artifact.sha1.toLowerCase(),size:artifact.size};
 });
 const rawProcessorLibraries=installProfile.libraries??installProfile.install?.libraries??[];
 if(!Array.isArray(rawProcessorLibraries)||rawProcessorLibraries.length>200)throw new Error('Invalid NeoForge processor library catalogue');
 const processorLibraries=[],unresolvedProcessorLibraries=[],processorPaths=new Set();
 for(const library of rawProcessorLibraries){
  if(!library||typeof library!=='object'||Array.isArray(library)||!validCoordinate(library.name))throw new Error('Invalid NeoForge processor library entry');
  const artifact=library.downloads?.artifact;
  if(!artifact){unresolvedProcessorLibraries.push(library.name);continue;}
  if(typeof artifact.path!=='string'||typeof artifact.url!=='string'||artifact.path.length>1024||artifact.path.startsWith('/')||artifact.path.includes('\\')||artifact.path.split('/').some(part=>!part||part==='.'||part==='..')||!/^[a-f0-9]{40}$/i.test(artifact.sha1||'')||!Number.isSafeInteger(artifact.size)||artifact.size<=0)throw new Error('Invalid NeoForge processor library integrity metadata: '+library.name);
  let url;try{url=new URL(artifact.url)}catch{throw new Error('Invalid NeoForge processor library integrity metadata: '+library.name)}
  const expectedArtifactPath=url.hostname==='maven.neoforged.net'?'/releases/'+artifact.path:'/'+artifact.path;
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!['maven.neoforged.net','maven.minecraftforge.net'].includes(url.hostname)||url.pathname!==expectedArtifactPath)throw new Error('Invalid NeoForge processor library integrity metadata: '+library.name);
  if(processorPaths.has(artifact.path))throw new Error('Duplicate NeoForge processor library path: '+artifact.path);processorPaths.add(artifact.path);
  processorLibraries.push({coordinate:library.name,path:artifact.path,url:url.href,sha1:artifact.sha1.toLowerCase(),size:artifact.size});
 }
 const processors=installProfile.processors??installProfile.install?.processors??[];
 if(!Array.isArray(processors)||processors.length>200)throw new Error('Invalid NeoForge processor list');
 const normalizedProcessors=processors.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item)||!validCoordinate(item.jar))throw new Error('Invalid NeoForge processor entry');
  const sides=item.sides??['client','server'],classpath=item.classpath??[],args=item.args??[];
  if(!Array.isArray(sides)||!sides.length||sides.length>2||sides.some(side=>!['client','server'].includes(side))||new Set(sides).size!==sides.length||!Array.isArray(classpath)||classpath.length>200||classpath.some(value=>!validCoordinate(value))||!Array.isArray(args)||args.length>500||args.some(arg=>typeof arg!=='string'||arg.length>4096||arg.includes('\0')))throw new Error('Invalid NeoForge processor arguments, sides or classpath');
  return {jar:item.jar,sides:[...sides],classpath:[...classpath],args:[...args],executionEnabled:false};
 });
 const data=normalizeNeoForgeProcessorData(installProfile.data??installProfile.install?.data??{});
 return {gameVersion:game,neoForgeVersion:version,versionId:metadata.id,mainClass:metadata.mainClass,metadata,libraries,processorLibraries,unresolvedProcessorLibraries,processors:normalizedProcessors,data,requiresProcessors:normalizedProcessors.length>0,processorsExecuted:false,installProfileValidated:true};
}
