const BASE=(import.meta.env?.VITE_CURSEFORGE_PROXY||'').replace(/\/$/,'');
export const CURSEFORGE_PROXY_CONFIGURED=Boolean(BASE);
async function request(path){if(!BASE)throw new Error('CurseForge proxy URL is not configured. Deploy the Worker and set VITE_CURSEFORGE_PROXY.');const response=await fetch(BASE+path,{headers:{Accept:'application/json'}});if(!response.ok){const detail=await response.text().catch(()=> '');throw new Error('CurseForge proxy error '+response.status+': '+detail.slice(0,180));}return response.json();}
export async function searchCurseForge({searchFilter='',classId=6,gameVersion='',pageSize=18,index=0,modLoaderType=0}={}){const p=new URLSearchParams({gameId:'432',classId:String(classId),pageSize:String(pageSize),index:String(index)});if(searchFilter)p.set('searchFilter',searchFilter);if(gameVersion)p.set('gameVersion',gameVersion);if(modLoaderType)p.set('modLoaderType',String(modLoaderType));return request('/v1/search?'+p.toString());}
export async function getCurseForgeFiles(modId,{gameVersion,pageSize=20,index=0,modLoaderType=0}={}){const p=new URLSearchParams({pageSize:String(pageSize),index:String(index)});if(gameVersion)p.set('gameVersion',gameVersion);if(modLoaderType)p.set('modLoaderType',String(modLoaderType));return request('/v1/mods/'+encodeURIComponent(modId)+'/files?'+p.toString());}

const CURSEFORGE_LOADERS={Vanilla:0,Forge:1,Fabric:4,Quilt:5,NeoForge:6,OptiFine:0};
export function createCurseForgeInstallFile(file,{gameVersion,loader}={}){
  const hash=file?.hashes?.find(item=>item.algo===1);
  if(!file||typeof file.fileName!=='string'||!file.fileName||file.fileName!==file.fileName.split(/[\\\\/]/).pop()||file.fileName.startsWith('.')||/[\\\\/:\\0]/.test(file.fileName))
    throw new Error('CurseForge returned an unsafe filename');
  if(!Array.isArray(file.gameVersions)||!file.gameVersions.includes(gameVersion))
    throw new Error('CurseForge file does not explicitly match Minecraft '+gameVersion);
  if(typeof file.downloadUrl!=='string'||!file.downloadUrl.toLowerCase().startsWith('https://'))
    throw new Error('CurseForge has not provided a downloadable file URL for this project');
  if(!hash||typeof hash.value!=='string'||!/^[a-f0-9]{40}$/i.test(hash.value))
    throw new Error('CurseForge file is missing a valid SHA-1 checksum');
  if(!Number.isSafeInteger(file.fileLength)||file.fileLength<=0)
    throw new Error('CurseForge file is missing an exact file size');
  return {filename:file.fileName,url:file.downloadUrl,hashAlgorithm:'sha1',hash:hash.value.toLowerCase(),size:file.fileLength,projectId:String(file.modId||''),versionId:String(file.id||''),gameVersion,loader:String(loader||'').toLowerCase(),source:'curseforge'};
}
export function getCurseForgeLoaderType(loader){return CURSEFORGE_LOADERS[loader]??0;}
