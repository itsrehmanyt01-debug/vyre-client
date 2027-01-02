import './style.css';
import { createDefaultControlLayout, parseControlLayouts, saveControlLayout, updateControl, CONTROL_BINDINGS } from './services/control-layouts.js';
import { searchProjects, getProjectVersions, getVersion as getModrinthVersion } from './services/modrinth.js';
import { searchCombinedContent } from './services/content-catalog.js';
import { getSuggestedMods } from './data/performance-presets.js';
import { getPerformanceProfileSlugs, PERFORMANCE_PROFILE_LABELS } from './data/performance-profiles.js';
import { RAM_DEVICE_PROFILES, getRamProfileById } from './data/ram-device-profiles.js';
import { VANILLA_PROFILE_LABELS, getVanillaPerformanceProfile, getOptiFinePerformanceProfile, getOptiFineInstallInfo } from './services/vanilla-performance.js';
import { resolvePerformanceInstallPlan } from './services/performance-engine.js';
import { searchCurseForge, getCurseForgeFiles, createCurseForgeInstallFile, getCurseForgeLoaderType, CURSEFORGE_PROXY_CONFIGURED } from './services/curseforge.js';
import { getMinecraftManifest } from './services/mojang.js';
import { prepareMinecraftInstallPlan } from './services/minecraft-installer.js';
import { getFabricLoaderVersions, getFabricInstallMetadata, resolveFabricLibraryIntegrity } from './services/fabric-loader.js';
import { getQuiltLoaderVersions, getQuiltInstallMetadata, resolveQuiltLibraryIntegrity } from './services/quilt-loader.js';
import { getForgeVersions, resolveForgeInstallerIntegrity, createForgeInstallerFilePlan, parseForgeInstallerProfile } from './services/forge-loader.js';
import { getNeoForgeVersions, resolveNeoForgeInstallerIntegrity, createNeoForgeInstallerFilePlan, parseNeoForgeInstallerProfile } from './services/neoforge-loader.js';
import { createForgeProcessorPlan } from './services/forge-processors.js';
import { createForgeProcessorPreflight, describeForgeProcessorVerificationIssues } from './services/forge-processor-preflight.js';
import { createForgeProcessorPathManifest } from './services/forge-processor-paths.js';
import { resolveForgeProcessorArtifactPlan, createForgeProcessorDependencyFilePlan } from './services/forge-processor-artifacts.js';
import { createNativeExtractionPlan } from './services/native-extraction.js';
import { getJavaRuntimeManifest, createJavaRuntimeInstallPlan, createJavaRuntimeInstallPlanForMajor } from './services/java-runtime.js';
import { getNativeCapabilities, installGameFilesWithNativeHost, installPerformanceModsWithNativeHost, uninstallPerformanceModsWithNativeHost, applyVanillaPerformanceWithNativeHost, applyOptiFinePerformanceWithNativeHost, extractNativeLibrariesWithNativeHost, saveVersionMetadataWithNativeHost, provisionJavaRuntime, launchWithNativeHost, checkNativeUpdate, installNativeUpdate, onMinecraftProcessEvent, stopMinecraftProcess, inspectModrinthModpackWithNativeHost, installModrinthModpackWithNativeHost, importLocalContentWithNativeHost } from './services/native-bridge.js';
import { CURRENT_VERSION, UPDATE_MANIFEST_URL, checkForUpdate } from './services/updater.js';
import { addOfflineProfile, getActiveProfile, removeOfflineProfile } from './services/profiles.js';
import { createMinecraftLaunchConfig } from './services/launch-config.js';
import { getMinecraftLaunchContext, inspectForgeInstallerWithNativeHost, inspectNeoForgeInstallerWithNativeHost, verifyForgeProcessorInputsWithNativeHost } from './services/native-bridge.js';
const app=document.querySelector('#app');
const get=(k,d)=>{try{return localStorage.getItem(k)??d}catch{return d}};
const set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
app.innerHTML=`<div class="shell"><aside class="sidebar"><a class="brand" href="#"><img class="brand-logo" src="/assets/vyre-logo.svg" alt="VYRE Client logo"><span>VYRE<span class="muted"> CLIENT</span></span></a><div class="nav-label">WORKSPACE</div><button class="nav active" data-page="home">◈ <span>Overview</span></button><button class="nav" data-page="versions">▦ <span>Versions</span></button><button class="nav" data-page="mods">✣ <span>Modrinth</span></button><button class="nav" data-page="curseforge">◉ <span>CurseForge</span></button><button class="nav" data-page="performance">⚡ <span>Performance</span></button><div class="nav-label lower">PREFERENCES</div><button class="nav" data-page="controls">⌘ <span>Controls</span></button><button class="nav" data-page="accounts">◎ <span>Accounts</span></button><button class="nav" data-page="cosmetics">✧ <span>Skins & capes</span></button><button class="nav" data-page="settings">⚙ <span>Settings</span></button><div class="side-bottom"><span class="status-dot"></span> Launcher shell <small>v0.1.0 · Preview</small></div></aside><main class="main"><header class="topbar"><div><span class="eyebrow">MINECRAFT JAVA PLATFORM</span><h1 id="page-title">Your next world awaits.</h1></div><div class="profile"><span class="avatar">V</span><span id="active-profile-label">Local profile<small>Offline preview</small></span></div></header><div id="home-view"><section class="hero home-command"><div class="hero-content"><span class="pill"><i></i> VYRE CLIENT · JAVA EDITION</span><h2>YOUR WORLD.<br><em>YOUR RULES.</em></h2><p>Your Minecraft setup, mods and performance tools in one focused launcher.</p><div class="hero-actions"><button class="primary" id="play-btn">▶ &nbsp; PLAY NOW</button><button class="secondary" data-go="versions">MANAGE VERSIONS ↗</button></div></div><div class="home-player-stack"><div class="home-player-card"><div class="home-skin-avatar" id="home-skin-avatar">V</div><div class="home-player-copy"><b id="home-player-name">Local profile</b><small>OFFLINE PROFILE</small></div><span class="home-online-dot"></span></div><div class="home-version-card"><div class="home-version-icon">✦</div><div class="home-version-copy"><small>SELECTED CONFIGURATION</small><b id="home-version-label">1.21.11 · Vanilla</b><span id="home-memory-label">2048 MB allocated preference</span></div><button class="home-play" id="home-play-btn" aria-label="Play Minecraft">▶</button></div><button class="home-skin-link" data-go="cosmetics">✧ &nbsp; CUSTOMIZE YOUR SKIN</button></div><div class="hero-art"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="cube"></div><div class="art-caption">VYRE / 003</div></div></section><section class="section-head"><div><span class="eyebrow">QUICK CONFIGURATION</span><h3>Game profile</h3></div><span class="save-state">Saved on this device</span></section><section class="config-grid"><article class="panel"><label>MINECRAFT VERSION</label><select id="version"><option>1.21.11</option><option>1.21.10</option><option>1.21.8</option><option>1.20.1</option><option>1.19.4</option><option>1.18.2</option><option>1.16.5</option><option>1.12.2</option><option>1.8.9</option></select><p>Choose a version from Versions to install its game files on this device.</p></article><article class="panel"><label>MOD LOADER</label><select id="loader"><option>Vanilla</option><option>Fabric</option><option>Forge</option><option>NeoForge</option><option>Quilt</option><option>OptiFine</option></select><p>Used for release compatibility filtering.</p></article><article class="panel"><label>MEMORY ALLOCATION</label><div class="range-row"><strong id="ram-value">2048 MB</strong><span>512–8192 MB</span></div><input id="ram" type="range" min="512" max="8192" step="256" value="2048"><p>Saved preference; runtime allocation is not active.</p></article></section><section class="section-head"><div><span class="eyebrow">VYRE ECOSYSTEM</span><h3>One place for your setup</h3></div></section><section class="feature-grid"><article class="feature"><b>01 / LIBRARY</b><h4>Version discovery</h4><p>Official live Minecraft version manifest.</p></article><article class="feature"><b>02 / CONTROL</b><h4>Performance profiles</h4><p>Loader-aware recommendations.</p></article><article class="feature"><b>03 / DISCOVER</b><h4>Modrinth browser</h4><p>Search projects and inspect releases.</p></article></section></div><section id="workspace" class="workspace" hidden></section><section id="process-panel" class="panel process-panel" hidden><div class="process-head"><div><span class="eyebrow">MINECRAFT PROCESS</span><h3 id="process-state">Not running</h3><small id="process-id"></small></div><button class="secondary" id="stop-game" disabled>STOP GAME</button></div><pre id="process-log" class="process-log" aria-live="polite">Console output will appear here.</pre></section><footer>VYRE CLIENT <span>Independent project · Not affiliated with Mojang or Microsoft</span></footer></main></div><div class="toast" id="toast" role="status"></div>`;
const $=s=>document.querySelector(s), title=$('#page-title'),work=$('#workspace'),home=$('#home-view'),toast=$('#toast');
let timer;function note(s){toast.textContent=s;toast.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>toast.classList.remove('show'),2800)}
let activeProcessId=null;
const processPanel=$('#process-panel'),processState=$('#process-state'),processIdLabel=$('#process-id'),processLog=$('#process-log'),stopGame=$('#stop-game');
function appendProcessLog(line){const current=processLog.textContent==='Console output will appear here.'?'':processLog.textContent;processLog.textContent=(current+line+'\n').slice(-30000);processLog.scrollTop=processLog.scrollHeight}
function showProcess(processId){activeProcessId=String(processId);processPanel.hidden=false;processState.textContent='Running';processIdLabel.textContent=activeProcessId;processLog.textContent='';stopGame.disabled=false;appendProcessLog('VYRE started Minecraft process '+activeProcessId)}
onMinecraftProcessEvent(event=>{if(!event||String(event.processId)!==activeProcessId)return;if(event.type==='stdout')appendProcessLog(event.data);else if(event.type==='stderr')appendProcessLog('[stderr] '+event.data);else if(event.type==='error'){processState.textContent='Failed';stopGame.disabled=true;appendProcessLog('[error] '+event.message)}else if(event.type==='exit'){processState.textContent=event.exitCode===0?'Exited':'Stopped / crashed';stopGame.disabled=true;appendProcessLog('[process exited] code='+event.exitCode+' signal='+(event.signal||'none'))}});
stopGame.onclick=async()=>{if(!activeProcessId)return;stopGame.disabled=true;processState.textContent='Stopping…';try{const result=await stopMinecraftProcess(activeProcessId);processState.textContent=result.state==='running'?'Still running':result.state==='failed'?'Failed':'Stopped';appendProcessLog('Stop request: '+result.state)}catch(e){processState.textContent='Stop failed';appendProcessLog('[stop error] '+e.message);stopGame.disabled=false}};

const version=$('#version'),loader=$('#loader'),ram=$('#ram');version.value=get('vyre-version',version.value);loader.value=get('vyre-loader',loader.value);ram.value=get('vyre-ram',ram.value);
function saveProfile(){set('vyre-version',version.value);set('vyre-loader',loader.value);set('vyre-ram',ram.value);$('#ram-value').textContent=Number(ram.value).toLocaleString()+' MB';const v=$('#home-version-label'),m=$('#home-memory-label');if(v)v.textContent=version.value+' · '+loader.value;if(m)m.textContent=Number(ram.value).toLocaleString()+' MB memory preference'}
version.addEventListener('change',saveProfile);loader.addEventListener('change',saveProfile);ram.addEventListener('input',saveProfile);saveProfile();
const titles={home:'Your next world awaits.',versions:'Choose your Minecraft version.',mods:'Discover projects on Modrinth.',curseforge:'Browse CurseForge projects.',performance:'Tune your performance profile.',accounts:'Manage game accounts.',cosmetics:'Make your character yours.',settings:'Launcher preferences.',controls:'Customize your controls.'};
function go(p){document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===p));title.textContent=titles[p];home.hidden=p!=='home';work.hidden=p==='home';work.innerHTML='';if(p==='mods')mods();if(p==='curseforge')curseforge();if(p==='versions')versions();if(p==='performance')performance();if(p==='controls')controls();if(p==='accounts')accounts();if(p==='cosmetics')cosmetics();if(p==='settings')settings()}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));$('#home-play-btn').onclick=()=>$('#play-btn').click();
$('#play-btn').onclick=async()=>{try{if(!['Vanilla','Fabric','Quilt','NeoForge'].includes(loader.value))throw new Error('The selected '+loader.value+' profile is not installed yet. VYRE currently supports Vanilla, Fabric, Quilt and NeoForge preparation.');const caps=await getNativeCapabilities();if(!caps.launch)throw new Error('Play is available only in a supported native VYRE desktop build.');const profile=getActiveProfile(readProfiles(),get('vyre-active-profile',''));if(!profile)throw new Error('Create or select an offline profile in Accounts first.');if(profile.type!=='offline')throw new Error('This profile type is not supported by the current launch adapter.');const javaExecutable=get('vyre-java-'+version.value,'');if(!javaExecutable)throw new Error('Install this Minecraft version first so VYRE can provision its Java runtime.');const context=await getMinecraftLaunchContext('default',version.value,profile.name);const mainClass=String(context.metadata.mainClass||'');const isFabric=mainClass.startsWith('net.fabricmc.loader.');const isQuilt=mainClass==='org.quiltmc.loader.impl.launch.knot.KnotClient';const isNeoForge=mainClass==='cpw.mods.bootstraplauncher.BootstrapLauncher'&&(String(context.metadata.id||'').toLowerCase().includes('neoforge')||context.metadata.vyreNeoForgeProfile===true);if(loader.value==='NeoForge'&&context.metadata.vyreNeoForgeProcessorsPending)throw new Error('This NeoForge installer requires processor operations. VYRE has safely prepared the files but does not execute installer-supplied processor code yet.');if(loader.value==='Fabric'&&!isFabric)throw new Error('This version is not installed with Fabric. Install the selected Fabric profile first.');if(loader.value==='Quilt'&&!isQuilt)throw new Error('This version is not installed with Quilt. Install the selected Quilt profile first.');if(loader.value==='NeoForge'&&!isNeoForge)throw new Error('This version is not installed with NeoForge. Install the selected NeoForge profile first.');if(loader.value==='Vanilla'&&(isFabric||isQuilt||isNeoForge))throw new Error('This version contains loader metadata. Select the matching loader before launching.');if(loader.value==='Fabric'&&isQuilt)throw new Error('This instance contains Quilt metadata, not Fabric.');if(loader.value==='Quilt'&&isFabric)throw new Error('This instance contains Fabric metadata, not Quilt.');const platform=caps.platform==='win32'?'windows':caps.platform==='darwin'?'macOS':'linux';const launchConfig=createMinecraftLaunchConfig(context.metadata,{platform:{os:platform,arch:'x64'},gameDirectory:context.gameDirectory,assetsDirectory:context.assetsDirectory,nativesDirectory:context.nativesDirectory,clientJar:context.clientJar,librariesDirectory:context.librariesDirectory,javaExecutable,playerName:profile.name,uuid:context.uuid,accessToken:'0',userType:'legacy'});const result=await launchWithNativeHost(launchConfig,{cwd:context.cwd});showProcess(result.processId);note('Minecraft process started: '+result.processId);}catch(e){note(e.message)}};
function notice(k,h,d){work.innerHTML=`<div class="section-head"><div><span class="eyebrow">${k}</span><h3>${h}</h3></div></div><article class="panel notice-panel"><p>${d}</p><span class="coming">NATIVE FEATURE · IN DEVELOPMENT</span></article>`}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function mods(){
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">VYRE CONTENT CENTER</span><h3>Discover Minecraft content</h3></div><div class="content-tabs"><button class="content-tab active" id="content-download-tab">↓ DOWNLOAD</button><button class="content-tab" id="content-library-tab">▣ MY DOWNLOADS</button></div></div>
 <div id="content-download-view"><div class="content-browser">
 <nav class="content-category-nav" aria-label="Content categories">
 <button class="content-category active" data-category="mods">✣ <span>Mods</span></button><button class="content-category" data-category="modpacks">▦ <span>Modpacks</span></button><button class="content-category" data-category="resourcepacks">▧ <span>Resource Packs</span></button><button class="content-category" data-category="shaders">◉ <span>Shaders</span></button><button class="content-category" data-category="worlds">◇ <span>Worlds</span></button><button class="content-category" data-category="versions">▤ <span>Game Versions</span></button>
 </nav><section class="content-browser-main"><div class="searchbar"><input id="q" placeholder="Search Minecraft content…"><button class="primary" id="search">SEARCH</button></div><p class="subnote" id="content-provider-status">Searching Modrinth and CurseForge together where the CurseForge proxy is configured.</p><div id="results" class="result-grid"><article class="panel">Loading projects…</article></div></section></div>
 <p class="subnote">Mods install into Fabric/Quilt. Resource packs and shader packs use their standard instance folders. Modrinth .mrpack imports include required files and config overrides. Forge/NeoForge packs remain Coming Soon.</p>
 <article class="panel notice-panel" id="local-content-import"><span class="eyebrow">YOUR OWN FILES</span><h3>Import local mods & packs</h3><p>Select your own files from this device. Mods use .jar; resource packs and shader packs use .zip. VYRE will not overwrite existing files.</p><div class="searchbar"><select id="local-content-target"><option value="mods">Mods (.jar)</option><option value="resourcepacks">Resource packs (.zip)</option><option value="shaderpacks">Shaders (.zip)</option></select><input id="local-content-files" type="file" multiple><button class="primary" id="local-content-import-btn">IMPORT SELECTED</button></div><div class="release-list" id="local-content-status">Desktop or Android native app required for local file import.</div></article></div>
 <style>.content-browser{display:grid;grid-template-columns:190px minmax(0,1fr);gap:14px;align-items:start;margin:14px 0}.content-category-nav{display:grid;gap:6px;padding:9px;background:var(--panel,#171222);border:1px solid var(--line);border-radius:10px}.content-category{display:flex;align-items:center;gap:10px;text-align:left;padding:12px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--muted,#b8adc9);cursor:pointer;font-size:12px;font-weight:600}.content-category.active{background:#291e3c;border-color:#795da8;color:#fff}.content-browser-main{min-width:0}.content-browser-main .searchbar{margin-top:0}.content-source-badges{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}.content-source-badges span{font:9px "DM Mono",monospace;letter-spacing:.4px;padding:4px 6px;border-radius:5px;background:#302442;color:#d9c7f5}.content-source-badges span.cf{background:#44351d;color:#f3d18b}.content-open-link{display:inline-block;margin-top:9px;color:#c5a9ff;font-size:10px;text-decoration:none}@media(max-width:700px){.content-browser{grid-template-columns:1fr}.content-category-nav{display:flex;overflow-x:auto;gap:5px}.content-category{flex:0 0 auto;white-space:nowrap;padding:10px}}</style>`;
 const q=$('#q'),btn=$('#search'),results=$('#results'),providerStatus=$('#content-provider-status');
 let category='mods';
 const categoryTypes={mods:'mod',modpacks:'modpack',resourcepacks:'resourcepack',shaders:'shader',worlds:'world'};
 const localImportButton=$('#local-content-import-btn'),localFiles=$('#local-content-files'),localTarget=$('#local-content-target'),localStatus=$('#local-content-status');
 if(window.vyreAndroid&&typeof window.vyreAndroid.pickAndImportLocalContent==='function'){
  localFiles.hidden=true;
  localImportButton.onclick=async()=>{
   localImportButton.disabled=true;localImportButton.textContent='OPENING FILE PICKER…';localStatus.textContent='Choose up to 20 .jar or .zip files from Android storage.';
   const callbackId='local-'+Date.now()+'-'+Math.random().toString(36).slice(2,9);
   try{
    const result=await new Promise((resolve,reject)=>{
     window.__vyreAndroidPending=window.__vyreAndroidPending||{};
     window.__vyreAndroidPending[callbackId]={resolve,reject};
     window.__vyreAndroidResolve=(id,payload)=>{
      const pending=window.__vyreAndroidPending?.[id];if(!pending)return;
      delete window.__vyreAndroidPending[id];
      if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}
      else pending.reject(new Error(payload?.value||'Android file import failed'));
     };
     window.vyreAndroid.pickAndImportLocalContent(localTarget.value,callbackId);
    });
    localStatus.textContent='Imported '+result.imported+' file(s) into '+result.targetDirectory+'. '+(result.files||[]).join(', ')+'. '+result.message;
   }catch(error){localStatus.textContent=error.message;}
   finally{localImportButton.disabled=false;localImportButton.textContent='IMPORT SELECTED';}
  };
 }else if(window.vyreNative&&typeof window.vyreNative.importLocalContent==='function'){
  localImportButton.onclick=async()=>{
   const selected=[...(localFiles.files||[])];if(!selected.length){localStatus.textContent='Choose one or more files first.';return;}
   if(selected.length>20){localStatus.textContent='Choose no more than 20 files at once.';return;}
   localImportButton.disabled=true;localImportButton.textContent='IMPORTING…';localStatus.textContent='Reading selected files…';
   try{
    const files=[];
    for(const file of selected){
     if(file.size>128*1024*1024)throw new Error(file.name+' is larger than 128 MB.');
     const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
     for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
     files.push({filename:file.name,base64:btoa(binary)});
    }
    const result=await importLocalContentWithNativeHost({instanceId:'default',targetDirectory:localTarget.value,files});
    localStatus.textContent='Imported '+result.imported+' file(s) into '+result.targetDirectory+'. '+result.files.join(', ');
    localFiles.value='';
   }catch(error){localStatus.textContent=error.message;}
   finally{localImportButton.disabled=false;localImportButton.textContent='IMPORT SELECTED';}
  };
 }else{localImportButton.disabled=true;localStatus.textContent='Custom local-file import requires the updated native VYRE build.';}

 async function run(){
  btn.disabled=true;btn.textContent='SEARCHING';results.innerHTML='<article class="panel">Searching content providers…</article>';
  try{
   const type=categoryTypes[category],data=await searchCombinedContent({category,query:q.value.trim(),gameVersion:version.value,loader:loader.value,limit:18});
   providerStatus.textContent='Providers: '+(data.providers.modrinth?'Modrinth connected':'Modrinth unavailable')+' · '+(data.providers.curseforge?'CurseForge connected':'CurseForge proxy not configured or unavailable')+(data.errors.length?' · '+data.errors.join(' · '):'');
   const hits=data.items||[];
   if(!hits.length){results.innerHTML='<article class="panel">No results found. '+(category==='worlds'?'World discovery requires a configured CurseForge proxy.':'Try another search.')+'</article>';return;}
   results.innerHTML=hits.map(p=>{
    const badges=(p.sources||[p.source]).map(source=>'<span class="'+(source==='CurseForge'?'cf':'')+'">'+esc(source)+'</span>').join('');
    const match=(p.sourceIds||[]).find(id=>id.startsWith('modrinth:')),projectId=match?match.slice(9):'';
    const curseMatch=(p.sourceIds||[]).find(id=>id.startsWith('curseforge:')),curseId=curseMatch?curseMatch.slice(11):'';
    return '<article class="result-card"><div class="result-top"><span class="project-icon">'+(p.iconUrl?'<img class="project-icon-image" src="'+esc(p.iconUrl)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'')+'<span class="project-icon-fallback">'+esc((p.title||'V').slice(0,1).toUpperCase())+'</span></span><span class="project-type">'+esc(type||category)+'</span></div><h4>'+esc(p.title)+'</h4><p>'+esc(p.description||'No description provided.')+'</p><div class="content-source-badges">'+badges+'</div><div class="result-meta">↓ '+Number(p.downloads||0).toLocaleString()+' downloads'+(p.author?' · '+esc(p.author):'')+'</div>'+(projectId?'<button class="secondary release-btn" data-id="'+esc(projectId)+'" data-slug="'+esc(p.slug||p.projectId||'')+'">MODRINTH RELEASES</button><div class="release-list" id="r-'+esc(projectId)+'"></div>':'')+(curseId?'<button class="secondary curse-release-btn" data-id="'+esc(curseId)+'">CURSEFORGE FILES</button><div class="release-list" id="cf-r-'+esc(curseId)+'"></div>':'')+'</article>';
   }).join('');
   results.querySelectorAll('.project-icon-image').forEach(image=>{
    image.addEventListener('load',()=>image.parentElement.classList.add('has-image'),{once:true});
    image.addEventListener('error',()=>image.remove(),{once:true});
   });
   results.querySelectorAll('.release-btn').forEach(button=>button.onclick=async()=>{
    const out=$('#r-'+CSS.escape(button.dataset.id));button.disabled=true;out.textContent='Checking compatible releases…';
    try{
     const needsLoader=type==='mod',selectedLoader=needsLoader?loader.value.toLowerCase():null;
     const releases=await getProjectVersions(button.dataset.id,type==='modpack'?{}:{gameVersion:version.value,loaders:needsLoader&&loader.value!=='Vanilla'?[selectedLoader]:[]});
     const compatible=releases.filter(item=>type==='modpack'||(item.game_versions?.includes(version.value)&&(!needsLoader||loader.value==='Vanilla'||item.loaders?.includes(selectedLoader))));
     if(!compatible.length){out.textContent='No compatible release for '+version.value+(needsLoader?' / '+loader.value:'')+'.';return;}
     out.innerHTML=compatible.slice(0,5).map((item,index)=>'<div class="release-item"><b>'+esc(item.name||item.version_number)+'</b><small>'+esc(item.version_number)+' · '+esc((item.game_versions||[]).join(', '))+' · '+esc((item.loaders||[]).join(', '))+'</small><button class="primary install-content-btn" data-index="'+index+'">'+(type==='modpack'?'DOWNLOAD & IMPORT':type==='mod'?'VERIFY & INSTALL MOD':'VERIFY & INSTALL')+'</button></div>').join('');
     out.querySelectorAll('.install-content-btn').forEach((installButton,index)=>installButton.onclick=async()=>{
      if(needsLoader&&!['Fabric','Quilt'].includes(loader.value)){note('Select a Fabric or Quilt instance before installing mods.');return;}
      const selected=compatible[index],file=selected.files?.find(x=>x.primary)||selected.files?.[0];
      if(!file||!file.hashes?.sha512||!Number.isSafeInteger(file.size)||file.size<=0){out.textContent='This release has no usable SHA-512 and size metadata.';return;}
      if(type==='modpack'&&!file.filename.toLowerCase().endsWith('.mrpack')){out.textContent='This Modrinth release is not a .mrpack archive.';return;}
      if(!globalThis.confirm(type==='modpack'?'Download, verify and import this Modrinth modpack into the default desktop instance?':'Verify and install this file into the default Minecraft instance?'))return;
      installButton.disabled=true;installButton.textContent='VERIFYING…';
      try{
       if(type==='modpack'&&window.vyreAndroid&&typeof window.vyreAndroid.importModrinthModpack==='function'){
        installButton.textContent='IMPORTING ON ANDROID…';const callbackId='mrpack-'+Date.now()+'-'+Math.random().toString(36).slice(2,9);
        const imported=await new Promise((resolve,reject)=>{window.__vyreAndroidPending=window.__vyreAndroidPending||{};window.__vyreAndroidPending[callbackId]={resolve,reject};window.__vyreAndroidResolve=(id,payload)=>{const pending=window.__vyreAndroidPending?.[id];if(!pending)return;delete window.__vyreAndroidPending[id];if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}else pending.reject(new Error(payload?.value||'Android modpack import failed'));};window.vyreAndroid.importModrinthModpack(file.url,file.filename,file.hashes.sha512,callbackId);});
        installButton.textContent='FILES IMPORTED';note('Imported '+imported.name+' for Minecraft '+imported.gameVersion+': '+imported.installedFiles+' files installed, '+imported.skippedFiles+' existing/optional files skipped. '+imported.message);return;
       }
       if(type==='modpack'){
        installButton.textContent='SAVING ARCHIVE…';await installPerformanceModsWithNativeHost({instanceId:'default',files:[{filename:file.filename,url:file.url,hashAlgorithm:'sha512',hash:file.hashes.sha512,size:file.size,projectId:selected.project_id,versionId:selected.id,gameVersion:version.value}],targetDirectory:'modpacks'});
        installButton.textContent='READING MANIFEST…';const pack=await inspectModrinthModpackWithNativeHost({instanceId:'default',archiveFilename:file.filename,expectedSha512:file.hashes.sha512});
        const gameVersion=pack.gameVersion,dependencies=pack.dependencies||{};let packLoader='Vanilla',fabricProfile=null,quiltProfile=null;
        if(dependencies.forge||dependencies.neoforge)throw new Error('Forge/NeoForge modpack execution remains Coming Soon.');
        if(dependencies['fabric-loader']&&dependencies['quilt-loader'])throw new Error('This pack declares multiple mod loaders and cannot be imported safely.');
        if(dependencies['fabric-loader']){packLoader='Fabric';const available=await getFabricLoaderVersions(gameVersion);if(!available.find(item=>item.loader?.version===dependencies['fabric-loader']))throw new Error('Required Fabric loader version unavailable.');fabricProfile=await getFabricInstallMetadata(gameVersion,dependencies['fabric-loader']);fabricProfile=await resolveFabricLibraryIntegrity(fabricProfile);}
        else if(dependencies['quilt-loader']){packLoader='Quilt';const available=await getQuiltLoaderVersions(gameVersion);if(!available.find(item=>item.loader?.version===dependencies['quilt-loader']))throw new Error('Required Quilt loader version unavailable.');quiltProfile=await getQuiltInstallMetadata(gameVersion,dependencies['quilt-loader']);quiltProfile=await resolveQuiltLibraryIntegrity(quiltProfile);}
        const caps=await getNativeCapabilities(),platform=caps.platform==='win32'?'windows':caps.platform==='darwin'?'macOS':caps.platform==='linux'?'linux':null;if(!caps.gameFiles||!platform)throw new Error('Full modpack import is available only in the Windows/Linux native desktop build.');
        if(![...version.options].some(option=>option.value===gameVersion)){const option=document.createElement('option');option.value=gameVersion;option.textContent=gameVersion;version.add(option);}version.value=gameVersion;loader.value=packLoader;saveProfile();
        installButton.textContent='INSTALLING GAME & LOADER…';const prepared=await prepareMinecraftInstallPlan({version:gameVersion,instanceId:'default',platform:{os:platform,arch:'x64'},fabricProfile,quiltProfile});
        const gameResult=await installGameFilesWithNativeHost(prepared.installPlan);installButton.textContent='EXTRACTING NATIVE LIBRARIES…';const nativePlan=createNativeExtractionPlan(prepared.metadata,{os:platform,arch:'x64'});
        await extractNativeLibrariesWithNativeHost({instanceId:'default',versionId:gameVersion,archives:nativePlan.archives});await saveVersionMetadataWithNativeHost({instanceId:'default',versionId:gameVersion,metadata:prepared.metadata});
        const javaRequirement=prepared.metadata.javaVersion?.component?prepared.metadata.javaVersion:{majorVersion:8,legacy:true};installButton.textContent='INSTALLING JAVA '+javaRequirement.majorVersion+'…';
        const runtimeManifest=await getJavaRuntimeManifest({os:platform,arch:'x64'}),runtimePlan=javaRequirement.legacy?createJavaRuntimeInstallPlanForMajor(runtimeManifest,javaRequirement.majorVersion,{os:platform,arch:'x64'}):createJavaRuntimeInstallPlan(runtimeManifest,javaRequirement,{os:platform,arch:'x64'});
        const runtimeResult=await provisionJavaRuntime(runtimePlan);set('vyre-java-'+gameVersion,runtimeResult.javaExecutable);installButton.textContent='INSTALLING MODPACK CONTENT…';
        const imported=await installModrinthModpackWithNativeHost({instanceId:'default',archiveFilename:file.filename,expectedGameVersion:gameVersion,expectedSha512:file.hashes.sha512});
        installButton.textContent='IMPORTED';note('Imported '+pack.name+': '+imported.downloaded+' mods/files and '+imported.installedOverrides+' config files. '+imported.optionalSkipped+' optional files skipped. '+gameResult.installed+' game files and Java '+runtimePlan.majorVersion+' ready. Choose Play.');
       }else{
        let files;if(type==='mod'){const plan=await resolvePerformanceInstallPlan({gameVersion:version.value,loader:loader.value,selectedProjects:[{slug:button.dataset.slug,name:button.closest('.result-card').querySelector('h4').textContent}],getProjectVersions,getVersion:getModrinthVersion});files=plan.files;}
        else files=[{filename:file.filename,url:file.url,hashAlgorithm:'sha512',hash:file.hashes.sha512,size:file.size,projectId:selected.project_id,versionId:selected.id,gameVersion:version.value}];
        const targetDirectory=type==='mod'?'mods':type==='resourcepack'?'resourcepacks':type==='shader'?'shaderpacks':'modpacks';installButton.textContent='DOWNLOADING…';
        const installed=await installPerformanceModsWithNativeHost({instanceId:'default',files,targetDirectory});installButton.textContent='SAVED';note('Installed '+installed.installed+' verified file(s) into '+targetDirectory+'.');
       }
      }catch(error){installButton.disabled=false;installButton.textContent='RETRY';out.insertAdjacentHTML('beforeend','<small class="error-text">'+esc(error.message)+'</small>');}
     });
    }catch(error){out.textContent=error.message;}
    finally{button.disabled=false;}
   });
   results.querySelectorAll('.curse-release-btn').forEach(button=>button.onclick=async()=>{
    const out=$('#cf-r-'+CSS.escape(button.dataset.id));button.disabled=true;out.textContent='Loading CurseForge files…';
    try{
     const files=await getCurseForgeFiles(button.dataset.id,{gameVersion:version.value,modLoaderType:getCurseForgeLoaderType(loader.value),pageSize:12});
     const rows=(files.data||[]).filter(file=>file.isAvailable!==false);
     if(!rows.length){out.textContent='No available CurseForge files match Minecraft '+version.value+'.';return;}
     out.innerHTML=rows.slice(0,6).map((file,index)=>'<div class="release-item"><b>'+esc(file.displayName||file.fileName||'Unnamed file')+'</b><small>'+esc(file.fileName||'')+' · '+esc(file.fileDate||'')+' · '+(file.isAvailable?'Available':'Unavailable')+'</small><button class="primary cf-install-btn" data-index="'+index+'">'+(category==='modpacks'?'IMPORT NOT AVAILABLE':category==='worlds'?'WORLD INSTALL NOT AVAILABLE':'VERIFY & INSTALL')+'</button></div>').join('');
     out.querySelectorAll('.cf-install-btn').forEach((installButton,index)=>installButton.onclick=async()=>{
      if(category==='modpacks'){note('CurseForge modpack manifest import is not implemented yet. No files were installed.');return;}
      if(category==='worlds'){note('World installation is not implemented yet. No files were installed.');return;}
      if(category==='mods'&&!['Fabric','Quilt'].includes(loader.value)){note('CurseForge mod installation currently requires a Fabric or Quilt instance. Forge/NeoForge remain Coming Soon.');return;}
      let verified;
      try{verified=createCurseForgeInstallFile(rows[index],{gameVersion:version.value,loader:loader.value});}
      catch(error){out.insertAdjacentHTML('beforeend','<small class="error-text">'+esc(error.message)+'</small>');return;}
      if(!globalThis.confirm('Download and verify '+verified.filename+' into the default '+category+' folder?'))return;
      const targetDirectory=category==='mods'?'mods':category==='resourcepacks'?'resourcepacks':'shaderpacks';
      installButton.disabled=true;installButton.textContent='VERIFYING SHA-1…';
      try{
       const installed=await installPerformanceModsWithNativeHost({instanceId:'default',files:[verified],targetDirectory});
       installButton.textContent='INSTALLED';note('Installed '+installed.installed+' verified CurseForge file(s) into '+targetDirectory+'.');
      }catch(error){installButton.disabled=false;installButton.textContent='RETRY';out.insertAdjacentHTML('beforeend','<small class="error-text">'+esc(error.message)+'</small>');}
     });
    }catch(error){out.textContent=error.message;}
    finally{button.disabled=false;}
   });
  }catch(error){results.innerHTML='<article class="panel error-panel">'+esc(error.message)+'. Check connection.</article>';}
  finally{btn.disabled=false;btn.textContent='SEARCH';}
 }
 btn.onclick=run;q.onkeydown=event=>{if(event.key==='Enter')run();};run();
 work.querySelectorAll('.content-category').forEach(tab=>tab.onclick=()=>{const next=tab.dataset.category;if(next==='versions'){versions();return;}category=next;work.querySelectorAll('.content-category').forEach(item=>item.classList.toggle('active',item===tab));run();});
 $('#content-download-tab').onclick=()=>{ $('#content-download-tab').classList.add('active');$('#content-library-tab').classList.remove('active');$('#content-download-view').hidden=false;$('#content-library-view')?.remove(); };
 $('#content-library-tab').onclick=()=>{ $('#content-download-tab').classList.remove('active');$('#content-library-tab').classList.add('active');$('#content-download-view').hidden=true;let view=$('#content-library-view');if(!view){view=document.createElement('div');view.id='content-library-view';$('#content-download-view').after(view);}modsLibrary(view);};
}
async function modsLibrary(container){
 container.innerHTML=`<div class="library-toolbar"><input id="library-search" placeholder="Search downloaded files…"><select id="library-type"><option value="mods">Mods</option><option value="resourcepacks">Resource Packs</option><option value="shaderpacks">Shaders</option><option value="modpacks">Modpacks</option></select><button class="secondary" id="library-refresh">↻ REFRESH</button></div><div class="library-list" id="library-list"><article class="panel">Loading files…</article></div><p class="subnote" id="library-note">Installed files are read from this device's VYRE instance storage.</p>`;
 const list=$('#library-list'),type=$('#library-type'),search=$('#library-search'),noteText=$('#library-note');
 const callAndroid=(method,args)=>new Promise((resolve,reject)=>{const id='lib-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);window.__vyreAndroidPending=window.__vyreAndroidPending||{};window.__vyreAndroidPending[id]={resolve,reject};window.__vyreAndroidResolve=(key,payload)=>{const pending=window.__vyreAndroidPending?.[key];if(!pending)return;delete window.__vyreAndroidPending[key];if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}else pending.reject(new Error(payload?.value||'Native content operation failed'));};window.vyreAndroid[method](...args,id);});
 async function load(){
  list.innerHTML='<article class="panel">Reading installed files…</article>';
  try{
   let rows=[];
   if(window.vyreAndroid&&typeof window.vyreAndroid.listInstalledContent==='function'){
    const result=await callAndroid('listInstalledContent',[type.value]);rows=result.files||[];
    const q=search.value.trim().toLowerCase(),filtered=rows.filter(x=>x.filename.toLowerCase().includes(q));
    list.innerHTML=filtered.length?filtered.map(x=>`<article class="library-row"><div class="library-file-icon">${type.value==='mods'?'✣':type.value==='modpacks'?'▦':type.value==='shaderpacks'?'◉':'▧'}</div><div class="library-file-copy"><b>${esc(x.filename.replace(/\\.disabled$/i,''))}</b><small>${(x.size/1024/1024).toFixed(2)} MB · ${x.enabled?'Enabled':'Disabled'}</small></div>${type.value==='mods'?`<label class="library-toggle"><input type="checkbox" class="mod-enabled" data-file="${esc(x.filename)}" ${x.enabled?'checked':''}><span>${x.enabled?'ON':'OFF'}</span></label>`:''}<button class="library-info" data-file="${esc(x.filename)}" aria-label="File information">ⓘ</button></article>`).join(''):'<article class="panel">No downloaded files in this folder yet.</article>';
    list.querySelectorAll('.mod-enabled').forEach(input=>input.onchange=async()=>{input.disabled=true;try{await callAndroid('setModEnabled',[input.dataset.file,input.checked]);note(input.checked?'Mod enabled':'Mod disabled');await load();}catch(error){input.checked=!input.checked;note(error.message);input.disabled=false;}});
    list.querySelectorAll('.library-info').forEach(button=>button.onclick=()=>note(button.dataset.file));
    noteText.textContent='Android private storage · '+rows.length+' file(s) in '+type.value+'. Mods can be enabled or disabled without deleting them.';
   }else if(window.vyreNative&&typeof window.vyreNative.listInstalledContent==='function'){
    const result=await window.vyreNative.listInstalledContent({instanceId:'default',targetDirectory:type.value});rows=result.files||[];
    list.innerHTML=rows.length?rows.map(x=>`<article class="library-row"><div class="library-file-icon">${type.value==='mods'?'✣':type.value==='modpacks'?'▦':type.value==='shaderpacks'?'◉':'▧'}</div><div class="library-file-copy"><b>${esc(x.filename.replace(/\\.disabled$/i,''))}</b><small>${(x.size/1024/1024).toFixed(2)} MB · ${x.enabled?'Enabled':'Disabled'}</small></div>${type.value==='mods'? `<label class="library-toggle"><input type="checkbox" class="mod-enabled" data-file="${esc(x.filename)}" ${x.enabled?'checked':''}><span>${x.enabled?'ON':'OFF'}</span></label>`:''}</article>`).join(''):'<article class="panel">No downloaded files yet.</article>';
    list.querySelectorAll('.mod-enabled').forEach(input=>input.onchange=async()=>{input.disabled=true;try{await window.vyreNative.setModEnabled({instanceId:'default',filename:input.dataset.file,enabled:input.checked});await load();}catch(error){input.checked=!input.checked;note(error.message);input.disabled=false;}});
   }else{list.innerHTML='<article class="panel">Installed-file management needs the updated native VYRE build. Your downloaded files have not been changed.</article>';}
  }catch(error){list.innerHTML='<article class="panel error-panel">'+esc(error.message)+'</article>';}
 }
 type.onchange=load;search.oninput=load;$('#library-refresh').onclick=load;await load();
}
async function curseforge(){
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">CURSEFORGE CATALOG</span><h3>Explore Minecraft projects</h3></div><span class="coming">${CURSEFORGE_PROXY_CONFIGURED?'PROXY URL SET':'PROXY REQUIRED'}</span></div>
 <div class="searchbar"><input id="cf-q" placeholder="Search mods and modpacks…"><select id="cf-kind"><option value="6">Mods</option><option value="4471">Modpacks</option><option value="12">Resource packs</option><option value="6552">Shaders</option></select><button class="primary" id="cf-search">SEARCH</button></div>
 <p class="subnote">CurseForge API requests are routed through your private proxy. The API key is never sent to this browser. Configure <code>VITE_CURSEFORGE_PROXY</code> in the hosting environment and deploy the Worker first.</p><div id="cf-results" class="result-grid"><article class="panel">Search the CurseForge catalog.</article></div>`;
 const q=$('#cf-q'),kind=$('#cf-kind'),btn=$('#cf-search'),out=$('#cf-results');
 async function run(){btn.disabled=true;btn.textContent='SEARCHING…';out.innerHTML='<article class="panel">Loading CurseForge projects…</article>';try{const data=await searchCurseForge({searchFilter:q.value.trim(),classId:Number(kind.value),gameVersion:version.value,pageSize:18,modLoaderType:({'Vanilla':0,'Forge':1,'Fabric':4,'Quilt':5,'NeoForge':6,'OptiFine':0})[loader.value]||0});const hits=data.data||[];if(!hits.length){out.innerHTML='<article class="panel">No projects found for these filters.</article>';return;}out.innerHTML=hits.map(p=>`<article class="result-card"><div class="result-top"><span class="project-icon">${esc((p.name||'C').slice(0,1).toUpperCase())}</span><span class="project-type">CURSEFORGE</span></div><h4>${esc(p.name)}</h4><p>${esc(p.summary||'No description provided.')}</p><div class="result-meta">↓ ${Number(p.downloadCount||0).toLocaleString()} downloads</div><button class="secondary cf-files" data-id="${Number(p.id)}">VIEW FILES</button><div class="release-list" id="cf-files-${Number(p.id)}"></div></article>`).join('');out.querySelectorAll('.cf-files').forEach(b=>b.onclick=async()=>{const target=$('#cf-files-'+b.dataset.id);b.disabled=true;target.textContent='Loading files…';try{const files=await getCurseForgeFiles(b.dataset.id,{gameVersion:version.value});const rows=files.data||[];target.innerHTML=rows.length?rows.slice(0,5).map(file=>`<div class="release-item"><b>${esc(file.displayName||file.fileName)}</b><small>${esc(file.fileDate||'')} · ${file.isAvailable?'Available':'Unavailable'}</small></div>`).join(''):'No files for this version.'}catch(e){target.textContent=e.message}finally{b.disabled=false}})}catch(e){out.innerHTML=`<article class="panel error-panel">${esc(e.message)}</article>`}finally{btn.disabled=false;btn.textContent='SEARCH'}}btn.onclick=run;q.onkeydown=e=>{if(e.key==='Enter')run()};if(CURSEFORGE_PROXY_CONFIGURED)run();else out.innerHTML='<article class="panel">Proxy is not deployed/configured yet. Follow docs/CURSEFORGE.md to connect the Worker.</article>';
}

async function versions(){
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">OFFICIAL MOJANG MANIFEST</span><h3>All Minecraft Java versions</h3></div><span class="coming">LIVE DATA</span></div>
 <div class="searchbar"><input id="version-search" placeholder="Search 1.8.9, 1.21.11…"><select id="version-type"><option value="all">All types</option><option value="release">Releases</option><option value="snapshot">Snapshots</option><option value="old_beta">Old beta</option><option value="old_alpha">Old alpha</option></select></div>
 <p class="subnote">Versions are loaded from Mojang's official manifest. Selecting a version updates your saved profile and inspects its official client download metadata.</p>
 <div id="vlist" class="version-list"><article class="panel">Loading official version manifest…</article></div><div id="version-detail"></div>`;
 const list=$('#vlist'),search=$('#version-search'),type=$('#version-type'),detail=$('#version-detail');
 try{
  const manifest=await getMinecraftManifest();
  const render=()=>{
   const q=search.value.trim().toLowerCase();
   const rows=manifest.versions.filter(v=>(type.value==='all'||v.type===type.value)&&(!q||v.id.toLowerCase().includes(q))).slice(0,100);
   list.innerHTML=rows.length?rows.map(v=>`<article class="version-row"><div><b>${esc(v.id)}</b><small>${esc(v.type)} · ${new Date(v.releaseTime).toLocaleDateString()}</small></div><button class="secondary choose" data-v="${esc(v.id)}">SELECT</button></article>`).join(''):'<article class="panel">No matching versions.</article>';
   list.querySelectorAll('.choose').forEach(b=>b.onclick=async()=>{
    version.value=b.dataset.v;saveProfile();detail.innerHTML='<article class="panel">Reading official metadata…</article>';
    try{
     const caps=await getNativeCapabilities();
     const installableLoader=loader.value==='Vanilla'||loader.value==='Fabric'||loader.value==='Quilt';
     let forgeBuilds=[],neoForgeBuilds=[],androidLoaderVersions=[];
     if(loader.value==='Forge')forgeBuilds=await getForgeVersions(b.dataset.v);
     if(window.vyreAndroid&&loader.value==='Fabric')androidLoaderVersions=await getFabricLoaderVersions(b.dataset.v);
     if(window.vyreAndroid&&loader.value==='Quilt')androidLoaderVersions=await getQuiltLoaderVersions(b.dataset.v);
     if(loader.value==='NeoForge')neoForgeBuilds=await getNeoForgeVersions(b.dataset.v);
     detail.innerHTML=`<article class="panel install-preview"><div class="section-head"><div><span class="eyebrow">VERSION SELECTED</span><h3>Minecraft ${esc(b.dataset.v)}</h3></div><span class="coming">${caps.available?esc(caps.platform):'BROWSER PREVIEW'}</span></div>
      <p>Prepare official version metadata, inherited libraries and verified game files for this instance.</p>
      <p class="subnote">Vanilla, Fabric, Quilt and NeoForge installer metadata/file preparation are connected. NeoForge processor execution remains safely disabled. Forge processor execution and automatic OptiFine installation remain pending.</p>
      <p class="subnote">${loader.value==='Vanilla'?'Vanilla installation is selected.':loader.value==='Fabric'?'Fabric installation is selected.':loader.value==='Quilt'?'Quilt installation is selected.':loader.value==='NeoForge'?'Choose an official NeoForge build to prepare its verified installer and game files.':loader.value==='Forge'?'Choose an official Forge build to download and inspect its embedded metadata.':'You selected '+esc(loader.value)+'. This loader is not available yet; choose Vanilla, Fabric, Quilt, NeoForge or Forge inspection.'}</p>
      ${loader.value==='Forge'?`<label>OFFICIAL FORGE BUILD</label><select id="forge-build">${forgeBuilds.map(item=>'<option value="'+esc(item.forgeVersion)+'">'+esc(item.forgeVersion)+' · '+esc(item.channel)+'</option>').join('')}</select><button class="primary" id="inspect-forge" ${caps.gameFiles&&forgeBuilds.length&&!window.vyreAndroid?'':'disabled'}>DOWNLOAD & INSPECT FORGE</button>`:''}
      ${loader.value==='NeoForge'?`<label>OFFICIAL NEOFORGE BUILD</label><select id="neoforge-build">${neoForgeBuilds.map(item=>'<option value="'+esc(item.neoForgeVersion)+'">'+esc(item.neoForgeVersion)+' · '+esc(item.channel)+'</option>').join('')}</select><button class="primary" id="install-neoforge" ${caps.gameFiles&&neoForgeBuilds.length&&!window.vyreAndroid?'':'disabled'}>INSTALL & PREPARE NEOFORGE</button>`:''}
      ${window.vyreAndroid&&(loader.value==='Fabric'||loader.value==='Quilt')?`<label>ANDROID ${loader.value.toUpperCase()} LOADER VERSION</label><select id="android-loader-build">${androidLoaderVersions.map(item=>'<option value="'+esc(item.loader.version)+'">'+esc(item.loader.version)+'</option>').join('')}</select>`:''}
      <button class="primary" id="install-version" ${caps.gameFiles&&installableLoader&&!window.vyreAndroid?'':'disabled'}>${caps.gameFiles&&installableLoader&&!window.vyreAndroid?'INSTALL '+(loader.value==='Fabric'?'FABRIC':loader.value==='Quilt'?'QUILT':loader.value==='NeoForge'?'NEOFORGE':'VANILLA')+' WITH VYRE':'DESKTOP INSTALLER'}</button>${window.vyreAndroid?'<button class="primary" id="install-android-version">INSTALL VANILLA FILES ON ANDROID</button>':''}<div class="release-list" id="install-status"></div></article>`;
     if(window.vyreAndroid){
       const androidButton=$('#install-android-version'),status=$('#install-status');
       if(androidButton){
         const androidLoaderSupported=['Vanilla','Fabric','Quilt'].includes(loader.value);
         const loaderVersionsReady=loader.value==='Vanilla'||androidLoaderVersions.length>0;
         androidButton.textContent='INSTALL '+loader.value.toUpperCase()+' FILES ON ANDROID';
         androidButton.disabled=!androidLoaderSupported||!loaderVersionsReady;
         if(!androidLoaderSupported){
           status.textContent='Android currently supports verified Vanilla, Fabric and Quilt file provisioning. Forge and NeoForge processors are not integrated.';
         }else if(!loaderVersionsReady){
           status.textContent='No compatible '+loader.value+' loader versions are available for Minecraft '+b.dataset.v+'.';
         }else{
           androidButton.onclick=async()=>{
             androidButton.disabled=true;androidButton.textContent='INSTALLING…';
             status.textContent='Fetching official Mojang and '+loader.value+' metadata, then downloading SHA-1 verified game and loader libraries/assets. Keep VYRE open.';
             try{
               const callbackId='mc-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
               const loaderVersion=loader.value==='Vanilla'?'':$('#android-loader-build').value;
               const result=await new Promise((resolve,reject)=>{
                 window.__vyreAndroidPending=window.__vyreAndroidPending||{};
                 window.__vyreAndroidPending[callbackId]={resolve,reject};
                 window.__vyreAndroidResolve=(id,payload)=>{
                   const pending=window.__vyreAndroidPending?.[id];if(!pending)return;
                   delete window.__vyreAndroidPending[id];
                   if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}
                   else pending.reject(new Error(payload?.value||'Android Minecraft installation failed'));
                 };
                 window.vyreAndroid.installMinecraftVersionWithLoader(b.dataset.v,loader.value,loaderVersion,callbackId);
               });
               status.textContent='Minecraft '+result.version+' · '+result.loader+(result.loaderVersion?' '+result.loaderVersion:'')+' installed: '+result.librariesInstalled+' libraries and '+result.assetsInstalled+' assets verified. '+result.message;
             }catch(error){status.textContent='Minecraft installation failed: '+error.message;}
             finally{androidButton.disabled=false;androidButton.textContent='INSTALL '+loader.value.toUpperCase()+' FILES ON ANDROID';}
           };
         }
       }
     }
     if(loader.value==='Forge'){
       const inspectButton=$('#inspect-forge'),status=$('#install-status');
       if(inspectButton)inspectButton.onclick=async()=>{
         inspectButton.disabled=true;status.textContent='Resolving official Forge installer checksum and size…';
         try{
           const forgeVersion=$('#forge-build').value;
           const descriptor=await resolveForgeInstallerIntegrity(b.dataset.v,forgeVersion);
           const downloadPlan=createForgeInstallerFilePlan(descriptor,{instanceId:'default'});
           status.textContent='Downloading verified Forge installer JAR…';
           const downloaded=await installGameFilesWithNativeHost(downloadPlan);
           status.textContent='Installer verified. Reading only install_profile.json and version.json…';
           const archive=await inspectForgeInstallerWithNativeHost({instanceId:'default',gameVersion:b.dataset.v,forgeVersion});
           const forgeProfile=parseForgeInstallerProfile({...archive,gameVersion:b.dataset.v,forgeVersion});
           const processorPlan=createForgeProcessorPlan(forgeProfile,{side:'client'});
           const processorReview=createForgeProcessorPreflight(processorPlan);
           status.textContent=processorReview.summary+' Reviewed '+processorReview.operationCount+' operation(s); execution remains disabled.';
           const processorArtifacts=await resolveForgeProcessorArtifactPlan(forgeProfile,processorPlan);
           if(processorArtifacts.downloads.length){
             status.textContent='Downloading '+processorArtifacts.downloads.length+' verified Forge processor dependencies…';
             const dependencyPlan=createForgeProcessorDependencyFilePlan(processorArtifacts,{instanceId:'default',gameVersion:b.dataset.v});
             const dependencyResult=await installGameFilesWithNativeHost(dependencyPlan);
             status.textContent=dependencyResult.installed+' Forge processor dependencies verified. Preparing complete Minecraft + Forge file plan…';
           }
           const platform=caps.platform==='win32'?'windows':caps.platform==='darwin'?'macOS':caps.platform==='linux'?'linux':null;
           if(!platform)throw new Error('This native platform is not supported for Forge installation.');
           const prepared=await prepareMinecraftInstallPlan({
             version:b.dataset.v,instanceId:'default',platform:{os:platform,arch:'x64'},forgeProfile
           });
           status.textContent='Downloading '+prepared.installPlan.fileCount+' verified Minecraft and Forge files ('+(prepared.installPlan.totalBytes/1048576).toFixed(1)+' MB)…';
           const gameResult=await installGameFilesWithNativeHost(prepared.installPlan);
           status.textContent='Verified '+gameResult.installed+' game files. Checking Forge processor input files and tool dependencies…';
           const processorManifest=createForgeProcessorPathManifest(processorPlan,{instanceId:'default',gameVersion:b.dataset.v});
           const inputVerification=await verifyForgeProcessorInputsWithNativeHost({instanceId:'default',manifest:processorManifest});
           if(!inputVerification.ready){
             throw new Error(describeForgeProcessorVerificationIssues(inputVerification));
           }
           status.textContent='Verified '+inputVerification.steps.length+' Forge processor step(s), '+inputVerification.steps.reduce((count,step)=>count+step.files.length,0)+' tool/input file(s). SHA-1 values are local observations only; no processor was executed. Extracting Forge/Minecraft native libraries…';
           const nativePlan=createNativeExtractionPlan(prepared.metadata,{os:platform,arch:'x64'});
           const nativeResult=await extractNativeLibrariesWithNativeHost({
             instanceId:'default',versionId:b.dataset.v,archives:nativePlan.archives
           });
           status.textContent='Native extraction complete. Saving merged Forge version metadata…';
           await saveVersionMetadataWithNativeHost({
             instanceId:'default',versionId:b.dataset.v,metadata:prepared.metadata
           });
           const javaRequirement=prepared.metadata.javaVersion?.component
             ?prepared.metadata.javaVersion:{majorVersion:8,legacy:true};
           status.textContent='Provisioning Java '+javaRequirement.majorVersion+' for the Forge profile…';
           const runtimeManifest=await getJavaRuntimeManifest({os:platform,arch:'x64'});
           const runtimePlan=javaRequirement.legacy
             ?createJavaRuntimeInstallPlanForMajor(runtimeManifest,javaRequirement.majorVersion,{os:platform,arch:'x64'})
             :createJavaRuntimeInstallPlan(runtimeManifest,javaRequirement,{os:platform,arch:'x64'});
           const runtimeResult=await provisionJavaRuntime(runtimePlan);
           set('vyre-java-'+b.dataset.v,runtimeResult.javaExecutable);
           status.textContent='Forge preparation complete: '+downloaded.installed+' installer, '+gameResult.installed+' Minecraft/Forge files, '+nativeResult.extracted+' native files, metadata saved and Java '+runtimePlan.majorVersion+' installed. Forge processor execution is still pending; this profile is not yet guaranteed playable.';

         }catch(error){status.textContent=error.message;}
         finally{inspectButton.disabled=false;}
       };
     }
     if(loader.value==='NeoForge'){
       const neoButton=$('#install-neoforge'),status=$('#install-status');
       if(neoButton)neoButton.onclick=async()=>{neoButton.disabled=true;status.textContent='Resolving official NeoForge installer checksum and size…';try{
         const neoVersion=$('#neoforge-build').value;
         const descriptor=await resolveNeoForgeInstallerIntegrity(b.dataset.v,neoVersion);
         const downloadPlan=createNeoForgeInstallerFilePlan(descriptor,{instanceId:'default'});
         status.textContent='Downloading verified NeoForge installer JAR…';
         const downloaded=await installGameFilesWithNativeHost(downloadPlan);
         status.textContent='Inspecting only NeoForge install_profile.json and version.json…';
         const archive=await inspectNeoForgeInstallerWithNativeHost({instanceId:'default',gameVersion:b.dataset.v,neoForgeVersion:neoVersion});
         const neoProfile=parseNeoForgeInstallerProfile({...archive,gameVersion:b.dataset.v,neoForgeVersion:neoVersion});
         const processorPlan=createForgeProcessorPlan(neoProfile,{side:'client'});
         const processorReview=createForgeProcessorPreflight(processorPlan);
         status.textContent=processorReview.summary+' Reviewed '+processorReview.operationCount+' NeoForge operation(s); execution remains disabled.';
         const processorArtifacts=await resolveForgeProcessorArtifactPlan(neoProfile,processorPlan);
         if(processorArtifacts.downloads.length){
           status.textContent='Downloading '+processorArtifacts.downloads.length+' verified NeoForge processor dependencies…';
           const dependencyPlan=createForgeProcessorDependencyFilePlan(processorArtifacts,{instanceId:'default',gameVersion:b.dataset.v});
           const dependencyResult=await installGameFilesWithNativeHost(dependencyPlan);
           status.textContent=dependencyResult.installed+' NeoForge processor dependencies verified. Preparing Minecraft + NeoForge files…';
         }
         const platform=caps.platform==='win32'?'windows':caps.platform==='darwin'?'macOS':caps.platform==='linux'?'linux':null;
         if(!platform)throw new Error('This native platform is not supported for NeoForge installation.');
         const prepared=await prepareMinecraftInstallPlan({version:b.dataset.v,instanceId:'default',platform:{os:platform,arch:'x64'},neoforgeProfile:neoProfile});
         status.textContent='Downloading '+prepared.installPlan.fileCount+' verified Minecraft and NeoForge files ('+(prepared.installPlan.totalBytes/1048576).toFixed(1)+' MB)…';
         const gameResult=await installGameFilesWithNativeHost(prepared.installPlan);
         const processorManifest=createForgeProcessorPathManifest(processorPlan,{instanceId:'default',gameVersion:b.dataset.v});
         const inputVerification=await verifyForgeProcessorInputsWithNativeHost({instanceId:'default',manifest:processorManifest});
         if(!inputVerification.ready)throw new Error(describeForgeProcessorVerificationIssues(inputVerification));
         status.textContent='Verified '+inputVerification.steps.length+' NeoForge processor step(s) and '+inputVerification.steps.reduce((count,step)=>count+step.files.length,0)+' tool/input file(s). No installer code was executed. Extracting NeoForge/Minecraft native libraries…';
         const nativePlan=createNativeExtractionPlan(prepared.metadata,{os:platform,arch:'x64'});
         const nativeResult=await extractNativeLibrariesWithNativeHost({instanceId:'default',versionId:b.dataset.v,archives:nativePlan.archives});
         const metadata={...prepared.metadata,vyreNeoForgeProfile:true,vyreNeoForgeProcessorsPending:neoProfile.requiresProcessors,vyreNeoForgeProcessorCount:neoProfile.processors.length};
         await saveVersionMetadataWithNativeHost({instanceId:'default',versionId:b.dataset.v,metadata});
         const javaRequirement=metadata.javaVersion?.component?metadata.javaVersion:{majorVersion:8,legacy:true};
         const runtimeManifest=await getJavaRuntimeManifest({os:platform,arch:'x64'});
         const runtimePlan=javaRequirement.legacy?createJavaRuntimeInstallPlanForMajor(runtimeManifest,javaRequirement.majorVersion,{os:platform,arch:'x64'}):createJavaRuntimeInstallPlan(runtimeManifest,javaRequirement,{os:platform,arch:'x64'});
         const runtimeResult=await provisionJavaRuntime(runtimePlan);set('vyre-java-'+b.dataset.v,runtimeResult.javaExecutable);
         status.textContent='NeoForge preparation complete: '+downloaded.installed+' installer, '+gameResult.installed+' game/library files, '+nativeResult.extracted+' native files, '+inputVerification.steps.length+' processor step(s) preflighted and Java '+runtimePlan.majorVersion+' installed. Processor execution remains disabled; Play stays blocked when installer processors are required.';
       }catch(error){status.textContent=error.message;}finally{neoButton.disabled=false;}};
     }
     if(!installableLoader)return;
     $('#install-version').onclick=async()=>{const button=$('#install-version'),status=$('#install-status');button.disabled=true;status.textContent='Preparing verified '+loader.value+' metadata…';try{
       const platform=caps.platform==='win32'?'windows':caps.platform==='darwin'?'macOS':caps.platform==='linux'?'linux':null;
       if(!platform)throw new Error('This native platform is not supported for game file installation.');
       let fabricProfile=null,quiltProfile=null;
       if(loader.value==='Fabric'){
         status.textContent='Fetching official Fabric loader versions…';
         const versions=await getFabricLoaderVersions(b.dataset.v);
         const latest=versions[0]?.loader?.version;
         if(!latest)throw new Error('No compatible Fabric loader release is available for Minecraft '+b.dataset.v+'.');
         status.textContent='Fetching Fabric '+latest+' profile and verifying Maven libraries…';
         fabricProfile=await getFabricInstallMetadata(b.dataset.v,latest);
         fabricProfile=await resolveFabricLibraryIntegrity(fabricProfile);
       }else if(loader.value==='Quilt'){
         status.textContent='Fetching official Quilt loader versions…';
         const versions=await getQuiltLoaderVersions(b.dataset.v);
         const latest=versions[0]?.loader?.version;
         if(!latest)throw new Error('No compatible Quilt loader release is available for Minecraft '+b.dataset.v+'.');
         status.textContent='Fetching Quilt '+latest+' profile and verifying Maven libraries…';
         quiltProfile=await getQuiltInstallMetadata(b.dataset.v,latest);
         quiltProfile=await resolveQuiltLibraryIntegrity(quiltProfile);
       }
       const prepared=await prepareMinecraftInstallPlan({version:b.dataset.v,instanceId:'default',platform:{os:platform,arch:'x64'},fabricProfile,quiltProfile});
       status.textContent=`Verified asset index. Installing ${prepared.installPlan.fileCount} files (${(prepared.installPlan.totalBytes/1048576).toFixed(1)} MB)…`;
       const result=await installGameFilesWithNativeHost(prepared.installPlan);
       status.textContent='Verified '+result.installed+' files. Extracting native libraries…';
       const nativePlan=createNativeExtractionPlan(prepared.metadata,{os:platform,arch:'x64'});
       const nativeResult=await extractNativeLibrariesWithNativeHost({instanceId:prepared.installPlan.instanceId,versionId:b.dataset.v,archives:nativePlan.archives});
       status.textContent='Native extraction complete ('+nativeResult.extracted+' files). Saving version metadata…';
       const metadataResult=await saveVersionMetadataWithNativeHost({instanceId:prepared.installPlan.instanceId,versionId:b.dataset.v,metadata:prepared.metadata});
       const javaRequirement=prepared.metadata.javaVersion?.component?prepared.metadata.javaVersion:{majorVersion:8,legacy:true};
       status.textContent='Version files and native libraries are ready. Fetching Java '+javaRequirement.majorVersion+' runtime…';
       const runtimeManifest=await getJavaRuntimeManifest({os:platform,arch:'x64'});
       const runtimePlan=javaRequirement.legacy
         ? createJavaRuntimeInstallPlanForMajor(runtimeManifest,javaRequirement.majorVersion,{os:platform,arch:'x64'})
         : createJavaRuntimeInstallPlan(runtimeManifest,javaRequirement,{os:platform,arch:'x64'});
       status.textContent='Installing Java '+runtimePlan.majorVersion+' runtime ('+runtimePlan.version+')…';
       const runtimeResult=await provisionJavaRuntime(runtimePlan);
       set('vyre-java-'+b.dataset.v,runtimeResult.javaExecutable);
       status.textContent='Install ready: '+result.installed+' verified game files, '+nativeResult.extracted+' native files, version metadata saved, Java '+runtimePlan.majorVersion+' installed. Select Play to launch this installed profile. Real gameplay still needs device testing.';
     }catch(e){status.textContent=e.message;}finally{button.disabled=false;}};
    }catch(e){detail.innerHTML=`<article class="panel error-panel">${esc(e.message)}</article>`}
   });
  };
  search.oninput=render;type.onchange=render;render();
 }catch(e){list.innerHTML=`<article class="panel error-panel">${esc(e.message)}. Check your internet connection.</article>`}
}
async function controls(){
 let layouts=parseControlLayouts(get('vyre-control-layouts',''));
 let activeId=get('vyre-active-control-layout','vyre-default');
 let active=layouts.find(item=>item.id===activeId)||layouts[0];
 let selectedId=null;
 const persist=()=>{layouts=saveControlLayout(layouts,active);set('vyre-control-layouts',JSON.stringify(layouts));set('vyre-active-control-layout',active.id)};
 const bindingType=binding=>binding.startsWith('MOUSE_')?'mouse':'key';
 const bindingLabel=binding=>({MOUSE_LEFT:'LMB',MOUSE_RIGHT:'RMB',MOUSE_MIDDLE:'MMB',SPACE:'JUMP',SHIFT:'SNEAK',CTRL:'SPRINT',INVENTORY:'INV',SWAP_HANDS:'SWAP'}[binding]||binding);
 const render=()=>{
  if(!active.controls.some(c=>c.id===selectedId))selectedId=active.controls[0]?.id||null;
  work.innerHTML=`<div class="section-head"><div><span class="eyebrow">VYRE INPUT STUDIO</span><h3>Touch controls & layout editor</h3></div><span class="coming">ANDROID CONTROL SETUP</span></div>
  <p class="subnote">Zalith-style split editor: preview and drag controls on the left; layout, mapping and button tools on the right. Changes auto-save on this device. This edits the VYRE overlay preview; Minecraft gameplay input is not connected yet.</p>
  <div class="control-toolbar"><div class="control-layout-picker"><label for="control-layout-select">ACTIVE LAYOUT</label><select id="control-layout-select">${layouts.map(item=>'<option value="'+esc(item.id)+'" '+(item.id===active.id?'selected':'')+'>'+esc(item.name)+'</option>').join('')}</select></div><button class="secondary" id="control-new">＋ NEW</button><button class="secondary" id="control-save">SAVE LAYOUT</button><button class="secondary" id="control-reset">RESET</button></div>
  <div class="control-new-name-wrap"><input id="control-new-name" maxlength="40" placeholder="New layout name (e.g. Survival Touch)"></div>
  <div class="control-editor-grid">
   <article class="panel control-preview-panel"><div class="control-panel-head"><div><span class="eyebrow">LIVE PREVIEW</span><h4>Touch layout</h4></div><span class="control-hint">DRAG TO MOVE</span></div><div class="control-stage" id="control-stage" style="--control-opacity:${active.opacity}"><div class="control-stage-watermark">VYRE · GAME VIEW</div>${active.controls.map(c=>'<button type="button" class="virtual-control '+(c.id===selectedId?'selected':'')+'" data-control="'+esc(c.id)+'" style="left:'+c.x+'%;top:'+c.y+'%;width:'+c.w+'%;height:'+c.h+'%">'+esc(c.label)+'</button>').join('')}</div><div class="control-opacity-line"><label for="control-opacity">BUTTON OPACITY</label><strong id="control-opacity-value">${Math.round(active.opacity*100)}%</strong></div><input id="control-opacity" type="range" min="20" max="100" value="${Math.round(active.opacity*100)}"><p class="subnote">Select a button to edit its key, size or position. Drag it to reposition.</p></article>
   <article class="panel control-tools-panel"><div class="control-panel-head"><div><span class="eyebrow">EDIT SELECTED BUTTON</span><h4 id="control-selected-title">Button settings</h4></div><span class="control-count">${active.controls.length}/40</span></div><div id="control-selected-editor"></div><div class="control-divider"></div><div class="control-panel-head"><div><span class="eyebrow">ALL BUTTONS</span><h4>Control list</h4></div></div><div id="control-mappings" class="control-mappings">${active.controls.map(c=>'<button type="button" class="control-map-row '+(c.id===selectedId?'selected':'')+'" data-select-control="'+esc(c.id)+'"><span class="control-map-label">'+esc(c.label)+'</span><span class="control-map-binding">'+esc(c.binding)+'</span><span class="control-map-arrow">›</span></button>').join('')}</div><div class="control-add-row"><select id="control-add-binding" aria-label="New button binding">${CONTROL_BINDINGS.map(k=>'<option value="'+k+'">'+k+'</option>').join('')}</select><button class="primary" id="control-add">＋ ADD BUTTON</button></div><p class="subnote">Up to 40 buttons per layout and 20 saved layouts.</p></article>
  </div>`;
  const stage=$('#control-stage');
  const selected=active.controls.find(c=>c.id===selectedId);
  const editor=$('#control-selected-editor');
  if(selected)editor.innerHTML=`<label for="control-binding-edit">KEY / ACTION</label><select id="control-binding-edit">${CONTROL_BINDINGS.map(k=>'<option value="'+k+'" '+(k===selected.binding?'selected':'')+'>'+k+'</option>').join('')}</select><div class="control-size-grid"><div><label>WIDTH</label><div class="control-stepper"><button type="button" data-size="w" data-delta="-1">−</button><b>${Math.round(selected.w)}%</b><button type="button" data-size="w" data-delta="1">＋</button></div></div><div><label>HEIGHT</label><div class="control-stepper"><button type="button" data-size="h" data-delta="-1">−</button><b>${Math.round(selected.h)}%</b><button type="button" data-size="h" data-delta="1">＋</button></div></div></div><button class="secondary control-delete" id="control-delete">REMOVE SELECTED BUTTON</button>`;
  else editor.innerHTML='<p class="subnote">Select a button in the preview or list.</p>';
  let dragging=null;
  stage.querySelectorAll('.virtual-control').forEach(button=>{
   button.onpointerdown=event=>{event.preventDefault();selectedId=button.dataset.control;dragging={id:selectedId,startX:event.clientX,startY:event.clientY,rect:stage.getBoundingClientRect(),control:active.controls.find(c=>c.id===selectedId)};button.classList.add('dragging');button.setPointerCapture(event.pointerId)};
   button.onpointermove=event=>{if(!dragging||dragging.id!==button.dataset.control)return;const c=dragging.control;const x=Math.max(0,Math.min(100-c.w,c.x+(event.clientX-dragging.startX)/dragging.rect.width*100));const y=Math.max(0,Math.min(100-c.h,c.y+(event.clientY-dragging.startY)/dragging.rect.height*100));button.style.left=x+'%';button.style.top=y+'%';dragging.next={x,y};};
   const finish=()=>{if(dragging?.id===button.dataset.control){if(dragging.next){active=updateControl(active,button.dataset.control,dragging.next);persist()}dragging=null;render()}};
   button.onpointerup=finish;button.onpointercancel=finish;
  });
  $('#control-layout-select').onchange=e=>{persist();active=layouts.find(item=>item.id===e.target.value)||layouts[0];selectedId=active.controls[0]?.id||null;persist();render()};
  $('#control-save').onclick=()=>{try{persist();note('Layout saved.')}catch(e){note(e.message)}};
  $('#control-new').onclick=()=>{const name=$('#control-new-name')?.value?.trim();if(!name){note('Enter a layout name in the name field below the toolbar.');const field=$('#control-new-name');if(field)field.focus();return;}const id='layout-'+Date.now().toString(36);try{active={...createDefaultControlLayout(),id,name};layouts=saveControlLayout(layouts,active);selectedId=active.controls[0]?.id||null;persist();render()}catch(e){note(e.message)}};
  $('#control-reset').onclick=()=>{active=createDefaultControlLayout();layouts=saveControlLayout(layouts,active);selectedId=active.controls[0]?.id||null;persist();render();note('Default layout restored.')};
  $('#control-opacity').oninput=e=>{active={...active,opacity:Number(e.target.value)/100};stage.style.setProperty('--control-opacity',active.opacity);$('#control-opacity-value').textContent=e.target.value+'%';persist()};
  work.querySelectorAll('[data-select-control]').forEach(button=>button.onclick=()=>{selectedId=button.dataset.selectControl;render()});
  const bindingEdit=$('#control-binding-edit');
  if(bindingEdit)bindingEdit.onchange=()=>{const binding=bindingEdit.value;active=updateControl(active,selectedId,{binding,type:bindingType(binding),label:bindingLabel(binding)});persist();render()};
  work.querySelectorAll('[data-size]').forEach(button=>button.onclick=()=>{const c=active.controls.find(item=>item.id===selectedId);if(!c)return;const key=button.dataset.size,delta=Number(button.dataset.delta);const max=key==='w'?40:30;const next=Math.max(5,Math.min(max,c[key]+delta,100-c[key==='w'?'x':'y']));active=updateControl(active,selectedId,{[key]:next});persist();render()});
  const remove=$('#control-delete');
  if(remove)remove.onclick=()=>{if(active.controls.length<=1){note('Keep at least one button in a layout.');return;}active={...active,controls:active.controls.filter(c=>c.id!==selectedId)};selectedId=active.controls[0]?.id||null;persist();render()};
  $('#control-add').onclick=()=>{if(active.controls.length>=40){note('Maximum 40 buttons reached.');return;}const binding=$('#control-add-binding').value;const id='custom-'+Date.now().toString(36);const type=bindingType(binding);const label=bindingLabel(binding);active={...active,controls:[...active.controls,{id,label,binding,type,x:45,y:45,w:type==='mouse'?16:10,h:type==='mouse'?12:10}]};selectedId=id;persist();render()};
 };
 const toolbarStyle=document.createElement('style');
 toolbarStyle.textContent='.control-new-name-wrap{display:flex;gap:8px;margin:-3px 0 14px}.control-new-name-wrap input{flex:1;min-width:0;background:#171222;border:1px solid #3b304b;color:#eee7fa;padding:10px;border-radius:8px}.control-toolbar{display:flex;align-items:end;gap:9px;flex-wrap:wrap}.control-layout-picker{display:grid;gap:6px;min-width:180px;flex:1}.control-layout-picker label,.control-opacity-line label{font:10px "DM Mono",monospace;letter-spacing:1px;color:#9d91b2}.control-layout-picker select{width:100%;background:#171222;border:1px solid #3b304b;color:#eee7fa;padding:11px;border-radius:8px}.control-editor-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(290px,.85fr);gap:14px;align-items:start;margin-top:14px}.control-preview-panel,.control-tools-panel{min-width:0}.control-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}.control-panel-head h4{font-size:14px;margin:5px 0 0}.control-hint,.control-count{font:9px "DM Mono",monospace;color:#a99ac4}.control-stage{position:relative;min-height:310px;aspect-ratio:16/9;overflow:hidden;border:1px solid #594675;border-radius:10px;background:radial-gradient(ellipse at 50% 45%,#283044,#151625 55%,#0b0b14);touch-action:none}.control-stage:before{content:"";position:absolute;inset:0;background:linear-gradient(transparent 49.7%,#ffffff0b 50%,transparent 50.3%),linear-gradient(90deg,transparent 49.7%,#ffffff0b 50%,transparent 50.3%);pointer-events:none}.control-stage-watermark{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:11px "DM Mono",monospace;letter-spacing:3px;color:#ffffff12;pointer-events:none}.virtual-control{position:absolute;z-index:1;display:grid;place-items:center;min-width:0;min-height:0;padding:2px;border:1px solid #bba3ef88;border-radius:8px;background:rgba(149,119,203,var(--control-opacity,.78));color:#fff;font:700 clamp(8px,1.6vw,12px) "DM Mono",monospace;touch-action:none;cursor:grab;user-select:none}.virtual-control.selected{outline:2px solid #75e8f6;outline-offset:2px;background:rgba(110,166,206,var(--control-opacity,.78))}.virtual-control.dragging{cursor:grabbing;z-index:4}.control-opacity-line{display:flex;justify-content:space-between;align-items:center;margin-top:15px}.control-opacity-line strong{font:11px "DM Mono",monospace;color:#c8b5f4}.control-tools-panel label{display:block;margin:0 0 7px}.control-tools-panel select{width:100%;background:#171222;border:1px solid #3b304b;color:#eee7fa;padding:10px;border-radius:7px}.control-size-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}.control-stepper{display:flex;align-items:center;justify-content:space-between;background:#171222;border:1px solid #3b304b;border-radius:7px;padding:5px}.control-stepper button{width:30px;height:28px;border:0;border-radius:5px;background:#302442;color:#fff}.control-stepper b{font:10px "DM Mono",monospace}.control-delete{width:100%;color:#f2b7c8}.control-divider{height:1px;background:var(--line);margin:18px 0}.control-mappings{display:grid;gap:5px;max-height:220px;overflow:auto}.control-map-row{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:9px 10px;border:1px solid transparent;border-radius:7px;background:#171222;color:#dcd4e9;cursor:pointer}.control-map-row.selected{border-color:#8d72c5;background:#241b35}.control-map-label{font-weight:800;min-width:42px}.control-map-binding{font:9px "DM Mono",monospace;color:#a89bbd}.control-map-arrow{margin-left:auto;color:#a78bfa}.control-add-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-top:12px}.control-add-row .primary{padding:10px;font-size:9px}.control-new-name-wrap{margin-top:10px}@media(max-width:760px){.control-editor-grid{grid-template-columns:1fr}.control-stage{min-height:230px}.control-toolbar>*{flex:1}.control-layout-picker{flex-basis:100%}}@media(max-width:420px){.control-add-row{grid-template-columns:1fr}.control-size-grid{gap:6px}}';
 work.innerHTML=work.innerHTML.replace('</div><div class="control-editor-grid">','</div><div class="control-new-name-wrap"><input id="control-new-name" maxlength="40" placeholder="New layout name (e.g. Survival Touch)"></div><div class="control-editor-grid">');
 document.head.appendChild(toolbarStyle);
 render();
}
function settings(){
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">PREFERENCES</span><h3>Launcher settings</h3></div><span class="coming">VYRE v${CURRENT_VERSION}</span></div>
 <article class="panel notice-panel"><div class="section-head"><div><span class="eyebrow">AUTOMATIC UPDATES</span><h3>Stay up to date</h3></div><span class="coming">STABLE CHANNEL</span></div>
 <p>VYRE checks the stable release feed. The native updater will download verified platform packages, preserve your game data and apply updates. Android may ask you to approve the APK installation.</p>
 <div class="hero-actions"><button class="primary" id="check-update">CHECK FOR UPDATES</button><button class="secondary" id="install-update" hidden>DOWNLOAD & INSTALL</button></div>
 <div class="release-list" id="update-status" aria-live="polite">Current launcher version: ${CURRENT_VERSION}</div></article>
 ${window.vyreAndroid?'<article class="panel notice-panel"><div class="section-head"><div><span class="eyebrow">ANDROID OPENJDK</span><h3>Java runtime manager</h3></div><span class="coming">DEVICE ABI · VERIFIED DOWNLOADS</span></div><p>Install Android-native OpenJDK runtimes. VYRE verifies the pinned SHA-256, checks the CPU architecture, extracts safely and runs a Java version smoke test before activation.</p><div class="searchbar"><select id="android-java-major"><option value="21" selected>Java 21 · Minecraft 1.20.5–1.21.x</option><option value="17">Java 17 · Minecraft 1.18–1.20.4</option><option value="8">Java 8 · Legacy versions</option><option value="25">Java 25 · Newer Minecraft releases</option></select><button class="primary" id="android-java-install">INSTALL RUNTIME</button></div><div class="release-list" id="android-java-status" aria-live="polite">Checking installed runtimes…</div></article>':''}
 ${window.vyreAndroid?'<article class="panel notice-panel"><div class="section-head"><div><span class="eyebrow">VYRE NATIVE ENGINE</span><h3>Android renderer preview</h3></div><span class="coming">GLES2 · EXPERIMENTAL</span></div><p>Start VYRE’s own native OpenGL ES surface and verify its render loop on this device. This is an engine bootstrap test, not Minecraft rendering or gameplay.</p><button class="primary" id="vyre-engine-preview">START NATIVE RENDERER TEST</button><div class="release-list" id="vyre-engine-status" aria-live="polite">Native renderer preview includes a configurable touch keyboard/mouse overlay. Minecraft gameplay is not connected yet.</div></article>':''}
 ${window.vyreAndroid?'<article class="panel notice-panel"><div class="section-head"><div><span class="eyebrow">ANDROID GAME PREPARATION</span><h3>Memory-aware launch preflight</h3></div><span class="coming">NO GAMEPLAY CLAIM</span></div><p>Builds a verified launch command and applies a device-safe JVM heap limit from your selected memory preference. This checks preparation only; Minecraft gameplay is still blocked until the Android game backend is integrated.</p><button class="primary" id="android-launch-preflight">PREPARE LAUNCH PLAN</button><div class="release-list" id="android-launch-status" aria-live="polite">Install the selected Minecraft version and its required Java runtime first.</div></article>':''}
 <article class="panel notice-panel"><span class="eyebrow">OTHER SETTINGS</span><h3>More controls are coming</h3><p>Download location, language, theme and game directory controls will be connected to the native app.</p><span class="coming">NATIVE FEATURE · IN DEVELOPMENT</span></article>`;
 let pending=null;const check=$('#check-update'),install=$('#install-update'),status=$('#update-status');
 check.onclick=async()=>{check.disabled=true;check.textContent='CHECKING…';install.hidden=true;status.textContent='Checking the official VYRE stable release feed…';try{
   const webResult=await checkForUpdate();pending=webResult.available?webResult.manifest:null;
   if(!webResult.available){status.textContent='You are using the latest published stable version ('+CURRENT_VERSION+').';return;}
   status.textContent='VYRE '+pending.version+' is available. '+(pending.notes||'Update details are available in the release notes.');
   const caps=await getNativeCapabilities();
   if(caps.update){const nativeResult=await checkNativeUpdate({manifestUrl:UPDATE_MANIFEST_URL,currentVersion:CURRENT_VERSION});if(nativeResult?.available)install.hidden=false;else status.textContent+=' Native updater reports no installable package for this device yet.';}
   else status.textContent+=' Update metadata is ready, but installation requires the native updater.';
  }catch(e){status.textContent=e.message;}finally{check.disabled=false;check.textContent='CHECK FOR UPDATES';}};
 install.onclick=async()=>{if(!pending)return;install.disabled=true;status.textContent='Preparing verified update…';try{const result=await installNativeUpdate({manifest:pending,platform:(await getNativeCapabilities()).platform});status.textContent=result?.restartRequired?'Update ready. Restart VYRE to finish.':'Update installer accepted the package.';}catch(e){status.textContent=e.message;}finally{install.disabled=false;}};
 if(window.vyreAndroid&&typeof window.vyreAndroid.installAndroidJavaRuntime==='function'){
  const runtimeStatus=$('#android-java-status'),runtimeButton=$('#android-java-install'),runtimeSelect=$('#android-java-major');
  const androidRuntimeCall=(method,...args)=>new Promise((resolve,reject)=>{
   const callbackId='jre-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
   window.__vyreAndroidPending=window.__vyreAndroidPending||{};
   window.__vyreAndroidPending[callbackId]={resolve,reject};
   window.__vyreAndroidResolve=(id,payload)=>{
    const pending=window.__vyreAndroidPending?.[id];if(!pending)return;
    delete window.__vyreAndroidPending[id];
    if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}
    else pending.reject(new Error(payload?.value||'Android Java runtime operation failed'));
   };
   window.vyreAndroid[method](...args,callbackId);
  });
  const showInstalled=result=>{
   const items=result.installedRuntimes||[];
   runtimeStatus.textContent=items.length?'Installed: '+items.map(item=>'Java '+item.majorVersion+' ('+item.runtimeVersion+')').join(' · ')+'. Select a version to install or update.':'No Android Java runtimes installed yet. Java 21 is the recommended starting point for recent Minecraft releases.';
  };
  androidRuntimeCall('getAndroidJavaRuntimeStatus').then(showInstalled).catch(error=>{runtimeStatus.textContent=error.message;});
  runtimeButton.onclick=async()=>{
   const major=Number(runtimeSelect.value);
   runtimeButton.disabled=true;runtimeButton.textContent='INSTALLING…';
   runtimeStatus.textContent='Downloading the Android Java '+major+' runtime. Verifying SHA-256 and extracting securely… Keep VYRE open.';
   try{
    const result=await androidRuntimeCall('installAndroidJavaRuntime',major);
    runtimeStatus.textContent=result.message+' Runtime: '+result.runtimeVersion+'. ABI: '+result.abi+'. SHA-256 verified; JVM smoke test passed.';
    const current=await androidRuntimeCall('getAndroidJavaRuntimeStatus');showInstalled(current);
    runtimeStatus.textContent+=' '+(current.installedRuntimes||[]).map(item=>'Java '+item.majorVersion+' ready').join(' · ');
   }catch(error){runtimeStatus.textContent='Java '+major+' installation failed: '+error.message;}
   finally{runtimeButton.disabled=false;runtimeButton.textContent='INSTALL RUNTIME';}
  };
 }
 if(window.vyreAndroid&&typeof window.vyreAndroid.prepareAndroidMinecraftLaunchWithMemory==='function'){
  const preflightButton=$('#android-launch-preflight'),preflightStatus=$('#android-launch-status');
  if(preflightButton)preflightButton.onclick=async()=>{
   preflightButton.disabled=true;preflightButton.textContent='PREPARING…';
   preflightStatus.textContent='Checking installed Minecraft files, Java runtime, native libraries and safe memory allocation…';
   try{
    const profile=getActiveProfile(readProfiles(),get('vyre-active-profile',''));
    if(!profile||profile.type!=='offline')throw new Error('Select an offline profile in Accounts first. Online account launch is not integrated on Android yet.');
    const callbackId='preflight-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
    const result=await new Promise((resolve,reject)=>{
     window.__vyreAndroidPending=window.__vyreAndroidPending||{};
     window.__vyreAndroidPending[callbackId]={resolve,reject};
     window.__vyreAndroidResolve=(id,payload)=>{
      const pending=window.__vyreAndroidPending?.[id];if(!pending)return;
      delete window.__vyreAndroidPending[id];
      if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}
      else pending.reject(new Error(payload?.value||'Android launch preparation failed'));
     };
     window.vyreAndroid.prepareAndroidMinecraftLaunchWithMemory(version.value,profile.name,Number(ram.value),callbackId);
    });
    const heap='Requested '+result.requestedMemoryMb+' MB · safe JVM heap '+result.allocatedMemoryMb+' MB';
    preflightStatus.textContent=heap+'. Device RAM: '+result.deviceTotalMemoryMb+' MB total, '+result.deviceAvailableMemoryMb+' MB available. '+(result.launchReady?'Launch backend reports ready.':'Not launchable yet: '+result.blockedReason);
   }catch(error){preflightStatus.textContent='Preflight failed: '+error.message;}
   finally{preflightButton.disabled=false;preflightButton.textContent='PREPARE LAUNCH PLAN';}
  };
 }
 if(window.vyreAndroid&&typeof window.vyreAndroid.openVyreEnginePreview==='function'){
  const engineButton=$('#vyre-engine-preview'),engineStatus=$('#vyre-engine-status');
  if(engineButton)engineButton.onclick=async()=>{
   engineButton.disabled=true;engineButton.textContent='STARTING…';
   engineStatus.textContent='Creating the native EGL surface, loading your saved button layout and preparing keyboard/mouse events…';
   try{
    const callbackId='eng-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
    await new Promise((resolve,reject)=>{
     window.__vyreAndroidPending=window.__vyreAndroidPending||{};
     window.__vyreAndroidPending[callbackId]={resolve,reject};
     window.__vyreAndroidResolve=(id,payload)=>{
      const pending=window.__vyreAndroidPending?.[id];if(!pending)return;
      delete window.__vyreAndroidPending[id];
      if(payload?.success){try{pending.resolve(JSON.parse(payload.value));}catch(error){pending.reject(error);}}
      else pending.reject(new Error(payload?.value||'VYRE renderer preview failed'));
     };
     const savedLayouts=parseControlLayouts(get('vyre-control-layouts',''));
     const activeLayoutId=get('vyre-active-control-layout','vyre-default');
     const activeLayout=savedLayouts.find(item=>item.id===activeLayoutId)||savedLayouts[0];
     window.vyreAndroid.openVyreEnginePreviewWithControls(JSON.stringify(activeLayout),callbackId);
    });
    engineStatus.textContent='Native VYRE GLES2 surface and your saved keyboard/mouse button layout are running. Tap buttons to generate input events; use BACK TO VYRE to return. Minecraft gameplay is not connected yet.';
   }catch(error){engineStatus.textContent='Renderer preview failed: '+error.message;}
   finally{engineButton.disabled=false;engineButton.textContent='START NATIVE RENDERER TEST';}
  };
 }
}
async function performance(){
 const selectedVersion=version.value,selectedLoader=loader.value.toLowerCase();
 const presets=getSuggestedMods({version:selectedVersion,loader:selectedLoader});
 if(selectedLoader==='vanilla'){
  work.innerHTML='<div class="section-head"><div><span class="eyebrow">VANILLA PERFORMANCE ENGINE</span><h3>Version-aware game settings</h3></div><span class="coming">'+esc(selectedVersion)+' · VANILLA</span></div><p class="subnote">These profiles tune Minecraft options.txt only. They do not install mods or promise a fixed FPS gain. Existing unrelated settings are preserved.</p><div class="result-grid" id="vanilla-profiles">'+VANILLA_PROFILE_LABELS.map(profile=>'<article class="result-card"><span class="project-type">VANILLA PROFILE</span><h4>'+esc(profile.label)+'</h4><p>'+esc(profile.description)+'</p><button class="primary vanilla-profile-apply" data-profile="'+esc(profile.id)+'">APPLY PROFILE</button></article>').join('')+'</div><article class="panel notice-panel"><span class="eyebrow">OPTIFINE · SEPARATE INSTALLER</span><h3>Official OptiFine releases</h3><p>OptiFine is distributed as its own installer JAR. VYRE will not run an unverified third-party installer or scrape advertising redirects. Check whether a release exists for Minecraft '+esc(selectedVersion)+'.</p><a class="secondary" href="https://optifine.net/downloads" target="_blank" rel="noopener noreferrer">OPEN OFFICIAL OPTIFINE DOWNLOADS ↗</a><p class="subnote">Automatic OptiFine installation and launch metadata are not implemented yet. Do not combine OptiFine with Fabric in the same instance.</p></article><div class="release-list" id="vanilla-profile-status">Choose a profile to preview its settings.</div>';
  work.querySelectorAll('.vanilla-profile-apply').forEach(button=>button.onclick=async()=>{
   const profile=getVanillaPerformanceProfile(selectedVersion,button.dataset.profile);
   const preview=Object.entries(profile.settings).map(([key,value])=>key+': '+value).join(' · ');
   const status=document.querySelector('#vanilla-profile-status');
   if(!globalThis.confirm('Apply '+button.textContent+' to the default '+selectedVersion+' instance? This changes only the listed graphics/performance options.'))return;
   button.disabled=true;button.textContent='APPLYING…';status.textContent='Writing version-compatible options.txt settings…';
   try{const result=await applyVanillaPerformanceWithNativeHost({instanceId:'default',settings:profile.settings});status.textContent='Applied '+result.updated+' Vanilla settings. '+preview;button.textContent='APPLIED';note('Vanilla '+profile.profile+' profile applied.');}
   catch(error){status.textContent=error.message;button.disabled=false;button.textContent='RETRY APPLY';}
  });
  return;
 }
 if(selectedLoader==='optifine'){
  const info=getOptiFineInstallInfo(selectedVersion);
  work.innerHTML='<div class="section-head"><div><span class="eyebrow">OPTIFINE COMPATIBILITY</span><h3>Minecraft '+esc(info.gameVersion)+'</h3></div><span class="coming">OFFICIAL SOURCE</span></div><article class="panel notice-panel"><h3>OptiFine installer route</h3><p>OptiFine publishes separate installer JARs for supported Minecraft versions. Check the exact '+esc(info.gameVersion)+' section on the official downloads page and choose its matching release.</p><a class="secondary" href="'+esc(info.downloadsUrl)+'" target="_blank" rel="noopener noreferrer">OPEN OFFICIAL OPTIFINE DOWNLOADS ↗</a><p class="subnote">'+esc(info.note)+'</p><span class="coming">AUTOMATIC INSTALL · NOT YET IMPLEMENTED</span></article><article class="panel"><h3>OptiFine graphics profiles</h3><p>These profiles update the selected version’s optionsof.txt in the default VYRE instance. First install the exact matching OptiFine release into that same instance; this action does not install OptiFine.</p><div class="result-grid" id="optifine-profiles">'+VANILLA_PROFILE_LABELS.map(profile=>'<article class="result-card"><span class="project-type">OPTIFINE SETTINGS</span><h4>'+esc(profile.label)+'</h4><p>'+esc(profile.description)+'</p><button class="primary optifine-profile-apply" data-profile="'+esc(profile.id)+'">APPLY PROFILE</button></article>').join('')+'</div><div class="release-list" id="optifine-profile-status">Install OptiFine manually first, then choose a profile.</div></article><article class="panel"><h3>Compatibility rules</h3><p>OptiFine is not a Fabric loader. Keep it in its own clean Vanilla-derived instance. Forge compatibility depends on the exact OptiFine/Forge pair listed by the OptiFine release.</p></article>';
  work.querySelectorAll('.optifine-profile-apply').forEach(button=>button.onclick=async()=>{
   const profile=getOptiFinePerformanceProfile(selectedVersion,button.dataset.profile);
   const preview=Object.entries(profile.settings).map(([key,value])=>key+': '+value).join(' · ');
   const status=document.querySelector('#optifine-profile-status');
   if(!globalThis.confirm('Apply '+button.textContent+' options to the default '+selectedVersion+' instance? Make sure the matching OptiFine version is already installed there.'))return;
   button.disabled=true;button.textContent='APPLYING…';status.textContent='Writing version-compatible graphics settings…';
   try{const result=await applyOptiFinePerformanceWithNativeHost({instanceId:'default',settings:profile.settings});status.textContent='Applied '+result.updated+' OptiFine settings to optionsof.txt. '+preview;button.textContent='APPLIED';note('OptiFine '+profile.profile+' settings applied.');}
   catch(error){status.textContent=error.message;button.disabled=false;button.textContent='RETRY APPLY';}
  });
  return;
 }
 work.innerHTML='<div class="section-head"><div><span class="eyebrow">VERSION-SPECIFIC FPS ENGINE</span><h3>Performance toolkit</h3></div><span class="coming">'+esc(selectedVersion)+' · '+esc(selectedLoader)+'</span></div><p class="subnote">VYRE checks Modrinth for releases matching this exact Minecraft version and loader. Select compatible mods; required dependencies are resolved before a plan is prepared.</p><div class="hero-actions"><button class="secondary" id="refresh-performance">CHECK COMPATIBILITY</button><button class="secondary" id="remove-managed-performance">REMOVE VYRE-MANAGED MODS</button><span class="save-state" id="performance-status">Checking Modrinth…</span></div><div class="hero-actions performance-profiles" id="performance-profiles"><span class="save-state">QUICK PROFILES</span></div><div class="result-grid" id="performance-results"><article class="panel">Checking exact version compatibility…</article></div><article class="panel notice-panel" id="performance-plan" hidden></article>';
 const ramId=get('vyre-device-ram-profile','4gb');
 work.insertAdjacentHTML('afterbegin','<article class="panel notice-panel ram-recommendation"><span class="eyebrow">DEVICE MEMORY GUIDE</span><h3>RAM profile · recommendations only</h3><p class="subnote">Choose your phone/PC RAM. VYRE suggests a safe Minecraft memory allocation; this preview does not change JVM launch arguments yet.</p><div class="searchbar"><select id="device-ram-profile">'+RAM_DEVICE_PROFILES.map(item=>'<option value="'+item.id+'" '+(item.id===ramId?'selected':'')+'>'+item.label+' device RAM</option>').join('')+'</select></div><p id="device-ram-summary" class="subnote"></p></article>');
 const updateRamSummary=()=>{try{const profile=getRamProfileById(document.querySelector('#device-ram-profile').value);document.querySelector('#device-ram-summary').textContent='Suggested Minecraft memory: '+profile.gameRamMb+' MB. '+profile.note;}catch(error){document.querySelector('#device-ram-summary').textContent=error.message;}};
 document.querySelector('#device-ram-profile').onchange=event=>{set('vyre-device-ram-profile',event.target.value);updateRamSummary();};
 updateRamSummary();
 work.insertAdjacentHTML('beforeend',`<article class="panel notice-panel" id="curseforge-performance"><span class="eyebrow">CURSEFORGE LEGACY CATALOG</span><h3>Find older optimization mods</h3><p class="subnote">Search CurseForge using the selected Minecraft version and loader. Files install only when CurseForge provides an exact version match, HTTPS download URL, exact size and SHA-1 checksum.</p><div class="searchbar"><input id="legacy-cf-query" placeholder="FoamFix, BetterFPS, Patcher…"><button class="secondary" id="legacy-cf-search" ${CURSEFORGE_PROXY_CONFIGURED?'':'disabled'}>SEARCH CURSEFORGE</button></div><div class="release-list" id="legacy-cf-results">${CURSEFORGE_PROXY_CONFIGURED?'Search for a legacy optimization mod.':'CurseForge Worker is not configured.'}</div></article>`);
 const legacySearch=document.querySelector('#legacy-cf-search'),legacyQuery=document.querySelector('#legacy-cf-query'),legacyResults=document.querySelector('#legacy-cf-results');
 const runLegacySearch=async()=>{legacySearch.disabled=true;legacySearch.textContent='SEARCHING…';legacyResults.textContent='Searching exact Minecraft version and loader…';try{
  const data=await searchCurseForge({searchFilter:legacyQuery.value.trim(),classId:6,gameVersion:selectedVersion,pageSize:12,modLoaderType:getCurseForgeLoaderType(loader.value)});
  const hits=data.data||[];legacyResults.innerHTML=hits.length?hits.map(project=>'<div class="release-item"><b>'+esc(project.name)+'</b><small>'+Number(project.downloadCount||0).toLocaleString()+' downloads</small><button class="secondary legacy-cf-files" data-id="'+Number(project.id)+'">CHECK FILES</button><div class="release-list" id="legacy-cf-'+Number(project.id)+'"></div></div>').join(''):'No CurseForge projects found for this version/loader.';
  legacyResults.querySelectorAll('.legacy-cf-files').forEach(button=>button.onclick=async()=>{button.disabled=true;const target=document.querySelector('#legacy-cf-'+button.dataset.id);target.textContent='Checking file metadata…';try{
   const data=await getCurseForgeFiles(button.dataset.id,{gameVersion:selectedVersion,modLoaderType:getCurseForgeLoaderType(loader.value),pageSize:20});
   const files=(data.data||[]).filter(file=>Array.isArray(file.gameVersions)&&file.gameVersions.includes(selectedVersion));
   target.innerHTML=files.length?files.slice(0,8).map((file,index)=>'<div class="release-item"><b>'+esc(file.displayName||file.fileName)+'</b><small>'+esc(file.fileDate||'')+' · '+Number(file.fileLength||0).toLocaleString()+' bytes</small><button class="secondary legacy-cf-install" data-index="'+index+'">VERIFY & INSTALL</button></div>').join(''):'No exact Minecraft '+esc(selectedVersion)+' files found.';
   target.querySelectorAll('.legacy-cf-install').forEach(install=>install.onclick=async()=>{install.disabled=true;install.textContent='VERIFYING…';try{
    const entry=createCurseForgeInstallFile(files[Number(install.dataset.index)],{gameVersion:selectedVersion,loader:loader.value});
    if(!globalThis.confirm('Install '+entry.filename+' from CurseForge into the default instance? VYRE will verify SHA-1 and file size.')){install.disabled=false;install.textContent='VERIFY & INSTALL';return;}
    const result=await installPerformanceModsWithNativeHost({instanceId:'default',files:[entry]});install.textContent='INSTALLED';note('Installed and SHA-1 verified '+result.installed+' CurseForge mod file.');
   }catch(error){install.disabled=false;install.textContent='RETRY';target.insertAdjacentHTML('beforeend','<small class="error-text">'+esc(error.message)+'</small>');}
   });
  }catch(error){target.textContent=error.message;}finally{button.disabled=false;}});
 }catch(error){legacyResults.textContent=error.message;}finally{legacySearch.disabled=false;legacySearch.textContent='SEARCH CURSEFORGE';}};
 legacySearch.onclick=runLegacySearch;legacyQuery.onkeydown=event=>{if(event.key==='Enter')runLegacySearch();};
 const results=document.querySelector('#performance-results'),status=document.querySelector('#performance-status'),planPanel=document.querySelector('#performance-plan');
 const removeManaged=document.querySelector('#remove-managed-performance');
 removeManaged.onclick=async()=>{if(!globalThis.confirm('Remove only unchanged performance mods installed and recorded by VYRE? Your other mods will be kept.'))return;removeManaged.disabled=true;removeManaged.textContent='CHECKING MANAGED MODS…';try{const result=await uninstallPerformanceModsWithNativeHost({instanceId:'default'});removeManaged.textContent='REMOVED '+result.removed+' · KEPT '+result.skipped;if(result.skipped)note(result.skipped+' modified managed mod(s) were preserved.');else note('Removed '+result.removed+' VYRE-managed performance mods.')}catch(error){removeManaged.disabled=false;removeManaged.textContent='REMOVE VYRE-MANAGED MODS';status.textContent=error.message;}};

 const check=async()=>{
  status.textContent='Checking '+presets.length+' curated projects…';results.innerHTML='<article class="panel">Querying Modrinth for exact compatible releases…</article>';planPanel.hidden=true;
  if(!presets.length){results.innerHTML='<article class="panel">No curated Modrinth profile for this loader/version yet. Vanilla and OptiFine require their own compatibility and installer path.</article>';status.textContent='No profile available';return;}
  const checks=await Promise.all(presets.map(async mod=>{try{const releases=await getProjectVersions(mod.slug,{gameVersion:selectedVersion,loaders:[selectedLoader]});const match=(releases||[]).find(v=>v.game_versions?.includes(selectedVersion)&&v.loaders?.includes(selectedLoader));return {...mod,release:match||null}}catch(error){return {...mod,error:error.message,release:null}}}));
  const available=checks.filter(x=>x.release);
  results.innerHTML=checks.map((mod,index)=>'<article class="result-card performance-card"><span class="project-type">'+(mod.release?'EXACT MATCH':mod.error?'LOOKUP ERROR':'NOT AVAILABLE')+'</span><h4>'+esc(mod.name)+'</h4><p>'+esc(mod.purpose)+'</p><small>'+(mod.release?esc(mod.release.name||mod.release.version_number)+' · '+esc(mod.release.version_type||'release'):'No exact '+esc(selectedVersion)+' / '+esc(selectedLoader)+' release found.')+'</small>'+(mod.release?'<label class="performance-select"><input type="checkbox" class="performance-choice" data-index="'+index+'" '+(mod.required?'checked':'')+'> Select for optimization '+(mod.required?'(recommended)':'')+'</label>':'')+'</article>').join('')||'<article class="panel">No compatible mods found.</article>';
  results.querySelectorAll('.performance-choice').forEach(input=>input.addEventListener('change',()=>{planPanel.hidden=true;}));

  const profileBar=document.querySelector('#performance-profiles');
  profileBar.querySelectorAll('.profile-preset-btn').forEach(button=>button.remove());
  for(const profile of PERFORMANCE_PROFILE_LABELS){
   const button=document.createElement('button');button.className='secondary profile-preset-btn';button.type='button';button.textContent=profile.label;
   button.addEventListener('click',()=>{
    const wanted=new Set(getPerformanceProfileSlugs(selectedLoader,profile.id,selectedVersion));
    results.querySelectorAll('.performance-choice').forEach(input=>{const item=checks[Number(input.dataset.index)];input.checked=Boolean(item?.release&&wanted.has(item.slug));});
    planPanel.hidden=true;
    status.textContent=profile.label+' profile selected · '+results.querySelectorAll('.performance-choice:checked').length+' compatible mods selected. Review before installing.';
   });
   profileBar.append(button);
  }
  status.textContent=available.length+' of '+checks.length+' projects have exact compatible releases';
  const prepare=document.createElement('button');prepare.className='primary';prepare.id='prepare-performance-plan';prepare.textContent='PREPARE SELECTED MODS';prepare.disabled=!available.length;
  const actionRow=document.createElement('div');actionRow.className='hero-actions';actionRow.append(prepare);results.after(actionRow);
  prepare.onclick=async()=>{prepare.disabled=true;prepare.textContent='RESOLVING DEPENDENCIES…';planPanel.hidden=false;planPanel.textContent='Resolving required dependencies and validating SHA-512 metadata…';try{
    const selected=[...results.querySelectorAll('.performance-choice:checked')].map(input=>checks[Number(input.dataset.index)]).filter(item=>item?.release);
    const native=await getNativeCapabilities();
    const targetPlatform=native.platform==='win32'?'windows':native.platform==='linux'?'linux':native.platform==='android'?'android':native.platform;
    const deviceAbi=String(native.deviceAbi||'').toLowerCase();
    const architecture=native.architecture==='ia32'?'x86':native.architecture==='x64'?'x64':deviceAbi.includes('arm64')?'arm64-v8a':deviceAbi.includes('armeabi-v7a')?'armeabi-v7a':native.architecture;
    const resolved=await resolvePerformanceInstallPlan({gameVersion:selectedVersion,loader:selectedLoader,targetPlatform,architecture,selectedProjects:selected,getProjectVersions,getVersion:getModrinthVersion});
    planPanel.innerHTML='<span class="eyebrow">VERIFIED INSTALL PLAN</span><h3>'+resolved.projectCount+' files · '+(resolved.totalBytes/1048576).toFixed(2)+' MB</h3><p>'+resolved.files.map(file=>esc(file.name)+' — '+esc(file.filename)).join('<br>')+'</p><p class="subnote">Every file has an HTTPS URL, exact byte size and SHA-512 hash. VYRE will verify each downloaded file again before placing it in this instance mods folder. Existing files are never overwritten.</p><button class="primary" id="install-performance-mods">DOWNLOAD & INSTALL MODS</button>';
    const installButton=planPanel.querySelector('#install-performance-mods');
    installButton.onclick=async()=>{if(!globalThis.confirm('Install '+resolved.files.length+' verified mod files into the default Minecraft instance?'))return;installButton.disabled=true;installButton.textContent='DOWNLOADING & VERIFYING…';try{const result=await installPerformanceModsWithNativeHost({instanceId:'default',files:resolved.files});installButton.textContent='INSTALLED '+result.installed+' MODS';note('Installed '+result.installed+' verified performance mods.')}catch(error){installButton.disabled=false;installButton.textContent='RETRY INSTALL';planPanel.querySelector('.subnote').textContent=error.message;}};
   }catch(error){planPanel.textContent=error.message;}finally{prepare.disabled=false;prepare.textContent='PREPARE SELECTED MODS';}};
 };
 document.querySelector('#refresh-performance').onclick=()=>{document.querySelector('#prepare-performance-plan')?.parentElement.remove();check().catch(e=>status.textContent=e.message);};
 try{await check();}catch(error){status.textContent=error.message;results.innerHTML='<article class="panel error-panel">'+esc(error.message)+'</article>';}
}

function readProfiles(){try{return JSON.parse(get('vyre-profiles','[]'))}catch{return []}}
function writeProfiles(profiles,activeId){set('vyre-profiles',JSON.stringify(profiles));if(activeId)set('vyre-active-profile',activeId)}
function refreshActiveProfile(){
 const profiles=readProfiles(),active=getActiveProfile(profiles,get('vyre-active-profile',''));
 const label=$('#active-profile-label');
 if(label)label.innerHTML=active?esc(active.name)+'<small>Local offline profile</small>':'Local profile<small>No profile selected</small>';
 if(active&&active.id!==get('vyre-active-profile',''))set('vyre-active-profile',active.id);
 const homeName=$('#home-player-name');if(homeName)homeName.textContent=active?.name||'Local profile';
 const skin=get('vyre-skin-data',''),homeAvatar=$('#home-skin-avatar');if(homeAvatar){if(skin)homeAvatar.innerHTML='<img alt="Saved Minecraft skin" src="'+skin+'">';else homeAvatar.textContent='V';}
}

function cosmetics(){
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">PLAYER CUSTOMIZATION</span><h3>Skin & cape studio</h3></div><span class="coming">LOCAL PREVIEW</span></div>
 <p class="subnote">Preview your PNG files locally before using them. This preview does not upload, equip or sync cosmetics to Minecraft or your account. Online skin/cape changes require a supported authenticated account integration.</p>
 <div class="result-grid">
  <article class="panel"><span class="eyebrow">PLAYER SKIN</span><h3>Skin preview</h3><p>Choose a classic or slim Minecraft skin PNG (64×64 or legacy 64×32).</p><input id="skin-file" type="file" accept="image/png" class="cosmetic-file"><div id="skin-preview" class="cosmetic-preview">Choose a PNG to preview your skin.</div><label class="subnote">Brush color <input id="skin-color" type="color" value="#ff00ff"></label><button class="secondary" id="skin-download" disabled>EXPORT EDITED PNG</button><button class="primary skin-save-btn" id="skin-save" disabled>SAVE AS MY SKIN</button></article>
  <article class="panel"><span class="eyebrow">CAPE TEXTURE</span><h3>Cape preview</h3><p>Choose a cape texture PNG (64×32). This is a file preview only.</p><input id="cape-file" type="file" accept="image/png" class="cosmetic-file"><div id="cape-preview" class="cosmetic-preview">Choose a PNG to preview your cape.</div><label class="subnote">Brush color <input id="cape-color" type="color" value="#ff00ff"></label><button class="secondary" id="cape-download" disabled>EXPORT EDITED PNG</button></article>
 </div>
 <article class="panel notice-panel"><span class="eyebrow">ACCOUNT INTEGRATION</span><h3>Equip skin / cape in-game</h3><p>Not active yet. VYRE still needs secure Microsoft/Ely.by account authentication and the provider-supported skin/cape upload flow. We will not ask for passwords or expose tokens.</p><span class="coming">ONLINE AUTH REQUIRED</span></article>`;
 const setup=(kind,expected,buttonId)=>{
  const input=$('#'+kind+'-file'),preview=$('#'+kind+'-preview'),download=$('#'+buttonId);
  let objectUrl=null;
  input.onchange=async()=>{
   download.disabled=true;
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   const file=input.files?.[0];if(!file){preview.textContent='No file selected.';return;}
   if(file.size>2*1024*1024){preview.textContent='File is too large (maximum 2 MB).';input.value='';return;}
   if(file.type!=='image/png'||!file.name.toLowerCase().endsWith('.png')){preview.textContent='Please choose a PNG image.';input.value='';return;}
   try{
    const url=URL.createObjectURL(file),img=new Image();objectUrl=url;
    img.onload=()=>{
     if(img.naturalWidth!==expected[0]||img.naturalHeight!==expected[1]){
      preview.textContent='Wrong dimensions: expected '+expected.join('×')+' px; got '+img.naturalWidth+'×'+img.naturalHeight+'.';URL.revokeObjectURL(url);objectUrl=null;return;
     }
     preview.innerHTML='';
     const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.className='cosmetic-image';canvas.setAttribute('aria-label',kind+' pixel editor');const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;ctx.drawImage(img,0,0);
     const color=$('#'+kind+'-color');let drawing=false;
     const paint=event=>{const rect=canvas.getBoundingClientRect(),x=Math.max(0,Math.min(canvas.width-1,Math.floor((event.clientX-rect.left)/rect.width*canvas.width))),y=Math.max(0,Math.min(canvas.height-1,Math.floor((event.clientY-rect.top)/rect.height*canvas.height)));ctx.fillStyle=color.value;ctx.fillRect(x,y,1,1);};
     canvas.style.touchAction='none';canvas.onpointerdown=event=>{drawing=true;canvas.setPointerCapture(event.pointerId);paint(event);};canvas.onpointermove=event=>{if(drawing)paint(event);};canvas.onpointerup=()=>drawing=false;canvas.onpointercancel=()=>drawing=false;
     preview.append(canvas);download.disabled=false;download.onclick=()=>{canvas.toBlob(blob=>{if(!blob)return;const editedUrl=URL.createObjectURL(blob),a=document.createElement('a');a.href=editedUrl;a.download=(file.name.replace(/\\.png$/i,'')||kind)+'-edited.png';a.click();setTimeout(()=>URL.revokeObjectURL(editedUrl),1000);},'image/png');};
    };
    img.onerror=()=>{preview.textContent='Could not read this PNG image.';URL.revokeObjectURL(url);objectUrl=null;};
    img.src=url;
   }catch{preview.textContent='Could not preview this image.';}
  };
 };
 setup('skin',[64,64],'skin-download');
 const skinSave=$('#skin-save');
 const skinObserver=new MutationObserver(()=>{const canvas=$('#skin-preview canvas');skinSave.disabled=!canvas;});
 skinObserver.observe($('#skin-preview'),{childList:true,subtree:true});
 skinSave.onclick=()=>{const canvas=$('#skin-preview canvas');if(!canvas)return;try{const data=canvas.toDataURL('image/png');if(data.length>350000)throw new Error('Skin image is too large to save locally.');set('vyre-skin-data',data);refreshActiveProfile();note('Skin saved on this device.');}catch(error){note(error.message)}};
 const savedSkin=get('vyre-skin-data','');if(savedSkin){const status=$('#skin-preview');status.insertAdjacentHTML('beforeend','<p class="subnote">A skin is saved on this device. Choose a new PNG to replace it.</p>');}
 setup('cape',[64,32],'cape-download');
}

function accounts(){
 const profiles=readProfiles(),active=getActiveProfile(profiles,get('vyre-active-profile',''));
 work.innerHTML=`<div class="section-head"><div><span class="eyebrow">PLAYER IDENTITY</span><h3>Game profiles</h3></div><span class="coming">DEVICE-LOCAL</span></div>
 <article class="panel notice-panel"><span class="eyebrow">CREATE OFFLINE PROFILE</span><h3>Choose your in-game name</h3><p>Offline profiles are saved only on this device. They do not sign in to Microsoft, prove ownership of Minecraft, or grant access to online-mode servers.</p>
 <div class="searchbar profile-create"><input id="profile-name" maxlength="16" autocomplete="off" placeholder="3–16 letters, numbers or underscores"><button class="primary" id="add-profile">CREATE PROFILE</button></div><div class="release-list" id="profile-message" aria-live="polite"></div></article>
 <div class="section-head"><div><span class="eyebrow">SAVED ON THIS DEVICE</span><h3>Your profiles</h3></div><span class="save-state">${profiles.length} saved</span></div>
 <div class="profile-list" id="profile-list">${profiles.length?profiles.map(p=>`<article class="version-row profile-row"><div><b>${esc(p.name)}</b><small>Offline profile · ${esc(new Date(p.createdAt||Date.now()).toLocaleDateString())}</small></div><div class="profile-actions"><button class="secondary select-profile" data-id="${esc(p.id)}" ${active?.id===p.id?'disabled':''}>${active?.id===p.id?'ACTIVE':'SELECT'}</button><button class="secondary delete-profile" data-id="${esc(p.id)}" aria-label="Delete ${esc(p.name)}">DELETE</button></div></article>`).join(''):'<article class="panel">No profiles yet. Create an offline profile above.</article>'}</div>
 <article class="panel notice-panel account-provider"><span class="eyebrow">ONLINE ACCOUNTS</span><h3>Microsoft</h3><p>Microsoft account sign-in is not available in this build. Secure OAuth integration, ownership verification and token storage must be completed and tested before release.</p><span class="coming">COMING SOON</span></article><article class="panel notice-panel account-provider"><span class="eyebrow">ONLINE ACCOUNTS</span><h3>Ely.by</h3><p>Ely.by account sign-in is not available in this build. Provider OAuth integration and secure token storage must be completed and tested before release.</p><span class="coming">COMING SOON</span></article>`;
 const name=$('#profile-name'),message=$('#profile-message');
 $('#add-profile').onclick=()=>{
  try{
   const id=globalThis.crypto?.randomUUID?.()||('vyre-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10));
   const next=addOfflineProfile(readProfiles(),name.value,id);writeProfiles(next,id);refreshActiveProfile();accounts();
   $('#profile-message').textContent='Profile created and selected on this device.';
  }catch(e){message.textContent=e.message}
 };
 name.onkeydown=e=>{if(e.key==='Enter')$('#add-profile').click()};
 work.querySelectorAll('.select-profile').forEach(button=>button.onclick=()=>{set('vyre-active-profile',button.dataset.id);refreshActiveProfile();accounts()});
 work.querySelectorAll('.delete-profile').forEach(button=>button.onclick=()=>{
  const next=removeOfflineProfile(readProfiles(),button.dataset.id);const selected=get('vyre-active-profile','');
  writeProfiles(next,next.some(p=>p.id===selected)?selected:(next[0]?.id||''));if(!next.length)set('vyre-active-profile','');
  refreshActiveProfile();accounts();
 });
}
refreshActiveProfile();

// Quiet startup check: native builds can surface the update through the same feed.
// The browser preview only announces metadata; it cannot install application packages.
checkForUpdate().then(({ available, manifest }) => {
  if (available) note(`VYRE ${manifest.version} update available — open Settings.`);
}).catch(() => {});
