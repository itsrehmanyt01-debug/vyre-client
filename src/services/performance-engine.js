const SHA512 = /^[a-f0-9]{128}$/i;
function safeFile(file, projectName) {
  if (!file || typeof file.url !== 'string' || !/^https:\/\//i.test(file.url) || typeof file.filename !== 'string' || !file.filename || file.filename !== file.filename.split(/[\\/]/).pop() || file.filename.startsWith('.') || /[\\/:\\0]/.test(file.filename) || !SHA512.test(file.hashes?.sha512 || '') || !Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('Modrinth returned an unsafe or unverifiable file for ' + projectName);
  return {filename:file.filename,url:file.url,sha512:file.hashes.sha512.toLowerCase(),size:file.size};
}
export async function resolvePerformanceInstallPlan({gameVersion,loader,selectedProjects,getProjectVersions,getVersion,targetPlatform='desktop',architecture='x64'}={}) {
  const platform=String(targetPlatform||'').toLowerCase(),arch=String(architecture||'').toLowerCase();
  const supportedArchitectures={desktop:['x86','x64','ia32','x86_64'],android:['arm32','arm64','armeabi-v7a','arm64-v8a'],windows:['x86','x64','ia32'],linux:['x64','x86_64']};
  if(!supportedArchitectures[platform] || !supportedArchitectures[platform].includes(arch)) throw new Error('Unsupported performance target platform/architecture: '+platform+' / '+arch);
  if(platform==='android') throw new Error('Android Minecraft runtime and renderer are not connected yet. Automatic Sodium/mod installation is disabled on Android until Fabric/Quilt gameplay is supported.');
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(String(gameVersion || ''))) throw new Error('A stable Minecraft game version is required');
  const normalizedLoader=String(loader || '').toLowerCase();
  if (!['fabric','quilt','forge','neoforge'].includes(normalizedLoader)) throw new Error('Performance mods are not available for this loader');
  if (!Array.isArray(selectedProjects) || !selectedProjects.length) throw new Error('Select at least one performance mod');
  if (typeof getProjectVersions!=='function' || typeof getVersion!=='function') throw new Error('Modrinth version resolvers are required');
  const resolved=new Map(), visiting=new Set(), incompatibleProjects=new Set();
  const addVersion=async(version,projectName)=>{
    if(!version || typeof version.id!=='string' || !Array.isArray(version.files)) throw new Error('Invalid Modrinth version metadata for '+projectName);
    if(resolved.has(version.id)) return;
    if(visiting.has(version.id)) throw new Error('Circular required dependency detected');
    visiting.add(version.id);
    for(const dep of version.dependencies||[]){
      if(dep.dependency_type==='incompatible' && dep.project_id){incompatibleProjects.add(dep.project_id);continue;}
      if(dep.dependency_type!=='required') continue;
      let required;
      if(dep.version_id) required=await getVersion(dep.version_id);
      else if(dep.project_id){const matches=await getProjectVersions(dep.project_id,{gameVersion,loaders:[normalizedLoader]});required=matches?.find(v=>v.game_versions?.includes(gameVersion)&&v.loaders?.includes(normalizedLoader));}
      if(!required || !required.game_versions?.includes(gameVersion) || !required.loaders?.includes(normalizedLoader)) throw new Error('A required dependency is unavailable for '+gameVersion+' / '+normalizedLoader+' ('+projectName+')');
      await addVersion(required,dep.project_id||dep.version_id);
    }
    visiting.delete(version.id);
    const file=safeFile(version.files.find(f=>f.primary)||version.files[0],projectName);
    resolved.set(version.id,{projectId:version.project_id,versionId:version.id,name:projectName,gameVersion,loader:normalizedLoader,...file});
  };
  for(const project of selectedProjects){
    if(!project || typeof project.slug!=='string') throw new Error('Invalid performance project selection');
    const versions=await getProjectVersions(project.slug,{gameVersion,loaders:[normalizedLoader]});
    const exact=(versions||[]).find(v=>v.game_versions?.includes(gameVersion)&&v.loaders?.includes(normalizedLoader));
    if(!exact) throw new Error(project.name+' has no release for '+gameVersion+' / '+normalizedLoader);
    await addVersion(exact,project.name);
  }
  for(const item of resolved.values())if(incompatibleProjects.has(item.projectId))throw new Error('Selected performance mods declare an incompatible dependency: '+item.name);
  const files=[...resolved.values()], names=new Set();
  for(const file of files){if(names.has(file.filename)) throw new Error('Two selected mods use the same filename: '+file.filename);names.add(file.filename);}
  return {gameVersion,loader:normalizedLoader,targetPlatform:platform,architecture:arch,files,totalBytes:files.reduce((n,f)=>n+f.size,0),projectCount:files.length,requiresConfirmation:true,verifiedBy:'Modrinth SHA-512 metadata'};
}