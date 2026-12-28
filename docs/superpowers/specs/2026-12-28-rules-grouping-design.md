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

## 测试

- 新增：`RULE_HARD_IDS` 固定为 5 项；`orderedRuleIds()` 在三套预设下的顺序（default：quota→dev→balance→statue→specialty→relation→history；early：relation 在 specialty 前；mid：relation 在 balance 前）；硬性 + 有序无重叠且合计 12 条规则。
- 浏览器验证：两区标题、硬性项无编号/无拖动柄、有序项编号 1..7 随预设变化、硬性项勾选仍可切换并重绘。
