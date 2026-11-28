# ADR-0006: 打包与签名：CI 双平台出包，macOS 用 ad-hoc 签名，不做公证

- 状态：**Accepted**
- 日期：2026-11-28
- 关联：Q-6（只自用）、Q-7（Apple Silicon；在 Windows 上开发；需求方自测 macOS）、SPEC-007

## 背景

- 需求方主要在 Windows 上开发，没法在本机构建 macOS 包（Tauri 不支持从 Windows 交叉编译 macOS）。
- 产品只给自己用，不值得购买 Apple Developer（每年 99 美元）和 Windows 代码签名证书。
- macOS 的输入监控授权（TCC）绑定代码签名身份。
- 仓库是公开的，GitHub Actions 标准 runner（包括 macOS arm64）免费。

## 决策

1. **所有安装包都由 GitHub Actions 构建**：Windows x64 用 `windows-latest`，macOS arm64 用 `macos-latest`。用 `tauri-action` 打包；打标签时出 Release 草稿；也可以手动触发测试构建。
2. **macOS**：只出 `aarch64-apple-darwin`；用 ad-hoc 签名（`signingIdentity: "-"`，Apple Silicon 上至少要有 ad-hoc 签名才能运行）；不做公证。安装指南说明怎么去掉隔离属性。
3. **Windows**：用 NSIS 按当前用户安装，不签名；安装指南说明怎么通过 SmartScreen。
4. **不做自动更新**（宪章 II：默认不联网）。更新方式是手动下载新的 Release。

## 后果

- ✅ 零成本；需求方在 Windows 上开发，也能拿到 macOS 安装包。
- ⚠️ 每次更新 macOS 版本后，ad-hoc 签名身份都会变，**输入监控需要重新授权**（安装指南里写明步骤）。
- ⚠️ 第一次打开时要手动绕过 Gatekeeper 和 SmartScreen。

## 升级路径（可选，T007-12）

如果每次都要重新授权太麻烦：🤖 生成一个**自签名代码签名证书**（长期有效），👤 把 `.p12` 和密码加到仓库的 GitHub Secrets，CI 改用这个固定身份签名。TCC 识别的「指定要求」（designated requirement）就稳定了，授权在更新后可以保留。Gatekeeper 的提示仍然存在。

## 验证

- AC-REL-010-a、AC-REL-013-a；需求方完成第一次 macOS 验收（T007-09）。
