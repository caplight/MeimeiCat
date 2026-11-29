# 工程实践：规格驱动 + 测试驱动

| 项 | 内容 |
| --- | --- |
| 状态 | Approved |
| 依据 | [宪章](../constitution.md)、[ADR-0001](../adr/0001-spec-and-test-driven-workflow.md) |

---

## 1. 每个功能的工作流

```
① spec.md    EARS 需求 + Given/When/Then 验收场景（做什么、为什么）
② plan.md    接口、算法、默认参数、平台差异、测试设计（怎么做）；需要架构决策时写 ADR
③ tasks.md   按 TDD 排序的任务，标注 [P] 和 🤖/👤
④ Red        先写失败的测试，测试名包含验收 ID（如 it('AC-F2-005-a 长按不重复', …)）
⑤ Green      写最少的实现让测试通过
⑥ Refactor   保持测试全绿的前提下重构
⑦ Verify     双平台 CI 全绿；涉及平台的改动要做人工验收（Windows 由 Claude 做，macOS 由 👤 做）
⑧ Trace      更新 traceability.md、tasks.md 的勾选、CHANGELOG
```

**需求变化时**：先在 `clarifications.md` 记录 → 改 spec（以及 plan） → 改测试 → 改代码。不允许只改代码。

### Definition of Ready（可以开始实现）

- spec 的状态是 Approved；需求有 ID 和验收场景；依赖的澄清项已关闭。

### Definition of Done（可以算完成）

- 关联的验收测试全部通过（Windows 和 macOS 的 CI）；lint、类型检查、覆盖率门禁通过。
- traceability 已更新；涉及平台的改动有人工验收记录。
- 没有违反宪章（特别是第 II 条隐私、第 VI 条分层）。
- 没有不建 issue 的 TODO。

---

## 2. 测试策略

| 层 | 对象 | 工具 | 说明 |
| --- | --- | --- | --- |
| 单元（TS） | 域层全部模块 | Vitest + FakeClock + SeededRng + **fast-check** | 主力，行覆盖率 ≥ 90% |
| 单元（Rust） | 设置、菜单模型、坐标换算、事件规范化、去重 | `cargo test` + `proptest` | 平台 API 放在 trait 后面，用假实现测试 |
| 契约 | Rust↔TS 类型；`rig.json` ↔ PetParams；clip schema | 代码生成后 diff；JSON Schema | 防止三方漂移 |
| 回放 | 带时间戳的输入序列 → 状态轨迹和关键帧快照 | Vitest（`tests/replay/`） | 端到端地验证域层行为 |
| 视觉 | 固定 RenderIntent 下的渲染截图 | Playwright（Chromium） | 容差比对；WKWebView 靠人工 |
| E2E | 打包后的应用 | WebdriverIO + `tauri-driver`（只支持 Windows，可选） | macOS 用人工验收清单 |
| 人工 | 窗口、焦点、权限、手感 | [manual-acceptance-checklist](manual-acceptance-checklist.md) | 结果记录在 `acceptance-records/` |
| 性能 | CPU、内存、帧率 | 采样脚本（SPEC-007） | 对照 NFR-PERF-001 |

**开发模拟环境**：`pnpm dev` 后打开 `http://localhost:1420/dev/harness.html`。它用 `@tauri-apps/api/mocks` 模拟窗口和 IPC，把浏览器的鼠标和键盘事件转成 Rust 会推送的样本，可以在普通浏览器（包括 Claude 的内置浏览器）里调试渲染和交互。棋盘格背景用来检查透明边缘；数字键 1/2 切换 100%/50% 缩放。它不进入生产构建。

**开发构建的错误浮层**：未捕获的异常和 Promise 拒绝会以红色浮层显示在桌宠窗口底部（`src/main.ts`），弥补桌宠 WebView 看不到控制台的问题。

**测试替身**：`FakeClock`、`SeededRng`、`FakeKeyboardSource`、`FakeCursorSource`、`FakeWindowController`、`RecordingRenderer`。

**测试规则**：

- 禁止 `sleep` 式的等待，时间一律通过 FakeClock 推进。
- 禁止依赖真实时间和真实随机数。
- 一个测试只验证一个行为。
- 修 bug 时先写能复现它的测试。

---

## 3. CI

见 [PLAN-007](../specs/007-build-and-release/plan.md) §2：`ci.yml`（每次 push）、`test-build.yml`（手动触发）、`release.yml`（打标签时）。

---

## 4. 代码规范

| 语言 | 规范 |
| --- | --- |
| TypeScript | `strict`、`noUncheckedIndexedAccess`；ESLint + Prettier；禁止 `any`（确实需要时要注释理由）；域层禁止 import `pixi.js` 和 `@tauri-apps/*`（用 ESLint 规则强制） |
| Rust | 2024 edition；`cargo fmt`；`clippy -D warnings`；`unsafe` 只允许在 `platform/` 里，并写 `// SAFETY:` 说明 |
| 命名 | 文件用 kebab-case 或 camelCase（TS），snake_case（Rust）；测试文件是 `*.spec.ts`，属性测试是 `*.prop.spec.ts` |

## 5. Git 约定

- **提交信息**用 Conventional Commits：`feat(f2): …`、`fix(shell): …`、`test(f3): …`、`docs(spec): …`、`chore(ci): …`。
- **分支**用短生命周期的功能分支：`feat/<spec号>-<简述>`、`docs/…`；通过 PR 合并到 `main`。初始的文档提交可以直接进 `main`。
- **PR**：使用 `.github/pull_request_template.md`，关联需求和测试 ID，完成宪章自检。
- **不提交**：`photos&videos/`、`art/inbox/`、`art/reference-board/`、`.env*`、构建产物（见 `.gitignore`）。

## 6. AI 辅助开发

- 仓库根目录的 `CLAUDE.md` 是 AI 协作约定：先读宪章、spec 和 ADR，再动手；遵守 TDD；新的调研结论写进 `docs/research/`。
- AI 生成的代码和人写的代码适用同样的评审和测试门禁（宪章 X）。
