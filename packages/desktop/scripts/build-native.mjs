import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const addonDir = path.join(desktopDir, 'native', 'window-order');

if (process.platform !== 'darwin') {
  console.log('[native] window-order addon skipped (macOS only)');
  process.exit(0);
}

const nodeGyp = require.resolve('node-gyp/bin/node-gyp.js');
const args = [nodeGyp, 'rebuild'];
const arch = process.env.npm_config_arch ?? process.arch;
args.push(`--arch=${arch}`);

const result = spawnSync(process.execPath, args, { cwd: addonDir, stdio: 'inherit' });
process.exit(result.status ?? 1);
