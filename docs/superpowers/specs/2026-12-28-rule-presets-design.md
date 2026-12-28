# 「分卷 · 分配规则」预设整理 设计文档

日期：2026-12-28
状态：已实施（2026-12-28，已确认：用户选择：保持 14 地点范围；按推荐方案整理三套预设；预设区加「默认分配」按钮；预设里的「已解锁州府」限制到 8 州府）

## 背景

- 用户反馈：规则越加越多，希望「默认分配 / 初期开荒 / 中后期八府」三套预设更有区分度、更好用；并询问全部规则取消勾选时按什么规则分配。
- 现状问题：
  1. 「中后期八府」预设与「默认分配」几乎相同（都是默认精调，仅已解锁列表不同且该规则未勾选）。
  2. 预设区只有「初期开荒」「中后期八府」两个按钮，默认分配只能通过「恢复默认分配」重置。
  3. 「初期开荒」原先勾着「雕像与地标优先」，前期用不上。

## 已确认的决定

| 问题 | 决定 |
| --- | --- |
| 规则范围 | **保持 14 个地点范围**：已解锁州府、各府入住上限、天赋配额三张表仍列 14 个地点，引擎候选仍是 14 个地点；不改引擎范围、不固定其他地点居民 |
| 「只针对八州府」 | 由预设里的「已解锁州府」实现：中后期八府预设启用「已解锁州府优先」且只勾 8 个州府（应用后全员分在 8 州府，其他地点只能靠暂住放人）；初期开荒只勾应天、苏州；默认分配不启用已解锁限制 |
| 预设方案 | 按推荐表实施（见下） |
| 预设按钮 | 预设区改三按钮并排：默认分配（推荐）/ 初期开荒 / 中后期八府；保留「恢复默认分配」作为重置已应用状态与数值的按钮 |
| 预设行为 | 只改规则勾选、顺序、已解锁州府；上限 / 配额数值保留（未勾选的规则数值不生效）；点「按当前规则重排」才生效 |

## 三套预设

| 预设 | order | checked（除 unique 必选） | unlockedCities |
| --- | --- | --- | --- |
| 默认分配（默认精调，保持不变） | `RULE_ORDER_DEFAULT` | building + rare + toushi + statue + specialty + relation + history + caps | 应天、苏州（unlocked 未勾选，不生效） |
| 初期开荒 | `EARLY_ORDER` | owned + unlocked + building + rare + toushi + dev + relation + history + caps（**去掉 statue**） | 应天、苏州 |
| 中后期八府 | `MID_ORDER` = `['unique','owned','unlocked','quota','building','dev','relation','balance','statue','specialty','history','caps']` | unlocked + quota + building + rare + toushi + relation + balance + statue + specialty + history + caps | **8 个州府**（应天…宁波），不含鸡鸣山与其他 5 地点 |

- 中后期八府把「人物关系尽量同府」排在「州府均衡与人才补缺」之前：两种顺序都能凑齐 8 府 × 5 类天赋（40/40），关系在前能多保住约 50 条同府关系（模拟：258 条 vs 209 条）。
- `presetDraftName()` 按 order + checked（+ 已勾选 unlocked 时的 unlockedCities）判断当前草稿属于哪套预设，用于按钮高亮 `is-active`。
- 规则说明文字：「州府均衡与人才补缺」里补充其他 5 处地点也不参与均衡；规则面板底部提示补充预设行为说明。

## 全部规则取消勾选后的行为（回答问题 3，并加测试锁定）

- 唯一剩下的规则是必选的「唯一归属」（勾选框禁用、不可取消）。
- `computeRuleAssignment()` 结果为：所有人留在**默认归属**（默认分卷里的原属地点），不因任何规则迁移；**暂住**的人物固定在暂住地点。
- 已用当前数据核实：除 unique 外全部取消时 258 人与 `BASE_CITY_OF` 0 差异；设暂住后仅暂住者变动。

## 改动文件

- `src/js/poster.js`：新增 `PREF_CITY_IDS`；调整 `EARLY_CHECKED`；新增 `MID_ORDER` / `MID_CHECKED` / `presetDraftName()`；`applyPresetDraft()` 支持 `default` 与新的 `mid`；预设按钮 HTML 与高亮；提示与均衡文案。
- `src/styles/poster.css`：`.preset-btn.is-active` 高亮。
- `tests/load-app.js`：暴露预设常量与函数。
- `tests/engine.test.js`：预设组合、预设应用、预设重排结果（中后期八府全员在 8 州府）、全部取消勾选 = 默认归属 + 暂住。
- `README.md`：同步三套预设说明。
