import { describe, expect, it } from 'vitest';
import { checkPrivacy, checkVersions } from './checks.ts';

// T007-04 · REQ-REL-004：三处版本号一致
describe('checkVersions', () => {
  const pkg = JSON.stringify({ version: '0.1.0' });
  const cargo =
    '[package]\nname = "meimei-cat"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1" }\n';
  const conf = JSON.stringify({ version: '0.1.0' });

  it('三处一致时没有错误', () => {
    expect(checkVersions(pkg, cargo, conf)).toEqual([]);
  });

  it('Cargo.toml 不一致时报错（只读 [package] 段的 version）', () => {
    const bad = cargo.replace('version = "0.1.0"', 'version = "0.2.0"');
    expect(checkVersions(pkg, bad, conf)).toEqual([
      '版本号不一致：package.json=0.1.0，Cargo.toml=0.2.0，tauri.conf.json=0.1.0',
    ]);
  });

  it('tauri.conf.json 缺少 version 时报错', () => {
    expect(checkVersions(pkg, cargo, '{}')).toHaveLength(1);
  });
});

// T007-05 · REQ-REL-003 / 宪章 II：无网络依赖、CSP 无外部域名、输入模块不记录键值
describe('checkPrivacy', () => {
  const okCargo = '[dependencies]\ntauri = { version = "2" }\nserde = "1"\n';
  const okPkg = JSON.stringify({
    dependencies: { '@tauri-apps/api': '^2' },
    devDependencies: { vitest: '^3' },
  });
  const okConf = JSON.stringify({
    app: { security: { csp: "default-src 'self'; connect-src ipc: http://ipc.localhost" } },
  });

  it('干净的配置没有错误', () => {
    expect(
      checkPrivacy({ cargoToml: okCargo, packageJson: okPkg, tauriConf: okConf, inputSources: [] }),
    ).toEqual([]);
  });

  it('Rust 网络依赖被拒绝', () => {
    const cargo = okCargo + 'reqwest = "0.12"\ntauri-plugin-updater = "2"\n';
    const errors = checkPrivacy({
      cargoToml: cargo,
      packageJson: okPkg,
      tauriConf: okConf,
      inputSources: [],
    });
    expect(errors).toEqual([
      '禁止的 Rust 网络依赖：reqwest',
      '禁止的 Rust 网络依赖：tauri-plugin-updater',
    ]);
  });

  it('前端网络依赖被拒绝（含 devDependencies 以外的运行时依赖）', () => {
    const pkg = JSON.stringify({ dependencies: { axios: '^1', '@tauri-apps/plugin-http': '^2' } });
    const errors = checkPrivacy({
      cargoToml: okCargo,
      packageJson: pkg,
      tauriConf: okConf,
      inputSources: [],
    });
    expect(errors).toEqual([
      '禁止的前端网络依赖：axios',
      '禁止的前端网络依赖：@tauri-apps/plugin-http',
    ]);
  });

  it('CSP 为空或含外部地址时报错', () => {
    const nullCsp = JSON.stringify({ app: { security: { csp: null } } });
    const external = JSON.stringify({
      app: { security: { csp: "default-src 'self'; connect-src https://api.example.com" } },
    });
    expect(
      checkPrivacy({
        cargoToml: okCargo,
        packageJson: okPkg,
        tauriConf: nullCsp,
        inputSources: [],
      }),
    ).toEqual(['CSP 未设置（tauri.conf.json → app.security.csp）']);
    expect(
      checkPrivacy({
        cargoToml: okCargo,
        packageJson: okPkg,
        tauriConf: external,
        inputSources: [],
      }),
    ).toEqual(['CSP 含外部地址：https://api.example.com']);
  });

  it('输入模块里把键值写进日志宏时报错', () => {
    const inputSources = [
      {
        path: 'src-tauri/src/input/keyboard.rs',
        content: 'fn f(key: Key) {\n    log::debug!("pressed {:?}", key);\n}\n',
      },
      {
        path: 'src-tauri/src/input/ok.rs',
        content: 'log::warn!("keyboard tap disabled, restarting");\n',
      },
    ];
    expect(
      checkPrivacy({ cargoToml: okCargo, packageJson: okPkg, tauriConf: okConf, inputSources }),
    ).toEqual(['疑似记录键值：src-tauri/src/input/keyboard.rs:2']);
  });
});
