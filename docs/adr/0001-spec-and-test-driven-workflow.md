# ADR-0001: 规格驱动 + 测试驱动的开发流程

- 状态：**Accepted**（需求方 2026-11-28 明确要求）
- 日期：2026-11-28
- 关联：[宪章](../constitution.md)、[docs/README](../README.md)、[engineering-practices](../process/engineering-practices.md)

## 背景

需求方要求全程使用 spec-driven、test-driven 开发和代码最佳实践，所有调研都要沉淀成文档。项目要同时支持 Windows 和 macOS，有大量平台差异和只有实机才能验证的行为。

## 决策

1. **文档是事实来源**。`docs/` 存放宪章、调研、规格、ADR、澄清记录和流程文档。代码行为和规格冲突时，**先改规格，再改代码**。
2. **采用 Spec Kit 兼容的目录约定，但暂不引入它的 CLI**（Q-11）：
   - `docs/constitution.md`：不可违背的项目原则；
   - `docs/specs/NNN-<feature>/spec.md`：做什么、为什么（EARS 需求 + Given/When/Then 验收场景，不写实现细节）；
   - `docs/specs/NNN-<feature>/plan.md`：怎么做（接口、算法、参数、平台差异、测试设计）；
   - `docs/specs/NNN-<feature>/tasks.md`：按 TDD 排序的任务，可并行的标 `[P]`，标明负责人（🤖/👤）；
   - `docs/clarifications.md`：澄清问答记录，只追加；
   - `docs/traceability.md`：需求 → 测试 → 状态的追踪矩阵。
3. **架构决策都要写 ADR**（Proposed → Accepted → Superseded）。被替代的 ADR 不删除。
4. **TDD**：先写失败的测试（红），再写最少的实现（绿），然后重构。测试名包含验收 ID（例如 `AC-F2-005-a`）。难以测试的平台代码压缩到很薄的 adapter 里，并配人工验收清单。
5. 每个功能都按「spec → plan → tasks → test → code → verify → trace」推进，用最小闭环逐步交付。

## 备选方案

| 方案 | 未选原因 |
| --- | --- |
| 先写代码、后补文档 | 违背需求方的要求；跨平台风险高 |
| 直接安装 Spec Kit 或 OpenSpec 的 CLI | 目录约定已经兼容，随时可以引入；目前不想增加工具依赖 |

## 后果

- 前期速度慢一些，但跨平台回归风险低，AI 辅助开发时上下文清晰。
- 每次改动都要同步更新规格、追踪矩阵，必要时还要更新 ADR。PR 模板强制检查这一点。
