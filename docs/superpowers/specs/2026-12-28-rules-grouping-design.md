# 分配规则分组 + 隐藏排序 设计说明

日期：2026-12-28
状态：已实施（用户要求：不受排序影响的规则统一放一处；把排序功能隐藏）

## 改动

1. **规则分成两区**（`buildRulesHTML()`）：
   - **必选与硬性条件**（无编号、固定顺序、勾选即生效，不受排序影响）：唯一归属（必选）、仅按已拥有分配、已解锁州府优先、天赋建筑与特殊去重（含三个子项）、各府入住上限。
   - **按优先级依次比较**（按 `state.ruleOrder` 的固定顺序编号 1 → N）：天赋配额、开荒发展优先、州府均衡与人才补缺、雕像与地标优先、州府特色优先、人物关系尽量同府、历史与故事补齐。顺序由预设决定（默认分配 / 初期开荒 / 中后期八府 各自带顺序）。
   - 常量 `RULE_HARD_IDS = ['unique','owned','unlocked','building','caps']`，`orderedRuleIds()` 返回 `state.ruleOrder` 中不在硬性区的规则；引擎逻辑与 `state.ruleOrder` 数据结构不变。
2. **隐藏排序功能**：
   - `buildRulesHTML()` 不再生成 `.rule-move` / `[data-rule-drag]` 拖动柄；
   - 移除 `dragstart / dragover / drop / dragend` 拖拽监听及 `ruleDragState` / `clearRuleDropMarks`；
   - 清理 `.rule-move` / `.rule-drag` / `.is-dragging` / `.drop-before/-after` 样式，规则条目右侧留白从 42px 收到 10px。
3. **文案调整**：
   - 已解锁州府说明去掉“按拖拽优先级处理”，改为固定行为：若「天赋建筑与特殊去重」给出的州府都不在已解锁范围，则放宽到已解锁州府（与三套预设的既有顺序一致）。
   - 州府特色说明“以当前拖拽顺序为准”改为“按面板上的固定顺序依次比较”。
   - 折叠的「使用说明」改为六条：必选 / 硬性条件 / 固定顺序 / 暂住 / 预设 / 全部不勾（去掉拖动排序那条）。
4. **样式**：`.rules-group-label` 小节标题（宋体朱砂 + 灰色小字说明），第一组紧跟标题。

## 追加修正（2026-12-28，用户澄清）

用户本意只是把「不受排序影响的规则」的拖动隐藏，受排序影响的规则仍需拖动排序：
- `.rules-ordered` 的规则重新生成右侧拖动柄 `.rule-move` / `[data-rule-drag]` 并恢复 `dragstart / dragover / drop / dragend`（只在 `.rules-ordered` 内生效）；`.rules-hard` 的规则不生成拖动柄、不能拖动、不能被拖入。
- 新增 `reorderOrderedRules(movedId, overId, before)`：只重排有序规则的相对顺序并写回它们在 `state.ruleOrder` 里的原槽位，硬性规则在 `state.ruleOrder` 中的位置与相互顺序保持不变（引擎里硬性规则的分数槽位不被拖动影响）。
- CSS 恢复 `.rule-drag` / `.rule-move` / `.is-dragging` / `.drop-before` / `.drop-after`；有序项右侧留白恢复 42px，硬性区条目保持 10px。
- 使用说明「排序」条改为：受顺序影响的规则可拖动右侧手柄调整优先级（越靠上越优先）；「必选与硬性条件」不受顺序影响，没有拖动柄。
- 测试：新增 `reorderOrderedRules` 的拖动重排断言（硬性槽位不变、可拖到末尾/最前、硬性规则拒绝拖动）。

## 追加：两组规则改为顶部 Tab 切换（2026-12-28）

- 规则弹窗顶部（标题下方）新增 Tab 栏 `.rules-tabs`（`role=tablist`，始终吸附在顶部）：`必选与硬性条件` / `按优先级依次比较` 两个按钮 `.rules-tab[data-rules-tab]`，由 `state.rulesTab`（默认 `'hard'`，仅内存不持久化）控制；点击切换后 `renderRules()` 重绘并把 `#rulesBody` 滚回顶部。
- 两组内容分别包在 `.rules-panel[data-rules-panel]` 中，非当前 Tab 的 panel 设 `hidden`；面板内只保留一行提示 `.rules-panel-hint`（硬性：勾选即生效，不受排序影响；有序：可拖动右侧手柄调整顺序，从上到下依次比较），不再重复分区标题。
- `.rules-box` 增加 `rules-tabbed` 类，标题不再 sticky（Tab 栏成为顶部吸附条）；底部操作区（预设 / 状态 / 按钮 / 使用说明）仍固定在底部。
- 切换 Tab、勾选复选框、点预设、拖动排序都不会丢失当前 Tab；拖动排序仍只在 `.rules-ordered` 内生效。
- 浏览器验证：默认显示硬性 Tab（有序 panel hidden）、点有序 Tab 切换、有序 Tab 内切换复选框/拖动 relation→specialty 前 Tab 保持、硬性区 0 个拖动柄 / 有序区 7 个、底部按钮始终可见。
- 追加（用户指出 Tab 上方有条细边）：来源是 `.rules-title` 的 `border-bottom: 3px double` —— 滚动到标题刚好快滚出时，其底边框在 Tab 栏上方露出约 3px。Tab 版式中改为 `.rules-tabbed .rules-title{position:static;margin:0 0 2px;padding:2px 64px 2px 0;border-bottom:0}`，标题不再带底边框（Tab 栏自带下边线）；各滚动位置验证 Tab 上方不再出现任何线条。

## 测试

- 新增：`RULE_HARD_IDS` 固定为 5 项；`orderedRuleIds()` 在三套预设下的顺序（default：quota→dev→balance→statue→specialty→relation→history；early：relation 在 specialty 前；mid：relation 在 balance 前）；硬性 + 有序无重叠且合计 12 条规则。
- 浏览器验证：两区标题、硬性项无编号/无拖动柄、有序项编号 1..7 随预设变化、硬性项勾选仍可切换并重绘。
