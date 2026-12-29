import './style.css';

const app = document.querySelector('#app');
const saved = (key, fallback) => {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
};
const store = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

app.innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#" aria-label="VYRE home"><span class="brand-mark">V</span><span>VYRE<span class="muted"> CLIENT</span></span></a>
      <div class="nav-label">WORKSPACE</div>
      <button class="nav active" data-page="home">◈ <span>Overview</span></button>
      <button class="nav" data-page="versions">▦ <span>Versions</span></button>
      <button class="nav" data-page="mods">✣ <span>Mods & packs</span></button>
      <button class="nav" data-page="performance">⚡ <span>Performance</span></button>
      <div class="nav-label lower">PREFERENCES</div>
      <button class="nav" data-page="settings">⚙ <span>Settings</span></button>
      <div class="side-bottom"><span class="status-dot"></span> Launcher shell <small>v0.1.0 · Preview</small></div>
    </aside>
    <main class="main">
      <header class="topbar"><div><span class="eyebrow">MINECRAFT JAVA PLATFORM</span><h1 id="page-title">Your next world awaits.</h1></div><div class="profile"><span class="avatar">V</span><span>Local profile<small>Not signed in</small></span></div></header>
      <section class="hero">
        <div class="hero-content"><span class="pill"><i></i> EARLY ACCESS BUILD</span><h2>MAKE EVERY<br><em>FRAME COUNT.</em></h2><p>A focused home for your Minecraft Java setup. Choose a version, tune your profile and prepare your next session.</p><div class="hero-actions"><button class="primary" id="play-btn">▶ &nbsp; PLAY</button><button class="secondary" data-go="versions">Explore versions <span>↗</span></button></div></div>
        <div class="hero-art" aria-hidden="true"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="cube"><span></span></div><div class="art-caption">VYRE / 001</div></div>
      </section>
      <section class="section-head"><div><span class="eyebrow">QUICK CONFIGURATION</span><h3>Game profile</h3></div><span class="save-state">Settings save on this device</span></section>
      <section class="config-grid">
        <article class="panel"><label for="version">MINECRAFT VERSION</label><select id="version"><option>1.21.11</option><option>1.21.10</option><option>1.21.8</option><option>1.20.1</option><option>1.19.4</option><option>1.18.2</option><option>1.16.5</option><option>1.12.2</option><option>1.8.9</option></select><p>Version list is a starter set; live manifest support is planned.</p></article>
        <article class="panel"><label for="loader">MOD LOADER</label><select id="loader"><option>Vanilla</option><option>Fabric</option><option>Forge</option><option>NeoForge</option><option>Quilt</option><option>OptiFine</option></select><p>Compatibility checks will be added with installer support.</p></article>
        <article class="panel"><label for="ram">MEMORY ALLOCATION</label><div class="range-row"><strong id="ram-value">2048 MB</strong><span>512–8192 MB</span></div><input id="ram" type="range" min="512" max="8192" step="256" value="2048"><p>Preference only in this UI preview; native runtime wiring is not yet active.</p></article>
      </section>
      <section class="section-head"><div><span class="eyebrow">WHAT'S NEXT</span><h3>Built for your setup</h3></div></section>
      <section class="feature-grid"><article class="feature"><b>01 / LIBRARY</b><h4>Versions & loaders</h4><p>Organize game versions and loader profiles in one place.</p></article><article class="feature"><b>02 / CONTROL</b><h4>Performance profiles</h4><p>Prepare settings for low-end and high-performance devices.</p></article><article class="feature"><b>03 / DISCOVER</b><h4>Mods & modpacks</h4><p>Planned Modrinth integration with dependency checks.</p></article></section>
      <footer>VYRE CLIENT <span>Independent project · Not affiliated with Mojang or Microsoft</span></footer>
    </main>
  </div>
  <div class="toast" id="toast" role="status"></div>
`;

const title = document.querySelector('#page-title');
const toast = document.querySelector('#toast');
let toastTimer;
function notify(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800); }
const pages = {home:'Your next world awaits.',versions:'Choose your Minecraft version.',mods:'Build your mod setup.',performance:'Tune your performance profile.',settings:'Launcher preferences.'};
document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.nav').forEach(item => item.classList.toggle('active', item === button));
  title.textContent = pages[button.dataset.page];
  if (button.dataset.page !== 'home') notify('This section is planned for the next development milestone.');
}));
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => document.querySelector('[data-page="versions"]').click()));
const version = document.querySelector('#version');
const loader = document.querySelector('#loader');
const ram = document.querySelector('#ram');
version.value = saved('vyre-version', version.value);
loader.value = saved('vyre-loader', loader.value);
ram.value = saved('vyre-ram', ram.value);
const updateRam = () => { document.querySelector('#ram-value').textContent = Number(ram.value).toLocaleString() + ' MB'; store('vyre-ram', ram.value); };
version.addEventListener('change', () => store('vyre-version', version.value));
loader.addEventListener('change', () => store('vyre-loader', loader.value));
ram.addEventListener('input', updateRam); updateRam();
document.querySelector('#play-btn').addEventListener('click', () => notify('Game launching is not implemented yet. This preview does not download or run Minecraft.'));
