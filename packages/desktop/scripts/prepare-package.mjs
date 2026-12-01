import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const backendDir = path.join(desktopDir, 'build', 'backend');

fs.rmSync(backendDir, { recursive: true, force: true });

execFileSync('pnpm', ['--filter', 'app', 'deploy', '--prod', '--legacy', backendDir], {
  cwd: repoRoot,
  stdio: 'inherit',
});

// The deployed package only needs the compiled entry point and dependencies.
for (const directory of ['src', 'test']) {
  fs.rmSync(path.join(backendDir, directory), { recursive: true, force: true });
}

// electron-builder drops node_modules from extraResources; keep the deployed
// dependency tree under a different name and resolve it with NODE_PATH.
const modulesDir = path.join(backendDir, 'node_modules');
const depsDir = path.join(backendDir, 'deps');
if (fs.existsSync(modulesDir)) {
  fs.rmSync(depsDir, { recursive: true, force: true });
  fs.renameSync(modulesDir, depsDir);
}

// Node resolves the backend's workspace imports from backend/dist/node_modules
// first. These tiny redirect packages point at the real pnpm-deployed tree.
const shimsDir = path.join(backendDir, 'dist', 'node_modules');
fs.rmSync(shimsDir, { recursive: true, force: true });
for (const name of ['vfs', 'ai']) {
  const packageDir = path.join(shimsDir, name);
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, 'package.json'),
    JSON.stringify({ name, version: '1.0.0', main: 'index.js' }, null, 2)
  );
  const target = path.relative(packageDir, path.join(depsDir, name));
  fs.writeFileSync(
    path.join(packageDir, 'index.js'),
    `module.exports = require(${JSON.stringify(target)});\n`
  );
}

console.log(`backend package ready at ${backendDir}`);
