import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile, link, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const HASH_PATTERNS={sha512:/^[a-f0-9]{128}$/i,sha1:/^[a-f0-9]{40}$/i};
function getHash(entry){const algorithm=entry?.hashAlgorithm||'sha512';const value=entry?.hash||entry?.sha512;return {algorithm,value,pattern:HASH_PATTERNS[algorithm]};}
const RECEIPT='.vyre-managed-mods.json';
async function hashFile(file,algorithm='sha512') {
  const hash=createHash(algorithm);
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function readReceipt(mods) {
  const file=path.join(mods,RECEIPT);
  try {
    const info=await lstat(file);
    if(info.isSymbolicLink()||!info.isFile()) throw new Error('Managed-mod receipt is unsafe');
    const data=JSON.parse(await readFile(file,'utf8'));
    if(![1,2].includes(data?.schema)||!Array.isArray(data.files)) throw new Error('Managed-mod receipt is invalid');
    for(const item of data.files) {
      const algorithm=item.hashAlgorithm||(data.schema===1?'sha512':null);
      const value=item.hash||(data.schema===1?item.sha512:null);
      if(typeof item.filename!=='string'||!HASH_PATTERNS[algorithm]?.test(value||'')||!Number.isSafeInteger(item.size)||item.size<=0)
        throw new Error('Managed-mod receipt entry is invalid');
      item.hashAlgorithm=algorithm;item.hash=value;
    }
    return {schema:2,files:data.files};
  } catch(error) {
    if(error.code==='ENOENT') return {schema:1,files:[]};
    throw error;
  }
}
async function writeReceipt(mods,receipt) {
  const target=path.join(mods,RECEIPT);
  try {
    const info=await lstat(target);
    if(info.isSymbolicLink()||!info.isFile()) throw new Error('Managed-mod receipt is unsafe');
  } catch(error) {
    if(error.code!=='ENOENT') throw error;
  }
  const temp=path.join(mods,RECEIPT+'.'+process.pid+'.tmp');
  await writeFile(temp,JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  await rename(temp,target);
}
function validate(entry){
  const {algorithm,value,pattern}=getHash(entry);
  if(!entry||typeof entry.filename!=='string'||!entry.filename||entry.filename==='.'||entry.filename==='..'||
    /[\\/\\\\:\\0]/.test(entry.filename)||entry.filename.startsWith('.')||
    typeof entry.url!=='string'||!entry.url.toLowerCase().startsWith('https://')||
    !pattern?.test(value||'')||!Number.isSafeInteger(entry.size)||entry.size<=0)
    throw new Error('Invalid or unverifiable performance mod entry');
  const url=new URL(entry.url);
  if(url.username||url.password) throw new Error('Mod download URL credentials are not allowed');
}
async function download(entry,destination,{fetchImpl,signal}){
  validate(entry);
  const response=await fetchImpl(entry.url,{signal,redirect:'follow'});
  if(!response.ok||!(response.url||entry.url).toLowerCase().startsWith('https://')||!response.body)
    throw new Error('Performance mod download failed: '+entry.filename);
  const {algorithm,value}=getHash(entry);
  const hash=createHash(algorithm);let bytes=0;
  const meter=new Transform({transform(chunk,encoding,callback){bytes+=chunk.length;if(bytes>entry.size)return callback(new Error('Mod download exceeded expected size: '+entry.filename));hash.update(chunk);callback(null,chunk)}});
  try{
    await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(destination,{flags:'wx'}),{signal});
    if(bytes!==entry.size)throw new Error('Mod download size mismatch: '+entry.filename);
    if(hash.digest('hex')!==value.toLowerCase())throw new Error('Mod '+(algorithm==='sha512'?'SHA-512':'SHA-1')+' verification failed: '+entry.filename);
  }catch(error){await rm(destination,{force:true});throw error}
}
export async function installPerformanceMods({instanceDirectory,files,targetDirectory='mods',fetchImpl=fetch,signal}={}) {
  if(typeof instanceDirectory!=='string'||!path.isAbsolute(instanceDirectory)||!Array.isArray(files)||!files.length||files.length>100)
    throw new Error('A managed instance directory and a bounded mod file list are required');
  if(!['mods','resourcepacks','shaderpacks','modpacks'].includes(targetDirectory))throw new Error('Unsupported managed content directory');
  const root=path.resolve(instanceDirectory),rootInfo=await lstat(root);
  if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory())throw new Error('Minecraft instance must be a real directory');
  const names=new Set();
  for(const entry of files){validate(entry);if(names.has(entry.filename))throw new Error('Duplicate mod filename: '+entry.filename);names.add(entry.filename)}
  const mods=path.join(root,targetDirectory);
  try{const info=await lstat(mods);if(info.isSymbolicLink()||!info.isDirectory())throw new Error('Mods directory is unsafe')}
  catch(error){if(error.code!=='ENOENT')throw error;await mkdir(mods)}
  const receipt=await readReceipt(mods);
  const managed=new Map(receipt.files.map(item=>[item.filename,item]));
  const pending=[],alreadyPresent=[];
  for(const entry of files){
    const target=path.join(mods,entry.filename);
    try{
      const info=await lstat(target);
      if(info.isSymbolicLink()||!info.isFile())throw new Error('A mod with this filename already exists: '+entry.filename);
      const expected=getHash(entry),owned=managed.get(entry.filename);
      if(!owned||owned.size!==entry.size||owned.hashAlgorithm!==expected.algorithm||
         owned.hash!==expected.value.toLowerCase()||info.size!==entry.size||
         await hashFile(target,expected.algorithm)!==expected.value.toLowerCase()){
        throw new Error('A mod with this filename already exists: '+entry.filename);
      }
      alreadyPresent.push(entry.filename);
    }catch(error){if(error.code==='ENOENT')pending.push(entry);else throw error}
  }
  const stage=await mkdtemp(path.join(os.tmpdir(),'vyre-content-'));
  const installed=[];
  try{
    for(const entry of pending)await download(entry,path.join(stage,entry.filename),{fetchImpl,signal});
    for(const entry of pending){const target=path.join(mods,entry.filename);await rename(path.join(stage,entry.filename),target);installed.push(target)}
    for(const entry of files)managed.set(entry.filename,{
      filename:entry.filename,size:entry.size,hashAlgorithm:entry.hashAlgorithm||'sha512',
      hash:(entry.hash||entry.sha512).toLowerCase(),projectId:entry.projectId||null,
      versionId:entry.versionId||null,gameVersion:entry.gameVersion||null,loader:entry.loader||null
    });
    await writeReceipt(mods,{schema:2,files:[...managed.values()]});
    return {instanceDirectory:root,modsDirectory:mods,installed:installed.length,alreadyPresent:alreadyPresent.length,
      files:files.map(x=>({filename:x.filename,size:x.size,verified:true}))};
  }catch(error){for(const target of installed)await rm(target,{force:true});throw error}
  finally{await rm(stage,{recursive:true,force:true})}
}

/** Remove only unchanged files recorded in VYRE's ownership receipt. */
export async function uninstallManagedPerformanceMods({instanceDirectory,targetDirectory='mods'}={}) {
  if(typeof instanceDirectory!=='string'||!path.isAbsolute(instanceDirectory)) throw new Error('A managed instance directory is required');
  if(!['mods','resourcepacks','shaderpacks','modpacks'].includes(targetDirectory))throw new Error('Unsupported managed content directory');
  const root=path.resolve(instanceDirectory),rootInfo=await lstat(root);
  if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory()) throw new Error('Minecraft instance must be a real directory');
  const mods=path.join(root,targetDirectory);
  let modsInfo;try{modsInfo=await lstat(mods)}catch(error){if(error.code==='ENOENT')return {removed:0,skipped:0};throw error}
  if(modsInfo.isSymbolicLink()||!modsInfo.isDirectory()) throw new Error('Mods directory is unsafe');
  const receipt=await readReceipt(mods),remaining=[],removed=[],skipped=[];
  for(const item of receipt.files){
    const target=path.join(mods,item.filename);
    try{
      if(path.basename(item.filename)!==item.filename||item.filename.startsWith('.'))throw new Error('Unsafe receipt filename');
      const info=await lstat(target);
      if(info.isSymbolicLink()||!info.isFile()||info.size!==item.size||await hashFile(target,item.hashAlgorithm)!==item.hash){skipped.push(item.filename);remaining.push(item);continue;}
      await rm(target);removed.push(item.filename);
    }catch(error){if(error.code==='ENOENT')continue;throw error}
  }
  await writeReceipt(mods,{schema:2,files:remaining});
  return {removed:removed.length,skipped:skipped.length,removedFiles:removed,skippedFiles:skipped};
}

/** List real files in a VYRE content folder without following symlinks. */
export async function listInstalledContent({instanceDirectory,targetDirectory='mods'}={}) {
  if(typeof instanceDirectory!=='string'||!path.isAbsolute(instanceDirectory)) throw new Error('A managed instance directory is required');
  if(!['mods','resourcepacks','shaderpacks','modpacks'].includes(targetDirectory)) throw new Error('Unsupported content directory');
  const root=path.resolve(instanceDirectory),rootInfo=await lstat(root);
  if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory()) throw new Error('Minecraft instance must be a real directory');
  const directory=path.join(root,targetDirectory);
  let info;try{info=await lstat(directory)}catch(error){if(error.code==='ENOENT')return {targetDirectory,files:[]};throw error}
  if(info.isSymbolicLink()||!info.isDirectory()) throw new Error('Content directory is unsafe');
  const {readdir}=await import('node:fs/promises');
  const names=await readdir(directory),files=[];
  for(const filename of names){
    if(filename.startsWith('.')) continue;
    const file=path.join(directory,filename);
    let stat;try{stat=await lstat(file)}catch{continue}
    if(stat.isSymbolicLink()||!stat.isFile()) continue;
    const disabled=targetDirectory==='mods'&&filename.toLowerCase().endsWith('.jar.disabled');
    const active=targetDirectory==='mods'&&filename.toLowerCase().endsWith('.jar');
    if(targetDirectory==='mods'&&!disabled&&!active) continue;
    files.push({filename,enabled:!disabled,size:stat.size,type:targetDirectory});
  }
  files.sort((a,b)=>a.filename.localeCompare(b.filename));
  return {targetDirectory,files};
}

/** Toggle one .jar by an atomic same-directory rename; never overwrites another file. */
export async function setManagedModEnabled({instanceDirectory,filename,enabled}={}) {
  if(typeof instanceDirectory!=='string'||!path.isAbsolute(instanceDirectory)) throw new Error('A managed instance directory is required');
  if(typeof filename!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9._+() -]{0,180}\.jar(?:\.disabled)?$/i).test(filename)||typeof enabled!=='boolean') throw new Error('Invalid mod toggle request');
  const root=path.resolve(instanceDirectory),rootInfo=await lstat(root);
  if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory()) throw new Error('Minecraft instance must be a real directory');
  const directory=path.join(root,'mods');
  let dirInfo;try{dirInfo=await lstat(directory)}catch(error){if(error.code==='ENOENT')throw new Error('Mods directory does not exist');throw error}
  if(dirInfo.isSymbolicLink()||!dirInfo.isDirectory()) throw new Error('Mods directory is unsafe');
  const isDisabled=filename.toLowerCase().endsWith('.jar.disabled');
  if(enabled===!isDisabled) return {changed:false,filename,enabled};
  const sourceName=enabled?filename.replace(/\\.disabled$/i,''):filename;
  const targetName=enabled?sourceName:sourceName+'.disabled';
  const source=path.join(directory,sourceName),target=path.join(directory,targetName);
  const info=await lstat(source);
  if(info.isSymbolicLink()||!info.isFile()) throw new Error('Mod file is unsafe');
  if(path.dirname(source)!==directory||path.dirname(target)!==directory) throw new Error('Invalid mod path');
  try{await lstat(target);throw new Error('A file already exists at the target state')}catch(error){if(error.code!=='ENOENT')throw error}
  // Exclusive hard-link creation prevents a race from overwriting an existing target.
  await link(source,target);
  await unlink(source);
  return {changed:true,filename:path.basename(target),enabled};
}
