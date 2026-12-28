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
  'normalizeImportedRuleset', 'rebuildAppliedVolumes', 'saveRuleset', 'resetRulesDraft', 'figureHTML', 'clearLived', 'clearStays',
  'confirmDialog', 'closeConfirm', 'BUILDINGS', 'filterBuildings', 'buildingFiltersHTML', 'buildingCountText', 'buildingTableBodyHTML',
  'talentLines', 'splitTalentCondition',
  'MODES', 'MODE_BY_ID', 'ALL_CITY_BY_ID', 'isCityMode', 'viewModeFor', 'applyMode', 'cityStayInfo', 'overviewData',
  'PREF_CITY_IDS', 'EARLY_ORDER', 'EARLY_CHECKED', 'MID_ORDER', 'MID_CHECKED', 'RULE_CHECKED_DEFAULT',
  'applyPresetDraft', 'presetDraftName', 'ensureDefaultRuleset', 'quotaRowsHTML',
  'RULE_HARD_IDS', 'orderedRuleIds', 'reorderOrderedRules', 'onlyFilterData', 'onlyRelatedNames',
];
// 顶层 let / const 变量用 getter 取实时值
const GETTERS = ['customEightVols', 'RULES_HTML', 'CITY_OF', 'CITIES', 'CITY_BY_ID', 'buildingFilter'];

function stubElement() {
  return {
    addEventListener() {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    dataset: {},
    style: {},
    focus() {},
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
