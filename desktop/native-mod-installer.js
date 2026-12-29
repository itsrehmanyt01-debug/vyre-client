import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const SHA512=/^[a-f0-9]{128}$/i;
function validate(entry){
  if(!entry||typeof entry.filename!=='string'||!entry.filename||entry.filename==='.'||entry.filename==='..'||
    /[\\/\\\\:\\0]/.test(entry.filename)||entry.filename.startsWith('.')||
    typeof entry.url!=='string'||!entry.url.toLowerCase().startsWith('https://')||
    !SHA512.test(entry.sha512||'')||!Number.isSafeInteger(entry.size)||entry.size<=0)
    throw new Error('Invalid or unverifiable performance mod entry');
  const url=new URL(entry.url);
  if(url.username||url.password) throw new Error('Mod download URL credentials are not allowed');
}
async function download(entry,destination,{fetchImpl,signal}){
  validate(entry);
  const response=await fetchImpl(entry.url,{signal,redirect:'follow'});
  if(!response.ok||!(response.url||entry.url).toLowerCase().startsWith('https://')||!response.body)
    throw new Error('Performance mod download failed: '+entry.filename);
  const hash=createHash('sha512');let bytes=0;
  const meter=new Transform({transform(chunk,encoding,callback){bytes+=chunk.length;if(bytes>entry.size)return callback(new Error('Mod download exceeded expected size: '+entry.filename));hash.update(chunk);callback(null,chunk)}});
  try{
    await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(destination,{flags:'wx'}),{signal});
    if(bytes!==entry.size)throw new Error('Mod download size mismatch: '+entry.filename);
    if(hash.digest('hex')!==entry.sha512.toLowerCase())throw new Error('Mod SHA-512 verification failed: '+entry.filename);
  }catch(error){await rm(destination,{force:true});throw error}
}
export async function installPerformanceMods({instanceDirectory,files,fetchImpl=fetch,signal}={}){
  if(typeof instanceDirectory!=='string'||!path.isAbsolute(instanceDirectory)||!Array.isArray(files)||!files.length||files.length>100)
    throw new Error('A managed instance directory and a bounded mod file list are required');
  const root=path.resolve(instanceDirectory),rootInfo=await lstat(root);
  if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory())throw new Error('Minecraft instance must be a real directory');
  const names=new Set();
  for(const entry of files){validate(entry);if(names.has(entry.filename))throw new Error('Duplicate mod filename: '+entry.filename);names.add(entry.filename)}
  const mods=path.join(root,'mods');try{const info=await lstat(mods);if(info.isSymbolicLink()||!info.isDirectory())throw new Error('Mods directory is unsafe')}catch(error){if(error.code!=='ENOENT')throw error;await mkdir(mods)}
  const stage=await mkdtemp(path.join(os.tmpdir(),'vyre-mods-'));
  const installed=[];
  try{
    for(const entry of files)await download(entry,path.join(stage,entry.filename),{fetchImpl,signal});
    for(const entry of files){
      const target=path.join(mods,entry.filename);
      try{await lstat(target);throw new Error('A mod with this filename already exists: '+entry.filename)}catch(error){if(error.code!=='ENOENT')throw error}
    }
    for(const entry of files){const target=path.join(mods,entry.filename);await rename(path.join(stage,entry.filename),target);installed.push(target)}
    return {instanceDirectory:root,modsDirectory:mods,installed:installed.length,files:files.map(x=>({filename:x.filename,size:x.size,verified:true}))};
  }catch(error){for(const target of installed)await rm(target,{force:true});throw error}
  finally{await rm(stage,{recursive:true,force:true})}
}
