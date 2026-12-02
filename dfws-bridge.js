/**
 * dfws-bridge.js — DFWS-Core Integration Bridge for MonMaps (DFWMaps)
 */

const CDN_BASE = (typeof window !== 'undefined' && window.__DFWS_CDN_BASE__)
  ? String(window.__DFWS_CDN_BASE__).replace(/\/+$/, '')
  : 'https://ui.dualsfwshield.be/DFWS-Core';

const [{ DFWSEngine }, { DFWSShell }] = await Promise.all([
  import(`${CDN_BASE}/js/dfws-engine.js`),
  import(`${CDN_BASE}/js/dfws-shell.js`)
]);

const DFWS_STORAGE_KEY = 'dfws_theme_v1_monmaps';
let _syncing = false;

function migrateLegacyThemeIfNeeded() {
  try {
    if (localStorage.getItem(DFWS_STORAGE_KEY)) return;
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
  appId: 'monmaps',
  defaultStyle: 'liquid-glass',
  defaultPreset: 'deep-ocean',
  syncHubUrl: `${CDN_BASE}/sync-hub.html`
});

syncMapThemeAttribute(initialState);

DFWSShell.init({
  appId: 'monmaps',
  registryUrl: `${CDN_BASE}/apps-registry.json`
});

const mountEl = document.getElementById('dfwmaps-dfws-appearance');
if (mountEl) {
  DFWSEngine.renderSettingsPanel(mountEl, {
    onToast: (msg, type) => DFWSShell.toast(msg, { type })
  });
}

document.getElementById('btn-dfwmaps-switcher')?.addEventListener('click', () => {
  DFWSShell.openAppSwitcher();
});

// Keep DFWS-Core synchronized when MonMaps's quick light/dark toggle is clicked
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
