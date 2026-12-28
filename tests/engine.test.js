const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, plain } = require('./load-app.js');

// 基线：默认府。默认规则集下「天赋建筑与特殊去重」「稀有建筑优先」开启，所以按限定修正
function boundCities(app, name) {
  const m = app.RULE_META;
  const eff = (m.rare && m.rare[name]) || (m.rareAllowed && m.rareAllowed[name]) || m.allowed[name] || null;
  if (!eff || !eff.length) return null;
  // 「限定分配州府」排在建筑限定之前时，建筑限定里没有限定范围内的州府 → 放宽（不限制建筑）
  if (app.state.ruleChecked.unlocked && app.state.unlockedCities.length && !eff.some(c => app.state.unlockedCities.includes(c))) return null;
  return eff;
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

test('配额是最少：填 8 至少 8 个，多出来的人不被赶走', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;   // 非默认规则集，引擎会全盘迭代
  app.state.quotas = { yingtian: { 制作: 8 } };
  const c = catCounts(app, app.computeRuleAssignment(), '制作');
  assert.ok(c.yingtian >= 8, `应天制作 ${c.yingtian} 人，应不少于 8`);
  assert.equal(Object.values(c).reduce((s, n) => s + n, 0), 67);
});

test('名额已满后不再限制人数，只能留在本府的人也算数', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;
  app.state.quotas = { yingtian: { 制作: 1 } };   // 鹿经纬的天赋建筑只在应天
  const a = app.computeRuleAssignment();
  assert.equal(a['鹿经纬'], 'yingtian');
  assert.ok(catCounts(app, a, '制作').yingtian >= 1);
});

test('兼项的人同时算进两类名额', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  // 苏州的「制作」「探险」两格人数都包含钟馗（制作 + 探险）：两格都已满足，谁都不用动
  const base = baseAssignment(app);
  assert.equal(base['钟馗'], 'suzhou');
  assert.ok((app.NODES['钟馗'].cats || []).includes('制作') && (app.NODES['钟馗'].cats || []).includes('探险'));
  const count = cat => Object.keys(app.NODES).filter(n => base[n] === 'suzhou' && (app.NODES[n].cats || []).includes(cat)).length;
  app.state.quotas = { suzhou: { 制作: count('制作'), 探险: count('探险') } };
  assert.deepEqual(plain(app.computeRuleAssignment()), plain(base));
});

test('入住上限优先：挪人时先挪配额外的人，配额尽量保住', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleChecked.balance = true;
  app.state.quotas = { huizhou: { 农务: 9 } };   // 徽州默认 9 个农务、25 人
  app.state.cityCaps = { huizhou: 15 };
  const a = app.computeRuleAssignment();
  assert.ok(cityCounts(app, a).huizhou <= 15);
  assert.equal(catCounts(app, a, '农务').huizhou, 9);
});

test('上限已满的府也能满足配额：配额的人进来，与配额无关的人让位', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { huizhou: { 建造: 3 } };   // 默认布局下徽州没有建造类
  app.state.cityCaps = { huizhou: 25 };          // 默认正好 25 人
  applyLike(app);
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.ok(cityCounts(app, app.computeRuleAssignment()).huizhou <= 25);
  assert.equal(app.quotaIssueText(eff, app.customEightVols), '');
});

test('settleQuota：已满足的格子不补', () => {
  const app = loadApp().app;
  const assignment = { a: 'x', b: 'y', c: 'y' };
  const cellCount = { x: { 制作: 2 }, y: { 制作: 1 } };
  app.settleQuota({
    cityIds: ['x', 'y'], statAttrs: [['制作', '制作']], effQuotas: { x: { 制作: 2 }, y: { 制作: 1 } }, cellCount, assignment, names: ['a', 'b', 'c'],
    candidatesFor: () => ['x', 'y'], scoreFor: (name, cid) => (cid === 'y' ? [5] : [0]),
    movable: () => true, qCats: () => ['制作'],
    compare: (p, q) => Math.sign(p[0] - q[0]), zero: [0],
    applyMove: () => { throw new Error('两格都已满足，不应有人移动'); },
  });
  assert.deepEqual(plain(assignment), { a: 'x', b: 'y', c: 'y' });
});

test('settleQuota：补名额挑提升最大的人先补', () => {
  const app = loadApp().app;
  const assignment = { a: 'x', b: 'y', c: 'y', d: 'y' };
  const cellCount = { x: { 制作: 1 }, y: { 制作: 3 } };
  const gains = { b: { x: [0, 0, 1] }, c: { x: [0, 0, 5] }, d: { x: [0, -9, 0] } };
  app.settleQuota({
    cityIds: ['x', 'y'], statAttrs: [['制作', '制作']], effQuotas: { x: { 制作: 2 } }, cellCount, assignment, names: ['a', 'b', 'c', 'd'],
    candidatesFor: () => ['x', 'y'], scoreFor: (name, cid) => (cid === assignment[name] ? [0, 0, 0] : (gains[name][cid] || [0, 0, 0])),
    movable: () => true, qCats: () => ['制作'],
    compare: (p, q) => Math.sign(p[2] - q[2]), zero: [0, 0, 0],
    applyMove: (name, to) => { cellCount[assignment[name]].制作--; assignment[name] = to; cellCount[to].制作++; },
  });
  assert.deepEqual(plain(assignment), { a: 'x', b: 'y', c: 'x', d: 'y' });
  assert.equal(cellCount.x.制作, 2);
});

test('默认精调 + 配额：只补不足的格子，补够就停，其他人不动', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { huizhou: { 建造: 2 } };   // 默认布局下徽州没有建造类
  const base = baseAssignment(app);
  const a = app.computeRuleAssignment();
  const moved = Object.keys(base).filter(n => a[n] !== base[n]);
  assert.equal(moved.length, 2);
  moved.forEach(n => { assert.ok(app.NODES[n].cats.includes('建造'), `${n} 不是建造类`); assert.equal(a[n], 'huizhou'); });
  assert.equal(catCounts(app, a, '建造').huizhou, 2);
});

test('配额排在关系之后：挪过来会拆散关系的人不补进来', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.ruleOrder = app.state.ruleOrder.filter(id => id !== 'quota').concat('quota');
  app.state.quotas = { huizhou: { 建造: 4 } };
  const base = baseAssignment(app);
  const a = app.computeRuleAssignment();
  const neighbors = name => app.EDGES.filter(e => e.a === name || e.b === name).map(e => (e.a === name ? e.b : e.a));
  Object.keys(a).filter(n => a[n] !== base[n]).forEach(n => {
    assert.equal(neighbors(n).filter(o => base[o] === base[n]).length, 0, `${n} 的关系都在原府，不应为了配额被挪走`);
  });
  assert.ok(catCounts(app, a, '建造').huizhou <= 4);
  assert.ok(catCounts(app, a, '建造').huizhou >= 2);
});

test('名额已满算满足，不会再提示超出', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 1 } };   // 默认布局下应天有 13 个制作
  applyLike(app);
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.equal(app.quotaIssueText(eff, app.customEightVols), '');
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
});

test('填写时的提示：配额合计超过入住上限', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 农务: 5, 制作: 8, 理财: 2, 建造: 3, 探险: 7 } };   // 合计 25
  assert.equal(app.quotaDraftWarnText(), '');
  app.state.cityCaps = { yingtian: 20 };
  assert.equal(app.quotaDraftWarnText(), '应天配额合计 25 人，超过入住上限 20 人。');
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

test('暂住的人占配额名额：填 6 时 1 人暂住，只再补 1 人', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 理财: 6 } };   // 默认布局下应天有 4 个理财
  app.state.stays['金鲤'] = 'yingtian';           // 金鲤是理财，原在苏州
  applyLike(app);
  const yingtian = app.customEightVols.find(v => v.id === 'yingtian').figures.map(f => f.name);
  const stayed = n => app.state.stays[n] === 'yingtian';
  const cai = n => app.NODES[n].cats.includes('理财');
  assert.equal(yingtian.filter(n => cai(n)).length, 6);                        // 含暂住 1 人
  assert.equal(yingtian.filter(n => cai(n) && stayed(n)).length, 1);
  assert.equal(yingtian.filter(n => cai(n) && !stayed(n)).length, 5);           // 4 个原本就在应天 + 1 个补进来
  const eff = app.effectiveQuotas(app.state.appliedQuotas, app.state.appliedChecked);
  assert.equal(app.quotaIssueText(eff, app.customEightVols), '');
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
});

test('配额全部满足时状态行显示「天赋配额已满足」，面板不再列问题', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  applyLike(app);
  assert.match(app.computeRulesStatusText(), /天赋配额已满足/);
  assert.equal(app.quotaPanelWarnText(), '');
});

test('配额表生成 14 府 × 5 类输入框并带合计', () => {
  const app = loadApp().app;
  app.state.quotas = { yingtian: { 制作: 8, 农务: 2 } };
  const html = app.quotaRowsHTML();
  assert.equal((html.match(/data-quota-city="/g) || []).length, 70);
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

test('清空已入住：只清入住标记，暂住与已拥有保留', () => {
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
  assert.equal(store.jnbj_stays_v1, JSON.stringify({ 钟馗: 'yingtian' }));
});

test('清空已入住：没有标记时返回 0', () => {
  const app = loadApp().app;
  assert.equal(app.clearLived(), 0);
});

test('清空暂住：清掉全部暂住并保存，不改入住与已拥有', () => {
  const { app, store } = loadApp({ storage: {
    jnbj_lived_v1: JSON.stringify(['李煜']),
    jnbj_owned_v1: JSON.stringify(['李煜']),
    jnbj_stays_v1: JSON.stringify({ 钟馗: 'yingtian', 苏轼: 'yingtian' }),
  } });
  assert.equal(app.clearStays(), 2);
  assert.deepEqual(plain(app.state.stays), {});
  assert.equal(store.jnbj_stays_v1, '{}');
  assert.equal(app.state.lived.size, 1);
  assert.deepEqual([...app.state.owned], ['李煜']);
  assert.equal(app.clearStays(), 0);
});

test('清空暂住后，已应用规则的分卷立即按「没有暂住」重排', () => {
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
  assert.equal(app.clearStays(), 1);
  assert.equal(inCity(city), true);
  assert.deepEqual(plain(app.state.stays), {});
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

test('建筑表数据：全量 128 条，天赋点名 57 条带标记', () => {
  const app = loadApp().app;
  assert.equal(app.BUILDINGS.length, 128);
  assert.equal(app.BUILDINGS.filter(b => b.talent).length, 57);
  const cnt = {};
  app.BUILDINGS.forEach(b => { cnt[b.cat] = (cnt[b.cat] || 0) + 1; });
  assert.deepEqual(plain(cnt), { 农务: 25, 制作: 45, 商业: 44, 场所: 14 });
  const tong = app.BUILDINGS.find(b => b.name === '铜矿');
  assert.deepEqual(plain(tong), { cat: '农务', name: '铜矿', cities: ['苏州', '杭州', '徽州', '扬州', '绍兴', '宁波'], talent: false });
});

test('建筑筛选：按类别、按可用州府数（不超过 / 正好）', () => {
  const app = loadApp().app;
  const f = app.buildingFilter;
  f.cat = '农务'; f.op = 'any';
  assert.equal(app.filterBuildings().length, 25);
  f.cat = '场所';
  assert.equal(app.filterBuildings().length, 14);
  f.cat = 'all'; f.op = 'max'; f.n = 2;
  const le2 = app.filterBuildings();
  assert.equal(le2.length, app.BUILDINGS.filter(b => b.cities.length <= 2).length);
  assert.ok(le2.every(b => b.cities.length <= 2));
  assert.equal(le2.some(b => b.name === '铜矿'), false);
  f.op = 'eq'; f.n = 1;
  assert.ok(app.filterBuildings().every(b => b.cities.length === 1));
  f.cat = '农务'; f.n = 1;
  const eq = app.filterBuildings();
  assert.ok(eq.length > 0 && eq.every(b => b.cat === '农务' && b.cities.length === 1));
  // 没有结果
  f.cat = '场所'; f.op = 'eq'; f.n = 2;
  assert.equal(app.filterBuildings().length, 0);
  assert.match(app.buildingTableBodyHTML(), /bt-empty/);
});

test('建筑筛选：按可用州府（可与类别、可用州府数一起用）', () => {
  const app = loadApp().app;
  const f = app.buildingFilter;
  f.cat = 'all'; f.op = 'any'; f.city = '应天';
  const yt = app.filterBuildings();
  assert.equal(yt.length, app.BUILDINGS.filter(b => b.cities.includes('应天')).length);
  assert.ok(yt.every(b => b.cities.includes('应天')));
  f.city = '鸡鸣山';
  assert.deepEqual(plain(app.filterBuildings().map(b => b.name).sort()), ['步天观星', '星宿关卡', '码头（船运）'].sort());
  f.city = '松江'; f.cat = '农务'; f.op = 'max'; f.n = 2;
  const combo = app.filterBuildings();
  assert.ok(combo.length > 0);
  assert.ok(combo.every(b => b.cat === '农务' && b.cities.includes('松江') && b.cities.length <= 2));
  const filters = app.buildingFiltersHTML();
  assert.match(filters, /<select id="btCity"[^>]*>.*value="松江" selected/);
  f.cat = 'all'; f.op = 'any'; f.city = 'all';
});

test('建筑表渲染：天赋点名的带 ●，铜矿不带；计数与筛选一致', () => {
  const app = loadApp().app;
  const f = app.buildingFilter;
  f.cat = 'all'; f.op = 'any'; f.n = 2;
  const html = app.buildingTableBodyHTML();
  assert.match(html, /农田<span class="bt-mark"[^>]*>●<\/span>/);
  assert.match(html, /铜矿<\/td>/);
  assert.equal(app.buildingCountText(), '共 128 个建筑，当前显示 128 个');
  f.cat = '农务'; f.op = 'max'; f.n = 2;
  const n = app.filterBuildings().length;
  assert.equal(app.buildingCountText(), `共 128 个建筑，当前显示 ${n} 个`);
  const filters = app.buildingFiltersHTML();
  assert.match(filters, /class="bt-chip is-on" data-bt-cat="农务"/);
  assert.match(filters, /value="max" selected/);
});

test('天赋按条拆分：只有一个前提条件时合并成一行（含带逗号的条件）', () => {
  const app = loadApp().app;
  ['柯有樵', '鹿经纬', '段成式', '黄道婆', '丘阿芥'].forEach(n => {
    const html = app.talentLines(app.NODES[n].talentDesc, n);
    assert.doesNotMatch(html, /talent-idx/, `${n} 应显示为一行`);
  });
  ['钟馗', '道济', '干将', '莫邪', '徐达', '常柏君', '卫铄'].forEach(n => {
    const html = app.talentLines(app.NODES[n].talentDesc, n);
    assert.match(html, /talent-idx/, `${n} 有多个前提条件，应分条显示`);
  });
});

test('未凑满按草稿实时预估：改了配额还没应用也能提示', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 }, songjiang: { 理财: 99 } };
  applyLike(app);
  assert.match(app.quotaPanelWarnText(), /未凑满：松江 理财 \d+\/99/);
  // 草稿改动（未应用）：加一格凑不满的「徽州 制作 70」
  app.state.quotas = { yingtian: { 制作: 8 }, songjiang: { 理财: 99 }, huizhou: { 制作: 70 } };
  assert.equal(app.rulesDraftDirty(), true);
  const warn = app.quotaPanelWarnText();
  assert.match(warn, /徽州 制作 \d+\/70/);
  assert.match(warn, /松江 理财 \d+\/99/);
  // 草稿改成能凑满的（应天默认已有 15 个制作 ≥ 8）：未凑满消失
  app.state.quotas = { yingtian: { 制作: 8 } };
  assert.doesNotMatch(app.quotaPanelWarnText(), /未凑满/);
});

test('只看暂住：有暂住的人带 is-stay 类；清空暂住后退出只看暂住', () => {
  const app = loadApp().app;
  const fig = { name: '钟馗', x: 0, y: 0, sectionIndex: 0 };
  assert.doesNotMatch(app.figureHTML(fig, new Set()), /is-stay/);
  app.state.stays['钟馗'] = 'yingtian';   // 钟馗默认在苏州，暂住应天
  const html = app.figureHTML(fig, new Set());   // 全人物总卷：不带小标，但带 is-stay 供筛选
  assert.match(html, /class="fig[^"]* is-stay/);
  assert.doesNotMatch(html, /stay-tag/);
  app.state.onlyStay = true;
  assert.equal(app.clearStays(), 1);
  assert.equal(app.state.onlyStay, false);
});

test('三页结构：八府分卷 8 州府，其他地点 6 处，引擎仍覆盖 14 个地点', () => {
  const app = loadApp().app;
  assert.deepEqual(plain(app.MODES.map(m => m.id)), ['all', 'eight', 'other']);
  const eight = app.MODE_BY_ID.eight.volumes.map(v => v.id);
  const other = app.MODE_BY_ID.other.volumes.map(v => v.id);
  assert.deepEqual(plain(eight), ['yingtian', 'suzhou', 'hangzhou', 'songjiang', 'huizhou', 'yangzhou', 'shaoxing', 'ningbo']);
  assert.deepEqual(plain(other), ['jimingshan', 'jiangning', 'baixue', 'zongying', 'longgong', 'yezi']);
  assert.equal(app.MODE_BY_ID.other.label, '其他地点');
  assert.equal(app.BASE_EIGHT_VOLS.length, 14);
  assert.deepEqual(plain(app.EIGHT_CITY_IDS), plain(eight.concat(other)));
  assert.equal(app.BASE_EIGHT_VOLS.reduce((n, v) => n + v.figures.length, 0), 258);
  assert.equal(app.isCityMode('eight'), true);
  assert.equal(app.isCityMode('other'), true);
  assert.equal(app.isCityMode('all'), false);
});

test('旧视图兼容：八府分卷停在其他地点时自动落到其他地点页', () => {
  const app = loadApp().app;
  assert.equal(app.viewModeFor('eight', 'longgong'), 'other');
  assert.equal(app.viewModeFor('other', 'suzhou'), 'eight');
  assert.equal(app.viewModeFor('eight', 'suzhou'), 'eight');
  assert.equal(app.viewModeFor('other', 'jimingshan'), 'other');
  assert.equal(app.viewModeFor('all', 'all'), 'all');
  assert.equal(app.viewModeFor('nope', 'suzhou'), 'all');
});

test('其他地点页：页签只有 6 个地点，CITY_OF 仍含全部 14 个地点，暂住可跨页', () => {
  const app = loadApp().app;
  app.applyMode('other');
  assert.deepEqual(plain(app.CITIES.map(v => v.id)), ['jimingshan', 'jiangning', 'baixue', 'zongying', 'longgong', 'yezi']);
  assert.equal(Object.keys(app.CITY_OF).length, 258);
  assert.equal(app.CITY_OF['李煜'], 'yingtian');
  assert.equal(app.CITY_OF['龙女'], 'hangzhou');   // 默认分配只按 8 个州府：原属龙宫的龙女已并入杭州
  assert.equal(Object.keys(app.ALL_CITY_BY_ID).length, 14);
  assert.equal(app.ALL_CITY_BY_ID['longgong'].meta.name, '龙宫');
  // 应天的人暂住龙宫：在龙宫页的当前名单里能看到他（原属仍是应天）
  app.state.stays['李煜'] = 'longgong';
  const lg = app.CITY_BY_ID['longgong'];
  const info = app.cityStayInfo(lg);
  assert.equal(info.inNames.includes('李煜'), true);
  assert.equal(info.currentNames.includes('李煜'), true);
  assert.equal(app.CITY_OF['李煜'], 'yingtian');
  app.applyMode('eight');
  assert.equal(app.CITIES.length, 8);
  assert.equal(Object.keys(app.CITY_OF).length, 258);
});

test('分卷总览：14 地点、人数合计 258、已入住/已拥有/暂住与天赋统计', () => {
  const { app } = loadApp({ storage: {
    jnbj_lived_v1: JSON.stringify(['李煜', '钟馗']),
    jnbj_owned_v1: JSON.stringify(['李煜', '龙女']),
    jnbj_stays_v1: JSON.stringify({ 钟馗: 'yingtian' }),
  } });
  const data = app.overviewData();
  assert.equal(data.groups.length, 2);
  assert.deepEqual(plain(data.groups.map(g => g.label)), ['八府分卷', '其他地点']);
  const rows = data.groups.flatMap(g => g.rows);
  assert.equal(rows.length, 14);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(byId.yingtian.count, app.BASE_EIGHT_VOLS.find(v => v.id === 'yingtian').figures.length);
  // 默认分配只按 8 个州府：6 个其他地点默认都没有居民
  ['jimingshan', 'jiangning', 'baixue', 'zongying', 'longgong', 'yezi'].forEach(id => assert.equal(byId[id].count, 0, `${id} 默认应为 0 人`));
  assert.equal(data.groups[0].rows.reduce((sum, r) => sum + r.count, 0), 258);
  assert.equal(data.totals.count, 258);
  assert.equal(data.totals.lived, 2);
  assert.equal(data.totals.owned, 2);
  assert.equal(data.totals.stays, 1);
  assert.equal(byId.yingtian.stays, 1);
  // 天赋构成与该地点「天赋统计」口径一致：兼项各计一次
  const ytNames = app.BASE_EIGHT_VOLS.find(v => v.id === 'yingtian').figures.map(f => f.name);
  assert.equal(byId.yingtian.cats['制作'], ytNames.filter(n => (app.NODES[n].cats || []).includes('制作')).length);
  // 未设配额时没有缺口
  assert.ok(rows.every(r => r.under.length === 0));
});

test('分卷总览：配额缺口按当前生效配额对比当前分配结果', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 99 }, songjiang: { 理财: 1 } };
  const data = app.overviewData();
  const rows = Object.fromEntries(data.groups.flatMap(g => g.rows).map(r => [r.id, r]));
  assert.deepEqual(plain(rows.yingtian.under.map(x => [x.label, x.n])), [['制作', 99]]);
  assert.ok(rows.yingtian.under[0].actual < 99);
  assert.equal(rows.songjiang.under.length, 0);
  // 关闭配额规则后不再报告缺口
  app.state.ruleChecked.quota = false;
  const off = app.overviewData();
  assert.ok(off.groups.flatMap(g => g.rows).every(r => r.under.length === 0));
});

test('分卷总览：应用自定义重排后统计的是重排后的分配', () => {
  const app = loadApp().app;
  app.state.ruleChecked.quota = true;
  app.state.quotas = { yingtian: { 制作: 8 } };
  app.state.stays['钟馗'] = 'yingtian';
  applyLike(app);
  const data = app.overviewData();
  const yt = data.groups[0].rows.find(r => r.id === 'yingtian');
  assert.equal(data.custom, true);
  assert.equal(yt.count, app.customEightVols.find(v => v.id === 'yingtian').figures.length);
  assert.equal(yt.stays, 1);
  assert.equal(data.totals.count, 258);
});

// 规则草稿当前生效的非叠加规则（与 isCuratedRuleset 的 active 口径一致：排除 caps / quota 叠加项）
function activePriorityRules(app, order, checked) {
  const overlay = ['caps', 'quota'];
  return order.filter(id => {
    if (overlay.includes(id)) return false;
    if (id === 'unique') return true;
    if (id === 'building') return !!(checked.building || checked.rare || checked.toushi);
    return !!checked[id];
  });
}

test('预设整理：默认分配 / 初期开荒 / 中后期八府 的规则组合', () => {
  const app = loadApp().app;
  assert.deepEqual(plain(activePriorityRules(app, app.RULE_ORDER_DEFAULT, app.RULE_CHECKED_DEFAULT)), ['unique', 'unlocked', 'building', 'statue', 'specialty', 'relation', 'history']);
  assert.equal(app.RULE_CHECKED_DEFAULT.unlocked, true);
  assert.equal(app.isCuratedRuleset(app.RULE_ORDER_DEFAULT, app.RULE_CHECKED_DEFAULT), true);
  // 初期开荒：去掉雕像与地标，只勾应天 / 苏州
  assert.deepEqual(plain(activePriorityRules(app, app.EARLY_ORDER, app.EARLY_CHECKED)), ['unique', 'owned', 'unlocked', 'building', 'dev', 'relation', 'history']);
  assert.equal(app.EARLY_CHECKED.statue, false);
  assert.equal(app.EARLY_CHECKED.specialty, false);
  assert.equal(app.EARLY_CHECKED.quota, false);
  assert.equal(app.EARLY_CHECKED.balance, false);
  // 中后期八府：8 州府 + 关系排在均衡之前 + 配额开启
  assert.deepEqual(plain(activePriorityRules(app, app.MID_ORDER, app.MID_CHECKED)), ['unique', 'unlocked', 'building', 'relation', 'balance', 'statue', 'specialty', 'history']);
  assert.equal(app.MID_CHECKED.quota, true);
  assert.equal(app.MID_CHECKED.owned, false);
  assert.equal(app.MID_CHECKED.dev, false);
  assert.ok(app.MID_ORDER.indexOf('relation') < app.MID_ORDER.indexOf('balance'));
  assert.deepEqual(plain(app.PREF_CITY_IDS), ['yingtian', 'suzhou', 'hangzhou', 'songjiang', 'huizhou', 'yangzhou', 'shaoxing', 'ningbo']);
  // 引擎范围保持 14 个地点：配额表仍是 14 行 × 5 类
  assert.equal((app.quotaRowsHTML().match(/<tr>/g) || []).length, 14);
});

test('预设按钮：填入草稿并可识别当前预设，不改上限 / 配额数值', () => {
  const app = loadApp().app;
  assert.equal(app.presetDraftName(), 'default');
  app.state.cityCaps = { yingtian: 50 };
  app.state.quotas = { yingtian: { 制作: 3 } };
  app.applyPresetDraft('early');
  assert.equal(app.presetDraftName(), 'early');
  assert.deepEqual(plain(app.state.unlockedCities), ['yingtian', 'suzhou']);
  assert.equal(app.state.ruleChecked.owned, true);
  assert.equal(app.state.ruleChecked.statue, false);
  app.applyPresetDraft('mid');
  assert.equal(app.presetDraftName(), 'mid');
  assert.deepEqual(plain(app.state.unlockedCities), plain(app.PREF_CITY_IDS));
  assert.equal(app.state.ruleChecked.quota, true);
  assert.equal(app.state.ruleChecked.balance, true);
  assert.equal(app.state.ruleChecked.owned, false);
  // 已填的上限 / 配额数值保留
  assert.deepEqual(plain(app.state.cityCaps), { yingtian: 50 });
  assert.deepEqual(plain(app.state.quotas), { yingtian: { 制作: 3 } });
  app.applyPresetDraft('default');
  assert.equal(app.presetDraftName(), 'default');
  assert.equal(app.state.ruleChecked.quota, false);
  assert.equal(app.state.ruleChecked.unlocked, true);
  assert.deepEqual(plain(app.state.unlockedCities), plain(app.PREF_CITY_IDS));
  // 改动任意一项后不再匹配预设
  app.state.ruleChecked.statue = false;
  assert.equal(app.presetDraftName(), null);
});

test('中后期八府预设：已解锁只勾 8 个州府，重排后 258 人全部落在 8 州府', () => {
  const app = loadApp().app;
  app.applyPresetDraft('mid');
  applyLike(app);
  const pref = new Set(app.PREF_CITY_IDS);
  let inPref = 0, outside = 0;
  app.BASE_EIGHT_VOLS.forEach(base => {
    const vol = app.customEightVols.find(v => v.id === base.id);
    const n = vol.figures.length;
    if (pref.has(base.id)) inPref += n; else outside += n;
  });
  assert.equal(inPref, 258);
  assert.equal(outside, 0);
});

test('全部规则取消勾选：只剩唯一归属，所有人按默认归属原地不动，暂住仍固定', () => {
  const app = loadApp().app;
  Object.keys(app.state.ruleChecked).forEach(k => { app.state.ruleChecked[k] = k === 'unique'; });
  const asg = plain(app.computeRuleAssignment());
  for (const n of Object.keys(app.NODES)) assert.equal(asg[n], app.BASE_CITY_OF[n], `${n} 应留在默认归属`);
  app.state.stays['钟馗'] = 'yingtian';
  const asg2 = plain(app.computeRuleAssignment());
  assert.equal(asg2['钟馗'], 'yingtian');
  assert.equal(asg2['李煜'], app.BASE_CITY_OF['李煜']);
});

test('全部规则取消勾选时点「按当前规则重排」：自动切回默认分配预设并勾选其规则', () => {
  const app = loadApp().app;
  // 先模拟用户此前的草稿：全部取消勾选，且填过上限 / 配额（未勾选时不生效）
  app.state.ruleOrder = ['unique','owned','unlocked','quota','building','dev','balance','statue','specialty','relation','history','caps'];
  Object.keys(app.state.ruleChecked).forEach(k => { app.state.ruleChecked[k] = k === 'unique'; });
  app.state.cityCaps = { yingtian: 50 };
  app.state.quotas = { yingtian: { 制作: 3 } };
  assert.equal(app.presetDraftName(), null);
  assert.equal(app.ensureDefaultRuleset(), true);
  // 勾选切回默认分配预设，预设可识别
  assert.equal(app.presetDraftName(), 'default');
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), true);
  const active = app.state.ruleOrder.filter(id => {
    if (id === 'unique') return true;
    if (id === 'building') return !!(app.state.ruleChecked.building || app.state.ruleChecked.rare || app.state.ruleChecked.toushi);
    if (id === 'caps' || id === 'quota') return false;
    return !!app.state.ruleChecked[id];
  });
  assert.deepEqual(plain(active), ['unique', 'unlocked', 'building', 'statue', 'specialty', 'relation', 'history']);
  // 已填但未生效的上限 / 配额数值清掉，避免默认预设里勾着的「各府入住上限」突然生效
  assert.deepEqual(plain(app.state.cityCaps), {});
  assert.deepEqual(plain(app.state.quotas), {});
  assert.deepEqual(plain(app.state.unlockedCities), plain(app.PREF_CITY_IDS));
  // 只要还勾着一条可选规则，就不自动改草稿
  app.state.ruleChecked = Object.assign({}, app.state.ruleChecked, { owned: true });
  app.state.cityCaps = { suzhou: 20 };
  assert.equal(app.ensureDefaultRuleset(), false);
  assert.equal(app.state.ruleChecked.owned, true);
  assert.deepEqual(plain(app.state.cityCaps), { suzhou: 20 });
});

test('规则分组：不受排序影响的规则统一放「必选与硬性条件」，其余按预设固定顺序编号', () => {
  const app = loadApp().app;
  // 硬性条件：必选 + 仅按已拥有 + 已解锁州府 + 天赋建筑与特殊去重 + 各府入住上限（固定顺序）
  assert.deepEqual(plain(app.RULE_HARD_IDS), ['unique', 'owned', 'unlocked', 'building', 'caps']);
  // 有序规则按 state.ruleOrder 排列（默认分配）
  assert.deepEqual(plain(app.orderedRuleIds()), ['quota', 'dev', 'balance', 'statue', 'specialty', 'relation', 'history']);
  // 初期开荒：relation 在 specialty 前
  app.applyPresetDraft('early');
  assert.deepEqual(plain(app.orderedRuleIds()), ['quota', 'dev', 'balance', 'statue', 'relation', 'specialty', 'history']);
  // 中后期八府：relation 在 balance 前
  app.applyPresetDraft('mid');
  assert.deepEqual(plain(app.orderedRuleIds()), ['quota', 'dev', 'relation', 'balance', 'statue', 'specialty', 'history']);
  // 硬性条件与有序规则互不重叠、合起来覆盖全部 12 条规则
  const all = app.RULE_HARD_IDS.concat(app.orderedRuleIds());
  assert.equal(new Set(all).size, 12);
  assert.deepEqual(plain(all.slice().sort()), ['balance', 'building', 'caps', 'dev', 'history', 'owned', 'quota', 'relation', 'specialty', 'statue', 'unlocked', 'unique'].sort());
  // 拖动排序只用于有序规则：硬性规则不能被拖动重排
  assert.equal(app.reorderOrderedRules('unlocked', 'statue', true), false);
  assert.equal(app.reorderOrderedRules('unique', 'statue', true), false);
});


test('默认分配只按 8 个州府：258 人全在 8 州府，其他 6 个地点默认空', () => {
  const app = loadApp().app;
  const pref = new Set(app.PREF_CITY_IDS);
  let inPref = 0, outside = 0;
  app.BASE_EIGHT_VOLS.forEach(v => { if (pref.has(v.id)) inPref += v.figures.length; else outside += v.figures.length; });
  assert.equal(inPref, 258);
  assert.equal(outside, 0);
  const asg = plain(app.computeRuleAssignment());
  assert.equal(Object.values(asg).every(c => pref.has(c)), true);
  // 原来在其他地点的 15 位居民已并入 8 州府
  assert.equal(app.BASE_CITY_OF['龙女'], 'hangzhou');
  assert.equal(app.BASE_CITY_OF['汤姑'], 'suzhou');
  assert.equal(app.BASE_CITY_OF['包拯'], 'ningbo');
  // 默认分配预设勾选「限定分配州府」且只勾 8 个州府
  assert.equal(app.state.ruleChecked.unlocked, true);
  assert.deepEqual(plain(app.state.unlockedCities), plain(app.PREF_CITY_IDS));
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), true);
  // 规则名改为「限定分配州府」
  assert.match(app.RULES_HTML, /<b>限定分配州府<\/b>/);
  assert.doesNotMatch(app.RULES_HTML, /已解锁州府/);
});

test('限定分配州府：勾选后只在勾选的地点分配，取消勾选不限制；旧默认精调存档自动迁移', () => {
  // 只勾 2 个州府：全员只落在应天 / 苏州
  const app = loadApp().app;
  app.state.unlockedCities = ['yingtian', 'suzhou'];
  const asg = plain(app.computeRuleAssignment());
  assert.ok(Object.values(asg).every(c => c === 'yingtian' || c === 'suzhou'));
  // 改过限定列表后不再是默认精调
  assert.equal(app.isCuratedRuleset(app.state.ruleOrder, app.state.ruleChecked), false);
  // 取消勾选「限定分配州府」：不限制，建筑限定在鸡鸣山的人回到其他地点
  const b = loadApp().app;
  b.state.ruleChecked.unlocked = false;
  const asg2 = plain(b.computeRuleAssignment());
  assert.equal(asg2['郭天问'], 'jimingshan');
  assert.equal(asg2['红鸾'], 'jimingshan');
  assert.equal(b.isCuratedRuleset(b.state.ruleOrder, b.state.ruleChecked), false);
  // 旧版（v3）默认精调存档：unlocked 未勾 → 自动迁移为勾上并限定 8 个州府
  const oldChecked = {unique:true, owned:false, unlocked:false, quota:false, building:true, rare:true, toushi:true, dev:false, balance:false, statue:true, specialty:true, relation:true, history:true, caps:true};
  const { app: legacy } = loadApp({ storage: { jnbj_ruleset_v1: JSON.stringify({ version: 3, order: app.RULE_ORDER_DEFAULT, checked: oldChecked, unlocked: ['yingtian','suzhou'], caps: {}, quotas: {}, applied: false }) } });
  assert.equal(legacy.state.ruleChecked.unlocked, true);
  assert.deepEqual(plain(legacy.state.unlockedCities), plain(legacy.PREF_CITY_IDS));
  assert.equal(legacy.presetDraftName(), 'default');
  assert.equal(legacy.isCuratedRuleset(legacy.state.ruleOrder, legacy.state.ruleChecked), true);
});

test('有序规则可拖动排序：只调整有序规则的相对顺序，硬性条件槽位不动', () => {
  const app = loadApp().app;
  const before = plain(app.state.ruleOrder);
  // 默认有序：quota, dev, balance, statue, specialty, relation, history；把 relation 拖到 specialty 前
  assert.equal(app.reorderOrderedRules('relation', 'specialty', true), true);
  assert.deepEqual(plain(app.orderedRuleIds()), ['quota', 'dev', 'balance', 'statue', 'relation', 'specialty', 'history']);
  // 硬性规则在 state.ruleOrder 里的槽位与相互顺序不变
  const hardPos = o => o.map((id, i) => [id, i]).filter(([id]) => app.RULE_HARD_IDS.includes(id));
  assert.deepEqual(plain(hardPos(app.state.ruleOrder)), plain(hardPos(before)));
  assert.equal(app.presetDraftName(), null);
  // 拖到末尾
  app.applyPresetDraft('mid');
  app.reorderOrderedRules('relation', null, false);
  assert.deepEqual(plain(app.orderedRuleIds()), ['quota', 'dev', 'balance', 'statue', 'specialty', 'history', 'relation']);
  // 拖到最前（放在 quota 前）
  app.reorderOrderedRules('history', 'quota', true);
  assert.deepEqual(plain(app.orderedRuleIds()), ['history', 'quota', 'dev', 'balance', 'statue', 'specialty', 'relation']);
});

test('只看筛选面板：当前选中地点的关系群分组，全部人物 + 匹配者高亮标记', () => {
  const app = loadApp({ storage: {
    jnbj_lived_v1: JSON.stringify(['李煜', '小蛮']),
    jnbj_owned_v1: JSON.stringify(['李煜']),
    jnbj_stays_v1: JSON.stringify({ 钟馗: 'yingtian' }),
  } }).app;
  // 全人物总卷不显示
  app.state.onlyLived = true;
  assert.equal(app.onlyFilterData(), null);
  app.applyMode('eight');
  app.state.cityId = 'yingtian';
  const ytVol = app.CITY_BY_ID['yingtian'];
  const d1 = app.onlyFilterData();
  assert.equal(d1.city.id, 'yingtian');
  assert.deepEqual(plain(d1.active), ['lived']);
  // 分组 = 应天府自己的关系群（按 section 顺序）+ 末尾暂住人物组
  assert.deepEqual(plain(d1.groups.map(g => g.label)).slice(0, ytVol.sections.length), plain(ytVol.sections.map(s => s.label)));
  // 每组列出全部人物；on = 是否已入住
  const flat = d1.groups.flatMap(g => g.people);
  assert.equal(flat.find(p => p.name === '李煜').on, true);
  assert.equal(flat.find(p => p.name === '白居易').on, false);
  assert.equal(d1.total, app.cityStayInfo(ytVol).currentNames.length);
  assert.equal(d1.matched, 1); // 应天府里已入住的只有李煜（小蛮在绍兴）
  // 暂住人物组：钟馗暂住应天（未标已入住 → off）
  const stayGroup = d1.groups.find(g => g.label === '暂住人物');
  assert.ok(stayGroup && stayGroup.people.some(p => p.name === '钟馗' && p.on === false));
  // 切到苏州府：只展示苏州府的关系群
  app.state.cityId = 'suzhou';
  const d2 = app.onlyFilterData();
  assert.equal(d2.city.id, 'suzhou');
  assert.deepEqual(plain(d2.groups.map(g => g.label)).slice(0, app.CITY_BY_ID['suzhou'].sections.length), plain(app.CITY_BY_ID['suzhou'].sections.map(s => s.label)));
  // 只看已拥有：组内只有李煜 on
  app.state.cityId = 'yingtian';
  app.state.onlyLived = false;
  app.state.onlyOwned = true;
  const d3 = app.onlyFilterData();
  assert.deepEqual(plain(d3.groups.flatMap(g => g.people).filter(p => p.on).map(p => p.name)), ['李煜']);
  // 只看暂住：应天府里只有暂住来的钟馗 on
  app.state.onlyOwned = false;
  app.state.onlyStay = true;
  const d4 = app.onlyFilterData();
  assert.deepEqual(plain(d4.groups.flatMap(g => g.people).filter(p => p.on).map(p => p.name)), ['钟馗']);
  // 其他地点页：龙宫默认没有居民 → 分组为空、人数 0
  app.applyMode('other');
  app.state.cityId = 'longgong';
  app.state.onlyStay = false;
  app.state.onlyOwned = true;
  const d5 = app.onlyFilterData();
  assert.equal(d5.city.id, 'longgong');
  assert.equal(d5.total, 0);
  assert.equal(d5.matched, 0);
  // 李煜暂住龙宫后出现在龙宫的「暂住人物」组
  app.state.stays['李煜'] = 'longgong';
  const d6 = app.onlyFilterData();
  assert.deepEqual(plain(d6.groups.map(g => g.label)), ['暂住人物']);
  assert.deepEqual(plain(d6.groups[0].people), [{ name: '李煜', on: true }]);
});

test('只看筛选面板悬停聚焦：只保留该人物与相关人物', () => {
  const app = loadApp().app;
  app.applyMode('eight');
  app.state.cityId = 'yingtian';
  app.state.onlyOwned = true;
  const present = new Set(app.onlyFilterData().groups.flatMap(g => g.people.map(p => p.name)));
  const expected = new Set(['白居易']);
  app.EDGES.forEach(e => {
    if (e.a === '白居易' && present.has(e.b)) expected.add(e.b);
    if (e.b === '白居易' && present.has(e.a)) expected.add(e.a);
  });
  const rel = plain([...app.onlyRelatedNames('白居易')]);
  assert.ok(rel.length > 1, '白居易在应天府应有相关人物');
  assert.deepEqual(rel.slice().sort(), plain([...expected]).sort());
  // 应天府内没有同城关系的人只返回自己
  const solo = [...present].find(n => !app.EDGES.some(e => (e.a === n || e.b === n) && present.has(e.a === n ? e.b : e.a)));
  if (solo) assert.deepEqual(plain([...app.onlyRelatedNames(solo)]), [solo]);
});

test('建筑表补齐其他地点：六区域建筑与投食槽信息', () => {
  const app = loadApp().app;
  const f = app.buildingFilter;
  f.cat = 'all'; f.op = 'any'; f.n = 2;
  const countFor = city => { f.city = city; return app.filterBuildings().length; };
  // 江宁县 21、白雪镇 24、棕影岛 12、龙宫 14、椰子岛 12 个 xlsx 建筑，再加各自的投食槽
  assert.equal(countFor('江宁县'), 22);
  assert.equal(countFor('白雪镇'), 25);
  assert.equal(countFor('棕影岛'), 13);
  assert.equal(countFor('龙宫'), 15);
  assert.equal(countFor('椰子岛'), 13);
  assert.equal(countFor('鸡鸣山'), 3);
  f.city = '江宁县';
  assert.match(app.buildingCountText(), /共 128 个建筑，当前显示 22 个/);
  // 投食槽：8 州府 + 江宁县、白雪镇、棕影岛、龙宫、椰子岛（不含鸡鸣山）
  const ts = app.BUILDINGS.find(b => b.name === '投食槽');
  assert.deepEqual(plain(ts.cities), ['应天', '苏州', '杭州', '松江', '徽州', '扬州', '绍兴', '宁波', '江宁县', '白雪镇', '棕影岛', '龙宫', '椰子岛']);
  // 其他例子：木炭店/家具铺/成衣店/寿材店 五处都有；竹林新增龙宫；海月池塘新增白雪镇
  ['木炭店', '家具铺', '成衣店', '寿材店'].forEach(n => {
    const row = app.BUILDINGS.find(b => b.name === n);
    ['江宁县', '白雪镇', '棕影岛', '龙宫', '椰子岛'].forEach(c => assert.ok(row.cities.includes(c), `${n} 应含 ${c}`));
  });
  assert.ok(app.BUILDINGS.find(b => b.name === '竹林').cities.includes('龙宫'));
  assert.ok(app.BUILDINGS.find(b => b.name === '海月池塘').cities.includes('白雪镇'));
  // 总数与天赋标记不变
  assert.equal(app.BUILDINGS.length, 128);
  assert.equal(app.BUILDINGS.filter(b => b.talent).length, 57);
  f.city = 'all';
});
