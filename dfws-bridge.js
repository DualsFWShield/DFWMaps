/**
 * dfws-bridge.js — DFWS-Core Integration Bridge for DFWMaps
 */

const CDN_BASE = (typeof window !== 'undefined' && window.__DFWS_CDN_BASE__)
  ? String(window.__DFWS_CDN_BASE__).replace(/\/+$/, '')
  : 'https://ui.dualsfwshield.be/DFWS-Core';

const [{ DFWSEngine }, { DFWSShell }] = await Promise.all([
  import(`${CDN_BASE}/js/dfws-engine.js`),
  import(`${CDN_BASE}/js/dfws-shell.js`)
]);

const DFWS_STORAGE_KEY = 'dfws_theme_v1_dfwmaps';
let _syncing = false;

function migrateLegacyThemeIfNeeded() {
  try {
    if (localStorage.getItem(DFWS_STORAGE_KEY)) return;
    const legacyDfws = localStorage.getItem('dfws_theme_v1_monmaps');
    if (legacyDfws) {
      localStorage.setItem(DFWS_STORAGE_KEY, legacyDfws);
      return;
    }
    const legacy = localStorage.getItem('maps-theme');
    if (legacy === 'light') {
      localStorage.setItem(DFWS_STORAGE_KEY, JSON.stringify({ preset: 'light' }));
    }
  } catch {
    // Ignore storage errors
  }
}

function syncMapThemeAttribute(state) {
  if (!state) return;
  document.documentElement.dataset.theme = state.scheme === 'light' ? 'light' : 'dark';
  try {
    localStorage.setItem('maps-theme', state.scheme === 'light' ? 'light' : 'dark');
  } catch {
    // Ignore storage errors
  }
}

migrateLegacyThemeIfNeeded();

const initialState = DFWSEngine.init({
  appId: 'dfwmaps',
  defaultStyle: 'liquid-glass',
  defaultPreset: 'deep-ocean',
  syncHubUrl: `${CDN_BASE}/sync-hub.html`
});

syncMapThemeAttribute(initialState);

DFWSShell.init({
  appId: 'dfwmaps',
  registryUrl: `${CDN_BASE}/apps-registry.json`
});

DFWSEngine.registerGlassTargets([
  { selector: '.search-input-pill', kind: 'floating', depth: 10, strength: 52, chromaticAberration: 3, blur: 2.5, saturate: 1.78, brightness: 1.06 },
  { selector: '#navbar', kind: 'header', depth: 11, strength: 50, chromaticAberration: 2, blur: 2.5, saturate: 1.75, brightness: 1.05 },
  { selector: '.layers-sheet, .modal-card', kind: 'modal', depth: 14, strength: 60, chromaticAberration: 3, blur: 3.5, saturate: 1.8, brightness: 1.05 }
]);

const modesBar = document.getElementById('modes');
if (modesBar) {
  DFWSShell.attachSlidingPill(modesBar, {
    itemSelector: '.mode-btn',
    activeClass: 'active',
    activeAttr: 'aria-pressed',
    pillClass: 'dfws-sliding-pill'
  });
}

const mountEl = document.getElementById('dfwmaps-dfws-appearance');
if (mountEl) {
  DFWSEngine.renderSettingsPanel(mountEl, {
    onToast: (msg, type) => DFWSShell.toast(msg, { type })
  });
}

document.getElementById('btn-dfwmaps-switcher')?.addEventListener('click', () => {
  DFWSShell.openAppSwitcher();
});

// Keep DFWS-Core synchronized when DFWMaps's quick light/dark toggle is clicked
['theme-toggle-quick-btn', 'theme-toggle'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', () => {
    if (_syncing) return;
    const nextScheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    _syncing = true;
    try {
      DFWSEngine.setPreset(nextScheme === 'light' ? 'light' : 'deep-ocean');
    } finally {
      _syncing = false;
    }
  });
});

DFWSEngine.onChange((nextState) => {
  if (_syncing) return;
  _syncing = true;
  try {
    syncMapThemeAttribute(nextState);
  } finally {
    _syncing = false;
  }
});

// Sync DFWMaps cockpit telemetry to Android Home-Screen Widget & Nothing Glyph Toy
function syncDFWMapsWidget() {
  try {
    const plugin = window.Capacitor?.Plugins?.DFWWidget;
    if (!plugin?.updateWidget) return;
    const destInput = document.querySelector('#search-input, #destination-input, input[type="search"]');
    const etaEl = document.querySelector('#eta-display, .nav-eta');
    const distEl = document.querySelector('#dist-display, .nav-distance');
    const speedEl = document.querySelector('#speed-display, .cockpit-speed');
    const speedVal = parseInt(speedEl?.textContent || '0', 10) || 0;
    const etaLabel = etaEl?.textContent?.trim() || '-- min';
    plugin.updateWidget({
      destination: destInput?.value?.trim() || 'Navigation 3D prête',
      etaLabel,
      etaShort: etaLabel.replace(/\s+/g, ''),
      distanceLabel: distEl?.textContent?.trim() || '-- km',
      speedLabel: `${speedVal} km/h`,
      speedKmh: speedVal
    }).catch(() => {});
  } catch (_) {}
}
setInterval(syncDFWMapsWidget, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') syncDFWMapsWidget();
});
