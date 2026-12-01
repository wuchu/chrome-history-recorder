import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rendererDir = path.resolve(scriptDir, '..', 'renderer');
const jsPath = path.join(rendererDir, 'dist', 'copilot.js');
const cssPath = path.join(rendererDir, 'dist', 'copilot.css');
const html = fs.readFileSync(path.join(rendererDir, 'index.html'), 'utf8');
const captureHtml = fs.readFileSync(path.join(rendererDir, 'capture.html'), 'utf8');

const result = {
  js: fs.existsSync(jsPath) && fs.statSync(jsPath).size > 0,
  css: fs.existsSync(cssPath) && fs.statSync(cssPath).size > 0,
  script: html.includes('./dist/copilot.js'),
  styles: html.includes('./dist/copilot.css'),
  root: html.includes('id="copilot-root"'),
  fallback: html.includes('Copilot 正在加载'),
  capturePage:
    captureHtml.includes('capture-panel.js') &&
    captureHtml.includes('id="capture"') &&
    captureHtml.includes('styles.css'),
};
result.ok = Object.values(result).every(Boolean);
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
