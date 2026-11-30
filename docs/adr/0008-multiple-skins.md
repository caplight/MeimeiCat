# ADR-0008: 多形象（Skin）架构：四套形象共享同一份 PetParams 契约

- 状态：**Accepted**
- 日期：2026-11-28
- 关联：N-4、A-6、A-7；SPEC-001 REQ-SHELL-019；SPEC-006 REQ-ART-012；ADR-0005

## 背景

需求方不想只选一种风格，希望在托盘菜单里四套形象自由切换：A 软萌厚涂、B 日系赛璐璐、C 扁平矢量、D 柔和水彩。

## 决策

1. **一套形象 = 一个 skin 包**，目录结构如下：
   ```
   assets/pet/skins/<skinId>/
     skin.json        { "schema_version": 1, "id": "b-cel", "name": "日系赛璐璐", "order": 1, "status": "ready" | "wip" }
     rig.json         ADR-0005 格式
     parts/ atlas/    分层资产
     PROVENANCE.md    来源记录
   ```
   skin id：`a-soft`、`b-cel`、`c-flat`、`d-watercolor`。
2. **所有 skin 共享同一份 PetParams 契约**（PLAN-000 §4）和同一份部件清单（SPEC-006 §4）。同一套契约测试**对每个 skin 都跑一遍**。域层完全不知道当前是哪套形象。
3. **形象差异只体现在数据上**：各自的 `rig.json` 决定锚点、命中区、绑定幅度和物理参数。渲染器在切换时重新读取 `hitShapes()` 和 `anchors()`。
4. **SkinRegistry**（TS，纯函数）：扫描构建时打包进来的 skin 清单，只把 `status = "ready"` 的形象暴露给菜单，按 `order` 排序。设置里保存的 skin 不存在或不是 ready 时，回退到第一个 ready 的 skin。
5. **切换**：渲染器加载新 skin 的 atlas；加载完成前继续显示旧的；完成后两者交叉淡化 250 ms。域状态（看向、打字、抚摸）不中断。
6. **只支持内置 skin**，不支持用户导入（宪章 IX；同时也避开了「可扩展应用」类的许可问题）。

## 后果

- ✅ 新增一套形象只需要新增数据，不改代码；契约测试保证每套形象行为一致。
- ⚠️ 美术流水线 S2–S5 的工作量约 ×4（A-6 逐套制作）。安装包也会变大，每套 atlas 预计 5–15 MB。
- ⚠️ 每套形象的命中区和锚点不同，所以 F3 抚摸的手感要逐套确认（Gate 3 按套进行）。

## 实施记录（2026-11-29）

- `SkinRegistry` 在 `src/rig/skinRegistry.ts`；占位形象永远可用，未知形象回退到它。
- 按 clarifications A-8，**制作中的形象也列在菜单里**并标注「（制作中）」，方便需求方在桌面上做 Gate 3；Rust 菜单列表由测试 `skins_match_bundled_skin_json` 保证与 `skin.json` 一致。
- 切换时的交叉淡化（第 5 点）暂未实现：新形象加载完成后直接替换旧的。
- **部件 PNG 以 data URL 内嵌**（Vite `?inline`，每张一个按需加载的 chunk）。不能用 `tauri://` 文件 URL：macOS WebKit 把它当跨源图片，上传到 GPU 后全透明（T001-28）。
