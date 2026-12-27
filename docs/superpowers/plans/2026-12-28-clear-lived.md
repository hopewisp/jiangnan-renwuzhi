# 一键清空已入住 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在顶栏「已入住 N / 258」旁加一个「清空」按钮，确认后一次清掉全部入住标记。

**Architecture:** 新增一个不碰界面的 `clearLived()`（清空 `state.lived`、关掉 `state.onlyLived`、写入本地、返回人数），单元测试只测它；确认框、重绘、提示放在点击处理 `confirmClearLived()` 里，写法与 `toggleLived()` 一致。按钮写在 `index.html` 里，由 `updateLivedCount()` 按人数切换 `hidden`。设计见 `docs/superpowers/specs/2026-12-28-clear-lived-design.md`。

**Tech Stack:** 纯静态页面（`src/js/poster.js`、`src/styles/poster.css`、`index.html`），无依赖；测试用 Node 内置的 `node:test` + `node:vm`。

## Global Constraints

- 不新增任何 npm 包；构建仍只依赖 Python 标准库（`python -I scripts/build.py`）。
- 只清 `state.lived`；不动 `state.owned`、`state.stays`、规则草稿与已应用的规则，不触发重排。
- 文案逐字使用：
  - 按钮文字「清空」；悬停提示「清空全部入住标记（不影响已拥有与暂住）」
  - 确认框「确定清空 N 位居民的入住标记？已拥有与暂住不受影响。」（N 为当前人数）
  - 底部提示「已清空 N 人的入住标记」（N 为实际清空的人数）
- 防误触沿用现有的 `window.confirm`，不做撤销。
- 测试命令：`node --test tests/engine.test.js`（仓库根目录，Node ≥ 18）。语法检查：`node --check src/js/poster.js`。
- 提交说明用中文句子，与仓库现有提交一致。
- 就地开分支 `feat/clear-lived`；做完后本地合并回 `master`，不推送。
- 本机 Git Bash 控制台不是 UTF-8：中文内容用 Read 工具看文件确认，不靠终端输出。

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `tests/load-app.js` | 修改 | `API` 清单加入 `clearLived`，让测试能取到它 |
| `tests/engine.test.js` | 修改 | 末尾追加两项 `clearLived` 的测试 |
| `src/js/poster.js` | 修改 | `clearLived()`、`confirmClearLived()`、`updateLivedCount()` 切换按钮、点击监听 |
| `index.html` | 修改 | `.lived-group` 里加「清空」按钮 |
| `src/styles/poster.css` | 修改 | `.status-clear` 样式 |
| `README.md` | 修改 | 「入住 / 拥有标记」一条补一句 |

行号以当前工作区为准，做完一个任务后会偏移，按「锚点代码」定位。

---

### Task 1: `clearLived()`

**Files:**
- Modify: `tests/load-app.js:15-22`（`API` 清单）
- Test: `tests/engine.test.js`（文件末尾追加）
- Modify: `src/js/poster.js`（`toggleLived()` 之后，约 2523 行）

**Interfaces:**
- Consumes: 现有的 `state.lived`（`Set`）、`state.onlyLived`、`saveLived()`。
- Produces: `clearLived(): number` —— 清空全部入住标记并保存，返回清空的人数；没有标记时返回 0 且不做任何事。

- [x] **Step 1: 把 `clearLived` 加进测试能取到的清单**

`tests/load-app.js` 的 `API` 数组里，`'resetRulesDraft', 'figureHTML',` 这一行的末尾加上 `'clearLived'`：

```js
  'normalizeImportedRuleset', 'rebuildAppliedVolumes', 'saveRuleset', 'resetRulesDraft', 'figureHTML', 'clearLived',
```

- [x] **Step 2: 写失败的测试**

追加到 `tests/engine.test.js` 末尾：

```js
test('清空已入住：清掉入住标记并保存，已拥有与暂住保留', () => {
  const { app, store } = loadApp({ storage: {
    jnbj_lived_v1: JSON.stringify(['李煜', '钟馗']),
    jnbj_owned_v1: JSON.stringify(['李煜']),
    jnbj_stays_v1: JSON.stringify({ 钟馗: 'yingtian' }),
  } });
  app.state.onlyLived = true;
  assert.equal(app.clearLived(), 2);
  assert.equal(app.state.lived.size, 0);
  assert.equal(store.jnbj_lived_v1, '[]');
  assert.equal(app.state.onlyLived, false);
  assert.deepEqual([...app.state.owned], ['李煜']);
  assert.deepEqual(plain(app.state.stays), { 钟馗: 'yingtian' });
});

test('清空已入住：没有标记时返回 0', () => {
  const app = loadApp().app;
  assert.equal(app.clearLived(), 0);
});
```

- [x] **Step 3: 运行，确认失败**

Run: `node --test tests/engine.test.js`
Expected: `ℹ tests 32`、`ℹ pass 30`、`ℹ fail 2`；失败的两项是「清空已入住…」，报错 `app.clearLived is not a function`。

- [x] **Step 4: 实现 `clearLived()`**

`src/js/poster.js` 里 `toggleLived()` 函数的右花括号之后，加：

```js
// 清空全部入住标记，返回清空的人数；确认框与界面刷新由点击处理负责
function clearLived() {
  const n = state.lived.size;
  if (!n) return 0;
  state.lived.clear();
  // 清空后没有人算「已入住」，筛选再开着整页都会变灰
  state.onlyLived = false;
  saveLived();
  return n;
}
```

- [x] **Step 5: 运行，确认通过**

Run: `node --test tests/engine.test.js`
Expected: `ℹ tests 32`、`ℹ pass 32`、`ℹ fail 0`

- [x] **Step 6: 提交**

```bash
git add tests/load-app.js tests/engine.test.js src/js/poster.js
git commit -m "新增 clearLived：清空全部入住标记并保存，同时关掉「只看已入住」"
```

---

### Task 2: 顶栏「清空」按钮、点击处理与 README

**Files:**
- Modify: `index.html:23`（`#livedCount` 之后）
- Modify: `src/js/poster.js`：`updateLivedCount()`（约 387 行）、`clearLived()` 之后、`$('#livedFilter').addEventListener(...)` 之后（约 2714 行）
- Modify: `src/styles/poster.css`（`.status-group.owned-group .lived-count b{...}` 之后，约 568 行）
- Modify: `README.md:14`

**Interfaces:**
- Consumes: Task 1 的 `clearLived(): number`。
- Produces: `confirmClearLived()`（点击处理，无返回值）；顶栏按钮 `#livedClearBtn`。

- [x] **Step 1: 在 `index.html` 里加按钮**

`<span class="lived-count" id="livedCount">已入住 0 / 258</span>` 这一行的后面加一行：

```html
        <button class="status-clear" id="livedClearBtn" type="button" hidden title="清空全部入住标记（不影响已拥有与暂住）">清空</button>
```

- [x] **Step 2: `poster.js` 里按人数显示按钮**

`updateLivedCount()` 里，`$('#livedFilter').classList.toggle('is-on', state.onlyLived);` 之后加：

```js
  // 没有入住标记时没有可清的东西，按钮不显示
  const clearBtn = $('#livedClearBtn');
  if (clearBtn) clearBtn.hidden = !state.lived.size;
```

- [x] **Step 3: 点击处理**

`clearLived()` 的右花括号之后加：

```js
function confirmClearLived() {
  if (!state.lived.size) return;
  if (!window.confirm(`确定清空 ${state.lived.size} 位居民的入住标记？已拥有与暂住不受影响。`)) return;
  const n = clearLived();
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  toast(`已清空 ${n} 人的入住标记`);
}
```

`$('#livedFilter').addEventListener('click', () => { ... });` 这一段之后加：

```js
$('#livedClearBtn').addEventListener('click', confirmClearLived);
```

- [x] **Step 4: 样式**

`src/styles/poster.css` 里 `.status-group.owned-group .lived-count b{color:var(--gold)}` 之后加：

```css
.status-clear{height:28px;margin:0 2px 0 -5px;padding:0 8px;border:0;border-radius:999px;background:transparent;font-size:11.5px;line-height:28px;font-family:var(--font-sans);color:var(--muted)}
.status-clear:hover{background:rgba(165,62,47,.1);color:var(--cinnabar)}
/* 类里设了 display 会盖掉 hidden 的默认隐藏，必须显式写 */
.status-clear[hidden]{display:none}
```

`margin-left:-5px` 是为了抵掉「已入住 N / 258」右侧 9px 内边距的一半，让两个元素靠拢；按钮隐藏时这条边距不生效，状态组外观不变。

- [x] **Step 5: README**

`README.md` 第 14 行「入住 / 拥有标记」一条的句末（`支持“只看已入住 / 已拥有”。` 的句号之前）改为：

```markdown
- **入住 / 拥有标记**：悬停即可标记“已入住”“已拥有”，顶栏实时统计，支持“只看已入住 / 已拥有”；已入住可在顶栏一键清空（先确认，不影响已拥有）。
```

- [x] **Step 6: 全量验证**

Run: `node --test tests/engine.test.js && node --check src/js/poster.js && python -I scripts/build.py --out "$TEMP/jnrz-dist-check"`
Expected: `ℹ pass 32`、`ℹ fail 0`；语法检查无输出；构建输出 `built … index.html` 且 `258 portraits referenced, all present`。

- [x] **Step 7: 浏览器实际操作**

本地起服务后在浏览器里逐项确认（测完清空该站点的本地存储）：

1. 初始没有标记：顶栏只有「只看已入住 已入住 0 / 258」，没有「清空」。
2. 标记 3 个人：计数变成 3，右侧出现「清空」。
3. 点「清空」后在确认框点取消：计数仍是 3，标记都还在。
4. 点「清空」并确认：计数变成 0，「清空」消失，底部提示「已清空 3 人的入住标记」。
5. 先点开「只看已入住」再清空并确认：筛选按钮回到未选中状态。
6. 刷新页面：计数仍是 0。
7. 标一个人并标为已拥有，清空并确认：「已拥有」计数不变。

- [x] **Step 8: 提交**

```bash
git add index.html src/js/poster.js src/styles/poster.css README.md
git commit -m "顶栏「已入住」旁加「清空」按钮，确认后一次清掉全部入住标记；README 同步"
```

---

## 收尾

全部任务完成并验证后，按用户已经定下的做法处理：切到 `master`，合并 `feat/clear-lived`，在合并结果上重跑测试，通过后删除分支。不推送，不再询问合并方式。
