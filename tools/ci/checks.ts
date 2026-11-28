/**
 * CI 静态检查（纯函数，读文件由 run-checks.ts 负责）。
 *
 * - checkVersions：T007-04 · REQ-REL-004
 * - checkPrivacy：T007-05 · REQ-REL-003 / 宪章 II
 */

/** 从 Cargo.toml 的 [package] 段读取 version（不误读依赖里的 version） */
function cargoPackageVersion(cargoToml: string): string | undefined {
  const section = /^\[package\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(cargoToml)?.[1] ?? '';
  return /^\s*version\s*=\s*"([^"]+)"/m.exec(section)?.[1];
}

function jsonVersion(json: string): string | undefined {
  const v: unknown = (JSON.parse(json) as { version?: unknown }).version;
  return typeof v === 'string' ? v : undefined;
}

export function checkVersions(packageJson: string, cargoToml: string, tauriConf: string): string[] {
  const pkg = jsonVersion(packageJson);
  const cargo = cargoPackageVersion(cargoToml);
  const conf = jsonVersion(tauriConf);
  if (pkg !== undefined && pkg === cargo && pkg === conf) return [];
  const show = (v: string | undefined) => v ?? '（缺失）';
  return [
    `版本号不一致：package.json=${show(pkg)}，Cargo.toml=${show(cargo)}，tauri.conf.json=${show(conf)}`,
  ];
}

const FORBIDDEN_CRATES = [
  'reqwest',
  'ureq',
  'hyper',
  'isahc',
  'surf',
  'attohttpc',
  'tauri-plugin-http',
  'tauri-plugin-updater',
  'tauri-plugin-websocket',
  'tauri-plugin-upload',
];

const FORBIDDEN_NPM = [
  'axios',
  'node-fetch',
  'ky',
  'got',
  'socket.io-client',
  '@tauri-apps/plugin-http',
  '@tauri-apps/plugin-updater',
  '@tauri-apps/plugin-websocket',
  '@tauri-apps/plugin-upload',
];

/** CSP 中允许出现的 URL（Tauri IPC） */
const ALLOWED_CSP_URLS = new Set(['http://ipc.localhost']);

/** 日志宏里出现这些标识符时，疑似在记录键值 */
const LOG_WITH_KEY =
  /\b(?:log::|tracing::)?(?:trace|debug|info|warn|error)!\([^;]*\b(?:key|keys|code|scancode|name|text|chars?|event)\b/;

export interface PrivacyInput {
  cargoToml: string;
  packageJson: string;
  tauriConf: string;
  /** src-tauri/src/input/** 下的源码 */
  inputSources: ReadonlyArray<{ path: string; content: string }>;
}

function cargoDependencyNames(cargoToml: string): Set<string> {
  const names = new Set<string>();
  let inDeps = false;
  for (const line of cargoToml.split(/\r?\n/)) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) {
      inDeps = /(^|\.)(dependencies|build-dependencies)$/.test(header[1] ?? '');
      continue;
    }
    const dep = inDeps ? /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line) : null;
    if (dep?.[1]) names.add(dep[1]);
  }
  return names;
}

export function checkPrivacy(input: PrivacyInput): string[] {
  const errors: string[] = [];

  const crates = cargoDependencyNames(input.cargoToml);
  for (const c of FORBIDDEN_CRATES) if (crates.has(c)) errors.push(`禁止的 Rust 网络依赖：${c}`);

  const pkg = JSON.parse(input.packageJson) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const npm = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
  for (const d of FORBIDDEN_NPM) if (npm.has(d)) errors.push(`禁止的前端网络依赖：${d}`);

  const conf = JSON.parse(input.tauriConf) as { app?: { security?: { csp?: unknown } } };
  const csp = conf.app?.security?.csp;
  if (typeof csp !== 'string' || csp.trim() === '') {
    errors.push('CSP 未设置（tauri.conf.json → app.security.csp）');
  } else {
    for (const url of csp.match(/\b(?:https?|wss?):\/\/[^\s;'"]+/g) ?? []) {
      if (!ALLOWED_CSP_URLS.has(url)) errors.push(`CSP 含外部地址：${url}`);
    }
  }

  for (const { path, content } of input.inputSources) {
    content.split(/\r?\n/).forEach((line, i) => {
      if (LOG_WITH_KEY.test(line)) errors.push(`疑似记录键值：${path}:${i + 1}`);
    });
  }

  return errors;
}
