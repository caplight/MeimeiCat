# 文档中心

本项目采用**规格驱动 + 测试驱动**开发（[ADR-0001](adr/0001-spec-and-test-driven-workflow.md)），目录约定兼容 GitHub Spec Kit。**文档是事实来源**：代码和文档冲突时，先改文档。

## 阅读顺序

1. [宪章 constitution](constitution.md)：不可违背的原则
2. [SPEC-000 产品规格](specs/000-product/spec.md) 和 [PLAN-000 整体技术方案](specs/000-product/plan.md)
3. 各功能规格（下表）
4. [ADR](adr/)：每个关键决策的理由
5. [调研 research](research/00-summary.md)：决策背后的调研证据

## 目录

| 路径 | 内容 | 维护规则 |
| --- | --- | --- |
| `constitution.md` | 项目原则 | 修改需要写 ADR，并提升版本号 |
| `specs/NNN-<feature>/spec.md` | **做什么、为什么**：EARS 需求、Given/When/Then 验收场景、边界情况、不做的事 | 不写实现细节 |
| `specs/NNN-<feature>/plan.md` | **怎么做**：接口、算法、默认参数、平台差异、测试设计 | 手感参数的调整要在这里留记录 |
| `specs/NNN-<feature>/tasks.md` | TDD 顺序的任务；`[P]` 表示可并行；🤖/👤 标明负责人 | 完成就打勾 |
| `adr/` | 架构决策记录（[模板](adr/0000-template.md)） | 不删除，被替代时标 Superseded |
| `clarifications.md` | 需求澄清问答记录 | 只追加 |
| `traceability.md` | 需求 → 验收 → 任务 → 测试 → 状态 | 每个实现 PR 都要更新 |
| `glossary.md` | 术语 | 出现新术语就补充 |
| `research/` | 调研报告和证据 | 新调研一律写在这里 |
| `process/` | 工程实践、人工验收清单、验收记录 | |
| `guide/`（实现阶段创建） | 安装和使用指南 | |

## 规格一览

| 编号 | 名称 | 状态 |
| --- | --- | --- |
| [000](specs/000-product/spec.md) | 产品规格 + 整体技术方案 | Approved |
| [001](specs/001-desktop-shell/spec.md) | 桌面外壳：窗口、托盘（置顶开关）、设置 | Approved |
| [002](specs/002-look-at-and-mouse-paw/spec.md) | F1 看向鼠标与拨鼠标 | Approved |
| [003](specs/003-typing-and-glyphs/spec.md) | F2 打字与键帽浮出 | Approved |
| [004](specs/004-petting/spec.md) | F3 摸头、蹭与爱心 | Approved |
| [005](specs/005-idle-liveliness/spec.md) | 待机灵动与状态机 | Approved |
| [006](specs/006-art-assets/spec.md) | 美术资产（AI 优先，含 👤 需求方任务） | Approved |
| [007](specs/007-build-and-release/spec.md) | 构建、打包与发布 | Approved |

## ID 约定

| 类型 | 格式 | 示例 |
| --- | --- | --- |
| 用户故事 | `US-n` | US-3 |
| 功能需求 | `REQ-<区域>-NNN` | REQ-F2-005 |
| 非功能需求 | `NFR-<类别>-NNN` | NFR-PERF-001 |
| 验收场景 | `AC-<需求号>-<字母>` | AC-F2-005-a |
| 任务 | `T<规格号>-NN` | T003-03 |
| 澄清 / 假设 / 新需求 | `Q-n` / `A-n` / `N-n` | Q-5 |

区域代码：SHELL（001）、F1（002）、F2（003）、F3（004）、IDLE（005）、ART（006）、REL（007）。

## 规格状态

`Draft`（起草中）→ `Approved`（可以开始实现）→ `Implemented`（追踪矩阵全绿）→ `Superseded`（被替代）

## 路线图（里程碑）

| 里程碑 | 内容 | 可并行 |
| --- | --- | --- |
| **M0** | 脚手架和 CI（T007-01..07）；Phase 0 spike（T001-01..06）；占位资产（T006-05） | 美术 S0、S1 |
| **M1** | 状态机和 ParamMixer（T005-01/02）→ F1（002）→ 外壳（001） | 美术 S2（Gate 1、2） |
| **M2** | F3 摸头（004）→ F2 打字（003） | 美术 S3、S4 |
| **M3** | 待机灵动（005）；接入正式美术和 rig（T006-11）；Gate 3 | |
| **M4** | 图标（Gate 4）；性能采样；macOS 验收；发布 v0.1.0 | |

先做 F1 和 F3：它们不需要系统权限，风险最低。F2 涉及权限和隐私，放在后面。
