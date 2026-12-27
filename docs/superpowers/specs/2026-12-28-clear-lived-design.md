# 一键清空已入住 · 设计文档

日期：2026-12-28
状态：已审阅通过（同日修订：确认框换成页面样式；清空时连暂住一起清）

## 背景与目标

「已入住」是逐个悬停点出来的标记，最多 258 人。想从头重新标记（换区、重新对照游戏）时，现在只能一个一个取消。本设计在顶栏加一个「清空」按钮，一次清掉全部入住标记和暂住记录。

## 已确认的决策

| 问题 | 决定 |
| --- | --- |
| 按钮位置 | 顶栏「已入住 N / 258」右侧；没有入住标记时不显示 |
| 范围 | 清「已入住」和「暂住」；「已拥有」与分配规则不变 |
| 已应用规则时 | 暂住是重排的输入，清空后立即按已应用的规则重排九府分卷 |
| 防误触 | 先弹与页面同一套样式的确认框，写明将清空什么 |
| 「只看已入住」 | 清空后如果开着，自动关掉 |

按钮位置是推荐方案（另两个选项是放进「导入 / 导出」弹窗、或两处都放），用户审阅设计时一并确认。

## 行为

**入口**：顶栏状态组 `(只看已入住) 已入住 N / 258` 的末尾加一个小按钮「清空」。`state.lived.size > 0` 时显示，否则隐藏。悬停提示「清空全部入住标记和暂住（不影响已拥有）」。

**确认框**：点击后弹出页面样式的确认框（不是浏览器原生弹框）。

- 标题「清空已入住」。
- 正文：有暂住时「将清空 N 位居民的入住标记和 M 人的暂住记录。」，否则「将清空 N 位居民的入住标记。」
- 小字说明：「已拥有不受影响。」；如果有暂住、并且当前显示的是按规则重排出来的自定义分卷，再加一行「暂住清空后，九府分卷会立即按已应用的规则重新排布。」
- 按钮：「取消」和「清空」。按 Esc、点遮罩都等同取消。

**清空**：

1. 清掉全部入住标记和全部暂住记录，写入浏览器本地（`jnbj_lived_v1` 为 `[]`，`jnbj_stays_v1` 为 `{}`）。
2. 如果「只看已入住」开着，关掉它；否则清空后整页人物都会变灰。
3. 如果规则已应用并且显示的是自定义分卷，立即按已应用的规则重排（与手动改暂住时一样）。
4. 保持滚动位置重绘页面；人物详情抽屉开着时一并重绘，里面的「已入住」按钮状态同步。
5. 底部提示「已清空 N 人的入住标记、M 人的暂住」或「已清空 N 人的入住标记」。

**不受影响**：已拥有、规则草稿与已应用的规则。已入住不参与分配，清空它不会触发重排；重排只因为暂住被清空。

## 确认框组件

页面里原来有两处用浏览器原生的 `window.confirm`（清空已入住、导入 JSON），外观和页面的米色、朱红风格不搭。新增一个通用的确认框，两处都换成它。

- `index.html`：在「导入 / 导出」弹窗之后加 `#confirmMask.rules-mask.confirm-mask` 和 `#confirmModal.rules-modal.confirm-modal`（`role="alertdialog"`），内容放在 `#confirmBody`。
- `confirmDialog(opts)` 返回 Promise：`opts` 为 `{ title, message, notes: [], okText, cancelText }`；点确定 resolve `true`，取消、按 Esc、点遮罩 resolve `false`。
- `renderConfirm()` 按 `state.confirm` 渲染并切换 `is-open`，打开时把焦点放在确定按钮上；`closeConfirm(result)` 关闭并 resolve。
- 外观复用分配规则弹窗的类：`.rules-box`、`.rules-title`、`.rule-btn.primary` / `.rule-btn.ghost`；`.confirm-mask` 与 `.confirm-modal` 的层级高于其他弹窗，所以能压在「导入 / 导出」弹窗上面。
- 按 Esc 时如果确认框开着，只关确认框，不动下面的弹窗。

导入 JSON 的确认框：标题「导入数据」，正文「导入将覆盖当前浏览器中的入住、拥有、暂住、规则与视图设置。」，按钮「取消」「导入」。

## 实现

`src/js/poster.js`：

- `clearLived()`：清空 `state.lived` 和 `state.stays`、关掉 `state.onlyLived`、保存，必要时重建自定义分卷，返回清空的入住人数；没有标记时直接返回 0。
- `confirmClearLived()`（点击处理）：拼好文案 → `await confirmDialog(...)` → `clearLived()` → 保持滚动位置 `renderPoster()` → 抽屉开着时 `renderDrawer()` → `toast`。
- `confirmDialog()`、`renderConfirm()`、`closeConfirm()`；`#confirmOk` / `#confirmCancel` 的点击监听放在现有的 document 点击处理里，遮罩与 Esc 各有一处监听。
- `handleDataFileChange()` 里的 `window.confirm` 换成 `await confirmDialog(...)`。
- `updateLivedCount()` 里按 `state.lived.size` 切换按钮的 `hidden`。

`index.html`：`.lived-group` 里 `#livedCount` 之后加 `<button class="status-clear" id="livedClearBtn" type="button" hidden title="…">清空</button>`；确认框的两个容器。

`src/styles/poster.css`：

- `.status-clear`：与状态组里的胶囊按钮同高（28px）、小字、圆角、悬停有底色；`.status-clear[hidden]{display:none}`（类里设了 `display`，会盖掉浏览器对 `hidden` 的默认隐藏，必须显式写）。
- `.confirm-mask`、`.confirm-modal`（宽 440px）、`.confirm-msg`、`.confirm-note`、`.confirm-btns`。

`README.md`：「入住 / 拥有标记」一条补上可在顶栏一键清空已入住与暂住。

## 验证

单元测试（`tests/engine.test.js`）：

1. 标了若干人、设了暂住后调用 `clearLived()`：返回人数等于标记数，`state.lived` 为空，`state.stays` 为空，本地存储里是 `[]` 和 `{}`，已拥有原样保留，`state.onlyLived` 为 false。
2. 没有标记时调用返回 0。
3. 规则已应用并有暂住时调用：自定义分卷立即重排，原来暂住的人回到规则给他的府。
4. `confirmDialog()` / `closeConfirm()`：确定 resolve `true`，取消 resolve `false`。

浏览器实际操作：

- 新弹框的外观与页面一致；有暂住且已应用规则时显示重排提示。
- 点「取消」、按 Esc、点遮罩：弹框关闭，数据不变。
- 点「清空」：入住与暂住清空，已拥有不变，暂住的人立刻回到规则给的府。
- 「导入 / 导出」里选文件：新确认框压在弹窗上面；按 Esc 只关确认框；点「导入」正常导入。

## 不做的事

- 不加「清空已拥有」。
- 不做撤销。
- 不在「导入 / 导出」弹窗里放入口。
- 没有入住标记时按钮不显示，此时单独批量清暂住没有入口。
