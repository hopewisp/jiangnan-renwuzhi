# 天赋配额 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增规则「天赋配额」：为 9 府 × 5 类天赋各填人数，重排后正好 N 人；并让「暂住州府」在重排时固定并占名额。

**Architecture:** 配额是打分规则里的一项（名额未满 +1、已满按硬性条件重罚、留空 0），位置即拖拽位置；在常规迭代前先跑一遍 `settleQuota` 决定「谁走、谁来」；其余规则为默认精调时只允许配额驱动的移动。暂住的人在引擎里固定不动、计入人数和名额。设计见 `docs/superpowers/specs/2026-12-27-talent-quota-design.md`。

**Tech Stack:** 纯静态页面（`src/js/poster.js`、`src/styles/poster.css`），无依赖；测试用 Node 内置的 `node:test` + `node:vm`。

## Global Constraints

- 不新增任何 npm 包；构建仍只依赖 Python 标准库（`python -I scripts/build.py`）。
- 规则 id 固定为 `quota`，名称固定为「天赋配额」。
- 天赋类别与顺序固定为 `农务 / 建造 / 制作 / 理财 / 探险`，复用 `STAT_ATTRS`。
- 默认位置：`RULE_ORDER_DEFAULT[3]`（「已解锁州府优先」之后）；默认不勾选；表为空。
- 配额问题只提示、不拦截；入住上限原有的拦截保持不变。
- 暂住在重排时固定；「仅按已拥有分配」勾选时，未拥有者的暂住不生效。
- 提示文案逐字使用设计文档「提示」一节的文字。
- 测试命令：`node --test tests/engine.test.js`（仓库根目录，Node ≥ 18）。语法检查：`node --check src/js/poster.js`。
- 本机 Git Bash 控制台不是 UTF-8：中文内容用 Read 工具看文件确认，不靠终端输出。
- 现有未提交改动：「各府入住上限改为可勾选规则」已在工作区里（`poster.js`、`poster.css`、`README.md`）。提交与否、何时提交由用户决定，执行到提交步骤前先问。

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `tests/load-app.js` | 新建 | 把数据与脚本装进带桩 DOM 的 vm 上下文，供测试取用顶层函数 |
| `tests/engine.test.js` | 新建 | 分配引擎、规则集、提示文案的单元测试 |
| `src/js/poster.js` | 修改 | 规则骨架、引擎、提示、界面 |
| `src/styles/poster.css` | 修改 | 配额表、暂住小标样式 |
| `README.md` | 修改 | 功能说明、测试命令 |

行号以当前工作区为准，做完一个任务后会偏移，按「锚点代码」定位。

---

### Task 0: 测试脚手架

**Files:**
- Create: `tests/load-app.js`
- Create: `tests/engine.test.js`

**Interfaces:**
- Produces: `loadApp(opts)` → `{ app, sandbox, store }`；`plain(value)` 把 vm 上下文里的值转成普通值。后续任务的测试都 `require('./load-app.js')`。

- [ ] **Step 1: 写加载器**

`tests/load-app.js`：

```js
// 测试用加载器：把 src/data/app-data.js 和 src/js/poster.js（init 之前的部分）装进一个带桩 DOM 的 vm 上下文。
// poster.js 是经典脚本，顶层的 state / 函数不挂在 window 上，所以在同一上下文里再跑一段脚本把它们取出来。
// 用法：const { app, store } = loadApp({ storage: { jnbj_ruleset_v1: '{…}' } });
//       深比较前用 plain() 取出（vm 上下文里的数组、对象原型与本进程不同）。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const DATA_SRC = fs.readFileSync(path.join(ROOT, 'src/data/app-data.js'), 'utf8');
const JS_SRC = fs.readFileSync(path.join(ROOT, 'src/js/poster.js'), 'utf8');
const INIT_MARK = '/* init */';

// 需要在测试里访问的顶层绑定；尚未实现的名字会被跳过
const API = [
  'state', 'NODES', 'EDGES', 'RULE_META', 'EIGHT_CITY_IDS', 'BASE_EIGHT_VOLS', 'BASE_CITY_OF', 'STAT_ATTRS',
  'RULE_ORDER_DEFAULT', 'computeRuleAssignment', 'buildCustomEightVolumes', 'settleQuota',
  'cleanQuotas', 'effectiveQuotas', 'quotaIssues', 'quotaIssueText', 'quotaDraftWarnText', 'quotaPanelWarnText',
  'quotaRowsHTML', 'quotaRowSumHTML', 'setQuotaDraft',
  'capDraftDeficit', 'capOverflowInfo', 'isCuratedRuleset', 'normalizeRuleOrder', 'rulesDraftDirty', 'computeRulesStatusText',
  'normalizeImportedRuleset', 'rebuildAppliedVolumes', 'saveRuleset', 'resetRulesDraft', 'figureHTML',
];
// 顶层 let / const 变量用 getter 取实时值
const GETTERS = ['customEightVols', 'RULES_HTML', 'CITY_OF'];

function stubElement() {
  return {
    addEventListener() {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    dataset: {},
    style: {},
  };
}

function loadApp(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const node = stubElement();
  const sandbox = {
    console,
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
    },
    document: {
      querySelector() { return node; },
      querySelectorAll() { return []; },
      addEventListener() {},
      createElement() { return stubElement(); },
      body: node,
    },
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(DATA_SRC, sandbox, { filename: 'app-data.js' });
  const cut = JS_SRC.indexOf(INIT_MARK);
  if (cut < 0) throw new Error(`poster.js 里找不到 ${INIT_MARK} 标记`);
  vm.runInContext(JS_SRC.slice(0, cut), sandbox, { filename: 'poster.js' });
  const app = vm.runInContext(
    `Object.fromEntries(${JSON.stringify(API)}.map(k => { try { return [k, eval(k)]; } catch (e) { return [k, undefined]; } }))`,
    sandbox,
  );
  GETTERS.forEach(name => Object.defineProperty(app, name, { get: () => vm.runInContext(name, sandbox) }));
  return { app, sandbox, store };
}

const plain = value => JSON.parse(JSON.stringify(value));

module.exports = { loadApp, plain };
```

- [ ] **Step 2: 写第一个测试（同时充当公共辅助函数的落点）**

`tests/engine.test.js`：

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, plain } = require('./load-app.js');

// 基线：默认府。默认规则集下「天赋建筑与特殊去重」「稀有建筑优先」开启，所以按限定修正
function baseAssignment(app) {
  const out = {};
  for (const name of Object.keys(app.NODES)) {
    const eff = (app.RULE_META.rare && app.RULE_META.rare[name]) || (app.RULE_META.rareAllowed && app.RULE_META.rareAllowed[name]) || app.RULE_META.allowed[name];
    let cid = app.BASE_CITY_OF[name];
    if (eff && eff.length && !eff.includes(cid)) cid = eff[0];
    out[name] = cid;
  }
  return out;
}
// 某一类天赋在各府的人数
function catCounts(app, assignment, cat) {
  const out = Object.fromEntries(app.EIGHT_CITY_IDS.map(cid => [cid, 0]));
  for (const [name, cid] of Object.entries(assignment)) if ((app.NODES[name].cats || []).includes(cat)) out[cid]++;
  return out;
}
// 各府总人数
function cityCounts(app, assignment) {
  const out = Object.fromEntries(app.EIGHT_CITY_IDS.map(cid => [cid, 0]));
  for (const cid of Object.values(assignment)) out[cid]++;
  return out;
}

test('默认精调分配等于「默认府 + 建筑限定」', () => {
  const app = loadApp().app;
  assert.equal(Object.keys(app.NODES).length, 258);
  assert.deepEqual(plain(app.computeRuleAssignment()), plain(baseAssignment(app)));
});
```

- [ ] **Step 3: 跑测试**

Run: `node --test tests/engine.test.js`
Expected: `ℹ pass 1`，`ℹ fail 0`。

- [ ] **Step 4: 提交**

```bash
git add tests/load-app.js tests/engine.test.js
git commit -m "test: add vm-based engine test harness"
```

---

### Task 1: 规则骨架与数据层

规则 id、默认值、清洗、保存 / 读取 / 导入 / 导入、草稿比较、「默认精调」判定。本任务不碰引擎。

**Files:**
- Modify: `src/js/poster.js`（常量区 39–66 行、`normalizeRuleOrder`、`state`、`effectiveCaps` 之后、读取块、`saveRuleset`、`rulesDraftDirty`、`isCuratedRuleset`、`rebuildAppliedVolumes`、`resetRulesDraft`、`dataExportPayload`、`normalizeImportedRuleset`、`applyImportedData`、`applyRuleset`、`resetRuleset`、`computeRulesStatusText`、`figureHTML` 之后的 `STAT_ATTRS`）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 0 的 `loadApp` / `plain`。
- Produces（后续任务依赖的精确名字）：
  - 常量：`STAT_ATTRS`（移到常量区）、`QUOTA_CATS`（`Set`）、`RULE_CITY_SHORT`（`{ cityId: 简称 }`）、`OVERLAY_RULE_IDS`（`['caps','quota']`）。
  - `cleanQuotas(obj)` → `{ [cityId]: { [类别]: 整数 } }`，只保留合法格，空行丢弃。
  - `quotasKey(obj)` → 字符串，用于比较两份配额。
  - `quotaEnabled(checked)` → 布尔。
  - `effectiveQuotas(values, checked)` → 勾选时等于 `cleanQuotas(values)`，否则 `{}`。
  - `state.quotas`、`state.appliedQuotas`、`state.ruleChecked.quota`、`state.ruleOrder` 含 `'quota'`。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js` 末尾：

```js
test('天赋配额默认不勾选、表为空，位置在「已解锁州府优先」之后', () => {
  const app = loadApp().app;
  assert.equal(app.state.ruleChecked.quota, false);
  assert.deepEqual(plain(app.state.quotas), {});
  assert.deepEqual(plain(app.state.ruleOrder), plain(app.RULE_ORDER_DEFAULT));
  assert.deepEqual(plain(app.RULE_ORDER_DEFAULT), ['unique','owned','unlocked','quota','building','dev','balance','statue','specialty','relation','history','caps']);
});

test('旧顺序里没有 quota 时插到默认位置，而不是追加到末尾', () => {
  const app = loadApp().app;
  const legacy = ['unique','owned','unlocked','building','dev','balance','statue','specialty','relation','history','caps'];
  assert.deepEqual(plain(app.normalizeRuleOrder(legacy)), plain(app.RULE_ORDER_DEFAULT));
  assert.deepEqual(plain(app.normalizeRuleOrder(['unique','history','relation','unique'])), ['unique','owned','unlocked','quota','building','dev','balance','statue','specialty','history','relation','caps']);
});

test('天赋配额的勾选不影响「默认精调分配」的判定', () => {
  const app = loadApp().app;
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), true);
  app.state.ruleChecked.quota = true;
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), true);
  app.state.ruleChecked.dev = true;
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), false);
});

test('effectiveQuotas：未勾选为空；勾选时只保留合法格', () => {
  const app = loadApp().app;
  const values = { yingtian: { 制作: 8, 农务: 0, 理财: -1 }, suzhou: { 制作: 'abc' }, nope: { 制作: 3 }, hangzhou: { 制作: 2.9 } };
  assert.deepEqual(plain(app.effectiveQuotas(values, { quota: false })), {});
  assert.deepEqual(plain(app.effectiveQuotas(values, { quota: true })), { yingtian: { 制作: 8 }, hangzhou: { 制作: 2 } });
});

test('配额随规则集保存、读取、导入', () => {
  const order = ['unique','owned','unlocked','building','dev','balance','statue','specialty','relation','history'];
  const ruleset = {
    version: 3, order, checked: { unique: true, quota: true }, unlocked: [], caps: {},
    quotas: { yingtian: { 制作: 8 }, nope: { 制作: 1 } },
    applied: true, appliedOrder: order, appliedChecked: { unique: true, quota: true },
    appliedQuotas: { suzhou: { 农务: 3, 制作: 0 } },
  };
  const { app, store } = loadApp({ storage: { jnbj_ruleset_v1: JSON.stringify(ruleset) } });
  assert.deepEqual(plain(app.state.quotas), { yingtian: { 制作: 8 } });
  assert.deepEqual(plain(app.state.appliedQuotas), { suzhou: { 农务: 3 } });
  assert.equal(app.state.ruleChecked.quota, true);
  assert.equal(app.state.appliedChecked.quota, true);
  assert.deepEqual(plain(app.state.ruleOrder), plain(app.RULE_ORDER_DEFAULT));
  app.saveRuleset();
  const saved = JSON.parse(store.jnbj_ruleset_v1);
  assert.deepEqual(saved.quotas, { yingtian: { 制作: 8 } });
  assert.deepEqual(saved.appliedQuotas, { suzhou: { 农务: 3 } });
  const imp = app.normalizeImportedRuleset(Object.assign({}, ruleset, { appliedQuotas: undefined }));
  assert.deepEqual(plain(imp.quotas), { yingtian: { 制作: 8 } });
  assert.deepEqual(plain(imp.appliedQuotas), { yingtian: { 制作: 8 } });
  assert.equal(imp.checked.quota, true);
  assert.equal(imp.appliedChecked.quota, true);
});

test('草稿改动检测包含配额的勾选与数值', () => {
  const app = loadApp().app;
  assert.equal(app.rulesDraftDirty(), false);
  app.state.quotas = { yingtian: { 制作: 8 } };
  assert.equal(app.rulesDraftDirty(), true);
  app.state.quotas = {};
  app.state.ruleChecked.quota = true;
  assert.equal(app.rulesDraftDirty(), true);
  app.state.ruleChecked.quota = false;
  assert.equal(app.rulesDraftDirty(), false);
});

test('状态行的「生效优先级」不含入住上限与天赋配额', () => {
  const app = loadApp().app;
  app.state.ruleChecked.dev = true;
  app.state.ruleChecked.quota = true;
  app.state.rulesApplied = true;
  app.state.appliedOrder = app.state.ruleOrder.slice();
  app.state.appliedChecked = Object.assign({}, app.state.ruleChecked);
  app.state.appliedUnlocked = app.state.unlockedCities.slice();
  app.state.appliedCaps = {};
  app.state.appliedQuotas = {};
  const text = app.computeRulesStatusText();
  assert.match(text, /开荒发展优先/);
  assert.doesNotMatch(text, /天赋配额|各府入住上限/);
});

test('关闭弹窗未应用时，配额草稿还原为已应用的值', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  app.state.rulesApplied = true;
  app.state.appliedOrder = app.state.ruleOrder.slice();
  app.state.appliedChecked = Object.assign({}, app.state.ruleChecked);
  app.state.appliedQuotas = { yingtian: { 制作: 8 } };
  app.state.quotas = { yingtian: { 制作: 8 }, suzhou: { 理财: 3 } };
  app.resetRulesDraft();
  assert.deepEqual(plain(app.state.quotas), { yingtian: { 制作: 8 } });
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 新增的 8 个里 5 个失败（`quota` 为 `undefined`、`normalizeRuleOrder` 的结果不含 quota、`effectiveQuotas` 不是函数等）；「天赋配额的勾选不影响…」「状态行…」「关闭弹窗未应用时…」这三个通过。`ℹ pass 4`。

- [ ] **Step 3: 常量与默认顺序**

把 `src/js/poster.js` 顶部这几行：

```js
const CURATED_CHECKED = {unique:true, owned:false, unlocked:false, caps:true, building:true, rare:true, toushi:true, dev:false, balance:false, statue:true, specialty:true, relation:true, history:true};
const RULE_ORDER_DEFAULT = ['unique','owned','unlocked','building','dev','balance','statue','specialty','relation','history','caps'];
const RULE_CHECK_IDS = RULE_ORDER_DEFAULT.concat(['rare','toushi']);
const RULE_CHECKED_DEFAULT = Object.assign({}, CURATED_CHECKED);
const EARLY_ORDER = ['unique','owned','unlocked','building','dev','balance','statue','relation','specialty','history','caps'];
const EARLY_CHECKED = {unique:true, owned:true, unlocked:true, caps:true, building:true, rare:true, toushi:true, dev:true, balance:false, statue:true, relation:true, specialty:false, history:true};
```

替换为：

```js
const CURATED_CHECKED = {unique:true, owned:false, unlocked:false, caps:true, quota:false, building:true, rare:true, toushi:true, dev:false, balance:false, statue:true, specialty:true, relation:true, history:true};
// quota 排在天赋规则之前：名额默认先被保证，谁来占由后面的规则决定
const RULE_ORDER_DEFAULT = ['unique','owned','unlocked','quota','building','dev','balance','statue','specialty','relation','history','caps'];
const RULE_CHECK_IDS = RULE_ORDER_DEFAULT.concat(['rare','toushi']);
const RULE_CHECKED_DEFAULT = Object.assign({}, CURATED_CHECKED);
const EARLY_ORDER = ['unique','owned','unlocked','quota','building','dev','balance','statue','relation','specialty','history','caps'];
const EARLY_CHECKED = {unique:true, owned:true, unlocked:true, caps:true, quota:false, building:true, rare:true, toushi:true, dev:true, balance:false, statue:true, relation:true, specialty:false, history:true};
```

- [ ] **Step 4: 缺失的规则插到默认位置**

把 `normalizeRuleOrder` 整个函数替换为：

```js
function normalizeRuleOrder(arr) {
  const a = Array.isArray(arr) ? arr.filter(id => RULE_ORDER_DEFAULT.includes(id)) : [];
  // 缺失的规则插到默认位置，而不是一律追加到末尾：老数据的顺序才不会无故变成「已改动」
  RULE_ORDER_DEFAULT.forEach((id, i) => { if (!a.includes(id)) a.splice(Math.min(i, a.length), 0, id); });
  return a;
}
```

- [ ] **Step 5: 名称、类别常量、州府简称**

`RULE_NAMES` 这一行末尾 `history:'历史与故事补齐', caps:'各府入住上限'}` 改为 `history:'历史与故事补齐', caps:'各府入住上限', quota:'天赋配额'}`，并在该行之后紧接着加入：

```js
// 天赋类别：配额表与各府「天赋统计」共用同一套归类
const STAT_ATTRS = [['农务','农务'],['建造','建造'],['制作','制作'],['理财','理财'],['探险','探险']];
const STAT_EXTRA = [['通用','通用'],['特殊','特殊']];
const QUOTA_CATS = new Set(STAT_ATTRS.map(([cat]) => cat));
```

找到 `const EIGHT_CITY_IDS = BASE_EIGHT_VOLS.map(c => c.id);`，在它后面加一行：

```js
const RULE_CITY_SHORT = Object.fromEntries(BASE_EIGHT_VOLS.map(c => [c.id, c.meta.short]));
```

删除 `figureHTML` 函数后面原来的这两行（已上移）：

```js
const STAT_ATTRS = [['农务','农务'],['建造','建造'],['制作','制作'],['理财','理财'],['探险','探险']];
const STAT_EXTRA = [['通用','通用'],['特殊','特殊']];
```

- [ ] **Step 6: 上限与配额不参与「默认精调」判定**

把 `// 入住上限是叠加在各规则之上的硬性条件，不参与「默认精调分配」的判定` 这行注释和它下面的 `const PRIORITY_RULE_IDS = RULE_CHECK_IDS.filter(id => id !== 'caps');`、`isCuratedRuleset` 函数替换为：

```js
// 入住上限与天赋配额是叠加在各规则之上的条件：不参与「默认精调分配」的判定，也不列进「生效优先级」
const OVERLAY_RULE_IDS = ['caps', 'quota'];
const PRIORITY_RULE_IDS = RULE_CHECK_IDS.filter(id => !OVERLAY_RULE_IDS.includes(id));
function isCuratedRuleset(order, checked) {
  const active = order.filter(id => id === 'unique' || (!OVERLAY_RULE_IDS.includes(id) && isRuleEnabled(checked, id)));
  return active.join(',') === CURATED_ORDER.join(',') &&
    PRIORITY_RULE_IDS.every(id => !!checked[id] === !!CURATED_CHECKED[id]);
}
```

- [ ] **Step 7: 状态字段**

`state` 里 `cityCaps: {},` 后面加 `quotas: {},`；`appliedCaps: null,` 后面加 `appliedQuotas: null,`。

- [ ] **Step 8: 清洗与生效判断**

在 `effectiveCaps` 函数后面加入：

```js
// 配额表只保留合法格：已知州府、五类之一、≥ 1 的整数；整行都无效时丢弃该行
function cleanQuotas(obj) {
  const out = {};
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    EIGHT_CITY_IDS.forEach(cid => {
      const row = obj[cid];
      if (!row || typeof row !== 'object' || Array.isArray(row)) return;
      const clean = {};
      STAT_ATTRS.forEach(([cat]) => {
        const n = Number(row[cat]);
        if (Number.isFinite(n) && n >= 1) clean[cat] = Math.floor(n);
      });
      if (Object.keys(clean).length) out[cid] = clean;
    });
  }
  return out;
}
function quotasKey(obj) {
  const o = obj || {};
  return EIGHT_CITY_IDS.map(cid => STAT_ATTRS.map(([cat]) => (o[cid] && o[cid][cat] != null ? cat + o[cid][cat] : '')).join(',')).join('|');
}
// 天赋配额规则勾选后，填写的名额才参与分配；取消勾选时数值保留但不生效
function quotaEnabled(checked) {
  return !!(checked && checked.quota);
}
function effectiveQuotas(values, checked) {
  return quotaEnabled(checked) ? cleanQuotas(values) : {};
}
```

- [ ] **Step 9: 读取与保存**

读取块里 `if (r.caps) state.cityCaps = cleanCaps(r.caps);` 后面加：

```js
    if (r.quotas) state.quotas = cleanQuotas(r.quotas);
```

`if (r.appliedCaps) state.appliedCaps = cleanCaps(r.appliedCaps);` 后面加：

```js
    if (r.appliedQuotas) state.appliedQuotas = cleanQuotas(r.appliedQuotas);
```

`if (state.rulesApplied && !state.appliedCaps) state.appliedCaps = Object.assign({}, state.cityCaps);` 后面加：

```js
    if (state.rulesApplied && !state.appliedQuotas) state.appliedQuotas = Object.assign({}, state.quotas);
```

`saveRuleset` 里 `appliedUnlocked: state.appliedUnlocked, appliedCaps: state.appliedCaps` 改为 `appliedUnlocked: state.appliedUnlocked, appliedCaps: state.appliedCaps, appliedQuotas: state.appliedQuotas`，同一对象的 `caps: state.cityCaps,` 后面加 `quotas: state.quotas,`。

- [ ] **Step 10: 草稿比较与还原**

`rulesDraftDirty` 里，未应用分支的 `if (capsKey(state.cityCaps) !== '') return true;` 后面加：

```js
    if (quotasKey(state.quotas) !== quotasKey({})) return true;
```

已应用分支末尾 `if (capsKey(state.cityCaps) !== capsKey(state.appliedCaps)) return true;` 后面加：

```js
  if (quotasKey(state.quotas) !== quotasKey(state.appliedQuotas)) return true;
```

`resetRulesDraft` 里，`state.cityCaps = Object.assign({}, state.appliedCaps || {});` 后面加 `state.quotas = Object.assign({}, state.appliedQuotas || {});`；else 分支的 `state.cityCaps = {};` 后面加 `state.quotas = {};`。

`resetRuleset` 里，`state.appliedCaps = null;` 后面加：

```js
  state.quotas = {};
  state.appliedQuotas = null;
```

- [ ] **Step 11: 导出与导入**

`dataExportPayload` 的 `rules` 对象里，`caps: Object.assign({}, state.cityCaps),` 后面加：

```js
        quotas: cleanQuotas(state.quotas),
```

`appliedCaps: state.appliedCaps ? Object.assign({}, state.appliedCaps) : (state.rulesApplied ? Object.assign({}, state.cityCaps) : null)` 改为（行尾补逗号并加一行）：

```js
        appliedCaps: state.appliedCaps ? Object.assign({}, state.appliedCaps) : (state.rulesApplied ? Object.assign({}, state.cityCaps) : null),
        appliedQuotas: state.appliedQuotas ? cleanQuotas(state.appliedQuotas) : (state.rulesApplied ? cleanQuotas(state.quotas) : null)
```

`normalizeImportedRuleset` 里 `else if (r.applied) appliedCaps = Object.assign({}, caps);` 后面加：

```js
  const quotas = cleanQuotas(r.quotas);
  let appliedQuotas = null;
  if (r.appliedQuotas) appliedQuotas = cleanQuotas(r.appliedQuotas);
  else if (r.applied) appliedQuotas = Object.assign({}, quotas);
```

它的 `return {order, checked, unlocked, appliedUnlocked, caps, appliedCaps, applied: ...` 改为在 `appliedCaps` 后面插入 `quotas, appliedQuotas,`。

`applyImportedData` 里 `state.appliedCaps = imp.rules.appliedCaps || (imp.rules.applied ? Object.assign({}, state.cityCaps) : null);` 后面加：

```js
    state.quotas = imp.rules.quotas || {};
    state.appliedQuotas = imp.rules.appliedQuotas || (imp.rules.applied ? Object.assign({}, state.quotas) : null);
```

- [ ] **Step 12: 重建与应用时带上配额**

把 `rebuildAppliedVolumes` 整个函数替换为：

```js
function rebuildAppliedVolumes() {
  if (!(state.rulesApplied && state.appliedOrder && state.appliedChecked)) { customEightVols = null; return false; }
  const overlayOff = !Object.keys(effectiveCaps(state.appliedCaps, state.appliedChecked)).length &&
    !Object.keys(effectiveQuotas(state.appliedQuotas, state.appliedChecked)).length;
  if (isCuratedRuleset(state.appliedOrder, state.appliedChecked) && overlayOff) {
    customEightVols = null;
    return false;
  }
  const draftOrder = state.ruleOrder, draftChecked = state.ruleChecked, draftUnlocked = state.unlockedCities, draftCaps = state.cityCaps, draftQuotas = state.quotas;
  state.ruleOrder = state.appliedOrder.slice();
  state.ruleChecked = Object.assign({}, state.appliedChecked, {unique: true});
  state.unlockedCities = (state.appliedUnlocked || DEFAULT_UNLOCKED).slice();
  state.cityCaps = Object.assign({}, state.appliedCaps || {});
  state.quotas = Object.assign({}, state.appliedQuotas || {});
  customEightVols = buildCustomEightVolumes(computeRuleAssignment());
  state.ruleOrder = draftOrder; state.ruleChecked = draftChecked; state.unlockedCities = draftUnlocked; state.cityCaps = draftCaps; state.quotas = draftQuotas;
  return true;
}
```

`applyRuleset` 里，把

```js
  const nextCaps = Object.assign({}, state.cityCaps);
  const effCaps = effectiveCaps(nextCaps, nextChecked);
  const hasCaps = Object.keys(effCaps).length > 0;
  const nextCustom = (isCuratedRuleset(nextOrder, nextChecked) && !hasCaps) ? null : buildCustomEightVolumes(computeRuleAssignment());
```

替换为：

```js
  const nextCaps = Object.assign({}, state.cityCaps);
  const nextQuotas = Object.assign({}, state.quotas);
  const effCaps = effectiveCaps(nextCaps, nextChecked);
  const hasOverlay = Object.keys(effCaps).length > 0 || Object.keys(effectiveQuotas(nextQuotas, nextChecked)).length > 0;
  const nextCustom = (isCuratedRuleset(nextOrder, nextChecked) && !hasOverlay) ? null : buildCustomEightVolumes(computeRuleAssignment());
```

同一函数里 `state.appliedCaps = nextCaps;` 后面加 `state.appliedQuotas = nextQuotas;`。

- [ ] **Step 13: 状态行不列出上限与配额**

`computeRulesStatusText` 里 `const appliedActive = state.appliedOrder ? state.appliedOrder.filter(id => id !== 'unique' && id !== 'caps' && isRuleEnabled(state.appliedChecked, id)) : [];` 改为：

```js
  const appliedActive = state.appliedOrder ? state.appliedOrder.filter(id => id !== 'unique' && !OVERLAY_RULE_IDS.includes(id) && isRuleEnabled(state.appliedChecked, id)) : [];
```

- [ ] **Step 14: 跑测试**

Run: `node --test tests/engine.test.js` 与 `node --check src/js/poster.js`
Expected: `ℹ pass 9`，`ℹ fail 0`。

- [ ] **Step 15: 提交**

```bash
git add src/js/poster.js tests/engine.test.js
git commit -m "feat: add talent quota rule skeleton and persistence"
```

---

### Task 2: 暂住的人在重排时固定

**Files:**
- Modify: `src/js/poster.js`（`computeRuleAssignment` 开头、`candidatesFor`、常规迭代的跳过条件、入住上限块）
- Test: `tests/engine.test.js`

**Interfaces:**
- Produces（函数内局部，后续任务在同一函数里使用）：
  - `canAssign(name)`：该人是否参与分配（「仅按已拥有分配」下未拥有者为 false）。
  - `fixedCity(name)`：暂住且生效时返回州府 id，否则 `null`。
  - `movable(name)`：`canAssign(name) && !fixedCity(name)`。
  - `computeRuleAssignment()` 的返回值里，暂住的人落在暂住的府。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js`：

```js
test('暂住的人在重排时固定在暂住的府', () => {
  const app = loadApp().app;
  assert.equal(baseAssignment(app)['李煜'], 'yingtian');
  app.state.stays['李煜'] = 'ningbo';
  assert.equal(app.computeRuleAssignment()['李煜'], 'ningbo');
});

test('暂住优先于建筑限定', () => {
  const app = loadApp().app;
  // 丽娘的织布坊只在应天 / 绍兴
  app.state.stays['丽娘'] = 'ningbo';
  assert.equal(app.computeRuleAssignment()['丽娘'], 'ningbo');
});

test('非默认规则集下，暂住的人也不会被规则挪走', () => {
  const app = loadApp().app;
  app.state.ruleChecked.dev = true;
  app.state.stays['白居易'] = 'ningbo';
  assert.equal(app.computeRuleAssignment()['白居易'], 'ningbo');
});

test('「仅按已拥有分配」下，未拥有者的暂住不生效', () => {
  const app = loadApp().app;
  app.state.ruleChecked.owned = true;
  app.state.owned = new Set(['李煜']);
  app.state.stays['丽娘'] = 'ningbo';
  const a = app.computeRuleAssignment();
  assert.equal(a['丽娘'], 'yingtian');
});

test('暂住的人计入入住上限，且不会被上限挪走', () => {
  const app = loadApp().app;
  app.state.cityCaps = { yingtian: 1 };
  app.state.stays['李煜'] = 'yingtian';
  app.state.stays['白居易'] = 'yingtian';
  const a = app.computeRuleAssignment();
  assert.equal(a['李煜'], 'yingtian');
  assert.equal(a['白居易'], 'yingtian');
  const vols = app.buildCustomEightVolumes(a);
  assert.equal(vols.find(v => v.id === 'yingtian').figures.length, 2);
  assert.equal(app.capOverflowInfo(vols, { yingtian: 1 }).over, 1);
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 5 个新测试里 4 个失败（丽娘仍回应天 / 绍兴，李煜、白居易被挪走或没固定）；「『仅按已拥有分配』下…」通过。`ℹ pass 10`。

- [ ] **Step 3: 固定暂住的人**

`computeRuleAssignment` 里，把

```js
  const assignment = {};
  Object.keys(NODES).forEach(name => {
    let cid = BASE_CITY_OF[name] || cityIds[0];
    const eff = allowedFor(name);
    if (eff && !eff.includes(cid)) cid = eff[0];
    assignment[name] = cid;
  });
```

替换为：

```js
  const canAssign = name => !(ownedOnlyOn && !state.owned.has(name));
  // 暂住的人物在重排时固定：手动优先，建筑限定与已解锁州府对其让步
  const fixedCity = name => {
    const sid = state.stays[name];
    return sid && cityIds.includes(sid) && canAssign(name) ? sid : null;
  };
  const movable = name => canAssign(name) && !fixedCity(name);

  const assignment = {};
  Object.keys(NODES).forEach(name => {
    const fx = fixedCity(name);
    if (fx) { assignment[name] = fx; return; }
    let cid = BASE_CITY_OF[name] || cityIds[0];
    const eff = allowedFor(name);
    if (eff && !eff.includes(cid)) cid = eff[0];
    assignment[name] = cid;
  });
```

- [ ] **Step 4: 候选府与迭代跳过**

`candidatesFor` 里 `const eff = allowedFor(name);` 之前加：

```js
    const fx = fixedCity(name);
    if (fx) return [fx];
```

常规迭代里 `if (ownedOnlyOn && !state.owned.has(name)) continue;` 改为 `if (!movable(name)) continue;`。

入住上限块里 `const canMove = name => !(ownedOnlyOn && !state.owned.has(name));` 改为 `const canMove = movable;`。

- [ ] **Step 5: 跑测试**

Run: `node --test tests/engine.test.js`
Expected: `ℹ pass 14`，`ℹ fail 0`。

- [ ] **Step 6: 提交**

```bash
git add src/js/poster.js tests/engine.test.js
git commit -m "feat: pin stayed characters during rule reassignment"
```

---

### Task 3: 配额得分与名额上限

**Files:**
- Modify: `src/js/poster.js`（`computeRuleAssignment`：计数、`applyMove`、`quotaScore`、`scoreFor` 分支、`bestMoveFor`、常规迭代、入住上限块）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 1 的 `effectiveQuotas`、`QUOTA_CATS`、`STAT_ATTRS`；Task 2 的 `canAssign` / `movable`。
- Produces（函数内局部）：
  - `effQuotas`、`hasQuota`、`qCats(name)`。
  - `capCounts[cid]`、`cellCount[cid][类别]`。
  - `applyMove(name, to)`：统一更新 `assignment`、均衡计数、格子计数、各府人数。
  - `quotaScore(name, cid)` → `1 | 0 | -1e6`；`quotaRoomFor(name, cid)` → 布尔。
  - `bestMoveFor(name, cands)` → 目标州府 id 或 `null`。
  - `scoreFor` 的得分序列在 `order` 含 `'quota'` 时多一项。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js`：

```js
test('配额：填 8 得 8，其余府不限', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;   // 非默认规则集，引擎会全盘迭代
  app.state.quotas = { yingtian: { 制作: 8 } };
  const a = app.computeRuleAssignment();
  const c = catCounts(app, a, '制作');
  assert.equal(c.yingtian, 8);
  assert.equal(Object.values(c).reduce((s, n) => s + n, 0), 63);
});

test('名额满了这类人就进不来，只能留在本府的人除外', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;
  // 鹿经纬的天赋建筑只在应天
  app.state.quotas = { yingtian: { 制作: 1 } };
  const a = app.computeRuleAssignment();
  assert.equal(a['鹿经纬'], 'yingtian');
  assert.equal(catCounts(app, a, '制作').yingtian, 1);
});

test('兼项的人同时占两类名额', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;
  app.state.quotas = { suzhou: { 制作: 1, 探险: 1 } };   // 钟馗：制作 + 探险，默认在苏州
  const a = app.computeRuleAssignment();
  assert.ok(catCounts(app, a, '制作').suzhou <= 1);
  assert.ok(catCounts(app, a, '探险').suzhou <= 1);
  if (a['钟馗'] === 'suzhou') {
    assert.deepEqual(Object.keys(a).filter(n => a[n] === 'suzhou' && app.NODES[n].cats.includes('制作')), ['钟馗']);
    assert.deepEqual(Object.keys(a).filter(n => a[n] === 'suzhou' && app.NODES[n].cats.includes('探险')), ['钟馗']);
  }
});

test('入住上限挪人时不会把配额名额挤爆', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;
  app.state.quotas = { huizhou: { 农务: 2 } };   // 徽州默认 9 个农务、25 人，只有程大位被绑定在徽州
  app.state.cityCaps = { huizhou: 10 };
  const a = app.computeRuleAssignment();
  assert.ok(cityCounts(app, a).huizhou <= 10);
  assert.ok(catCounts(app, a, '农务').huizhou <= 2);
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 4 个新测试全部失败（配额还没参与打分：应天仍是 13 个制作等）。`ℹ pass 14`。

- [ ] **Step 3: 计数与统一移动**

在 `computeRuleAssignment` 里，`assignment` 初始化的 `});` 之后（`const adjEdges = {};` 之前）加入：

```js

  // 天赋配额：规则勾选时填写的名额才生效
  const effQuotas = effectiveQuotas(state.quotas, state.ruleChecked);
  const hasQuota = Object.keys(effQuotas).length > 0;
  const qCats = name => (NODES[name].cats || []).filter(c => QUOTA_CATS.has(c));
  // 各府人数与各格（府 × 天赋类别）人数：随移动同步更新，供上限与配额判断空位
  const capCounts = {};
  const cellCount = {};
  cityIds.forEach(cid => { capCounts[cid] = 0; cellCount[cid] = {}; });
  const cellAdd = (name, cid, delta) => {
    qCats(name).forEach(cat => { cellCount[cid][cat] = (cellCount[cid][cat] || 0) + delta; });
  };
  Object.keys(NODES).forEach(name => {
    if (!canAssign(name)) return;
    capCounts[assignment[name]]++;
    cellAdd(name, assignment[name], 1);
  });
  const applyMove = (name, to) => {
    const from = assignment[name];
    if (from === to) return;
    assignment[name] = to;
    balMove(name, from, to);
    cellAdd(name, from, -1);
    cellAdd(name, to, 1);
    capCounts[from]--;
    capCounts[to]++;
  };
  // 配额得分：名额未满 +1；已满按违反硬性条件处理（无处可去才溢出）；留空不计分。
  // 「已满」按扣除本人之后的人数判断，已在名额里的人不会被后来者挤走；兼项的人同时占两类名额。
  const cellFree = (name, cid, cat) => {
    const row = effQuotas[cid];
    const n = row ? row[cat] : null;
    if (n == null) return null;
    return n - (cellCount[cid][cat] || 0) + (assignment[name] === cid && qCats(name).includes(cat) ? 1 : 0);
  };
  const quotaScore = (name, cid) => {
    const row = effQuotas[cid];
    if (!row) return 0;
    let defined = false;
    for (const cat of qCats(name)) {
      if (row[cat] == null) continue;
      defined = true;
      if (cellFree(name, cid, cat) <= 0) return -1e6;
    }
    return defined ? 1 : 0;
  };
  const quotaRoomFor = (name, cid) => quotaScore(name, cid) > -1e6;
```

说明：`applyMove` 里用到的 `balMove` 在后面才定义，但 `applyMove` 只在函数末尾被调用，那时它已初始化。

- [ ] **Step 4: 得分序列加入配额项**

`scoreFor` 里 `} else if (kind === 'history') {` 分支后面加：

```js
      } else if (kind === 'quota') {
        out.push(quotaScore(name, cid));
```

- [ ] **Step 5: 提炼「挑最优移动」并改写常规迭代**

把从 `const curatedBaseline = isCuratedRuleset(state.ruleOrder, state.ruleChecked);` 到常规迭代结束（`    }\n  }\n` 之后、`// 各府入住上限` 注释之前）的整段替换为：

```js
  const curatedBaseline = isCuratedRuleset(state.ruleOrder, state.ruleChecked);
  // 在候选府里挑最优；返回 null 表示不需要移动
  const bestMoveFor = (name, cands) => {
    if (!cands.length) return null;
    const cur = assignment[name];
    const curIn = cands.includes(cur);
    let best = curIn ? cur : cands[0];
    let bestSc = scoreFor(name, best);
    for (const cid of cands) {
      if (cid === best) continue;
      const sc = scoreFor(name, cid);
      const cmp = compareScoreTuples(sc, bestSc);
      if (cmp > 0 || (cmp === 0 && cid === BASE_CITY_OF[name] && best !== BASE_CITY_OF[name])) {
        best = cid; bestSc = sc;
      }
    }
    if (best === cur) return null;
    const cmpCur = curIn ? compareScoreTuples(bestSc, scoreFor(name, cur)) : 1;
    const improves = cmpCur > 0 || (cmpCur === 0 && best === BASE_CITY_OF[name] && cur !== BASE_CITY_OF[name]);
    return improves ? best : null;
  };
  const seen = new Set();
  if (!curatedBaseline) {
    for (let pass = 0; pass < 14; pass++) {
      let changed = false;
      for (const name of names) {
        if (!movable(name)) continue;
        const to = bestMoveFor(name, candidatesFor(name));
        if (to) { applyMove(name, to); changed = true; }
      }
      if (!changed) break;
      const key = names.map(n => assignment[n]).join('|');
      if (seen.has(key)) break;
      seen.add(key);
    }
  }
```

- [ ] **Step 6: 入住上限块改用统一计数**

把从 `// 各府入住上限（仅在规则勾选时生效）` 到 `return assignment;` 之前的整块替换为：

```js
  // 各府入住上限（仅在规则勾选时生效）：超限人员迁往仍有空位且规则损失最小的州府，再在限额内做局部优化
  const caps = effectiveCaps(state.cityCaps, state.ruleChecked);
  if (Object.keys(caps).length) {
    const counts = capCounts;
    const hasRoomFor = (name, cid) => {
      if (caps[cid] == null) return true;
      return counts[cid] - (assignment[name] === cid ? 1 : 0) < caps[cid];
    };
    // 挪人时同时满足入住上限与配额名额，不为满足上限把名额挤爆
    const roomFor = (name, cid) => hasRoomFor(name, cid) && quotaRoomFor(name, cid);
    const repairCaps = () => {
      for (let guard = 0; guard < 800; guard++) {
        const over = cityIds.filter(c => caps[c] != null && counts[c] > caps[c]);
        if (!over.length) break;
        let pick = null;
        for (const oc of over) {
          for (const name of names) {
            if (assignment[name] !== oc || !movable(name)) continue;
            const cands = candidatesFor(name).filter(c => c !== oc && roomFor(name, c));
            for (const c of cands) {
              const cmp = compareScoreTuples(scoreFor(name, c), scoreFor(name, oc));
              if (!pick || cmp > pick.cmp || (cmp === pick.cmp && c === BASE_CITY_OF[name])) {
                pick = {name, to: c, cmp};
              }
            }
          }
        }
        if (!pick) break;
        applyMove(pick.name, pick.to);
      }
    };
    repairCaps();
    for (let cycle = 0; cycle < (curatedBaseline ? 0 : 3); cycle++) {
      let changed = false;
      for (const name of names) {
        if (!movable(name)) continue;
        const to = bestMoveFor(name, candidatesFor(name).filter(c => c === assignment[name] || roomFor(name, c)));
        if (to) { applyMove(name, to); changed = true; }
      }
      repairCaps();
      if (!changed) break;
    }
  }
```

- [ ] **Step 7: 跑测试**

Run: `node --test tests/engine.test.js`
Expected: `ℹ pass 18`，`ℹ fail 0`。

- [ ] **Step 8: 提交**

```bash
git add src/js/poster.js tests/engine.test.js
git commit -m "feat: score talent quota cells in the assignment engine"
```

---

### Task 4: 腾名额、补名额，以及默认精调时只动相关的人

**Files:**
- Modify: `src/js/poster.js`（新增顶层 `settleQuota`；`computeRuleAssignment` 的 `bestMoveFor`、常规迭代、入住上限块的循环次数）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 3 的 `effQuotas`、`cellCount`、`applyMove`、`scoreFor`、`candidatesFor`、`quotaRoomFor`、`movable`、`qCats`。
- Produces:
  - 顶层 `settleQuota(ctx)`，`ctx` 字段：`cityIds`、`statAttrs`、`effQuotas`、`cellCount`、`assignment`、`names`、`candidatesFor(name)`、`scoreFor(name, cid)`、`quotaRoomFor(name, cid)`、`movable(name)`、`qCats(name)`、`compare(a, b)`、`zero`、`applyMove(name, to)`。
  - `computeRuleAssignment` 内的常量 `quotaOnly`（等于 `curatedBaseline`）：为真时 `bestMoveFor` 只接受配额得分提高的移动。
  - 默认精调 + 配额时，常规迭代以 `quotaOnly` 运行；入住上限块的局部优化照常跑 3 轮。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js`：

```js
test('settleQuota：腾名额挑提升最大的人先走', () => {
  const app = loadApp().app;
  const assignment = { a: 'x', b: 'x', c: 'x', d: 'y' };
  const cellCount = { x: { 制作: 3 }, y: { 制作: 1 } };
  const gains = { a: { y: [0, 0, 1] }, b: { y: [0, 0, 3] }, c: { y: [0, 0, 2] }, d: {} };
  app.settleQuota({
    cityIds: ['x', 'y'], statAttrs: [['制作', '制作']], effQuotas: { x: { 制作: 1 } }, cellCount, assignment, names: ['a', 'b', 'c', 'd'],
    candidatesFor: () => ['x', 'y'], scoreFor: (name, cid) => (cid === assignment[name] ? [0, 0, 0] : (gains[name][cid] || [0, -9, 0])),
    quotaRoomFor: () => true, movable: () => true, qCats: () => ['制作'],
    compare: (p, q) => Math.sign(p[2] - q[2]), zero: [0, 0, 0],
    applyMove: (name, to) => { cellCount[assignment[name]].制作--; assignment[name] = to; cellCount[to].制作++; },
  });
  assert.deepEqual(plain(assignment), { a: 'x', b: 'y', c: 'y', d: 'y' });
  assert.equal(cellCount.x.制作, 1);
});

test('settleQuota：补名额挑提升最大的人先补', () => {
  const app = loadApp().app;
  const assignment = { a: 'x', b: 'y', c: 'y', d: 'y' };
  const cellCount = { x: { 制作: 1 }, y: { 制作: 3 } };
  const gains = { b: { x: [0, 0, 1] }, c: { x: [0, 0, 5] }, d: { x: [0, -9, 0] } };
  app.settleQuota({
    cityIds: ['x', 'y'], statAttrs: [['制作', '制作']], effQuotas: { x: { 制作: 2 } }, cellCount, assignment, names: ['a', 'b', 'c', 'd'],
    candidatesFor: () => ['x', 'y'], scoreFor: (name, cid) => (cid === assignment[name] ? [0, 0, 0] : (gains[name][cid] || [0, 0, 0])),
    quotaRoomFor: () => true, movable: () => true, qCats: () => ['制作'],
    compare: (p, q) => Math.sign(p[2] - q[2]), zero: [0, 0, 0],
    applyMove: (name, to) => { cellCount[assignment[name]].制作--; assignment[name] = to; cellCount[to].制作++; },
  });
  assert.deepEqual(plain(assignment), { a: 'x', b: 'y', c: 'x', d: 'y' });
  assert.equal(cellCount.x.制作, 2);
});

test('默认精调 + 配额：只有涉及配额的人移动', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  const base = baseAssignment(app);
  const a = app.computeRuleAssignment();
  for (const [name, cid] of Object.entries(base)) {
    const involved = app.NODES[name].cats.includes('制作') && cid === 'yingtian';
    if (!involved) assert.equal(a[name], cid, `${name} 不涉及配额，不应移动`);
  }
  assert.equal(catCounts(app, a, '制作').yingtian, 8);
});

test('配额排在关系之后时，关系都在本府的人不会被挤走', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  ['statue', 'specialty', 'history'].forEach(id => { app.state.ruleChecked[id] = false; });
  app.state.ruleOrder = app.state.ruleOrder.filter(id => id !== 'quota').concat('quota');
  app.state.quotas = { yingtian: { 制作: 8 } };
  const base = baseAssignment(app);
  const neighbors = name => app.EDGES.filter(e => e.a === name || e.b === name).map(e => (e.a === name ? e.b : e.a));
  const name = Object.keys(app.NODES).find(n => app.NODES[n].cats.includes('制作') && base[n] === 'yingtian' && neighbors(n).length > 0 && neighbors(n).every(o => base[o] === 'yingtian'));
  assert.ok(name, '测试数据里应有一位关系都在应天的制作类角色');
  assert.equal(app.computeRuleAssignment()[name], 'yingtian');
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 4 个新测试里 3 个失败：两个 `settleQuota`（不是函数），以及「只有涉及配额的人移动」的末尾断言（默认精调时常规迭代没跑，应天仍是 13）；「配额排在关系之后时…」通过。`ℹ pass 19`。

- [ ] **Step 3: 顶层 settleQuota**

在 `compareScoreTuples` 函数后面加入：

```js
// 腾名额 / 补名额：超出或不足的格子里，只在「移动后提升大于 0」的人里挑提升最大的挪，直到该格人数等于名额。
// 「提升」是同一个人在目标府与当前府的得分序列之差，按当前规则顺序做字典序比较。
function settleQuota(ctx) {
  const { cityIds, statAttrs, effQuotas, cellCount, assignment, names, candidatesFor, scoreFor, quotaRoomFor, movable, qCats, compare, zero, applyMove } = ctx;
  const cells = [];
  cityIds.forEach(cid => {
    const row = effQuotas[cid];
    if (row) statAttrs.forEach(([cat]) => { if (row[cat] != null) cells.push([cid, cat]); });
  });
  const gainOf = (name, cid) => {
    const cur = scoreFor(name, assignment[name]);
    return scoreFor(name, cid).map((v, i) => v - cur[i]);
  };
  for (let guard = 0; guard < 400; guard++) {
    let pick = null;
    for (const [cid, cat] of cells) {
      const n = effQuotas[cid][cat];
      const cur = cellCount[cid][cat] || 0;
      if (cur === n) continue;
      for (const name of names) {
        if (!movable(name) || !qCats(name).includes(cat)) continue;
        if (cur > n) {
          if (assignment[name] !== cid) continue;
          for (const dest of candidatesFor(name)) {
            if (dest === cid || !quotaRoomFor(name, dest)) continue;
            const g = gainOf(name, dest);
            if (compare(g, zero) <= 0) continue;
            if (!pick || compare(g, pick.g) > 0) pick = {name, to: dest, g};
          }
        } else {
          if (assignment[name] === cid || !candidatesFor(name).includes(cid) || !quotaRoomFor(name, cid)) continue;
          const g = gainOf(name, cid);
          if (compare(g, zero) <= 0) continue;
          if (!pick || compare(g, pick.g) > 0) pick = {name, to: cid, g};
        }
      }
    }
    if (!pick) break;
    applyMove(pick.name, pick.to);
  }
}
```

- [ ] **Step 4: 默认精调时只做配额驱动的移动**

把 `computeRuleAssignment` 里从 `const curatedBaseline = isCuratedRuleset(...)` 到常规迭代结束的整段（Task 3 Step 5 写入的内容）替换为：

```js
  const curatedBaseline = isCuratedRuleset(state.ruleOrder, state.ruleChecked);
  // 其余规则为默认精调时，只做配额要求的移动，避免全盘重排
  const quotaOnly = curatedBaseline;
  const quotaGain = (name, a, b) => quotaScore(name, a) - quotaScore(name, b);
  // 在候选府里挑最优；返回 null 表示不需要移动
  const bestMoveFor = (name, cands) => {
    if (!cands.length) return null;
    const cur = assignment[name];
    const curIn = cands.includes(cur);
    let best = curIn ? cur : cands[0];
    let bestSc = scoreFor(name, best);
    for (const cid of cands) {
      if (cid === best) continue;
      const sc = scoreFor(name, cid);
      const cmp = compareScoreTuples(sc, bestSc);
      if (cmp > 0 || (cmp === 0 && cid === BASE_CITY_OF[name] && best !== BASE_CITY_OF[name])) {
        best = cid; bestSc = sc;
      }
    }
    if (best === cur) return null;
    const cmpCur = curIn ? compareScoreTuples(bestSc, scoreFor(name, cur)) : 1;
    const improves = cmpCur > 0 || (cmpCur === 0 && best === BASE_CITY_OF[name] && cur !== BASE_CITY_OF[name]);
    // 被迫离开（当前府不在候选里）时仍可移动；否则配额得分必须提高
    if (!improves || (quotaOnly && curIn && quotaGain(name, best, cur) <= 0)) return null;
    return best;
  };
  if (hasQuota) {
    settleQuota({ cityIds, statAttrs: STAT_ATTRS, effQuotas, cellCount, assignment, names, candidatesFor, scoreFor, quotaRoomFor, movable, qCats, compare: compareScoreTuples, zero: order.map(() => 0), applyMove });
  }
  const seen = new Set();
  if (!curatedBaseline || hasQuota) {
    for (let pass = 0; pass < 14; pass++) {
      let changed = false;
      for (const name of names) {
        if (!movable(name)) continue;
        const to = bestMoveFor(name, candidatesFor(name));
        if (to) { applyMove(name, to); changed = true; }
      }
      if (!changed) break;
      const key = names.map(n => assignment[n]).join('|');
      if (seen.has(key)) break;
      seen.add(key);
    }
  }
```

- [ ] **Step 5: 入住上限块在「默认精调 + 配额」时也做局部优化**

把入住上限块里的 `for (let cycle = 0; cycle < (curatedBaseline ? 0 : 3); cycle++) {` 改为：

```js
    for (let cycle = 0; cycle < (curatedBaseline && !hasQuota ? 0 : 3); cycle++) {
```

- [ ] **Step 6: 跑测试**

Run: `node --test tests/engine.test.js`
Expected: `ℹ pass 22`，`ℹ fail 0`。

- [ ] **Step 7: 提交**

```bash
git add src/js/poster.js tests/engine.test.js
git commit -m "feat: fill and empty quota cells by best gain, keep curated layout otherwise"
```

---

### Task 5: 提示文案

**Files:**
- Modify: `src/js/poster.js`（`capOverflowInfo` 之后新增函数；`computeRulesStatusText`；`applyRuleset` 的拦截文案）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 1 的 `RULE_CITY_SHORT`、`STAT_ATTRS`、`effectiveQuotas`；`customEightVols`。
- Produces:
  - `quotaIssues(quotas, vols)` → `{ under: [{cid, label, n, actual}], over: [{cid, label, n, actual, fixed}] }`。
  - `quotaIssueText(quotas, vols)` → 字符串。
  - `quotaDraftWarnText()` → 字符串（读取 `state`）。
  - `quotaPanelWarnText()` → 字符串（读取 `state`，Task 6 的界面使用）。

- [ ] **Step 1: 写失败的测试**

先在 `tests/engine.test.js` 顶部的辅助函数区（`cityCounts` 之后）加入：

```js
// 把当前草稿当作「已应用」并重建分卷，等价于点了一次「按当前规则重排」
function applyLike(app) {
  app.state.rulesApplied = true;
  app.state.appliedOrder = app.state.ruleOrder.slice();
  app.state.appliedChecked = Object.assign({}, app.state.ruleChecked, { unique: true });
  app.state.appliedUnlocked = app.state.unlockedCities.slice();
  app.state.appliedCaps = Object.assign({}, app.state.cityCaps);
  app.state.appliedQuotas = JSON.parse(JSON.stringify(app.state.quotas));
  app.rebuildAppliedVolumes();
}
```

再在文件末尾追加：

```js
test('填写时的提示：超过入住上限、某类名额不够', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 农务: 5, 制作: 8, 理财: 2, 建造: 3, 探险: 7 } };   // 合计 25
  assert.equal(app.quotaDraftWarnText(), '');
  app.state.cityCaps = { yingtian: 20 };
  assert.equal(app.quotaDraftWarnText(), '应天配额合计 25 人，超过入住上限 20 人。');
  app.state.cityCaps = {};
  app.state.quotas = { yingtian: { 制作: 8 }, suzhou: { 制作: 8 }, hangzhou: { 制作: 3 }, songjiang: { 制作: 8 }, huizhou: { 制作: 5 }, yangzhou: { 制作: 6 }, shaoxing: { 制作: 6 }, ningbo: { 制作: 4 }, jimingshan: { 制作: 2 } };   // 合计 50，制作共 63 人
  assert.match(app.quotaDraftWarnText(), /「制作」共 63 人，各府配额合计只有 50 个名额，至少 13 人无处可去/);
});

test('应用后的提示：未凑满、超出（含暂住）', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 }, songjiang: { 理财: 99 } };
  applyLike(app);
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.match(app.quotaIssueText(eff, app.customEightVols), /未凑满：松江 理财 \d+\/99/);
  assert.doesNotMatch(app.quotaIssueText(eff, app.customEightVols), /应天 制作/);
  assert.match(app.computeRulesStatusText(), /天赋配额：1 处未凑满/);

  const other = loadApp().app;
  other.state.ruleChecked.quota = true;
  other.state.quotas = { yingtian: { 制作: 1 } };
  other.state.stays['李煜'] = 'yingtian';
  other.state.stays['苏轼'] = 'yingtian';
  applyLike(other);
  const eff2 = other.effectiveQuotas(other.state.appliedQuotas, other.state.appliedChecked);
  assert.equal(other.quotaIssueText(eff2, other.customEightVols), '超出：应天 制作 3/1（含暂住 2 人）');
  assert.match(other.computeRulesStatusText(), /天赋配额：1 处超出/);
});

test('配额全部满足时状态行显示「天赋配额已满足」，问题只在面板里列一次', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  applyLike(app);
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
  assert.equal(app.quotaPanelWarnText(), '');
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 3 个新测试失败（函数不存在）；`ℹ pass 22`。

- [ ] **Step 3: 提示函数**

在 `capOverflowInfo` 函数后面加入：

```js
// 天赋配额的实际结果：各格实际人数与名额的差异。兼项的人按类别各计一次，与「天赋统计」一致
function quotaIssues(quotas, vols) {
  const actual = {}, fixedIn = {};
  (vols || []).forEach(v => {
    actual[v.id] = {};
    fixedIn[v.id] = {};
    v.figures.forEach(f => {
      (NODES[f.name].cats || []).forEach(cat => {
        actual[v.id][cat] = (actual[v.id][cat] || 0) + 1;
        if (state.stays[f.name] === v.id) fixedIn[v.id][cat] = (fixedIn[v.id][cat] || 0) + 1;
      });
    });
  });
  const under = [], over = [];
  EIGHT_CITY_IDS.forEach(cid => {
    const row = quotas[cid];
    if (!row) return;
    STAT_ATTRS.forEach(([cat, label]) => {
      const n = row[cat];
      if (n == null) return;
      const got = (actual[cid] && actual[cid][cat]) || 0;
      if (got < n) under.push({cid, label, n, actual: got});
      else if (got > n) over.push({cid, label, n, actual: got, fixed: (fixedIn[cid] && fixedIn[cid][cat]) || 0});
    });
  });
  return {under, over};
}
function quotaIssueText(quotas, vols) {
  const qi = quotaIssues(quotas, vols);
  const parts = [];
  if (qi.under.length) parts.push('未凑满：' + qi.under.map(x => `${RULE_CITY_SHORT[x.cid]} ${x.label} ${x.actual}/${x.n}`).join('、'));
  if (qi.over.length) parts.push('超出：' + qi.over.map(x => `${RULE_CITY_SHORT[x.cid]} ${x.label} ${x.actual}/${x.n}${x.fixed ? `（含暂住 ${x.fixed} 人）` : ''}`).join('、'));
  return parts.join('；');
}
// 填写时就能看出的矛盾：某府配额合计超过入住上限；某一类所有府都填了、名额却不够
function quotaDraftWarnText() {
  if (!quotaEnabled(state.ruleChecked)) return '';
  const eff = cleanQuotas(state.quotas);
  if (!Object.keys(eff).length) return '';
  const lines = [];
  const capsOn = capsEnabled(state.ruleChecked);
  EIGHT_CITY_IDS.forEach(cid => {
    const row = eff[cid];
    if (!row) return;
    const sum = STAT_ATTRS.reduce((s, [cat]) => s + (row[cat] || 0), 0);
    const cap = capsOn ? Number(state.cityCaps[cid]) : NaN;
    if (Number.isFinite(cap) && cap >= 1 && sum > cap) lines.push(`${RULE_CITY_SHORT[cid]}配额合计 ${sum} 人，超过入住上限 ${cap} 人。`);
  });
  const ownedOnly = !!state.ruleChecked.owned;
  STAT_ATTRS.forEach(([cat, label]) => {
    if (!EIGHT_CITY_IDS.every(cid => eff[cid] && eff[cid][cat] != null)) return;
    const slots = EIGHT_CITY_IDS.reduce((s, cid) => s + eff[cid][cat], 0);
    const people = Object.keys(NODES).filter(n => (!ownedOnly || state.owned.has(n)) && (NODES[n].cats || []).includes(cat)).length;
    if (slots < people) lines.push(`「${label}」共 ${people} 人，各府配额合计只有 ${slots} 个名额，至少 ${people - slots} 人无处可去；把某一府的该类留空表示不限。`);
  });
  return lines.join(' ');
}
// 规则面板里的配额提示：填写时的矛盾 + 已应用且草稿未改动时的实际差异
function quotaPanelWarnText() {
  if (!quotaEnabled(state.ruleChecked)) return '';
  const parts = [];
  const draft = quotaDraftWarnText();
  if (draft) parts.push(draft);
  if (state.rulesApplied && !rulesDraftDirty()) parts.push(quotaIssueText(effectiveQuotas(state.appliedQuotas, state.appliedChecked), customEightVols));
  return parts.filter(Boolean).join(' ');
}
```

- [ ] **Step 4: 状态行带配额摘要**

把 `computeRulesStatusText` 整个函数替换为：

```js
function computeRulesStatusText() {
  const appliedBase = state.rulesApplied && state.appliedOrder ? isCuratedRuleset(state.appliedOrder, state.appliedChecked) : false;
  const appliedActive = state.appliedOrder ? state.appliedOrder.filter(id => id !== 'unique' && !OVERLAY_RULE_IDS.includes(id) && isRuleEnabled(state.appliedChecked, id)) : [];
  const dirty = rulesDraftDirty();
  if (dirty) return '规则已改动，尚未应用（点击「按当前规则重排」后生效）';
  if (!state.rulesApplied) return '当前：默认精调分配（尚未重排）';
  const effCaps = effectiveCaps(state.appliedCaps, state.appliedChecked);
  const effQuotas = effectiveQuotas(state.appliedQuotas, state.appliedChecked);
  let text = (appliedBase ? '当前：默认精调分配' : `当前：已重排（生效优先级：${appliedActive.map(id => RULE_NAMES[id]).join(' → ') || '仅唯一归属'}）`) + (Object.keys(effCaps).length ? ' · 各府入住上限已生效' : '');
  if (Object.keys(effQuotas).length) {
    const qi = quotaIssues(effQuotas, customEightVols);
    const parts = [];
    if (qi.under.length) parts.push(`${qi.under.length} 处未凑满`);
    if (qi.over.length) parts.push(`${qi.over.length} 处超出`);
    text += parts.length ? ` · 天赋配额：${parts.join('、')}` : ' · 天赋配额已满足';
  }
  const overflow = capOverflowInfo(customEightVols, effCaps);
  return overflow.over ? `${text} · 上限不足：${overflow.over} 人超出上限（${overflow.detail.join('、')}）` : text;
}
```

- [ ] **Step 5: 上限拦截文案点明暂住**

`applyRuleset` 里 `超出上限（受建筑限定或人数限制）` 改为 `超出上限（受建筑限定、天赋配额或暂住影响）`。

- [ ] **Step 6: 跑测试**

Run: `node --test tests/engine.test.js`
Expected: `ℹ pass 25`，`ℹ fail 0`。

- [ ] **Step 7: 提交**

```bash
git add src/js/poster.js tests/engine.test.js
git commit -m "feat: quota warnings in rules panel and status line"
```

---

### Task 6: 规则面板里的配额表

**Files:**
- Modify: `src/js/poster.js`（`RULES_HTML`、`buildRulesHTML`、事件处理、新增 `quotaRowsHTML` / `quotaRowSumHTML` / `setQuotaDraft` / `refreshQuotaPanel`）
- Modify: `src/styles/poster.css`（`.quota-*`）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 5 的 `quotaPanelWarnText`、`quotaEnabled`；Task 1 的 `cleanQuotas`。
- Produces:
  - `quotaRowsHTML()` → 表格 `<tr>` 行的 HTML 字符串。
  - `quotaRowSumHTML(cid)` → 合计单元格 `<td>`。
  - `setQuotaDraft(cid, cat, raw)` → 合法时返回整数，否则 `null`；同步写 `state.quotas`。
  - `refreshQuotaPanel()` → 只更新合计与提示，不整体重绘。
  - DOM 约定：输入框 `data-quota-city` / `data-quota-cat`，合计格 `data-quota-sum`，提示 `#quotaWarn`，清空按钮 `#quotaClearBtn`。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js`：

```js
test('配额表生成 9 府 × 5 类输入框并带合计', () => {
  const app = loadApp().app;
  app.state.quotas = { yingtian: { 制作: 8, 农务: 2 } };
  const html = app.quotaRowsHTML();
  assert.equal((html.match(/data-quota-city="/g) || []).length, 45);
  assert.match(html, /data-quota-city="yingtian" data-quota-cat="制作" value="8"/);
  assert.match(html, /data-quota-sum="yingtian">10<\/td>/);
  assert.match(app.RULES_HTML, /<li data-rule="quota">/);
  assert.match(app.RULES_HTML, /id="quotaClearBtn"/);
});

test('setQuotaDraft 写入合法值，清掉非法值与空行', () => {
  const app = loadApp().app;
  assert.equal(app.setQuotaDraft('yingtian', '制作', '8'), 8);
  assert.deepEqual(plain(app.state.quotas), { yingtian: { 制作: 8 } });
  assert.equal(app.setQuotaDraft('yingtian', '制作', '0'), null);
  assert.deepEqual(plain(app.state.quotas), {});
  app.setQuotaDraft('suzhou', '理财', '3.9');
  assert.deepEqual(plain(app.state.quotas), { suzhou: { 理财: 3 } });
});

test('合计超过入住上限时标红', () => {
  const app = loadApp().app;
  app.state.cityCaps = { yingtian: 9 };
  app.state.quotas = { yingtian: { 制作: 8, 农务: 2 } };
  assert.match(app.quotaRowSumHTML('yingtian'), /is-over/);
  app.state.ruleChecked.caps = false;
  assert.doesNotMatch(app.quotaRowSumHTML('yingtian'), /is-over/);
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 3 个新测试失败；`ℹ pass 25`。

- [ ] **Step 3: 规则条目**

`RULES_HTML` 里 `data-rule="caps"` 那个 `<li>` 之后、`</ol>` 之前加入：

```html
      <li data-rule="quota"><i>4</i><b>天赋配额</b>：为各州府设定五类天赋各要几个人；填了 N 的格子重排后正好 N 人，留空 = 不限。名额由排在后面的规则决定谁来占；暂住的人物计入所在府的名额。
        <div class="quota-panel">
          <table class="quota-table"><thead><tr><th>州府</th><th>农务</th><th>建造</th><th>制作</th><th>理财</th><th>探险</th><th>合计</th></tr></thead><tbody></tbody></table>
          <div class="cap-foot"><span class="cap-hint quota-hint"></span><button type="button" class="cap-clear" id="quotaClearBtn">清空配额</button></div>
          <div class="quota-warn" id="quotaWarn"></div>
        </div>
      </li>
```

同一字符串里的规则提示 `其余规则按当前顺序依次比较。</div>` 改为：

```
其余规则（含天赋配额）按当前顺序依次比较。暂住的人物重排时固定在暂住的府。</div>
```

- [ ] **Step 4: 生成表格与写入草稿**

在 `capWarnText` 函数前面加入：

```js
function quotaRowSumHTML(cid) {
  const row = state.quotas[cid] || {};
  const sum = STAT_ATTRS.reduce((s, [cat]) => s + (row[cat] || 0), 0);
  const cap = capsEnabled(state.ruleChecked) ? Number(state.cityCaps[cid]) : NaN;
  const over = sum > 0 && Number.isFinite(cap) && cap >= 1 && sum > cap;
  return `<td class="quota-sum${over ? ' is-over' : ''}" data-quota-sum="${cid}">${sum || ''}</td>`;
}
function quotaRowsHTML() {
  return BASE_EIGHT_VOLS.map(c => `<tr><th scope="row">${esc(c.meta.short)}</th>${STAT_ATTRS.map(([cat]) => {
    const val = state.quotas[c.id] && state.quotas[c.id][cat] != null ? state.quotas[c.id][cat] : '';
    return `<td><input type="number" min="1" step="1" inputmode="numeric" placeholder="—" data-quota-city="${c.id}" data-quota-cat="${cat}" value="${val}" aria-label="${esc(c.meta.short)} ${cat}配额"></td>`;
  }).join('')}${quotaRowSumHTML(c.id)}</tr>`).join('');
}
// 写入一格草稿：合法返回整数，否则返回 null；整行都空时删掉该行
function setQuotaDraft(cid, cat, raw) {
  const text = String(raw == null ? '' : raw).trim();
  const n = parseInt(text, 10);
  const ok = text !== '' && Number.isFinite(n) && n >= 1;
  const row = Object.assign({}, state.quotas[cid]);
  if (ok) row[cat] = n; else delete row[cat];
  if (Object.keys(row).length) state.quotas[cid] = row; else delete state.quotas[cid];
  return ok ? n : null;
}
// 输入时只刷新合计与提示，不整体重绘，避免输入框失焦
function refreshQuotaPanel() {
  EIGHT_CITY_IDS.forEach(cid => {
    const cell = document.querySelector(`#rulesBody [data-quota-sum="${cid}"]`);
    if (!cell) return;
    const tmp = document.createElement('tbody');
    tmp.innerHTML = `<tr>${quotaRowSumHTML(cid)}</tr>`;
    const fresh = tmp.firstElementChild.firstElementChild;
    cell.className = fresh.className;
    cell.textContent = fresh.textContent;
  });
  const warn = $('#quotaWarn');
  if (warn) warn.textContent = quotaPanelWarnText();
  refreshRulesStatusLine();
}
```

- [ ] **Step 5: 渲染时填充**

`buildRulesHTML` 里 `if (id === 'caps') { ... }` 块之后加入：

```js
    if (id === 'quota') {
      const tbody = li.querySelector('.quota-table tbody');
      if (tbody) tbody.innerHTML = quotaRowsHTML();
      const hint = li.querySelector('.quota-hint');
      if (hint) hint.textContent = on ? '' : '未勾选：配额暂不生效，已填数值会保留';
      const warn = li.querySelector('.quota-warn');
      if (warn) warn.textContent = quotaPanelWarnText();
    }
```

- [ ] **Step 6: 事件处理**

`document.addEventListener('input', ev => {` 回调开头（`const capEl = ev.target.closest('[data-city-cap]');` 之前）加入：

```js
  const qCell = ev.target.closest('[data-quota-city]');
  if (qCell) {
    setQuotaDraft(qCell.dataset.quotaCity, qCell.dataset.quotaCat, qCell.value);
    refreshQuotaPanel();
    return;
  }
```

`document.addEventListener('change', ev => {` 回调开头加入：

```js
  const qCell = ev.target.closest('[data-quota-city]');
  if (qCell) {
    const n = setQuotaDraft(qCell.dataset.quotaCity, qCell.dataset.quotaCat, qCell.value);
    qCell.value = n == null ? '' : String(n);
    refreshQuotaPanel();
    return;
  }
```

`document.addEventListener('click', ev => {` 里 `const capClearBtn = ...` 那两行之后加入：

```js
  const quotaClearBtn = ev.target.closest('#quotaClearBtn');
  if (quotaClearBtn) { state.quotas = {}; renderRules(); return; }
```

- [ ] **Step 7: 样式**

`src/styles/poster.css` 末尾（`.cap-warn` 那行之后）加入：

```css

/* 天赋配额（规则条目内的表格） */
.quota-panel{margin:7px 0 2px;padding:8px 9px 6px;border:1px solid rgba(83,64,39,.14);border-radius:7px;background:rgba(250,244,230,.55)}
.quota-table{width:100%;border-collapse:collapse;font-family:var(--font-sans);font-size:11px;line-height:1.4}
.quota-table th,.quota-table td{padding:2px 3px;text-align:center}
.quota-table thead th{color:var(--muted);font-weight:600;font-size:10.5px;border-bottom:1px solid rgba(83,64,39,.18);padding-bottom:3px}
.quota-table tbody th{color:var(--ink2);font-weight:400;text-align:left;white-space:nowrap}
.quota-table td input{width:100%;min-width:0;box-sizing:border-box;border:1px solid rgba(83,64,39,.16);border-radius:5px;background:#fffdf7;font-size:11px;font-family:var(--font-sans);text-align:center;color:var(--ink);outline:none;padding:2px 3px}
.quota-table td input:focus{border-color:var(--cinnabar)}
.quota-table .quota-sum{color:var(--muted);font-variant-numeric:tabular-nums}
.quota-table .quota-sum.is-over{color:var(--cinnabar);font-weight:700}
.quota-warn{margin-top:4px;font-size:10.5px;color:var(--cinnabar);font-family:var(--font-sans);line-height:1.5}
```

- [ ] **Step 8: 跑测试与语法检查**

Run: `node --test tests/engine.test.js` 与 `node --check src/js/poster.js`
Expected: `ℹ pass 28`，`ℹ fail 0`。

- [ ] **Step 9: 提交**

```bash
git add src/js/poster.js src/styles/poster.css tests/engine.test.js
git commit -m "feat: talent quota table in the rules dialog"
```

---

### Task 7: 暂住在界面上生效

改暂住后立即重排、文案、「暂住」小标。

**Files:**
- Modify: `src/js/poster.js`（`setStay`、`figureHTML`、`renderStaySectionHTML` 的按钮、`renderDrawer` 的说明文字）
- Modify: `src/styles/poster.css`（`.stay-tag`）
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: `rebuildAppliedVolumes`、`customEightVols`。
- Produces: `figureHTML` 对「暂住且已按重排落在暂住的府」的人输出 `<i class="stay-tag">暂住</i>`；`setStay` 在规则已应用且显示自定义分卷时重建分卷。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/engine.test.js`：

```js
test('应用后改暂住，重建的分卷立即反映', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  applyLike(app);
  app.state.stays['钟馗'] = 'yingtian';
  app.rebuildAppliedVolumes();
  assert.equal(app.customEightVols.find(v => v.id === 'yingtian').figures.some(f => f.name === '钟馗'), true);
  assert.equal(app.customEightVols.find(v => v.id === 'suzhou').figures.some(f => f.name === '钟馗'), false);
});

test('暂住小标：暂住且落在暂住的府时显示', () => {
  const app = loadApp().app;
  const fig = { name: '李煜', x: 0, y: 0, sectionIndex: 0 };
  assert.doesNotMatch(app.figureHTML(fig, new Set()), /stay-tag/);
  app.state.stays['李煜'] = 'yingtian';
  assert.match(app.figureHTML(fig, new Set()), /<i class="stay-tag"/);
});
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `node --test tests/engine.test.js`
Expected: 「暂住小标」失败（没有 `stay-tag`）；「应用后改暂住…」通过（Task 2 之后暂住已是引擎输入）。`ℹ pass 29`。

- [ ] **Step 3: 改暂住后立即重排**

把 `setStay` 整个函数替换为：

```js
function setStay(name, destId) {
  if (!NODES[name] || state.mode !== 'eight') return;
  const origId = CITY_OF[name];
  if (!destId || destId === origId) delete state.stays[name];
  else state.stays[name] = destId;
  saveStays();
  // 规则已应用且显示的是自定义分卷时，暂住是重排的输入：立即重排，让其余名额重新补齐
  if (state.rulesApplied && customEightVols) {
    rebuildAppliedVolumes();
    applyMode('eight');
    if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
    saveView();
    renderTabs();
  }
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  const dest = destId ? CITY_BY_ID[destId] : null;
  toast(dest && destId !== origId ? `${name} 已暂住${dest.meta.name}（重排时固定在此府）` : `${name} 已取消暂住`);
}
```

- [ ] **Step 4: 人物卡小标与文案**

`figureHTML` 里：

```js
  const isOwned = state.owned.has(f.name);
```

后面加：

```js
  // 暂住且已按重排落在暂住的府（规则应用后是正常成员，不再出现在「暂住人物」区块）
  const isStay = !!state.stays[f.name] && state.stays[f.name] === CITY_OF[f.name];
```

`<div class="fig${isLived ? ' is-lived' : ''}${isOwned ? ' is-owned' : ''}"` 改为 `<div class="fig${isLived ? ' is-lived' : ''}${isOwned ? ' is-owned' : ''}${isStay ? ' is-stay' : ''}"`。

`<span class="fig-name">${esc(f.name)}${tier ? \`<i class="tier t-${esc(tier)}">${esc(tier)}</i>\` : ''}</span>` 改为在 `${tier ? ... : ''}` 之后、`</span>` 之前插入：

```
${isStay ? '<i class="stay-tag" title="手动暂住：重排时固定在此府，并占该府名额">暂住</i>' : ''}
```

`renderStaySectionHTML` 里 `title="取消暂住，回到原州府">移回原府</button>` 改为 `title="取消暂住，重排时不再固定">取消暂住</button>`。

`renderDrawer` 里 `'仅调整本地显示，不改动原始分配'` 改为 `'按规则重排时固定在此府，并占该府名额'`。

- [ ] **Step 5: 样式**

`src/styles/poster.css` 里 `.fig-name .tier.t-士{color:var(--jade)}` 那行之后加入：

```css
.fig-name .stay-tag{display:inline-block;margin-left:4px;padding:0 4px;border:1px solid rgba(162,119,47,.6);border-radius:999px;color:var(--gold);font-size:9px;font-family:var(--font-sans);font-style:normal;line-height:14px;vertical-align:1px}
```

- [ ] **Step 6: 跑测试**

Run: `node --test tests/engine.test.js` 与 `node --check src/js/poster.js`
Expected: `ℹ pass 30`，`ℹ fail 0`。

- [ ] **Step 7: 提交**

```bash
git add src/js/poster.js src/styles/poster.css tests/engine.test.js
git commit -m "feat: stays act as pins with live reassignment and a badge"
```

---

### Task 8: README 与最终验证

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

功能特性里这一行：

```markdown
- **九府分配规则**：13 条规则可勾选、拖拽排序，一键重排九府分卷；含已解锁州府与各府入住上限（取消勾选即暂停上限，数值保留）。
```

改为：

```markdown
- **九府分配规则**：14 条规则可勾选、拖拽排序，一键重排九府分卷；含已解锁州府、各府入住上限（取消勾选即暂停，数值保留）与天赋配额（为每府设定五类天赋各要几人，正好 N 人，谁来占由后面的规则决定）。
```

这一行：

```markdown
- **暂住州府**：把人物临时安排到其他州府，仅调整本地显示，不改动原始分配。
```

改为：

```markdown
- **暂住州府**：把人物安排到其他州府；按规则重排时固定在该府并占该府名额，其余名额自动补齐。
```

「本地开发」小节的编号列表末尾（第 3 条之后）加一条：

```markdown
4. 运行测试（只测分配引擎等纯逻辑，不参与构建，需 Node 18+）：

   ```bash
   node --test tests/engine.test.js
   ```
```

用 Read 工具打开 `README.md` 确认中文显示正常。

- [ ] **Step 2: 全量验证**

Run: `node --test tests/engine.test.js && node --check src/js/poster.js && python -I scripts/build.py --out "%TEMP%/jnrz-dist-check"`
（Git Bash 下用 `"$TEMP/jnrz-dist-check"`。）
Expected: `ℹ pass 30`、`ℹ fail 0`；语法检查无输出；构建输出 `built … 258 portraits referenced, all present`。

- [ ] **Step 3: 浏览器实际操作**

`python -m http.server 8765 --bind 127.0.0.1` 后打开 `http://127.0.0.1:8765/`，逐项确认：

1. 进「九府分卷」→「分配规则」：第 4 条是「天赋配额」，未勾选、表为空，提示「未勾选：配额暂不生效，已填数值会保留」。
2. 应天「制作」填 8，勾选配额，点「按当前规则重排」：状态行出现「天赋配额已满足」；应天府卷的「天赋统计」里制作正好 8 人；其余各府人数与重排前一致。
3. 重新打开规则：表格里仍是 8，没有提示。把应天「制作」改成 1 再应用：没有「超出」提示，状态行「天赋配额已满足」，应天府卷「天赋统计」里制作正好 1 人（鹿经纬）。
4. 应天五类都填 5（合计 25），再给应天填入住上限 20：合计 25 标红，提示「应天配额合计 25 人，超过入住上限 20 人。」
5. 取消勾选配额：条目变灰，数值保留，提示变为「未勾选…」；应用后各府恢复为不含配额的结果。
6. 在人物详情里把「李煜」暂住到宁波：规则已应用时，宁波府卷里他带「暂住」小标，应天府卷不再有他；应天「制作」仍是 8 人（名额被自动补齐）。
7. 点「取消暂住」：李煜回到按规则分到的府，小标消失。
8. 刷新页面：配额表、勾选状态、暂住都保留。
9. 「导入 / 导出」→ 导出 JSON，文本里含 `"quotas"` 与 `"appliedQuotas"`。

内置浏览器里 `cua.click` 可能不投递事件（页面被限流）；遇到时改用页面内 `element.click()` 触发。测完 `localStorage.clear()` 并关闭页面、停掉服务器。

- [ ] **Step 4: 提交**

```bash
git add README.md
git commit -m "docs: talent quota and stay semantics, test command"
```
