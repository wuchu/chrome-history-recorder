import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const uiDir = path.resolve(scriptDir, '..', 'renderer', 'ui');
const pagesDir = path.join(uiDir, 'pages');
const assetsDir = path.join(uiDir, 'assets');

const expectedPages = [
  'index.html',
  'capture.html',
  'library.html',
  'tags.html',
  'automations.html',
  'desktop-settings.html',
  path.join('static', 'start.html'),
  path.join('static', 'error.html'),
];

function readPage(relative) {
  try {
    return fs.readFileSync(path.join(pagesDir, relative), 'utf8');
  } catch {
    return '';
  }
}

const pages = Object.fromEntries(expectedPages.map((relative) => [relative, readPage(relative)]));
const assets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
const shellHtml = pages['index.html'];

const result = {
  pagesPresent: expectedPages.every((relative) => pages[relative].length > 0),
  assetsPresent:
    assets.some((file) => file.endsWith('.js')) && assets.some((file) => file.endsWith('.css')),
  shellRoot: shellHtml.includes('id="root"'),
  shellModuleScript: /<script[^>]+type="module"[^>]+src="(\.\.\/|\.\/)?assets\//.test(shellHtml),
  relativeAssets: !/src="\/assets\//.test(shellHtml) && !/href="\/assets\//.test(shellHtml),
  strictScriptCsp:
    shellHtml.includes("script-src 'self'") &&
    !shellHtml.includes("script-src 'self' 'unsafe-inline'"),
  capturePage:
    pages['capture.html'].includes('id="root"') &&
    !pages['capture.html'].includes('capture-panel.js'),
  libraryPage: pages['library.html'].includes('id="root"'),
  tagsPage: pages['tags.html'].includes('id="root"'),
  automationsPage: pages['automations.html'].includes('id="root"'),
  staticPages:
    pages[path.join('static', 'start.html')].includes('Trove') &&
    pages[path.join('static', 'error.html')].includes('data-i18n="heading"'),
};
result.ok = Object.values(result).every(Boolean);
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
