const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, plain } = require('./load-app.js');

// 基线：默认府。默认规则集下「天赋建筑与特殊去重」「稀有建筑优先」开启，所以按限定修正
function boundCities(app, name) {
  const m = app.RULE_META;
  return (m.rare && m.rare[name]) || (m.rareAllowed && m.rareAllowed[name]) || m.allowed[name] || null;
}
function baseAssignment(app) {
  const out = {};
  for (const name of Object.keys(app.NODES)) {
    const eff = boundCities(app, name);
    let cid = app.BASE_CITY_OF[name];
    if (eff && eff.length && !eff.includes(cid)) cid = eff[0];
    out[name] = cid;
  }
  return out;
}
// 被天赋建筑绑死在某一个府的人数（这些人在重排时走不了）
function stuckCount(app, cid) {
  return Object.keys(app.NODES).filter(name => { const eff = boundCities(app, name); return !!eff && eff.length === 1 && eff[0] === cid; }).length;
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
  // 应天最终留下：2 个暂住的 + 被建筑绑死在应天的人
  const expect = 2 + stuckCount(app, 'yingtian');
  const vols = app.buildCustomEightVolumes(a);
  assert.equal(vols.find(v => v.id === 'yingtian').figures.length, expect);
  assert.equal(app.capOverflowInfo(vols, { yingtian: 1 }).over, expect - 1);
});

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

test('应用后的提示：未凑满', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 }, songjiang: { 理财: 99 } };
  applyLike(app);
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.match(app.quotaIssueText(eff, app.customEightVols), /未凑满：松江 理财 \d+\/99/);
  assert.doesNotMatch(app.quotaIssueText(eff, app.customEightVols), /应天 制作/);
  assert.match(app.computeRulesStatusText(), /天赋配额：1 处未凑满/);
});

test('暂住的人不占配额名额：配额只数按规则排进来的人', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 2 } };
  app.state.stays['李煜'] = 'yingtian';   // 李煜、苏轼都是制作
  app.state.stays['苏轼'] = 'yingtian';
  applyLike(app);
  const yingtian = app.customEightVols.find(v => v.id === 'yingtian').figures.map(f => f.name);
  const stayed = n => app.state.stays[n] === 'yingtian';
  const zuo = n => app.NODES[n].cats.includes('制作');
  assert.deepEqual(yingtian.filter(n => zuo(n) && !stayed(n)).length, 2);
  assert.deepEqual(yingtian.filter(n => zuo(n) && stayed(n)).length, 2);
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.equal(app.quotaIssueText(eff, app.customEightVols), '');
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
});

test('暂住占着入住上限：配额合计加上暂住超过上限时提示并标红', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.cityCaps = { yingtian: 10 };
  app.state.quotas = { yingtian: { 制作: 8, 农务: 2 } };   // 合计 10，正好等于上限
  assert.equal(app.quotaDraftWarnText(), '');
  assert.doesNotMatch(app.quotaRowSumHTML('yingtian'), /is-over/);
  app.state.stays['李煜'] = 'yingtian';
  app.state.stays['苏轼'] = 'yingtian';
  assert.equal(app.quotaDraftWarnText(), '应天配额合计 10 人、暂住 2 人，共 12 人，超过入住上限 10 人。');
  assert.match(app.quotaRowSumHTML('yingtian'), /is-over/);
});

test('配额全部满足时状态行显示「天赋配额已满足」，面板不再列问题', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  applyLike(app);
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
  assert.equal(app.quotaPanelWarnText(), '');
});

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

test('清空已入住：清掉入住标记和暂住并保存，已拥有保留', () => {
  const { app, store } = loadApp({ storage: {
    jnbj_lived_v1: JSON.stringify(['李煜', '钟馗']),
    jnbj_owned_v1: JSON.stringify(['李煜']),
    jnbj_stays_v1: JSON.stringify({ 钟馗: 'yingtian' }),
  } });
  app.state.onlyLived = true;
  assert.equal(app.clearLived(), 2);
  assert.equal(app.state.lived.size, 0);
  assert.equal(store.jnbj_lived_v1, '[]');
  assert.equal(store.jnbj_stays_v1, '{}');
  assert.equal(app.state.onlyLived, false);
  assert.deepEqual([...app.state.owned], ['李煜']);
  assert.deepEqual(plain(app.state.stays), {});
});

test('清空已入住：没有标记时返回 0', () => {
  const app = loadApp().app;
  assert.equal(app.clearLived(), 0);
});

test('清空后，已应用规则的分卷立即按「没有暂住」重排', () => {
  // 关掉一条规则，让规则集不是默认精调，这样会生成自定义分卷
  const setup = app => { app.state.ruleChecked.statue = false; app.state.lived.add('钟馗'); };
  const expected = loadApp().app;
  setup(expected);
  const city = expected.computeRuleAssignment()['钟馗'];
  const app = loadApp().app;
  setup(app);
  app.state.stays['钟馗'] = 'yingtian';
  applyLike(app);
  const inCity = cid => app.customEightVols.find(v => v.id === cid).figures.some(f => f.name === '钟馗');
  assert.equal(inCity('yingtian'), true);
  app.clearLived();
  assert.equal(inCity(city), true);
});

test('确认框：确定 resolve(true)，取消 resolve(false)', async () => {
  const app = loadApp().app;
  const p = app.confirmDialog({ title: '清空已入住', message: '将清空 2 位居民的入住标记。', okText: '清空' });
  assert.equal(app.state.confirm.message, '将清空 2 位居民的入住标记。');
  app.closeConfirm(false);
  assert.equal(await p, false);
  assert.equal(app.state.confirm, null);
  const q = app.confirmDialog({ title: '请确认', message: '继续吗？' });
  app.closeConfirm(true);
  assert.equal(await q, true);
});
