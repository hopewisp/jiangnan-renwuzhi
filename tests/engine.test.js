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
