// 运行 CI 静态检查：node --experimental-strip-types tools/ci/run-checks.ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkPrivacy, checkVersions } from './checks.ts';

const read = (p: string) => readFileSync(p, 'utf8');

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : p.endsWith('.rs') ? [p] : [];
  });
}

const packageJson = read('package.json');
const cargoToml = read('src-tauri/Cargo.toml');
const tauriConf = read('src-tauri/tauri.conf.json');
const inputSources = listFiles('src-tauri/src/input').map((path) => ({
  path: path.replaceAll('\\', '/'),
  content: read(path),
}));

const errors = [
  ...checkVersions(packageJson, cargoToml, tauriConf),
  ...checkPrivacy({ cargoToml, packageJson, tauriConf, inputSources }),
];

if (errors.length > 0) {
  for (const e of errors) console.error(`✗ ${e}`);
  process.exit(1);
}
console.log('✓ 版本一致性与隐私检查通过');
