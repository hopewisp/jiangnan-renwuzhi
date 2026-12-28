# 一键清空已入住 / 暂住 · 设计文档

日期：2026-12-28
状态：已审阅通过（同日修订：确认框换成页面样式；加入独立的「清空暂住」，与「清空已入住」拆开）

## 背景与目标

「已入住」是逐个悬停点出来的标记，最多 258 人。想从头重新标记（换区、重新对照游戏）时，现在只能一个一个取消。本设计在顶栏加一个「清空」按钮，一次清掉全部入住标记；另在顶栏加一组「暂住 N 人」和「清空」按钮，一键清掉全部暂住。

## 已确认的决策

| 问题 | 决定 |
| --- | --- |
| 「清空已入住」位置 | 顶栏「已入住 N / 258」右侧；没有入住标记时不显示 |
| 「清空暂住」位置 | 顶栏单独一组「暂住 N 人」+「清空」；没有暂住时不显示按钮 |
| 范围 | 两个按钮各管一项：「清空已入住」只清入住标记；「清空暂住」只清暂住；「已拥有」都不受影响 |
| 已应用规则时 | 清空暂住后立即按已应用的规则重排九府分卷；清空已入住不重排 |
| 防误触 | 都先弹与页面同一套样式的确认框，写明将清空什么 |
| 「只看已入住」 | 清空已入住后如果开着，自动关掉 |

## 行为

**清空已入住**

- 入口：顶栏状态组 `(只看已入住) 已入住 N / 258` 末尾的「清空」按钮，悬停提示「清空全部入住标记（不影响已拥有与暂住）」。
- 确认框：标题「清空已入住」，正文「将清空 N 位居民的入住标记。」，小字「已拥有与暂住不受影响。」，按钮「取消」「清空」。按 Esc、点遮罩等同取消。
- 清空：清掉全部入住标记并保存（`jnbj_lived_v1` 为 `[]`）；「只看已入住」如果开着，关掉它；保持滚动位置重绘页面，人物详情抽屉开着时同步；底部提示「已清空 N 人的入住标记」。

**清空暂住**

- 入口：顶栏「暂住 N 人」一组末尾的「清空」按钮，悬停提示「清空全部暂住人物（不影响已入住与已拥有）」。
- 确认框：标题「清空暂住」，正文「将清空 M 人的暂住记录。」，小字「已入住标记与已拥有不受影响。」；如果规则已应用并显示的是自定义分卷，再加一行「暂住清空后，九府分卷会立即按已应用的规则重新排布。」，按钮「取消」「清空」。
- 清空：清掉全部暂住并保存（`jnbj_stays_v1` 为 `{}`）；如果规则已应用并显示的是自定义分卷，立即按已应用的规则重排；保持滚动位置重绘，抽屉开着时同步；底部提示「已清空 M 人的暂住」。

**不受影响**：已拥有、规则草稿与已应用的规则。已入住不参与分配，清空它不会触发重排；重排只因为暂住被清空。

## 确认框组件

页面里原来有两处用浏览器原生的 `window.confirm`（清空、导入 JSON），外观和页面的米色、朱红风格不搭。新增一个通用的确认框，都换成它。

- `index.html`：在「导入 / 导出」弹窗之后加 `#confirmMask.rules-mask.confirm-mask` 和 `#confirmModal.rules-modal.confirm-modal`（`role="alertdialog"`），内容放在 `#confirmBody`。
- `confirmDialog(opts)` 返回 Promise：`opts` 为 `{ title, message, notes: [], okText, cancelText }`；点确定 resolve `true`，取消、按 Esc、点遮罩 resolve `false`。
- `renderConfirm()` 按 `state.confirm` 渲染并切换 `is-open`，打开时把焦点放在确定按钮上；`closeConfirm(result)` 关闭并 resolve。
- 外观复用分配规则弹窗的类：`.rules-box`、`.rules-title`、`.rule-btn.primary` / `.rule-btn.ghost`；`.confirm-mask` 与 `.confirm-modal` 的层级高于其他弹窗，所以能压在「导入 / 导出」弹窗上面。
- 按 Esc 时如果确认框开着，只关确认框，不动下面的弹窗。

导入 JSON 的确认框：标题「导入数据」，正文「导入将覆盖当前浏览器中的入住、拥有、暂住、规则与视图设置。」，按钮「取消」「导入」。

## 实现

`src/js/poster.js`：

- `clearLived()`：只清 `state.lived`、关掉 `state.onlyLived`、保存，返回清空的入住人数；没有标记时返回 0。
- `confirmClearLived()`（点击处理）：确认框 → `clearLived()` → 保持滚动位置 `renderPoster()` → 抽屉开着时 `renderDrawer()` → `toast`。
- `clearStays()`：清空 `state.stays`、保存，规则已应用且显示自定义分卷时重建分卷（与 `setStay()` 相同的一段），返回清空的人数。
- `confirmClearStays()`（点击处理）：确认框 → `clearStays()` → 保持滚动位置 `renderPoster()` → 抽屉开着时 `renderDrawer()` → `toast`。
- `confirmDialog()`、`renderConfirm()`、`closeConfirm()`；`#confirmOk` / `#confirmCancel` 的点击监听放在现有的 document 点击处理里，遮罩与 Esc 各有一处监听。
- `handleDataFileChange()` 里的 `window.confirm` 换成 `await confirmDialog(...)`。
- `updateLivedCount()` 里更新 `#stayCount`「暂住 N 人」，并按人数切换 `#livedClearBtn`、`#stayClearBtn` 的 `hidden`。

`index.html`：`.lived-group` 里加 `#livedClearBtn`，`.owned-group` 之后加 `.stay-group`（`#stayCount` + `#stayClearBtn`）；确认框的两个容器。

`src/styles/poster.css`：

- `.status-clear`：与状态组里的胶囊按钮同高（28px）、小字、圆角、悬停有底色；`.status-clear[hidden]{display:none}`。
- `.status-group.stay-group`：暂住人数一组，数字用金色。
- `.fig-name .stay-tag`：实心金色小徽章（白字加粗），比原来的灰色描边小字醒目。
- `.confirm-mask`、`.confirm-modal`（宽 440px）、`.confirm-msg`、`.confirm-note`、`.confirm-btns`。

`README.md`：「入住 / 拥有标记」「暂住州府」两条同步。

## 验证

单元测试（`tests/engine.test.js`）：

1. 标了若干人、设了暂住后调用 `clearLived()`：返回人数等于标记数，`state.lived` 为空，暂住与已拥有原样保留，`state.onlyLived` 为 false，本地存储里入住是 `[]`。
2. 没有标记时 `clearLived()` 返回 0。
3. `clearStays()`：返回暂住人数，`state.stays` 为空，本地存储是 `{}`，入住与已拥有不变；没有暂住时返回 0。
4. 规则已应用并有暂住时调用 `clearStays()`：自定义分卷立即重排，原来暂住的人回到规则给他的府。
5. `confirmDialog()` / `closeConfirm()`：确定 resolve `true`，取消 resolve `false`。

浏览器实际操作：

- 两个确认框的外观与页面一致；有暂住且已应用规则时显示重排提示。
- 点「取消」、按 Esc、点遮罩：弹框关闭，数据不变。
- 点「清空已入住」：入住清空，已拥有、暂住不变。
- 点「清空暂住」：暂住清空，已入住、已拥有不变，已应用规则时暂住的人立刻回到规则给的府。
- 人物卡上的「暂住」小标是实心金色徽章。
- 「导入 / 导出」里选文件：新确认框压在弹窗上面；按 Esc 只关确认框；点「导入」正常导入。

## 不做的事

- 不加「清空已拥有」。
- 不做撤销。
- 不在「导入 / 导出」弹窗里放入口。
