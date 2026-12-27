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
