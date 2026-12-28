# 「分卷 · 分配规则」预设整理 Implementation Plan

> 规格见 `docs/superpowers/specs/2026-12-28-rule-presets-design.md`。

**Goal:** 三套预设（默认分配 / 初期开荒 / 中后期八府）按推荐整理；预设区加「默认分配」按钮并高亮当前预设；锁定「全部取消勾选 = 默认归属 + 暂住」的行为。

**Architecture:** 纯静态页 `src/js/poster.js` 里的规则常量与 `applyPresetDraft()`；保持 14 地点引擎范围不变；中后期八府通过 `unlockedCities = PREF_CITY_IDS`（8 州府）实现只针对八州府。

## Global Constraints

- 不改分配算法与规则语义；不改变 14 地点范围（已解锁/上限/配额表仍列 14 个地点）。
- 预设只改勾选、顺序、已解锁州府；上限/配额数值保留；点「按当前规则重排」才生效。
- 测试命令：`node --test tests/engine.test.js`；语法检查：`node --check src/js/poster.js`。
- 就地分支 `feat/rule-presets`；完成后本地合并回 `master`，不推送；中文提交说明。

## 任务

- [ ] Task 1：常量与函数（poster.js）
  - 新增 `PREF_CITY_IDS`（八府分卷 8 卷 id）。
  - `EARLY_CHECKED.statue = false`。
  - 新增 `MID_ORDER`、`MID_CHECKED`。
  - `applyPresetDraft` 支持 `default` / `early` / `mid`（mid 用 `MID_ORDER`/`MID_CHECKED`/`unlockedCities = PREF_CITY_IDS`）。
  - 新增 `presetDraftName()`。
- [ ] Task 2：UI 与文案
  - 预设区三个按钮：`data-rules-preset="default"` 默认分配（推荐） / `early` 初期开荒 / `mid` 中后期八府，当前匹配的预设加 `is-active`。
  - CSS `.preset-btn.is-active`。
  - 更新底部提示（预设只填草稿、数值保留、恢复默认分配才清空）与均衡规则说明（其他 5 地点也不参与均衡）。
- [ ] Task 3：测试与验证
  - `tests/load-app.js` 暴露 `PREF_CITY_IDS`、`EARLY_CHECKED`、`EARLY_ORDER`、`MID_CHECKED`、`MID_ORDER`、`applyPresetDraft`、`presetDraftName`、`RULE_CHECKED_DEFAULT`。
  - 新增测试：预设组合；预设不改上限/配额数值；中后期八府重排后 258 人全在 8 州府（其他 6 地点 0 人）；全部取消勾选 = 默认归属 + 暂住；presetDraftName 识别。
  - `node --check`、`node --test`、构建、浏览器验证预设切换与高亮。
- [ ] Task 4：README 更新，提交并合并回 master，删除分支。
