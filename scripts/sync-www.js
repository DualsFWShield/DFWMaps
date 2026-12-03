/**
 * Synchronizes static web assets into ./www/ for Capacitor and GitHub Pages.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

const SKIP_DIRS = new Set([
  '.git', '.github', 'android', 'ios', 'node_modules', 'www', 'scripts',
  'dist', 'dist-android', 'AI', '.kilo'
]);
const SKIP_FILES = new Set([
  'package.json', 'package-lock.json', 'capacitor.config.json', 'keys.txt',
  'Lancer-DFWol.bat', 'start-dfwol.ps1', 'TUTORIAL.pdf'
]);

function copyEntry(src, dest) {
  const name = path.basename(src);
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (SKIP_DIRS.has(name)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const child of fs.readdirSync(src)) {
      copyEntry(path.join(src, child), path.join(dest, child));
    }
    return;
  }
  if (SKIP_FILES.has(name) || /\.(bat|ps1)$/i.test(name)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

if (fs.existsSync(WWW)) fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });

for (const entry of fs.readdirSync(ROOT)) {
  copyEntry(path.join(ROOT, entry), path.join(WWW, entry));
}

fs.writeFileSync(path.join(WWW, '.nojekyll'), '', 'utf8');
console.log('[DFWMaps] Synchronized ./www/ bundle cleanly.');