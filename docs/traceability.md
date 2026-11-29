# 追踪矩阵（Traceability）

> 需求 → 验收 → 任务 → 测试 → 状态。**每个实现 PR 都必须更新本表。**
> 状态：⬜ 未开始 · 🟨 进行中 · ✅ 自动化测试通过 · 🧪 人工验收通过 · ⛔ 阻塞

## SPEC-001 桌面外壳

| 需求 | 验收 | 任务 | 测试 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-SHELL-001 | — | T001-01 | spike 截图（Windows ✅）；人工 A2；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-002 | AC-SHELL-002-a | T001-02、T001-17 | `clickThroughPolicy.spec.ts`、`hitTest.spec.ts`（✅）；stress 1000 次；人工 B1（Windows 🧪）；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-003 | AC-SHELL-003-a | T001-03 | 样式 NOACTIVATE；人工 B2（Windows 🧪）；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-004 | — | T001-22、T001-02 | `platform::windows` 单测（✅）；人工 A3（Windows 🧪）；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-005 | — | T001-11、T001-18 | `placement` 单测 + proptest（✅）；人工 B3；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-006 | — | T001-10、T001-18 | `settings` 单测（✅）；首次位置实测正确；人工 B9；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-007 | — | T001-22 | 人工 B8 | ⬜ |
| REQ-SHELL-008 | — | T001-23 | 人工 B7 | ⬜ |
| REQ-SHELL-010/011 | — | T001-14 | 人工 A2；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-012 | AC-SHELL-012-a | T001-13、T001-15 | `menu` 单测（✅）；人工 B4；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-013 | — | T001-16 | `petState` hide/show（✅）；人工 B5；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-014 | AC-SHELL-014-a | T001-12 | `keep_bottom_center`、`scaleShape` 单测（✅）；人工 B6；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-015..018 | — | T001-13、T001-21 | `menu` 单测（✅）；开机自启（Should）未做 | 🟨 |
| REQ-SHELL-019 | AC-SHELL-019-a | T001-25 | `menu_model` 快照、`skinRegistry.spec.ts`、`skins_match_bundled_skin_json`；人工 B10 | 🟨 |
| REQ-SHELL-020 | — | T001-19 | 人工 A4；Windows 🧪（[m1-windows](process/acceptance-records/m1-windows.md)）；macOS 待测 | 🟨 |
| REQ-SHELL-021 | AC-SHELL-021-a | T001-10 | `settings` 单测（✅） | ✅ |
| REQ-SHELL-022 | — | T001-20 | 集成测试（退出顺序） | ⬜ |

## SPEC-002 F1

| 需求 | 验收 | 任务 | 测试 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-F1-001 | AC-F1-001-a/b | T002-03 | `lookAt.spec.ts`（✅）、`petBrain.spec.ts`；人工 C1 | ✅ |
| REQ-F1-002 | AC-F1-002-a | T002-04 | `follower.spec.ts`（✅） | ✅ |
| REQ-F1-003 | AC-F1-003-a | T002-05 | `mousePad.spec.ts`（✅）、`petBrain.spec.ts`；人工 C2 | ✅ |
| REQ-F1-004 | AC-F1-004-a | T002-06 | `attention.spec.ts`（✅）；人工 C4 | ✅ |
| REQ-F1-005 | — | T002-05 | `mousePad.spec.ts`（副屏负坐标 ✅）；阻尼器吸收跳变 | ✅ |
| REQ-F1-006 | AC-F1-006-a | T002-03 | `lookAt.spec.ts`（✅）；人工 C3 | ✅ |
| REQ-F1-007 | — | T002-09 | `petBrain.spec.ts`（睡着后回正 ✅） | ✅ |

## SPEC-003 F2

| 需求 | 验收 | 任务 | 测试 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-F2-001..004 | AC-F2-001-a、002-a | T003-04、T003-05 | `typing.spec.ts`、`petBrain.spec.ts`（✅）；Windows 注入 F24 实测右爪上键盘；人工 D3 | 🟨 |
| REQ-F2-005 | AC-F2-005-a | T003-03 | `normalizer.spec.ts`、`petBrain.spec.ts`（✅）；人工 D4 | 🟨 |
| REQ-F2-006 | — | T003-05 | `typing.spec.ts`（✅） | ✅ |
| REQ-F2-010..012 | AC-F2-012-a | T003-02、T003-06 | `keymap.spec.ts`、`glyphs.spec.ts`（✅）；Windows 实测「F24」浮出 | ✅ |
| REQ-F2-013 | AC-F2-013-a | T003-07 | `petBrain.spec.ts`（✅）；人工 D6 | 🟨 |
| REQ-F2-014 | — | T003-02 | `keymap.spec.ts`、`petBrain.spec.ts`（✅） | ✅ |
| REQ-F2-020 | — | T003-08、T003-12 | `input::keyboard` 序列化测试（✅）；CI 隐私检查（✅） | ✅ |
| REQ-F2-021/022 | AC-F2-021-a | T003-10 | 人工 D1、D2（macOS 👤） | 🟨 |
| REQ-F2-023 | — | T003-11 | 人工 D8 | ⬜ |
| REQ-F2-024 | — | T003-09 | 启动失败 → 托盘状态（✅）；自动重建待补 | 🟨 |

## SPEC-004 F3

| 需求 | 验收 | 任务 | 测试 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-F3-001 | AC-F3-001-a/b/c | T004-02 | `stroke.spec.ts`、`petBrain.spec.ts`（✅）；人工 E1（Windows 🧪）；macOS 待测 | 🟨 |
| REQ-F3-002 | — | T004-04 | `petting.spec.ts`（✅） | ✅ |
| REQ-F3-003 | AC-F3-003-a | T004-05 | `petting.spec.ts`、`particles.spec.ts`（✅） | ✅ |
| REQ-F3-004 | AC-F3-004-a | T004-02 | `stroke.spec.ts`、`petting.spec.ts`（✅）；人工 E3（Windows 🧪）；macOS 待测 | 🟨 |
| REQ-F3-005 | AC-F3-005-a | T004-07 | `petBrain.spec.ts`（✅）；人工 E4 | 🟨 |
| REQ-F3-006..008 | — | T004-06、T004-09 | `petState.spec.ts`（✅）；翻肚（Could）未做 | 🟨 |

## SPEC-005 待机

| 需求 | 验收 | 任务 | 测试 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-IDLE-001 | AC-IDLE-001-a | T005-03 | `blink.spec.ts`、`petBrain.spec.ts`（✅） | ✅ |
| REQ-IDLE-002/003 | AC-IDLE-002-a | T005-02、T005-04 | `mixer.spec.ts`、`idleMotion.spec.ts`、`petBrain.spec.ts`（✅）；Windows 截图可见尾巴摆动 | ✅ |
| REQ-IDLE-004 | — | T005-05、T005-06 | `clips.spec.ts`（✅） | ✅ |
| REQ-IDLE-005/006 | AC-IDLE-005-a | T005-07 | `petState.spec.ts`、`petBrain.spec.ts`（闭眼、醒来打哈欠 ✅）；团睡姿态等美术；人工 F2 | 🟨 |
| REQ-IDLE-007 | — | T005-01 | `petState.spec.ts`（32 项 ✅） | ✅ |
| REQ-IDLE-008 | AC-IDLE-008-a | T005-08 | `petState.spec.ts` 帧率上限（✅）、`app/pet.ts` 接入 `ticker.maxFPS`；性能脚本待做 | 🟨 |

## SPEC-006 美术

| 需求 | 任务 | 验证 | 状态 |
| --- | --- | --- | --- |
| REQ-ART-001 | T006-20..22（每套） | Gate 2（👤） | ⬜ |
| REQ-ART-002..004 | T006-11、T006-12、T006-23..25 | `src/rig/skins.spec.ts`（每套形象的契约）、`src/rig/rig.spec.ts`；`tools/art/tests` | 🟨 A 套通过；REQ-ART-004（母版 4 倍）未满足，见 research/07 §11 |
| REQ-ART-005 | T006-10 | 三背景对比图 + 👤 | ⬜ |
| REQ-ART-006 | T006-13、T006-14 | Gate 4（👤） | ⬜ |
| REQ-ART-007 | T006-15 | 人工 | ⬜ |
| REQ-ART-008 | T006-10、T006-12（每张候选附 JSON 来源记录） | `assets/pet/skins/a-soft/PROVENANCE.md` 审查 | 🟨 A 套 |
| REQ-ART-009 | T006-05 | `rig.contract.spec.ts`（占位） | ⬜ |
| REQ-ART-012 | T006-20..26 ×4 | `src/rig/skins.spec.ts`（按 skin 参数化）；每套的 Gate 2 和 Gate 3 | 🟨 A 套待 Gate 2/3 |

## SPEC-007 构建与发布

| 需求 | 验收 | 任务 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| REQ-REL-001..004 | — | T007-03..05 | `tools/ci/checks.spec.ts`（8 项）；CI 本身 | 🟨 |
| REQ-REL-010 | AC-REL-010-a | T007-07 | 打标签演练 | ⬜ |
| REQ-REL-011 | AC-REL-011-a | T007-06 | 手动触发 | ⬜ |
| REQ-REL-012..015 | AC-REL-013-a | T007-02、T007-07、T007-08 | 人工 A1 | ⬜ |
| REQ-REL-016 | — | T007-11 | 审查 | ⬜ |
| REQ-REL-020 | — | T007-09 | 验收记录（👤） | ⬜ |
| REQ-REL-021 | — | T007-10 | 性能报告 | ⬜ |
