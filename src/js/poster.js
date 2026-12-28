/* 江南百景图 · 八府人物志 · 长卷海报版 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* 立绘根路径由 index.html 注入（开发时为 public/，构建后与页面同级），数据中只保存相对路径 */
const ASSET_BASE = window.ASSET_BASE || '';
const imgSrc = n => (n && n.img) ? ASSET_BASE + n.img : '';

const NAME_RE = new RegExp('(' + Object.keys(DATA.nodes).sort((a, b) => b.length - a.length).join('|') + ')', 'g');
function highlightNames(text) {
  const s = String(text || '');
  let out = '', last = 0, m;
  NAME_RE.lastIndex = 0;
  while ((m = NAME_RE.exec(s))) {
    out += esc(s.slice(last, m.index));
    out += `<mark class="talent-name">${esc(m[1])}</mark>`;
    last = m.index + m[1].length;
  }
  out += esc(s.slice(last));
  return out;
}

const MODES = DATA.modes;
const MODE_BY_ID = Object.fromEntries(MODES.map(m => [m.id, m]));
const NODES = DATA.nodes;
const LORE = window.LORE || {};
const EDGES = DATA.edges;
const EDGE_BY_ID = Object.fromEntries(EDGES.map(e => [e.id, e]));
// 城市页：八府分卷（8 个州府）+ 其他地点（6 个地点），规则、配额、上限、暂住统一覆盖这两页的 14 个地点
const BASE_CITY_VOLS = [].concat(
  (MODE_BY_ID.eight && MODE_BY_ID.eight.volumes) || [],
  (MODE_BY_ID.other && MODE_BY_ID.other.volumes) || []
);
const OTHER_CITY_IDS = new Set(((MODE_BY_ID.other && MODE_BY_ID.other.volumes) || []).map(c => c.id));
function isCityMode(modeId) { return modeId === 'eight' || modeId === 'other'; }
let CITIES = BASE_CITY_VOLS.length ? BASE_CITY_VOLS : MODES[0].volumes;
let CITY_BY_ID = Object.fromEntries(CITIES.map(c => [c.id, c]));
let CITY_OF = {};
const NODE_EDGES = {};
CITIES.forEach(c => c.figures.forEach(f => { CITY_OF[f.name] = c.id; }));
EDGES.forEach(e => {
  (NODE_EDGES[e.a] = NODE_EDGES[e.a] || []).push(e);
  (NODE_EDGES[e.b] = NODE_EDGES[e.b] || []).push(e);
});
const RULE_META = window.RULE_META || {allowed:{}, statueCities:{}, toushi:[]};
// 8 个州府（应天…宁波），不含鸡鸣山与江宁县等 5 处其他地点：默认分配与中后期八府的「限定分配州府」默认列表
const PREF_CITY_IDS = ((MODE_BY_ID.eight && MODE_BY_ID.eight.volumes) || []).map(c => c.id);
// 默认精调：限定分配州府只勾 8 个州府 + 建筑 / 雕像 / 特色 / 关系 / 历史
const CURATED_ORDER = ['unique','unlocked','building','statue','specialty','relation','history'];
const CURATED_CHECKED = {unique:true, owned:false, unlocked:true, caps:true, quota:false, building:true, rare:true, toushi:true, dev:false, balance:false, statue:true, specialty:true, relation:true, history:true};
// quota 排在天赋规则之前：最少人数默认先被保证，谁来补由后面的规则决定
const RULE_ORDER_DEFAULT = ['unique','owned','unlocked','quota','building','dev','balance','statue','specialty','relation','history','caps'];
const RULE_CHECK_IDS = RULE_ORDER_DEFAULT.concat(['rare','toushi']);
const RULE_CHECKED_DEFAULT = Object.assign({}, CURATED_CHECKED);
const EARLY_ORDER = ['unique','owned','unlocked','quota','building','dev','balance','statue','relation','specialty','history','caps'];
// 初期开荒：只排已拥有、只开应天/苏州，靠开荒发展优先集中发展；不勾「雕像与地标优先」
const EARLY_CHECKED = {unique:true, owned:true, unlocked:true, caps:true, quota:false, building:true, rare:true, toushi:true, dev:true, balance:false, statue:false, relation:true, specialty:false, history:true};
const DEFAULT_UNLOCKED = ['yingtian','suzhou'];   // 初期开荒预设的默认「限定分配州府」
// 中后期八府：关系排在均衡之前（均衡只调整无关系可牵引的人）；配额与上限默认开启，不填数值即不限
const MID_ORDER = ['unique','owned','unlocked','quota','building','dev','relation','balance','statue','specialty','history','caps'];
const MID_CHECKED = {unique:true, owned:false, unlocked:true, caps:true, quota:true, building:true, rare:true, toushi:true, dev:false, balance:true, statue:true, specialty:true, relation:true, history:true};
// 不受排序影响的规则：勾选即生效，面板上与必选的「唯一归属」一起集中在「必选与硬性条件」区
const RULE_HARD_IDS = ['unique','owned','unlocked','building','caps'];
// 其余规则按 state.ruleOrder 的顺序依次比较（可在面板上拖动调整；硬性条件不参与排序）
function orderedRuleIds() {
  return state.ruleOrder.filter(id => !RULE_HARD_IDS.includes(id));
}
// 拖拽排序：只调整有序规则的相对顺序并写回它们原来在 state.ruleOrder 里的槽位，硬性条件的位置不动
function reorderOrderedRules(movedId, overId, before) {
  if (!movedId || !state.ruleOrder.includes(movedId) || RULE_HARD_IDS.includes(movedId)) return false;
  const seq = state.ruleOrder.filter(id => !RULE_HARD_IDS.includes(id) && id !== movedId);
  let idx = seq.length;
  if (overId && seq.includes(overId)) {
    const oi = seq.indexOf(overId);
    idx = before ? oi : oi + 1;
  }
  idx = Math.max(0, Math.min(idx, seq.length));
  seq.splice(idx, 0, movedId);
  let k = 0;
  state.ruleOrder = state.ruleOrder.map(id => RULE_HARD_IDS.includes(id) ? id : seq[k++]);
  return true;
}
function legacyRuleChecked(id, src, oldVer) {
  if (src && typeof src[id] === 'boolean') return src[id];
  // 入住上限在可以勾选之前始终生效，旧数据里没有它的勾选状态，按已勾选处理
  if (id === 'caps') return true;
  if (id === 'rare' || id === 'toushi') {
    if (src && typeof src.building === 'boolean') return src.building;
    return !!CURATED_CHECKED[id];
  }
  return oldVer ? false : !!RULE_CHECKED_DEFAULT[id];
}
// 旧版（v<4）默认精调把「限定分配州府」留空未勾选：迁移时按新版默认（只勾 8 个州府）处理
function legacyDefaultChecked(c) {
  return !!c && typeof c === 'object' && c.unlocked === false &&
    RULE_CHECK_IDS.every(id => id === 'unlocked' || !!c[id] === !!CURATED_CHECKED[id]);
}
function normalizeRuleOrder(arr) {
  // 只认已知规则，重复的只留第一个（重复项会让同一个条目被渲染两次）
  const a = [];
  (Array.isArray(arr) ? arr : []).forEach(id => { if (RULE_ORDER_DEFAULT.includes(id) && !a.includes(id)) a.push(id); });
  // 缺失的规则插到默认位置，而不是一律追加到末尾：老数据的顺序才不会无故变成「已改动」
  RULE_ORDER_DEFAULT.forEach((id, i) => { if (!a.includes(id)) a.splice(Math.min(i, a.length), 0, id); });
  return a;
}
const RULE_NAMES = {unique:'唯一归属', owned:'仅按已拥有分配', unlocked:'限定分配州府', building:'天赋建筑与特殊去重', rare:'稀有建筑优先', toushi:'投食槽类特殊去重', dev:'开荒发展优先', balance:'州府均衡与人才补缺', statue:'雕像与地标优先', specialty:'州府特色优先', relation:'人物关系尽量同府', history:'历史与故事补齐', caps:'各府入住上限', quota:'天赋配额'};
// 天赋类别：配额表与各府「天赋统计」共用同一套归类
const STAT_ATTRS = [['农务','农务'],['建造','建造'],['制作','制作'],['理财','理财'],['探险','探险']];
const STAT_EXTRA = [['通用','通用'],['特殊','特殊']];
const QUOTA_CATS = new Set(STAT_ATTRS.map(([cat]) => cat));
function isRuleEnabled(checked, id) {
  if (!checked) return false;
  if (id === 'building') return !!(checked.building || checked.rare || checked.toushi);
  return !!checked[id];
}
const RULESET_KEY = 'jnbj_ruleset_v1';
const BASE_EIGHT_VOLS = BASE_CITY_VOLS;
const EIGHT_CITY_IDS = BASE_EIGHT_VOLS.map(c => c.id);
const RULE_CITY_SHORT = Object.fromEntries(BASE_EIGHT_VOLS.map(c => [c.id, c.meta.short]));
const ALL_CITY_BY_ID = Object.fromEntries(BASE_EIGHT_VOLS.map(c => [c.id, c]));
const BASE_CITY_OF = {};
BASE_EIGHT_VOLS.forEach(c => c.figures.forEach(f => { BASE_CITY_OF[f.name] = c.id; }));
// 旧本地存档里八府分卷可能停在其他地点：按 cityId 归到所属页面
function viewModeFor(modeId, cityId) {
  if (!MODE_BY_ID[modeId]) return 'all';
  if (modeId === 'eight' && cityId && OTHER_CITY_IDS.has(cityId)) return 'other';
  if (modeId === 'other' && cityId && !OTHER_CITY_IDS.has(cityId) && EIGHT_CITY_IDS.includes(cityId)) return 'eight';
  return modeId;
}
let customEightVols = null;
const TYPE_LABEL = {history:'史实', legend:'传说·文学', game:'游戏改编', theme:'文脉并置'};
const NODE_TYPE_LABEL = {history:'史实人物', legend:'传说·文学', adapted:'史实·游戏改编', original:'游戏原创/设定'};
const TYPE_ORDER = ['history','legend','game'];
const LIVED_KEY = 'jnbj_lived_v1';
const OWNED_KEY = 'jnbj_owned_v1';
const STAYS_KEY = 'jnbj_stays_v1';
const VIEW_KEY = 'jnbj_view_v1';
function saveView() {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({mode: state.mode, cityId: state.cityId})); } catch (e) {}
}

const state = {
  mode: 'all',
  cityId: 'all',
  hidden: new Set(),
  onlyLived: false,
  lived: new Set(),
  hoverName: null,
  drawer: null,
  collapsed: new Set(),
  rulesOpen: false,
  rulesTab: 'hard',
  dataOpen: false,
  buildingOpen: false,
  overviewOpen: false,
  owned: new Set(),
  onlyOwned: false,
  onlyStay: false,
  onlyPanelOpen: false,
  onlyPanelSeen: false,
  stays: {},
  showLabels: true,
  drawerStack: [],
  ruleOrder: RULE_ORDER_DEFAULT.slice(),
  ruleChecked: Object.assign({}, RULE_CHECKED_DEFAULT),
  unlockedCities: PREF_CITY_IDS.slice(),
  cityCaps: {},
  quotas: {},
  appliedOrder: null,
  appliedChecked: null,
  appliedUnlocked: null,
  appliedCaps: null,
  appliedQuotas: null,
  rulesApplied: false,
};
try {
  const raw = JSON.parse(localStorage.getItem(LIVED_KEY) || '[]');
  if (Array.isArray(raw)) raw.forEach(n => { if (NODES[n]) state.lived.add(n); });
} catch (e) {}
try {
  const raw = JSON.parse(localStorage.getItem(OWNED_KEY) || '[]');
  if (Array.isArray(raw)) raw.forEach(n => { if (NODES[n]) state.owned.add(n); });
} catch (e) {}
try {
  const raw = JSON.parse(localStorage.getItem(STAYS_KEY) || '{}');
  const validIds = new Set(EIGHT_CITY_IDS);
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    Object.keys(raw).forEach(n => { if (NODES[n] && validIds.has(raw[n])) state.stays[n] = raw[n]; });
  }
} catch (e) {}

try {
  const r = JSON.parse(localStorage.getItem(RULESET_KEY) || '{}');
  if (r && typeof r === 'object') {
    const oldVer = !r.version || r.version < 2;
    if (Array.isArray(r.order)) state.ruleOrder = normalizeRuleOrder(r.order);
    if (r.checked && typeof r.checked === 'object') {
      RULE_CHECK_IDS.forEach(id => {
        if (id === 'unique') state.ruleChecked[id] = true;
        else state.ruleChecked[id] = legacyRuleChecked(id, r.checked, oldVer);
      });
    }
    if (Array.isArray(r.unlocked)) state.unlockedCities = r.unlocked.filter(c => EIGHT_CITY_IDS.includes(c));
    const cleanCaps = obj => {
      const out = {};
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        Object.keys(obj).forEach(cid => {
          const n = Number(obj[cid]);
          if (EIGHT_CITY_IDS.includes(cid) && Number.isFinite(n) && n >= 1) out[cid] = Math.floor(n);
        });
      }
      return out;
    };
    if (r.caps) state.cityCaps = cleanCaps(r.caps);
    if (r.quotas) state.quotas = cleanQuotas(r.quotas);
    state.rulesApplied = !!r.applied;
    if (r.appliedCaps) state.appliedCaps = cleanCaps(r.appliedCaps);
    if (r.appliedQuotas) state.appliedQuotas = cleanQuotas(r.appliedQuotas);
    if (Array.isArray(r.appliedOrder)) state.appliedOrder = normalizeRuleOrder(r.appliedOrder);
    if (r.appliedChecked && typeof r.appliedChecked === 'object') {
      state.appliedChecked = {unique: true};
      RULE_CHECK_IDS.forEach(id => {
        if (id === 'unique') return;
        state.appliedChecked[id] = legacyRuleChecked(id, r.appliedChecked, oldVer);
      });
    }
    if (Array.isArray(r.appliedUnlocked)) state.appliedUnlocked = r.appliedUnlocked.filter(c => EIGHT_CITY_IDS.includes(c));
    if (state.rulesApplied && (!state.appliedOrder || !state.appliedChecked)) {
      state.appliedOrder = state.ruleOrder.slice();
      state.appliedChecked = Object.assign({}, state.ruleChecked);
    }
    if (state.rulesApplied && !state.appliedUnlocked) state.appliedUnlocked = state.unlockedCities.slice();
    if (state.rulesApplied && !state.appliedCaps) state.appliedCaps = Object.assign({}, state.cityCaps);
    if (state.rulesApplied && !state.appliedQuotas) state.appliedQuotas = Object.assign({}, state.quotas);
    // v4 迁移：旧默认精调（限定分配州府未勾）→ 新默认（只勾 8 个州府）
    if (!r.version || r.version < 4) {
      if (legacyDefaultChecked(state.ruleChecked)) {
        state.ruleChecked.unlocked = true;
        state.unlockedCities = PREF_CITY_IDS.slice();
      }
      if (legacyDefaultChecked(state.appliedChecked)) {
        state.appliedChecked.unlocked = true;
        state.appliedUnlocked = PREF_CITY_IDS.slice();
      }
    }
  }
} catch (e) {}
try { state.showLabels = localStorage.getItem('jnbj_labels_v1') !== '0'; } catch (e) {}
function saveShowLabels() {
  try { localStorage.setItem('jnbj_labels_v1', state.showLabels ? '1' : '0'); } catch (e) {}
}
function saveRuleset() {
  try {
    localStorage.setItem(RULESET_KEY, JSON.stringify({
      version: 4,
      order: state.ruleOrder, checked: state.ruleChecked, applied: state.rulesApplied,
      unlocked: state.unlockedCities, caps: state.cityCaps, quotas: state.quotas,
      appliedOrder: state.appliedOrder, appliedChecked: state.appliedChecked,
      appliedUnlocked: state.appliedUnlocked, appliedCaps: state.appliedCaps, appliedQuotas: state.appliedQuotas
    }));
  } catch (e) {}
}
function capsKey(obj) {
  const o = obj || {};
  return EIGHT_CITY_IDS.filter(id => o[id] != null).map(id => id + ':' + o[id]).join(',');
}
// 入住上限规则勾选后，填写的数值才参与分配；取消勾选时数值保留但不生效
function capsEnabled(checked) {
  return !!(checked && checked.caps);
}
function effectiveCaps(values, checked) {
  const out = {};
  const o = capsEnabled(checked) ? (values || {}) : {};
  EIGHT_CITY_IDS.forEach(id => {
    const raw = o[id];
    const n = Number(raw);
    if (raw !== '' && raw != null && Number.isFinite(n) && n >= 1) out[id] = Math.floor(n);
  });
  return out;
}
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
function rulesDraftDirty() {
  if (!state.rulesApplied) {
    if (state.ruleOrder.join(',') !== RULE_ORDER_DEFAULT.join(',')) return true;
    if (RULE_CHECK_IDS.some(id => (!!state.ruleChecked[id]) !== (!!RULE_CHECKED_DEFAULT[id]))) return true;
    if (state.ruleChecked.unlocked && state.unlockedCities.slice().sort().join(',') !== PREF_CITY_IDS.slice().sort().join(',')) return true;
    if (capsKey(state.cityCaps) !== '') return true;
    if (quotasKey(state.quotas) !== quotasKey({})) return true;
    return false;
  }
  if (!state.appliedOrder || !state.appliedChecked) return false;
  if (state.ruleOrder.join(',') !== state.appliedOrder.join(',')) return true;
  if (RULE_CHECK_IDS.some(id => (!!state.ruleChecked[id]) !== (!!state.appliedChecked[id]))) return true;
  if ((state.ruleChecked.unlocked || state.appliedChecked.unlocked) &&
      (state.unlockedCities.slice().sort().join(',') !== (state.appliedUnlocked || []).slice().sort().join(','))) return true;
  if (capsKey(state.cityCaps) !== capsKey(state.appliedCaps)) return true;
  if (quotasKey(state.quotas) !== quotasKey(state.appliedQuotas)) return true;
  return false;
}
function isDefaultRuleset(order, checked) {
  return order.join(',') === RULE_ORDER_DEFAULT.join(',') &&
    RULE_CHECK_IDS.every(id => !!checked[id] === !!RULE_CHECKED_DEFAULT[id]);
}
// 入住上限与天赋配额是叠加在各规则之上的条件：不参与「默认精调分配」的判定，也不列进「生效优先级」
const OVERLAY_RULE_IDS = ['caps', 'quota'];
const PRIORITY_RULE_IDS = RULE_CHECK_IDS.filter(id => !OVERLAY_RULE_IDS.includes(id));
function isCuratedRuleset(order, checked, unlocked) {
  const active = order.filter(id => id === 'unique' || (!OVERLAY_RULE_IDS.includes(id) && isRuleEnabled(checked, id)));
  if (active.join(',') !== CURATED_ORDER.join(',')) return false;
  if (!PRIORITY_RULE_IDS.every(id => !!checked[id] === !!CURATED_CHECKED[id])) return false;
  // 默认精调的「限定分配州府」固定只勾 8 个州府；改过勾选就不是默认精调
  if (checked.unlocked) {
    const list = unlocked || (typeof state !== 'undefined' ? state.unlockedCities : null) || [];
    if (list.length !== PREF_CITY_IDS.length || !PREF_CITY_IDS.every(id => list.includes(id))) return false;
  }
  return true;
}
const PRESET_DEFS = {
  default: { order: RULE_ORDER_DEFAULT, checked: RULE_CHECKED_DEFAULT, unlocked: PREF_CITY_IDS },
  early: { order: EARLY_ORDER, checked: EARLY_CHECKED, unlocked: DEFAULT_UNLOCKED },
  mid: { order: MID_ORDER, checked: MID_CHECKED, unlocked: PREF_CITY_IDS },
};
// 当前草稿与哪套预设一致（用于预设按钮高亮）
function presetDraftName() {
  const sameOrder = o => state.ruleOrder.join(',') === o.join(',');
  const sameChecked = c => RULE_CHECK_IDS.every(id => !!state.ruleChecked[id] === !!c[id]);
  const sameUnlocked = ids => state.unlockedCities.slice().sort().join(',') === ids.slice().sort().join(',');
  if (sameOrder(PRESET_DEFS.default.order) && sameChecked(PRESET_DEFS.default.checked) && sameUnlocked(PRESET_DEFS.default.unlocked)) return 'default';
  if (sameOrder(PRESET_DEFS.early.order) && sameChecked(PRESET_DEFS.early.checked) && sameUnlocked(PRESET_DEFS.early.unlocked)) return 'early';
  if (sameOrder(PRESET_DEFS.mid.order) && sameChecked(PRESET_DEFS.mid.checked) && sameUnlocked(PRESET_DEFS.mid.unlocked)) return 'mid';
  return null;
}
// 预设只填规则草稿（勾选、顺序、限定分配州府），上限 / 配额数值保留；仍需点「按当前规则重排」生效
function applyPresetDraft(name) {
  const def = PRESET_DEFS[name];
  if (!def) return;
  state.ruleOrder = def.order.slice();
  state.ruleChecked = Object.assign({}, def.checked);
  state.unlockedCities = def.unlocked.slice();
  renderRules();
}

function saveStays() {
  try { localStorage.setItem(STAYS_KEY, JSON.stringify(state.stays)); } catch (e) {}
}
function stayCityOf(name) {
  return isCityMode(state.mode) ? (state.stays[name] || null) : null;
}
function effCityId(name) {
  return isCityMode(state.mode) ? (state.stays[name] || CITY_OF[name]) : CITY_OF[name];
}
function cityLabelFor(name) {
  const orig = ALL_CITY_BY_ID[CITY_OF[name]];
  const sid = stayCityOf(name);
  const stay = sid ? ALL_CITY_BY_ID[sid] : null;
  if (stay) return `暂住${stay.meta.name}（原${orig ? orig.meta.name : ''}）`;
  return orig ? orig.meta.name : '';
}
function ownedOnlyDisplay() {
  return !!(isCityMode(state.mode) && state.rulesApplied && state.appliedChecked && state.appliedChecked.owned && customEightVols);
}
function rebuildAppliedVolumes() {
  if (!(state.rulesApplied && state.appliedOrder && state.appliedChecked)) { customEightVols = null; return false; }
  const overlayOff = !Object.keys(effectiveCaps(state.appliedCaps, state.appliedChecked)).length &&
    !Object.keys(effectiveQuotas(state.appliedQuotas, state.appliedChecked)).length;
  if (isCuratedRuleset(state.appliedOrder, state.appliedChecked, state.appliedUnlocked || state.unlockedCities) && overlayOff) {
    customEightVols = null;
    return false;
  }
  const draftOrder = state.ruleOrder, draftChecked = state.ruleChecked, draftUnlocked = state.unlockedCities, draftCaps = state.cityCaps, draftQuotas = state.quotas;
  state.ruleOrder = state.appliedOrder.slice();
  state.ruleChecked = Object.assign({}, state.appliedChecked, {unique: true});
  state.unlockedCities = (state.appliedUnlocked || PREF_CITY_IDS).slice();
  state.cityCaps = Object.assign({}, state.appliedCaps || {});
  state.quotas = Object.assign({}, state.appliedQuotas || {});
  customEightVols = buildCustomEightVolumes(computeRuleAssignment());
  state.ruleOrder = draftOrder; state.ruleChecked = draftChecked; state.unlockedCities = draftUnlocked; state.cityCaps = draftCaps; state.quotas = draftQuotas;
  return true;
}
function cityStayInfo(city) {
  if (!isCityMode(state.mode)) return {outSet: new Set(), inNames: [], currentNames: city.figures.map(f => f.name)};
  const ownedOnly = ownedOnlyDisplay();
  const baseNames = city.figures.map(f => f.name);
  const outSet = new Set(baseNames.filter(n => state.stays[n] && state.stays[n] !== city.id));
  const inNames = Object.keys(state.stays).filter(n => state.stays[n] === city.id && NODES[n] && CITY_OF[n] !== city.id && (!ownedOnly || state.owned.has(n)));
  const currentNames = baseNames.filter(n => !outSet.has(n)).concat(inNames.filter(n => !baseNames.includes(n)));
  return {outSet, inNames, currentNames};
}

function saveLived() {
  try { localStorage.setItem(LIVED_KEY, JSON.stringify(Array.from(state.lived))); } catch (e) {}
}
function saveOwned() {
  try { localStorage.setItem(OWNED_KEY, JSON.stringify(Array.from(state.owned))); } catch (e) {}
}
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('is-show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('is-show'), 1800);
}

/* ---------- top bar ---------- */
function applyMode(modeId) {
  const m = MODE_BY_ID[modeId] || MODES[0];
  state.mode = m.id;
  CITIES = (isCityMode(m.id) && customEightVols)
    ? m.volumes.map(base => customEightVols.find(v => v.id === base.id) || base)
    : m.volumes;
  CITY_BY_ID = Object.fromEntries(CITIES.map(c => [c.id, c]));
  // CITY_OF 始终按全部 14 个地点（应用自定义分配时为重排结果），跨页暂住与跨府关系都靠它
  CITY_OF = {};
  const alloc = isCityMode(m.id) ? (customEightVols || BASE_EIGHT_VOLS) : CITIES;
  alloc.forEach(c => c.figures.forEach(f => { CITY_OF[f.name] = c.id; }));
}
function switchMode(modeId) {
  applyMode(modeId);
  state.cityId = CITIES[0].id;
  state.rulesOpen = false;
  closeToolsPop();
  saveView();
  renderModeNav(); renderTabs(); renderPoster();
  closeDrawer();
  window.scrollTo({top: 0, behavior: 'smooth'});
}
function renderModeNav() {
  const el = $('#modeNav');
  if (!el) return;
  el.innerHTML = MODES.map(m => `<button class="mode-btn${m.id === state.mode ? ' is-active' : ''}" type="button" data-mode="${m.id}" aria-pressed="${m.id === state.mode}">${esc(m.label)}</button>`).join('');
}
function renderTabs() {
  $('#tabs').innerHTML = CITIES.map((c, i) => `<button class="tab${c.id === state.cityId ? ' is-active' : ''}" type="button" data-city="${c.id}">${esc(c.meta.name)}</button>`).join('');
}
function closeToolsPop() {
  const pop = $('#toolsPop'), btn = $('#toolsBtn');
  if (pop) pop.classList.remove('is-open');
  if (btn) { btn.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); }
}
function toggleToolsPop() {
  const pop = $('#toolsPop'), btn = $('#toolsBtn');
  if (!pop || !btn) return;
  const open = !pop.classList.contains('is-open');
  pop.classList.toggle('is-open', open);
  btn.classList.toggle('is-open', open);
  btn.setAttribute('aria-expanded', String(open));
}
function renderFilters() {
  const city = CITY_BY_ID[state.cityId];
  const cityNames = new Set(cityStayInfo(city).currentNames);
  const counts = {history:0, legend:0, game:0, theme:0};
  const ownedOnly = ownedOnlyDisplay();
  EDGES.forEach(e => {
    if (ownedOnly && !(state.owned.has(e.a) && state.owned.has(e.b))) return;
    if (cityNames.has(e.a) || cityNames.has(e.b)) counts[e.type]++;
  });
  const filtersEl = $('#toolsFilters');
  if (filtersEl) filtersEl.innerHTML = TYPE_ORDER.map(t =>
    `<button class="chip-btn${state.hidden.has(t) ? ' is-off' : ''}" type="button" data-type="${t}" aria-pressed="${!state.hidden.has(t)}"><span class="line-sample edge-${t}"></span>${TYPE_LABEL[t]}<span>${counts[t]}</span></button>`
  ).join('') + `<button class="label-toggle${state.showLabels ? ' is-on' : ''}" id="labelToggle" type="button" aria-pressed="${state.showLabels}" title="切换是否显示连线上的关系名称（默认显示）">关系名称</button>`;
  const cityPage = isCityMode(state.mode);
  const rulesBtn = $('#rulesOpenBtn');
  if (rulesBtn) {
    rulesBtn.hidden = !cityPage;
    rulesBtn.classList.toggle('is-custom', !!customEightVols);
    rulesBtn.textContent = `分配规则${customEightVols ? ' · 自定义' : ''}`;
    rulesBtn.title = customEightVols ? '当前已按规则重排：点击查看或调整分配规则' : '点击设置分配规则并按规则重排 14 个地点';
  }
  const ovBtn = $('#overviewOpenBtn');
  if (ovBtn) ovBtn.hidden = !cityPage;
  const note = $('#allocNote');
  if (note) note.textContent = cityPage ? `分配方案：${customEightVols ? '自定义重排' : '默认精调'} · 覆盖 14 个地点` : '';
}
function updateLivedCount() {
  const total = Object.keys(NODES).length;
  $('#livedCount').innerHTML = `已入住 <b>${state.lived.size}</b> / ${total}`;
  $('#livedFilter').classList.toggle('is-on', state.onlyLived);
  // 没有入住标记时没有可清的东西，按钮不显示
  const clearBtn = $('#livedClearBtn');
  if (clearBtn) clearBtn.hidden = !state.lived.size;
  $('#ownedCount').innerHTML = `已拥有 <b>${state.owned.size}</b> / ${total}`;
  $('#ownedFilter').classList.toggle('is-on', state.onlyOwned);
  const stays = Object.keys(state.stays).length;
  const stayCount = $('#stayCount');
  if (stayCount) stayCount.innerHTML = `暂住 <b>${stays}</b> 人`;
  const stayClearBtn = $('#stayClearBtn');
  if (stayClearBtn) stayClearBtn.hidden = !stays;
  const stayFilter = $('#stayFilter');
  if (stayFilter) stayFilter.classList.toggle('is-on', state.onlyStay);
}
/* ---------- 只看筛选：当前地点关系群小头像面板（展开/收起） ---------- */
// 当前开启的只看筛选（可同时开多个，取「同时满足」）
function activeOnlyKeys() {
  const keys = [];
  if (state.onlyLived) keys.push('lived');
  if (state.onlyOwned) keys.push('owned');
  if (state.onlyStay) keys.push('stay');
  return keys;
}
const ONLY_KEY_LABEL = {lived: '只看已入住', owned: '只看已拥有', stay: '只看暂住'};
// 关系群卡片配色（与全人物总卷星图的分组卡片同一思路：柔和的墨彩轮换）
const ONLY_GROUP_COLORS = ['#b5533c', '#3f7f86', '#b28a3e', '#8a4f6b', '#5f8a5a', '#4c6b8a'];
// 八府分卷 / 其他地点页：只取当前选中的地点，按该地点的关系群分组；每组列出全部人物并标记是否符合只看筛选
function onlyFilterData() {
  const active = activeOnlyKeys();
  if (!active.length || !isCityMode(state.mode)) return null;
  const city = CITY_BY_ID[state.cityId];
  if (!city) return null;
  const info = cityStayInfo(city);
  const onOf = name => active.every(k =>
    k === 'lived' ? state.lived.has(name) : k === 'owned' ? state.owned.has(name) : state.stays[name] === city.id);
  const groups = [];
  let matched = 0, total = 0;
  const addGroup = (label, members) => {
    const names = (members || []).filter(n => NODES[n] && !info.outSet.has(n));
    if (!names.length) return;
    const people = names.map(n => ({ name: n, on: onOf(n) }));
    const onCount = people.filter(p => p.on).length;
    matched += onCount;
    total += people.length;
    groups.push({ label, color: ONLY_GROUP_COLORS[groups.length % ONLY_GROUP_COLORS.length], people, onCount, total: people.length });
  };
  (city.sections || []).forEach(sec => addGroup(sec.label, sec.members));
  if (info.inNames.length) addGroup('暂住人物', info.inNames);
  return {
    active,
    label: active.map(k => ONLY_KEY_LABEL[k]).join(' + '),
    city: { id: city.id, name: city.meta.name, color: city.meta.color },
    groups, matched, total,
  };
}
function renderOnlyPanel() {
  const el = $('#onlyPanel');
  if (!el) return;
  const data = onlyFilterData();
  if (!data) { el.hidden = true; el.innerHTML = ''; state.onlyPanelOpen = false; state.onlyPanelSeen = false; return; }
  // 开启只看筛选（或从全人物总卷切回城市页）时默认展开；手动收起后保持收起，直到全部筛选关闭后再开启
  if (!state.onlyPanelSeen) { state.onlyPanelSeen = true; state.onlyPanelOpen = true; }
  const open = !!state.onlyPanelOpen;
  const body = data.groups.length
    ? data.groups.map(g => {
        const cols = Math.max(1, Math.ceil(Math.sqrt(g.total)));
        return `<div class="only-group" style="--cc:${esc(g.color)}">
        <div class="only-group-head">${esc(g.label)}<em>${g.onCount} / ${g.total} 人</em></div>
        <div class="only-people" style="--only-cols:${cols}">${g.people.map(p => {
          const nd = NODES[p.name] || {};
          const isLived = state.lived.has(p.name);
          const isOwned = state.owned.has(p.name);
          const isStay = state.stays[p.name] === data.city.id;
          const title = `${p.name} · ${g.label}${nd.epithet ? ' · ' + nd.epithet : ''}${p.on ? ' · 符合当前只看筛选' : ''} · 点击查看人物详情`;
          return `<div class="only-person${isLived ? ' is-lived' : ''}${isOwned ? ' is-owned' : ''}${isStay ? ' is-stay' : ''}${p.on ? '' : ' is-off'}" data-only-person="${esc(p.name)}">
            <button class="only-person-open" type="button" data-only-name="${esc(p.name)}" title="${esc(title)}"><span class="only-avatar"><img src="${esc(imgSrc(nd))}" alt="${esc(p.name)}" draggable="false"></span><span class="only-name">${esc(p.name)}</span></button>
            <span class="only-acts">
              <button class="only-act only-act-lived" type="button" data-lived="${esc(p.name)}" title="${isLived ? '点击取消入住' : '标记为已入住'}">${isLived ? '✓ 取消入住' : '＋ 入住'}</button>
              <button class="only-act only-act-owned" type="button" data-owned="${esc(p.name)}" title="${isOwned ? '点击取消拥有' : '标记为已拥有'}">${isOwned ? '✓ 取消拥有' : '＋ 拥有'}</button>
            </span>
          </div>`;
        }).join('')}</div>
      </div>`;
      }).join('')
    : '<p class="only-empty">本府暂无可展示的人物</p>';
  el.hidden = false;
  el.innerHTML = `<div class="only-panel-head">
    <span class="only-panel-title">${esc(data.label)} · ${esc(data.city.name)} ${data.matched} / ${data.total} 人</span>
    <span class="only-focus-note" id="onlyFocusNote"></span>
    <button class="only-panel-toggle" id="onlyPanelToggle" type="button" aria-expanded="${open}">${open ? '收起 ▴' : '展开 ▾'}</button>
  </div>
  <div class="only-panel-body"${open ? '' : ' hidden'}>${body}</div>`;
  clearOnlyFocus();
  drawOnlyLines();
  positionOnlyActs();
}
// 悬停操作按钮：默认以人物头像为中心；只有靠近滚动区左右边缘会被裁时，才向内平移
function positionOnlyActs() {
  const panel = $('#onlyPanel');
  if (!panel || panel.hidden) return;
  const body = panel.querySelector('.only-panel-body');
  if (!body || body.hidden) return;
  const br = body.getBoundingClientRect();
  panel.querySelectorAll('.only-person').forEach(cell => {
    const acts = cell.querySelector('.only-acts');
    if (!acts) return;
    const w = acts.offsetWidth;
    if (!w) return;
    const cr = cell.getBoundingClientRect();
    let left = (cr.width - w) / 2;
    const absLeft = cr.left + left;
    const pad = 4;
    if (absLeft < br.left + pad) left = br.left + pad - cr.left;
    if (absLeft + w > br.right - pad) left = br.right - pad - cr.left - w;
    acts.style.left = `${Math.round(left)}px`;
  });
}
// 在面板的每个关系群里按小头像位置画关系线（与海报同一套关系颜色：史实墨线 / 传说金虚线 / 游戏朱点线）
function drawOnlyLines() {
  const panel = $('#onlyPanel');
  if (!panel || panel.hidden) return;
  const body = panel.querySelector('.only-panel-body');
  if (!body || body.hidden) return;
  const data = onlyFilterData();
  const onSet = new Set(data ? data.groups.flatMap(g => g.people.filter(p => p.on).map(p => p.name)) : []);
  panel.querySelectorAll('.only-group').forEach(groupEl => {
    const old = groupEl.querySelector('svg.only-lines');
    if (old) old.remove();
    const cells = Array.from(groupEl.querySelectorAll('.only-person'));
    const set = new Set(cells.map(c => c.dataset.onlyPerson));
    const base = groupEl.getBoundingClientRect();
    const pos = {};
    cells.forEach(c => {
      const av = c.querySelector('.only-avatar');
      if (!av) return;
      const r = av.getBoundingClientRect();
      pos[c.dataset.onlyPerson] = { x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2 };
    });
    const segs = [];
    EDGES.forEach(e => {
      if (!set.has(e.a) || !set.has(e.b)) return;
      const A = pos[e.a], B = pos[e.b];
      if (!A || !B) return;
      const onEdge = onSet.has(e.a) && onSet.has(e.b) ? ' is-on-edge' : '';
      segs.push(`<line class="only-edge edge-${e.type}${onEdge}" data-a="${esc(e.a)}" data-b="${esc(e.b)}" x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${B.x.toFixed(1)}" y2="${B.y.toFixed(1)}"><title>${esc(e.a)} ↔ ${esc(e.b)} · ${esc(e.label)}（${TYPE_LABEL[e.type] || ''}）</title></line>`);
    });
    if (!segs.length) return;
    const w = groupEl.clientWidth, h = groupEl.clientHeight;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'only-lines');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = segs.join('');
    groupEl.insertBefore(svg, groupEl.firstChild);
  });
}
// 悬停聚焦（参考全人物总卷「江南群英」星图）：只保留悬停者与其相关人物 / 连线，其余淡出
function onlyRelatedNames(name) {
  const data = onlyFilterData();
  if (!data) return new Set([name]);
  const present = new Set(data.groups.flatMap(g => g.people.map(p => p.name)));
  const rel = new Set([name]);
  EDGES.forEach(e => {
    if (e.a === name && present.has(e.b)) rel.add(e.b);
    if (e.b === name && present.has(e.a)) rel.add(e.a);
  });
  return rel;
}
function clearOnlyFocus() {
  const panel = $('#onlyPanel');
  if (!panel) return;
  panel.classList.remove('has-focus');
  panel.querySelectorAll('.is-focus, .is-hot, .is-lit').forEach(el => el.classList.remove('is-focus', 'is-hot', 'is-lit'));
  const note = $('#onlyFocusNote');
  if (note) { note.textContent = ''; note.removeAttribute('title'); }
}
function setOnlyFocus(name) {
  const panel = $('#onlyPanel');
  if (!panel || panel.hidden || !name) return;
  const rel = onlyRelatedNames(name);
  panel.classList.add('has-focus');
  panel.querySelectorAll('.only-person').forEach(c => {
    const n = c.dataset.onlyPerson;
    c.classList.toggle('is-focus', n === name);
    c.classList.toggle('is-hot', n !== name && rel.has(n));
  });
  panel.querySelectorAll('.only-edge').forEach(el => {
    el.classList.toggle('is-lit', el.dataset.a === name || el.dataset.b === name);
  });
  // 关系名显示在面板标题行右侧（紧凑网格里不压在头像/姓名上）
  const note = $('#onlyFocusNote');
  if (note) {
    const data = onlyFilterData();
    const present = data ? new Set(data.groups.flatMap(g => g.people.map(p => p.name))) : new Set();
    const parts = [];
    EDGES.forEach(e => {
      if (e.a === name && present.has(e.b)) parts.push(`${e.b}（${e.label}）`);
      if (e.b === name && present.has(e.a)) parts.push(`${e.a}（${e.label}）`);
    });
    const text = parts.length ? `${name} 的关系：${parts.join('、')}` : `${name}：本府暂无直接关系`;
    note.textContent = text;
    note.title = text;
  }
}

/* ---------- connectors SVG ---------- */
function connectorSVG(c, lived) {
  const x1 = c.x1, x2 = c.x2;
  const labelW = Math.max(26, Array.from(c.label).length * 11.5 + 14);
  const e = EDGE_BY_ID[c.edgeId];
  let d = '', arrows = '';
  const tri = (x, y, dx, dy) => {
    const px = -dy, py = dx;
    const bx = x - dx * 8, by = y - dy * 8;
    return `<path class="conn-arrow" d="M${x} ${y} L${(bx + px * 4.4).toFixed(1)} ${(by + py * 4.4).toFixed(1)} L${(bx - px * 4.4).toFixed(1)} ${(by - py * 4.4).toFixed(1)} z"/>`;
  };
  if (c.kind === 'adj') {
    const y = c.y;
    d = `M${x1} ${y} L${x2} ${y}`;
    const arrow = (x, dir) => `<path class="conn-arrow" d="M${x} ${y} l${dir * 7} -4.2 v8.4 z"/>`;
    if (c.directed && c.targetX != null) {
      const leftTarget = c.targetX < (x1 + x2) / 2;
      arrows = leftTarget ? arrow(x1, -1) : arrow(x2, 1);
    }
  } else if (c.kind === 'crossrow') {
    d = c.d;
    const ends = c.arrowEnds || [];
    if (c.directed && ends.length) {
      const pt = (c.targetEnd != null && ends[c.targetEnd]) ? ends[c.targetEnd] : ends[0];
      arrows = tri(pt.x, pt.y, pt.dirx, pt.diry);
    }
  } else {
    const r = 8, y1 = c.yTop, y2 = c.yBot;
    const a = Math.min(x1, x2), b = Math.max(x1, x2);
    d = `M${a} ${y2} L${a} ${y1 + r} Q${a} ${y1} ${a + r} ${y1} L${b - r} ${y1} Q${b} ${y1} ${b} ${y1 + r} L${b} ${y2}`;
  }
  const both = e && lived.has(e.a) && lived.has(e.b);
  const bothOwned = e && state.owned.has(e.a) && state.owned.has(e.b);
  return `<g class="conn edge-${c.type}${both ? ' is-lived-edge' : ''}${bothOwned ? ' is-owned-edge' : ''}" data-type="${c.type}" data-edge-id="${c.edgeId}">
    <path class="conn-gap" d="${d}"/>
    <path class="conn-line" d="${d}"/>
    ${arrows}
    <path class="conn-hit" d="${d}"/>
    <g class="conn-label" transform="translate(${c.labelX} ${c.labelY})">
      <rect x="${(-labelW / 2).toFixed(1)}" y="-10" width="${labelW.toFixed(1)}" height="20" rx="5"/>
      <text y="4.2" text-anchor="middle">${esc(c.label)}</text>
    </g>
  </g>`;
}

function chipHTML(chip, lived) {
  const e = EDGE_BY_ID[chip.edgeId];
  const both = e && lived.has(e.a) && lived.has(e.b);
  const bothOwned = e && state.owned.has(e.a) && state.owned.has(e.b);
  const arrow = chip.type === 'history' || chip.type === 'legend' ? '↔' : '↔';
  let crossTag = '';
  if (chip.cross && e) {
    const aCity = effCityId(e.a), bCity = effCityId(e.b);
    const otherId = aCity === state.cityId ? bCity : aCity;
    const oc = ALL_CITY_BY_ID[otherId];
    crossTag = `<em class="chip-cross">跨府${oc ? ' · ' + esc(oc.meta.short || oc.meta.name) : ''}</em>`;
  }
  return `<button class="chip edge-${chip.type}${both ? ' is-lived-edge' : ''}${bothOwned ? ' is-owned-edge' : ''}" type="button" data-type="${chip.type}" data-edge-id="${chip.edgeId}" title="${esc(chip.note || '')}">
    <b>${esc(chip.a)}</b><span class="rel">↔</span><b>${esc(chip.b)}</b><span class="rel edge-${chip.type}">· ${esc(chip.label)}</span>${crossTag}
  </button>`;
}

const TALENT_SPLIT_MARKS = {
  '公输般': ['不需要花费铜钱'],
  '马秀英': ['消耗菜肴减少100%', '所需工人-5'],
  '盛羽林': ['所需菜肴减少20%'],
  '麻姑': ['工作结束后吃掉'],
  '邓远鹄': ['进行投食槽清理工作时'],
  '常柏君': ['不同菌子的效果可叠加'],
  '貂蝉': ['额外获得200％资源'],
};
function talentHasEffect(s) {
  const t = String(s || '').trim();
  if (/(时|后|内|外|前|间)$/.test(t)) return false;
  if (/(每有|如果|若|当)/.test(t) && !/(获得|完成|减少|提升|增加|变为|掉落|产量|收入|花费|添满|清理|打造|安葬|相面|驱逐|修复|建造|升级|解锁)/.test(t)) return false;
  return /(获得|完成|减少|提升|增加|变为|产量|收入|掉落|消耗|无需|不需要|不用|免除|花费|属性|几率|概率|进度|资源|铜钱|菜肴|经验|书籍|道具|货物|产品|商品|仙桃|墨迹|诗稿|效果|添满|清理|安葬|相面|打造|驱逐|修复|解锁|建造|升级|倍|\d|%)/.test(t);
}
function splitTalentDesc(text, name) {
  if (!text) return [];
  let s = String(text);
  (TALENT_SPLIT_MARKS[name] || []).forEach(m => { s = s.replace(m, '‖' + m); });
  s = s.replace(/(?<=[。；;])/g, '‖');
  // 逗号边界：在明确的并列/转折/附加效果、协同条件或新的结果分句前拆行
  const re = /[,，](?=(?:并且|并|且|但|同时|另外|此外)|与[^，。；;]{1,12}入住同一城市时|若|如果|当|探险体力|随机获得|随机掉落|立即完成|物品掉落|所需(?:工人|资源|菜肴|本金|铜钱|道具|货物|花瓣|雕版|玉石|草药)|不需要|无需)/g;
  let out = '';
  let last = 0, m;
  while ((m = re.exec(s))) {
    const prev = s.slice(last, m.index);
    if (talentHasEffect(prev)) {
      out += prev + '，‖';
      last = m.index + 1;
    }
  }
  out += s.slice(last);
  return out.split('‖')
    .map(x => x.trim().replace(/^[，,；;]+/, '').replace(/^(并且|并|且|同时|另外|此外)/, '').replace(/[，,；;]+$/, '').trim())
    .filter(Boolean);
}
function splitTalentCondition(line) {
  const t = String(line || '');
  // 前提条件里可能带逗号（如「入住城市或小镇，且空闲时」「负责丝织坊，绣坊，云锦织坊工作时」），句号/分号才算断开
  let m = t.match(/^([^。；;]{2,60}?(?:时|后|中|内|前|间))[，,：:]\s*(.+)$/);
  if (m) return {cond: m[1], eff: m[2]};
  m = t.match(/^((?:若|如果|当|每)[^，。；;]{1,40})[，,]\s*(.+)$/);
  if (m) return {cond: m[1], eff: m[2]};
  return {cond: null, eff: t};
}
function talentLines(text, name) {
  const parts = splitTalentDesc(text, name);
  if (!parts.length) return '';
  if (parts.length === 1) return highlightNames(parts[0]);
  const nums = ['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪','⑫'];
  const parsed = parts.map(splitTalentCondition);
  // 只有一个前提条件、其余都是该条件下的并列结果：只显示一条（保持原文）
  if (parsed[0].cond && parsed.slice(1).every(p => !p.cond)) {
    return highlightNames(String(text || '').trim());
  }
  return parts.map((p, i) => `<span class="talent-item"><span class="talent-idx">${nums[i] || ('(' + (i + 1) + ')')}</span><span class="talent-txt">${highlightNames(p)}</span></span>`).join('');
}

/* ---------- poster ---------- */
function figureHTML(f, lived) {
  const n = NODES[f.name];
  const isLived = lived.has(f.name);
  const isOwned = state.owned.has(f.name);
  // 暂住且已按重排落在暂住的府（规则应用后是正常成员，不再出现在「暂住人物」区块）
  const inStayCity = !!state.stays[f.name] && state.stays[f.name] === CITY_OF[f.name];
  // 筛选用的暂住标记：八府分卷里只看落在暂住府的，全人物总卷里凡设有暂住的都算
  const isStay = !!state.stays[f.name] && (state.mode === 'all' || inStayCity);
  const tier = n.tier || '';
  return `<div class="fig${isLived ? ' is-lived' : ''}${isOwned ? ' is-owned' : ''}${isStay ? ' is-stay' : ''}" data-name="${esc(f.name)}" data-section="${f.sectionIndex}" style="left:${(f.x - 75).toFixed(1)}px;top:${f.y.toFixed(1)}px">
    <button class="fig-main" type="button" data-name="${esc(f.name)}" aria-label="查看${esc(f.name)}">
      <span class="fig-art">
        <img src="${esc(imgSrc(n))}" alt="${esc(f.name)}" draggable="false">
      </span>
      <span class="fig-name">${esc(f.name)}${tier ? `<i class="tier t-${esc(tier)}">${esc(tier)}</i>` : ''}${inStayCity ? '<i class="stay-tag" title="手动暂住：重排时固定在此府，计入该府人数和配额名额">暂住</i>' : ''}</span>
      <span class="fig-cap">${esc(n.epithet || '')}</span>
    </button>
    <button class="lived-btn" type="button" data-lived="${esc(f.name)}" title="${isLived ? '点击取消入住' : '标记为已入住'}">${isLived ? '✓ 已入住' : '＋ 入住'}</button>
    <button class="owned-btn" type="button" data-owned="${esc(f.name)}" title="${isOwned ? '点击取消拥有' : '标记为已拥有'}">${isOwned ? '✓ 已拥有' : '＋ 拥有'}</button>
  </div>`;
}

function statRow(key, label, hit) {
  const body = hit.length
    ? hit.map(n => `<button class="stat-name" type="button" data-stat-name="${esc(n)}" title="${esc(n)} · 天赋「${esc(NODES[n].talent || '')}」：${esc(NODES[n].talentDesc || '')}">${esc(n)}</button>`).join('<span class="stat-sep">、</span>')
    : '<span class="stat-none">—</span>';
  return `<div class="stats-row"><span class="stats-key">${label}</span><span class="stats-count">${hit.length}<i>人</i></span><div class="stats-names">${body}</div></div>`;
}
function statsPanelHTML(names, title, color, subText) {
  const mainRows = STAT_ATTRS.map(([k, label]) => statRow(k, label, names.filter(n => NODES[n] && (NODES[n].cats || []).includes(k))));
  const extras = STAT_EXTRA.map(([k, label]) => ({k, label, hit: names.filter(n => NODES[n] && NODES[n].tgroup === k)}))
    .filter(x => x.hit.length);
  const covered = names.filter(n => NODES[n] && ((NODES[n].cats || []).length || NODES[n].tgroup)).length;
  return `<div class="poster-stats module-stats"${color ? ` style="--mc:${color}"` : ''}>
    <div class="stats-head"><b>${esc(title)}</b><span>${subText || `${names.length} 位 · 按天赋描述对应的工作领域归类 · 兼项计入多项 · 覆盖 ${covered} / ${names.length}`}</span></div>
    <div class="stats-body">${mainRows.join('')}</div>
    ${extras.length ? `<div class="stats-extra">
      <span class="stats-extra-title">其他天赋</span>
      ${extras.map(x => statRow(x.k, x.label, x.hit)).join('')}
    </div>` : ''}
  </div>`;
}
function statsHTML(city, namesOverride) {
  const names = namesOverride || city.figures.map(f => f.name);
  const covered = names.filter(n => NODES[n] && ((NODES[n].cats || []).length || NODES[n].tgroup)).length;
  return statsPanelHTML(names, '天赋统计', null, `按天赋描述对应的工作领域归类 · 兼项计入多项 · 共覆盖 ${covered} / ${names.length} 位居民`);
}

function mapSectionHTML(sec, si, nLived) {
  const m = sec.map;
  const secNames = new Set(sec.members);
  const edgeCount = EDGES.filter(e => secNames.has(e.a) && secNames.has(e.b)).length;
  const edges = m.edges.map(e => {
    const both = state.lived.has(e.a) && state.lived.has(e.b);
    const bothOwned = state.owned.has(e.a) && state.owned.has(e.b);
    return `<g class="map-edge edge-${e.type}${both ? ' is-lived-edge' : ''}${bothOwned ? ' is-owned-edge' : ''}" data-type="${e.type}" data-edge-id="${e.id}" data-a="${esc(e.a)}" data-b="${esc(e.b)}">
      <line x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}"/>
      <text class="map-elabel" x="${e.mx}" y="${e.my}">${esc(e.label)}</text>
    </g>`;
  }).join('');
  const clusters = m.clusters.map(c => `<div class="map-cluster" style="left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;--cc:${c.color}"><span class="map-cluster-label">${esc(c.label)}<i>${c.count}</i></span></div>`).join('');
  const nodes = m.nodes.map(n => {
    const nd = NODES[n.name]; const lv = state.lived.has(n.name); const ow = state.owned.has(n.name);
    const st = !!state.stays[n.name] && (state.mode === 'all' || state.stays[n.name] === CITY_OF[n.name]);
    return `<div class="map-node${lv ? ' is-lived' : ''}${ow ? ' is-owned' : ''}${st ? ' is-stay' : ''}" data-map-name="${esc(n.name)}" style="left:${n.left}px;top:${n.top}px">
      <button class="map-main" type="button" data-map-name="${esc(n.name)}" title="${esc(n.name)} · ${esc(nd.epithet || '')}">
        <span class="map-art"><img src="${esc(imgSrc(nd))}" alt="${esc(n.name)}" draggable="false"></span>
        <span class="map-name">${esc(n.name)}</span>
      </button>
      <span class="map-actions">
        <button class="map-lived" type="button" data-lived="${esc(n.name)}" title="${lv ? '点击取消入住' : '标记为已入住'}">${lv ? '✓ 取消入住' : '＋ 入住'}</button>
        <button class="map-owned" type="button" data-owned="${esc(n.name)}" title="${ow ? '点击取消拥有' : '标记为已拥有'}">${ow ? '✓ 取消拥有' : '＋ 拥有'}</button>
      </span>
    </div>`;
  }).join('');
  const visibleEdges = m.edges.filter(e => !state.hidden.has(e.type)).length;
  const hiddenLabels = TYPE_ORDER.filter(t => state.hidden.has(t)).map(t => TYPE_LABEL[t]).join('、');
  const clusterStats = m.clusters.map((c, i) => {
    const names = m.nodes.filter(n => n.cluster === i).map(n => n.name);
    return statsPanelHTML(names, c.label, c.color);
  }).join('');
  const collapsed = state.collapsed.has(sec.label);
  return `<section class="poster-sec poster-sec-map${collapsed ? ' is-collapsed' : ''}" data-sec="${si}">
    <div class="sec-head is-toggleable" data-toggle-sec="${esc(sec.label)}" title="点击展开 / 收起"><span class="sec-no">${String(si + 1).padStart(2, '0')}</span><h2>${esc(sec.label)}</h2><span class="sec-meta">${sec.members.length} 位 · ${nLived} 位已入住</span><button class="sec-toggle" type="button" data-toggle-sec="${esc(sec.label)}" aria-expanded="${!collapsed}">${collapsed ? '展开 ▼' : '收起 ▲'}</button></div>
    <div class="sec-collapsible${collapsed ? ' is-collapsed' : ''}">
      <div class="map-wrap" style="width:${m.width}px;height:${m.height}px" data-nodes="${m.nodes.length}" data-total="${m.edges.length}" data-visible="${visibleEdges}" data-hidden="${hiddenLabels}">
        <div class="map-hint" id="mapHint">同屏总览 ${m.nodes.length} 位 · 显示 ${visibleEdges} / ${m.edges.length} 条关系${hiddenLabels ? '（已隐藏：' + hiddenLabels + '）' : ''} · 悬停人物高亮关系 · 悬停可标记入住/拥有 · 点击人物查看生平</div>
        ${clusters}
        <svg class="map-lines" viewBox="0 0 ${m.width} ${m.height}" width="${m.width}" height="${m.height}" aria-hidden="true">${edges}</svg>
        ${nodes}
      </div>
      <div class="map-cluster-stats">${clusterStats}</div>
    </div>
  </section>`;
}

function setMapFocus(name) {
  const wrap = $('#poster .map-wrap');
  if (!wrap) return;
  const has = !!name;
  wrap.classList.toggle('has-focus', has);
  const hot = new Set(); let cnt = 0;
  if (has) {
    EDGES.forEach(e => {
      if (e.a === name || e.b === name) { cnt++; hot.add(e.a === name ? e.b : e.a); }
    });
  }
  $$('.map-node', wrap).forEach(el => {
    const n = el.dataset.mapName;
    el.classList.toggle('is-focus', has && n === name);
    el.classList.toggle('is-hot', has && n !== name && hot.has(n));
  });
  $$('.map-edge', wrap).forEach(el => {
    el.classList.toggle('is-lit', has && (el.dataset.a === name || el.dataset.b === name));
  });
  const hint = $('#mapHint');
  if (hint) {
    if (has) {
      hint.textContent = `${name} · ${cnt} 条关系 · 点击人物查看生平`;
    } else {
      const total = wrap.dataset.total, vis = wrap.dataset.visible, hid = wrap.dataset.hidden;
      hint.textContent = `同屏总览 ${wrap.dataset.nodes} 位 · 显示 ${vis} / ${total} 条关系${hid ? '（已隐藏：' + hid + '）' : ''} · 悬停人物高亮关系 · 悬停可标记入住/拥有 · 点击人物查看生平`;
    }
  }
}

function pairPersonHTML(f) {
  const n = NODES[f.name]; const lv = state.lived.has(f.name);
  const ow = state.owned.has(f.name);
  const st = !!state.stays[f.name] && (state.mode === 'all' || state.stays[f.name] === CITY_OF[f.name]);
  return `<div class="pair-person${lv ? ' is-lived' : ''}${ow ? ' is-owned' : ''}${st ? ' is-stay' : ''}" data-person="${esc(f.name)}">
    <button class="pair-main" type="button" data-pair-name="${esc(f.name)}" title="${esc(f.name)} · ${esc(n.epithet || '')}">
      <span class="pair-art"><img src="${esc(imgSrc(n))}" alt="${esc(f.name)}" draggable="false"></span>
      <span class="pair-name">${esc(f.name)}</span>
    </button>
    <span class="pair-actions">
      <button class="lived-btn pair-lived${lv ? ' is-lived-btn' : ''}" type="button" data-lived="${esc(f.name)}" title="${lv ? '点击取消入住' : '标记为已入住'}">${lv ? '✓ 已入住' : '＋ 入住'}</button>
      <button class="owned-btn pair-owned${ow ? ' is-owned-btn' : ''}" type="button" data-owned="${esc(f.name)}" title="${ow ? '点击取消拥有' : '标记为已拥有'}">${ow ? '✓ 已拥有' : '＋ 拥有'}</button>
    </span>
  </div>`;
}

function compactStatsHTML(names) {
  const statBlock = (k, label) => {
    const hit = names.filter(n => NODES[n] && (NODES[n].cats || []).includes(k));
    if (!hit.length) return '';
    const body = hit.map(n => `<button class="stat-name" type="button" data-stat-name="${esc(n)}">${esc(n)}</button>`).join('<i>·</i>');
    return `<span class="pair-stat"><b>${label}</b>${body}</span>`;
  };
  const stats = STAT_ATTRS.map(([k, label]) => statBlock(k, label)).filter(Boolean).join('');
  const extras = STAT_EXTRA.map(([k, label]) => ({k, label, hit: names.filter(n => NODES[n] && NODES[n].tgroup === k)}))
    .filter(x => x.hit.length)
    .map(x => `<span class="pair-stat pair-stat-extra"><b>${x.label}</b>${x.hit.map(n => `<button class="stat-name" type="button" data-stat-name="${esc(n)}">${esc(n)}</button>`).join('<i>·</i>')}</span>`)
    .join('');
  return (stats || extras) ? `<div class="pair-stats">${stats}${extras}</div>` : '';
}

function renderSubSecHTML(city, sec, ord, parentLabel) {
  const key = parentLabel + '::' + sec.label;
  const collapsed = state.collapsed.has(key);
  const nLived = sec.members.filter(n => state.lived.has(n)).length;
  const secIdx = sec.index != null ? sec.index : ord;
  const figs = city.figures.filter(f => f.sectionIndex === secIdx).slice().sort((a, b) => a.x - b.x);
  const rel = EDGES.find(e => sec.members.includes(e.a) && sec.members.includes(e.b));
  const conn = sec.connectors && sec.connectors[0];
  const relId = rel ? rel.id : (conn ? conn.edgeId : null);
  const relLabel = rel ? rel.label : (conn ? conn.label : '');
  const relType = rel ? rel.type : (conn ? conn.type : 'game');
  const statsHtml = compactStatsHTML(sec.members);
  const p0 = figs[0] ? pairPersonHTML(figs[0]) : '';
  const p1 = figs[1] ? pairPersonHTML(figs[1]) : '';
  const bothOwned = sec.members.length > 1 && sec.members.every(n => state.owned.has(n));
  const link = relId != null
    ? `<button class="pair-link edge-${esc(relType)}${bothOwned ? ' is-owned-link' : ''}" type="button" data-goto-edge="${relId}" title="${esc(rel ? (rel.note || rel.label) : relLabel)}"><span class="pair-edge-label">${esc(relLabel)}</span><span class="pair-line"></span></button>`
    : '';
  return `<section class="poster-subsec pair-card${collapsed ? ' is-collapsed' : ''}" data-sub="${ord}">
    <div class="subsec-head is-toggleable" data-toggle-sec="${esc(key)}" title="点击展开 / 收起">
      <span class="subsec-no">${String(ord + 1).padStart(2, '0')}</span>
      <h3>${esc(sec.label)}</h3>
      <span class="subsec-meta">${sec.members.length} 位 · ${nLived} 位已入住</span>
      <button class="sec-toggle sub-toggle" type="button" data-toggle-sec="${esc(key)}" aria-expanded="${!collapsed}">${collapsed ? '展开 ▼' : '收起 ▲'}</button>
    </div>
    <div class="sec-collapsible${collapsed ? ' is-collapsed' : ''}">
      <div class="pair-row">${p0}${link}${p1}</div>
      ${statsHtml}
    </div>
  </section>`;
}

function renderNoLinkSecHTML(city, sec, si) {
  const collapsed = state.collapsed.has(sec.label);
  const nLived = sec.members.filter(n => state.lived.has(n)).length;
  const secIdx = sec.index != null ? sec.index : si;
  const figs = city.figures.filter(f => f.sectionIndex === secIdx).slice().sort((a, b) => a.x - b.x);
  return `<section class="poster-sec poster-sec-nolink${collapsed ? ' is-collapsed' : ''}" data-sec="${si}">
    <div class="sec-head is-toggleable" data-toggle-sec="${esc(sec.label)}" title="点击展开 / 收起">
      <span class="sec-no">${String(si + 1).padStart(2, '0')}</span>
      <h2>${esc(sec.label)}</h2>
      <span class="sec-meta">${sec.members.length} 位 · ${nLived} 位已入住 · 暂无直接关系线</span>
      <button class="sec-toggle" type="button" data-toggle-sec="${esc(sec.label)}" aria-expanded="${!collapsed}">${collapsed ? '展开 ▼' : '收起 ▲'}</button>
    </div>
    <div class="sec-collapsible${collapsed ? ' is-collapsed' : ''}">
      <div class="nolink-card">
        <div class="pair-row nolink-row">${figs.map(f => pairPersonHTML(f)).join('')}</div>
        ${compactStatsHTML(sec.members)}
      </div>
    </div>
  </section>`;
}

function renderParentSecHTML(city, sec, si) {
  const collapsed = state.collapsed.has(sec.label);
  const nLived = sec.members.filter(n => state.lived.has(n)).length;
  const children = sec.children.map((ch, ci) => renderSubSecHTML(city, ch, ci, sec.label)).join('');
  return `<section class="poster-sec poster-sec-parent${collapsed ? ' is-collapsed' : ''}" data-sec="${si}">
    <div class="sec-head is-toggleable" data-toggle-sec="${esc(sec.label)}" title="点击展开 / 收起">
      <span class="sec-no">${String(si + 1).padStart(2, '0')}</span>
      <h2>${esc(sec.label)}</h2>
      <span class="sec-meta">${sec.members.length} 位 · ${sec.children.length} 对小模块 · ${nLived} 位已入住</span>
      <button class="sec-toggle" type="button" data-toggle-sec="${esc(sec.label)}" aria-expanded="${!collapsed}">${collapsed ? '展开 ▼' : '收起 ▲'}</button>
    </div>
    <div class="sec-collapsible${collapsed ? ' is-collapsed' : ''}">
      <div class="sub-sec-list">${children}</div>
    </div>
  </section>`;
}

function updateRulesModal() {
  const mask = $('#rulesMask'), modal = $('#rulesModal');
  if (!mask || !modal) return;
  const open = isCityMode(state.mode) && state.rulesOpen;
  mask.classList.toggle('is-open', open);
  modal.classList.toggle('is-open', open);
  document.body.classList.toggle('rules-open', open);
}

function resetRulesDraft() {
  if (state.rulesApplied && state.appliedOrder && state.appliedChecked) {
    state.ruleOrder = state.appliedOrder.slice();
    state.ruleChecked = Object.assign({unique: true}, state.appliedChecked);
    state.unlockedCities = (state.appliedUnlocked || PREF_CITY_IDS).slice();
    state.cityCaps = Object.assign({}, state.appliedCaps || {});
    state.quotas = Object.assign({}, state.appliedQuotas || {});
  } else {
    state.ruleOrder = RULE_ORDER_DEFAULT.slice();
    state.ruleChecked = Object.assign({}, RULE_CHECKED_DEFAULT);
    state.unlockedCities = PREF_CITY_IDS.slice();
    state.cityCaps = {};
    state.quotas = {};
  }
  saveRuleset();
}
function closeRules() {
  if (!state.rulesOpen) return;
  resetRulesDraft();
  state.rulesOpen = false;
  updateRulesModal();
}

function updateDataModal() {
  const mask = $('#dataMask'), modal = $('#dataModal');
  if (!mask || !modal) return;
  mask.classList.toggle('is-open', !!state.dataOpen);
  modal.classList.toggle('is-open', !!state.dataOpen);
}
function closeDataModal() {
  if (!state.dataOpen) return;
  state.dataOpen = false;
  updateDataModal();
}
function updateBuildingModal() {
  const mask = $('#buildingMask'), modal = $('#buildingModal');
  if (!mask || !modal) return;
  mask.classList.toggle('is-open', !!state.buildingOpen);
  modal.classList.toggle('is-open', !!state.buildingOpen);
}
function closeBuildingModal() {
  if (!state.buildingOpen) return;
  state.buildingOpen = false;
  updateBuildingModal();
}
function renderBuildingModal() {
  const body = $('#buildingBody');
  if (!body) return;
  body.innerHTML = `<div class="rules-box">
    <div class="rules-title">全部建筑可用州府</div>
    <p class="rule-sub">全部建筑与可建造州府（来源：《江南百景图_建筑州府对照表》）；<b class="bt-mark">●</b> 表示有居民天赋点名、分配规则会用到的建筑；「场所」是游戏里的玩法地点和特殊场所（码头、商行、漕运、宅邸等），也参与天赋建筑限定。</p>
    <div class="bt-filters">${buildingFiltersHTML()}</div>
    <div class="bt-count">${buildingCountText()}</div>
    <table class="rule-table bt-table"><thead><tr><th>类别</th><th>建筑</th><th>可用州府</th><th>州府数</th></tr></thead><tbody>${buildingTableBodyHTML()}</tbody></table>
  </div>`;
  updateBuildingModal();
}

/* ---------- 分卷总览 ---------- */
// 当前分配下 14 个地点的汇总：人数、天赋构成、配额缺口、已入住 / 已拥有 / 暂住
function overviewData() {
  const alloc = customEightVols || BASE_EIGHT_VOLS;
  const volById = Object.fromEntries(alloc.map(v => [v.id, v]));
  const effQuotas = effectiveQuotas(state.quotas, state.ruleChecked);
  const underByCity = {};
  quotaIssues(effQuotas, alloc).under.forEach(x => {
    (underByCity[x.cid] = underByCity[x.cid] || []).push(x);
  });
  const stayTargets = {};
  Object.keys(state.stays).forEach(n => {
    if (!NODES[n]) return;
    const cid = state.stays[n];
    stayTargets[cid] = (stayTargets[cid] || 0) + 1;
  });
  const totals = {count: 0, lived: 0, owned: 0, stays: Object.keys(state.stays).filter(n => NODES[n]).length};
  const groups = [];
  [['eight', '八府分卷'], ['other', '其他地点']].forEach(([modeId, label]) => {
    const m = MODE_BY_ID[modeId];
    const rows = m.volumes.map(base => {
      const vol = volById[base.id] || base;
      const names = vol.figures.map(f => f.name);
      const cats = {};
      STAT_ATTRS.forEach(([k]) => { cats[k] = 0; });
      names.forEach(n => (NODES[n].cats || []).forEach(c => { if (cats[c] != null) cats[c]++; }));
      const lived = names.filter(n => state.lived.has(n)).length;
      const owned = names.filter(n => state.owned.has(n)).length;
      totals.count += names.length;
      totals.lived += lived;
      totals.owned += owned;
      return {
        id: base.id, name: base.meta.name, short: base.meta.short, color: base.meta.color,
        count: names.length, cats, under: underByCity[base.id] || [],
        lived, owned, stays: stayTargets[base.id] || 0,
      };
    });
    groups.push({ modeId, label, rows });
  });
  return { groups, totals, custom: !!customEightVols };
}
function updateOverviewModal() {
  const mask = $('#overviewMask'), modal = $('#overviewModal');
  if (!mask || !modal) return;
  mask.classList.toggle('is-open', !!state.overviewOpen);
  modal.classList.toggle('is-open', !!state.overviewOpen);
}
function closeOverviewModal() {
  if (!state.overviewOpen) return;
  state.overviewOpen = false;
  updateOverviewModal();
}
function gotoOverviewCity(modeId, cityId) {
  closeOverviewModal();
  if (!MODE_BY_ID[modeId] || !isCityMode(modeId)) return;
  if (state.mode !== modeId) {
    applyMode(modeId);
    state.cityId = CITY_BY_ID[cityId] ? cityId : CITIES[0].id;
    state.rulesOpen = false;
    saveView();
    renderModeNav(); renderTabs(); renderPoster();
    closeDrawer();
  } else {
    state.cityId = CITY_BY_ID[cityId] ? cityId : CITIES[0].id;
    saveView();
    renderTabs(); renderPoster();
    closeDrawer();
  }
  window.scrollTo({top: 0, behavior: 'smooth'});
}
function renderOverviewModal() {
  const body = $('#overviewBody');
  if (!body) return;
  const data = overviewData();
  const catLabels = STAT_ATTRS.map(([, label]) => label);
  const t = data.totals;
  const groupsHtml = data.groups.map(g => `
    <tr class="ov-group"><td colspan="${catLabels.length + 6}">${esc(g.label)} · ${g.rows.length} 处</td></tr>
    ${g.rows.map(r => `<tr class="ov-row" data-ov-mode="${g.modeId}" data-ov-city="${r.id}" tabindex="0" title="点击查看${esc(r.name)}">
      <td class="ov-city"><i class="ov-dot" style="--dot:${esc(r.color || '#8a7a5c')}"></i>${esc(r.name)}</td>
      <td class="num">${r.count}</td>
      ${STAT_ATTRS.map(([k]) => { const n = r.cats[k]; return `<td class="num${n ? '' : ' is-zero'}">${n}</td>`; }).join('')}
      <td class="ov-under">${r.under.length ? r.under.map(x => `${esc(x.label)} ${x.actual}/${x.n}`).join('、') : '<span class="ov-ok">—</span>'}</td>
      <td class="num">${r.lived}</td>
      <td class="num">${r.owned}</td>
      <td class="num">${r.stays}</td>
    </tr>`).join('')}
  `).join('');
  body.innerHTML = `<div class="rules-box ov-box">
    <div class="rules-title">分卷总览</div>
    <p class="rule-sub">当前分配：${data.custom ? '已按规则重排（自定义）' : '默认精调'}；覆盖 8 个州府与 6 处其他地点。天赋构成按天赋描述对应的工作领域归类，兼项各计一次；配额缺口按当前生效的天赋配额对比当前分配结果。<b>点击任意一行</b>跳到该地点查看。</p>
    <div class="ov-summary">共 <b>${t.count}</b> 位居民 · 已入住 <b>${t.lived}</b> · 已拥有 <b>${t.owned}</b> · 暂住 <b>${t.stays}</b></div>
    <div class="ov-scroll">
      <table class="rule-table ov-table">
        <thead><tr><th>地点</th><th class="num">人数</th>${catLabels.map(l => `<th class="num">${l}</th>`).join('')}<th>配额缺口</th><th class="num">已入住</th><th class="num">已拥有</th><th class="num">暂住</th></tr></thead>
        <tbody>${groupsHtml}</tbody>
      </table>
    </div>
  </div>`;
  updateOverviewModal();
}

/* ---------- 确认框（与页面同一套样式，代替浏览器原生弹框） ---------- */
// 显示确认框并等待选择：resolve(true) 为确定，false 为取消（含点遮罩、按 Esc）
function confirmDialog(opts) {
  return new Promise(resolve => { state.confirm = Object.assign({}, opts, {resolve}); renderConfirm(); });
}
function renderConfirm() {
  const mask = $('#confirmMask'), modal = $('#confirmModal');
  if (!mask || !modal) return;
  const c = state.confirm;
  mask.classList.toggle('is-open', !!c);
  modal.classList.toggle('is-open', !!c);
  const body = $('#confirmBody');
  if (!c) { if (body) body.innerHTML = ''; return; }
  body.innerHTML = `<div class="rules-box">
    <div class="rules-title" id="confirmTitle">${esc(c.title || '请确认')}</div>
    <p class="confirm-msg">${esc(c.message)}${(c.notes || []).map(t => `<span class="confirm-note">${esc(t)}</span>`).join('')}</p>
    <div class="confirm-btns">
      <button type="button" class="rule-btn ghost" id="confirmCancel">${esc(c.cancelText || '取消')}</button>
      <button type="button" class="rule-btn primary" id="confirmOk">${esc(c.okText || '确定')}</button>
    </div>
  </div>`;
  const ok = $('#confirmOk');
  if (ok) ok.focus();
}
function closeConfirm(result) {
  const c = state.confirm;
  if (!c) return;
  state.confirm = null;
  renderConfirm();
  c.resolve(!!result);
}
function renderDataModal() {
  const body = $('#dataBody');
  if (!body) return;
  const total = Object.keys(NODES).length;
  const custom = customEightVols ? '自定义重排' : '默认分配';
  body.innerHTML = `<div class="rules-box data-box">
    <div class="rules-title">数据导入 / 导出</div>
    <p class="data-desc">当前数据只保存在这个浏览器里。导出为 JSON 后可备份或换设备；导入会覆盖当前浏览器中的入住、拥有、暂住、规则与视图设置。</p>
    <div class="data-summary">
      <span>已入住 <b>${state.lived.size}</b> / ${total}</span>
      <span>已拥有 <b>${state.owned.size}</b> / ${total}</span>
      <span>暂住 <b>${Object.keys(state.stays).length}</b> 人</span>
      <span>规则：<b>${custom}</b></span>
      <span>关系名称：<b>${state.showLabels ? '显示' : '隐藏'}</b></span>
    </div>
    <div class="data-btns">
      <button type="button" class="rule-btn primary" id="dataExportBtn">导出 JSON</button>
      <button type="button" class="rule-btn ghost" id="dataImportBtn">导入 JSON</button>
    </div>
    <input type="file" id="dataImportFile" accept="application/json,.json" hidden>
    <div class="data-msg" id="dataMsg">导出的文件包含：入住/拥有名单、暂住地点、规则勾选与顺序、关系名称开关、上次所在视图。</div>
  </div>`;
  const fileInput = $('#dataImportFile');
  if (fileInput) fileInput.addEventListener('change', handleDataFileChange);
  updateDataModal();
}
function dataExportPayload() {
  return {
    app: '江南人物志',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      lived: Array.from(state.lived),
      owned: Array.from(state.owned),
      stays: Object.assign({}, state.stays),
      rules: {
        order: state.ruleOrder.slice(),
        checked: Object.assign({}, state.ruleChecked),
        unlocked: state.unlockedCities.slice(),
        caps: Object.assign({}, state.cityCaps),
        quotas: cleanQuotas(state.quotas),
        applied: !!state.rulesApplied,
        appliedOrder: state.appliedOrder ? state.appliedOrder.slice() : (state.rulesApplied ? state.ruleOrder.slice() : null),
        appliedChecked: state.appliedChecked ? Object.assign({}, state.appliedChecked) : (state.rulesApplied ? Object.assign({}, state.ruleChecked) : null),
        appliedUnlocked: state.appliedUnlocked ? state.appliedUnlocked.slice() : (state.rulesApplied ? state.unlockedCities.slice() : null),
        appliedCaps: state.appliedCaps ? Object.assign({}, state.appliedCaps) : (state.rulesApplied ? Object.assign({}, state.cityCaps) : null),
        appliedQuotas: state.appliedQuotas ? cleanQuotas(state.appliedQuotas) : (state.rulesApplied ? cleanQuotas(state.quotas) : null)
      },
      showLabels: !!state.showLabels,
      view: { mode: state.mode, cityId: state.cityId }
    }
  };
}
function exportDataJSON() {
  const payload = dataExportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const name = `江南人物志-数据-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 300);
  const msg = $('#dataMsg');
  if (msg) { msg.className = 'data-msg is-ok'; msg.textContent = `已导出 ${name}`; }
  toast('已导出浏览器数据');
}
function normalizeImportedRuleset(r) {
  const order = normalizeRuleOrder(r.order);
  const checked = Object.assign({}, CURATED_CHECKED);
  if (r.checked && typeof r.checked === 'object') {
    RULE_CHECK_IDS.forEach(id => {
      if (id === 'unique') checked[id] = true;
      else if (typeof r.checked[id] === 'boolean') checked[id] = r.checked[id];
      else if (id === 'rare' || id === 'toushi') checked[id] = typeof r.checked.building === 'boolean' ? r.checked.building : !!CURATED_CHECKED[id];
      else checked[id] = !!CURATED_CHECKED[id];
    });
  }
  let unlocked = Array.isArray(r.unlocked) ? r.unlocked.filter(c => EIGHT_CITY_IDS.includes(c)) : PREF_CITY_IDS.slice();
  let appliedUnlocked = null;
  if (Array.isArray(r.appliedUnlocked)) appliedUnlocked = r.appliedUnlocked.filter(c => EIGHT_CITY_IDS.includes(c));
  else if (r.applied) appliedUnlocked = unlocked.slice();
  const cleanCaps = obj => {
    const out = {};
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      Object.keys(obj).forEach(cid => {
        const n = Number(obj[cid]);
        if (EIGHT_CITY_IDS.includes(cid) && Number.isFinite(n) && n >= 1) out[cid] = Math.floor(n);
      });
    }
    return out;
  };
  const caps = cleanCaps(r.caps);
  let appliedCaps = null;
  if (r.appliedCaps) appliedCaps = cleanCaps(r.appliedCaps);
  else if (r.applied) appliedCaps = Object.assign({}, caps);
  const quotas = cleanQuotas(r.quotas);
  let appliedQuotas = null;
  if (r.appliedQuotas) appliedQuotas = cleanQuotas(r.appliedQuotas);
  else if (r.applied) appliedQuotas = Object.assign({}, quotas);
  let appliedOrder = null, appliedChecked = null;
  if (r.appliedOrder || r.appliedChecked) {
    const ao = normalizeRuleOrder(Array.isArray(r.appliedOrder) ? r.appliedOrder : order.slice());
    appliedOrder = ao;
    appliedChecked = {unique: true};
    RULE_CHECK_IDS.forEach(id => {
      if (id === 'unique') return;
      appliedChecked[id] = (r.appliedChecked && typeof r.appliedChecked[id] === 'boolean') ? r.appliedChecked[id] : checked[id];
    });
  } else if (r.applied) {
    appliedOrder = order.slice();
    appliedChecked = Object.assign({}, checked);
  }
  // 旧版默认精调（限定分配州府未勾）迁移为只勾 8 个州府
  if (legacyDefaultChecked(checked)) { checked.unlocked = true; unlocked = PREF_CITY_IDS.slice(); }
  if (appliedChecked && legacyDefaultChecked(appliedChecked)) { appliedChecked.unlocked = true; appliedUnlocked = PREF_CITY_IDS.slice(); }
  return {order, checked, unlocked, appliedUnlocked, caps, appliedCaps, quotas, appliedQuotas, applied: !!r.applied, appliedOrder, appliedChecked};
}
function parseImportedData(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('文件内容不是有效的 JSON 对象');
  const d = (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) ? obj.data : obj;
  const eightIds = new Set(BASE_EIGHT_VOLS.map(c => c.id));
  const out = {};
  let recognized = false;
  if (Array.isArray(d.lived)) {
    recognized = true;
    out.lived = Array.from(new Set(d.lived.filter(n => typeof n === 'string' && Object.prototype.hasOwnProperty.call(NODES, n))));
  }
  if (Array.isArray(d.owned)) {
    recognized = true;
    out.owned = Array.from(new Set(d.owned.filter(n => typeof n === 'string' && Object.prototype.hasOwnProperty.call(NODES, n))));
  }
  if (d.stays && typeof d.stays === 'object' && !Array.isArray(d.stays)) {
    recognized = true;
    out.stays = {};
    Object.keys(d.stays).forEach(n => {
      const cid = d.stays[n];
      if (NODES[n] && typeof cid === 'string' && eightIds.has(cid) && cid !== BASE_CITY_OF[n]) out.stays[n] = cid;
    });
  }
  if (d.rules && typeof d.rules === 'object' && !Array.isArray(d.rules)) {
    recognized = true;
    out.rules = normalizeImportedRuleset(d.rules);
  }
  if (typeof d.showLabels === 'boolean') { recognized = true; out.showLabels = d.showLabels; }
  if (d.view && typeof d.view === 'object' && !Array.isArray(d.view)) {
    recognized = true;
    out.view = {
      mode: MODE_BY_ID[d.view.mode] ? d.view.mode : null,
      cityId: typeof d.view.cityId === 'string' ? d.view.cityId : null
    };
  }
  if (!recognized) throw new Error('未找到可导入的数据字段');
  return out;
}
function applyImportedData(imp) {
  if (imp.lived) state.lived = new Set(imp.lived);
  if (imp.owned) state.owned = new Set(imp.owned);
  if (imp.stays) state.stays = imp.stays;
  if (imp.rules) {
    state.ruleOrder = imp.rules.order;
    state.ruleChecked = imp.rules.checked;
    state.unlockedCities = imp.rules.unlocked || PREF_CITY_IDS.slice();
    state.cityCaps = imp.rules.caps || {};
    state.rulesApplied = imp.rules.applied;
    state.appliedOrder = imp.rules.appliedOrder || null;
    state.appliedChecked = imp.rules.appliedChecked || null;
    state.appliedUnlocked = imp.rules.appliedUnlocked || (imp.rules.applied ? state.unlockedCities.slice() : null);
    state.appliedCaps = imp.rules.appliedCaps || (imp.rules.applied ? Object.assign({}, state.cityCaps) : null);
    state.quotas = imp.rules.quotas || {};
    state.appliedQuotas = imp.rules.appliedQuotas || (imp.rules.applied ? Object.assign({}, state.quotas) : null);
  }
  if (imp.showLabels !== undefined) state.showLabels = imp.showLabels;
  saveLived(); saveOwned(); saveStays(); saveRuleset(); saveShowLabels();
  rebuildAppliedVolumes();
  const rawView = imp.view || {};
  const savedCity = rawView.cityId && ALL_CITY_BY_ID[rawView.cityId] ? rawView.cityId : null;
  const targetMode = viewModeFor((rawView.mode && MODE_BY_ID[rawView.mode]) ? rawView.mode : state.mode, savedCity);
  applyMode(targetMode);
  state.cityId = (savedCity && CITY_BY_ID[savedCity]) ? savedCity : (CITY_BY_ID[state.cityId] ? state.cityId : CITIES[0].id);
  saveView();
  closeDrawer(); closeRules();
  renderModeNav(); renderTabs(); renderPoster(); updateLivedCount();
}
async function handleDataFileChange(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  const msg = $('#dataMsg');
  try {
    const text = await file.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw new Error('不是有效的 JSON 文件'); }
    const imp = parseImportedData(parsed);
    if (!(await confirmDialog({ title: '导入数据', message: '导入将覆盖当前浏览器中的入住、拥有、暂住、规则与视图设置。', okText: '导入' }))) return;
    applyImportedData(imp);
    renderDataModal();
    const m2 = $('#dataMsg');
    if (m2) { m2.className = 'data-msg is-ok'; m2.textContent = '导入成功，页面数据已更新。'; }
    toast('数据已导入');
  } catch (err) {
    if (msg) { msg.className = 'data-msg is-error'; msg.textContent = '导入失败：' + (err && err.message ? err.message : '文件格式错误'); }
  }
}

let RULES_HTML = `<div class="rules-box">
    <div class="rules-title">分卷 · 分配规则</div>
    <ol class="rules-list">
      <li data-rule="unique"><i>1</i><b>唯一归属</b>：每人只归一处州府；独处人物归入「同府独行」。</li>
      <li data-rule="owned"><i>2</i><b>仅按已拥有分配</b>：只分配并展示已拥有角色；未拥有角色不显示，也不参与关系牵引。</li>
      <li data-rule="unlocked"><i>3</i><b>限定分配州府</b>：勾选后只在下方勾选的地点内分配，未勾选的地点不会分到人；取消勾选 = 不限制（全部 14 个地点都可分配）。若「天赋建筑与特殊去重」给出的州府都不在已勾选范围，则放宽到已勾选范围内分配。<div class="unlock-city-list"></div></li>
      <li data-rule="dev"><i>4</i><b>开荒发展优先</b>：建造、探险、理财类优先应天 / 苏州开局城，农务、制作次之；适合前期开地、升级、攒铜钱。会把多数人向应天 / 苏州集中，建议配合各府上限使用。</li>
      <li data-rule="building"><i>2</i><b>天赋建筑与特殊去重</b>：勾选下方子规则组合生效：
        <div class="rule-sublist">
          <label class="rule-subitem"><input type="checkbox" data-rule-check="building"><span><b>天赋建筑限定（含地点专属）</b>：按天赋所需建筑 / 场所限定可用州府；点名多个建筑时，可去任一对应建筑所在州府；地点专属（仓城 / 川沙堡、步天观星 / 星宿关卡、桃花村、徽商经营、漕运、商行、宁波商船、水上建筑、灭火工作等）只能去指定地点所在州府。</span></label>
          <label class="rule-subitem"><input type="checkbox" data-rule-check="rare"><span><b>稀有建筑优先</b>：点名多个建筑时，优先安排到最稀有建筑所在的州府（如上官婉儿→印刷厂仅扬州→扬州；花宜芳→子衿衣阁仅绍兴→绍兴）；关闭后可按任一对应建筑州府分配。</span></label>
          <label class="rule-subitem"><input type="checkbox" data-rule-check="toushi"><span><b>投食槽类特殊去重</b>：史立清、燕阿紫、钟驰、邓远鹄、桃朵儿、高优 6 位投食槽类角色，每府至多安排 1 人。</span></label>
        </div>
      </li>
      <li data-rule="balance"><i>5</i><b>州府均衡与人才补缺</b>：优先补齐各府缺少的天赋（农务、建造、制作、理财、探险），并疏散人数或独行扎堆的州府；鸡鸣山与江宁县、白雪镇、棕影岛、龙宫、椰子岛不参与均衡。若「人物关系尽量同府」排在其前，不会拆散已有（已拥有）关系的人，只调整无关系可牵引者；若「历史与故事补齐」排在其前，有明确历史线索的人不会被挪走，无线索或线索打平的人再由本规则继续分配。</li>
      <li data-rule="statue"><i>3</i><b>雕像与地标优先</b>：在允许的州府中，优先去有对应雕像 / 地标祝福的州府（如罗素月 → 苏州白公狸、李星罗 → 应天桃花村）；不会突破『天赋建筑限定』划定的范围。
        <details class="rule-detail"><summary>查看雕像与地标对应表</summary><table class="rule-table"><thead><tr><th>州府</th><th>雕像 / 地标</th><th>祝福建筑（相关天赋）</th></tr></thead><tbody><tr><td rowspan="6">应天</td><td>青龙雕像</td><td>林场、造纸厂、锯木厂</td></tr><tr><td>织女雕像</td><td>织布坊、裁缝铺</td></tr><tr><td>当康雕像</td><td>农田、鱼塘</td></tr><tr><td>灶神雕像</td><td>水井、餐馆</td></tr><tr><td>财神雕像</td><td>画室、布匹店</td></tr><tr><td>桃花村（地标）</td><td>采集类（桃花村限定）</td></tr><tr><td rowspan="7">苏州</td><td>仙鹤铜像</td><td>寿材店、炼丹炉</td></tr><tr><td>白公狸</td><td>炼丹炉、药铺、草药田</td></tr><tr><td>美仁狸</td><td>丝织坊、绣坊</td></tr><tr><td>通贵狸</td><td>丝绸店</td></tr><tr><td>分水狸</td><td>画室、寿材店</td></tr><tr><td>玄武铜像</td><td>养鸭场、鱼塘</td></tr><tr><td>海涌狸</td><td>林场、锯木厂</td></tr><tr><td rowspan="2">扬州</td><td>西王母像</td><td>玉器工坊</td></tr><tr><td>千秋灵漆</td><td>漆树林</td></tr><tr><td rowspan="1">松江</td><td>盐事司</td><td>煮盐场</td></tr></tbody></table></details>
      </li>
      <li data-rule="specialty"><i>4</i><b>州府特色优先</b>：按各州府特色安排农务 / 制作 / 理财类天赋：杭州理财、应天与苏州制作（应天兼农务）、松江农务+制作、徽州农务+理财、扬州制作+理财、绍兴制作+理财、宁波理财+制作；建造 / 探险类不参与本条。与其他规则同时生效时，按面板上的固定顺序依次比较。
        <details class="rule-detail"><summary>查看各州府特色一览</summary>
          <div class="rule-city-list"><div class="rule-city-row"><b>杭州</b><span>理财为主（商栈）</span></div><div class="rule-city-row"><b>应天</b><span>农务＋制作综合（农田、云锦）</span></div><div class="rule-city-row"><b>苏州</b><span>制作为主（丝织、刺绣）</span></div><div class="rule-city-row"><b>松江</b><span>农务＋制作（棉纺：改良农田、标布）</span></div><div class="rule-city-row"><b>徽州</b><span>农务＋理财（徽商经营、油菜花、茶、竹、猪）</span></div><div class="rule-city-row"><b>扬州</b><span>制作＋理财（印刷、玉器、香粉、漕运）</span></div><div class="rule-city-row"><b>绍兴</b><span>制作＋理财（黄酒、越瓷、衣饰、商行）</span></div><div class="rule-city-row"><b>宁波</b><span>理财＋制作（市舶商船、铜镜）</span></div><div class="rule-city-row"><b>鸡鸣山</b><span>观星专图（步天观星、星宿关卡）</span></div></div>
        </details>
      </li>
      <li data-rule="relation"><i>5</i><b>人物关系尽量同府</b>：让互为关系的人物尽量同府；实在无法同府时保留「跨府 · 目标府」提示。</li>
      <li data-rule="history"><i>6</i><b>历史与故事补齐</b>：依据简介中的籍贯与故事地点补齐归属；无明确线索时沿用默认归属（若后面还有规则，可继续调整）。</li>
      <li data-rule="caps"><i>11</i><b>各府入住上限</b>：为各州府设定入住人数上限，超出的人会迁往仍有空位且规则损失最小的州府；留空 = 不限，修改后需重新点「按当前规则重排」。
        <div class="cap-panel">
          <div class="cap-grid"></div>
          <div class="cap-foot"><span class="cap-hint"></span><button type="button" class="cap-clear" id="capClearBtn">清空上限</button></div>
          <div class="cap-warn" id="capWarn"></div>
        </div>
      </li>
      <li data-rule="quota"><i>4</i><b>天赋配额</b>：为各州府设定五类天赋至少要几个人；填了 N 的格子重排后至少 N 人，多出来的人不受限制，留空 = 不限。不足的名额由排在后面的规则决定谁来补；暂住的人物计入所在府的名额。
        <div class="quota-panel">
          <table class="quota-table"><thead><tr><th>州府</th><th>农务</th><th>建造</th><th>制作</th><th>理财</th><th>探险</th><th>合计</th></tr></thead><tbody></tbody></table>
          <div class="cap-foot"><span class="cap-hint quota-hint"></span><button type="button" class="cap-clear" id="quotaClearBtn">清空配额</button></div>
          <div class="quota-warn" id="quotaWarn"></div>
        </div>
      </li>
    </ol>
  </div>`;

/* ---------- 全部建筑可用州府表（可筛选） ---------- */
// 数据来自 window.BUILDINGS：附件《江南百景图_建筑州府对照表》+ 天赋点名的场所 / 书局；talent=true 表示有居民天赋点名
const BUILDINGS = window.BUILDINGS || [];
const BT_CATS = ['农务', '制作', '商业', '场所'];
const BT_CITY_NAMES = ['应天', '苏州', '杭州', '松江', '徽州', '扬州', '绍兴', '宁波', '鸡鸣山', '江宁县', '白雪镇', '棕影岛', '龙宫', '椰子岛'];
const buildingFilter = { cat: 'all', op: 'any', n: 2, city: 'all' };   // op: any 不限 / max 不超过 n 个 / eq 正好 n 个；city: all 不限
function filterBuildings() {
  return BUILDINGS.filter(b => {
    if (buildingFilter.cat !== 'all' && b.cat !== buildingFilter.cat) return false;
    if (buildingFilter.city !== 'all' && !b.cities.includes(buildingFilter.city)) return false;
    if (buildingFilter.op === 'max') return b.cities.length <= buildingFilter.n;
    if (buildingFilter.op === 'eq') return b.cities.length === buildingFilter.n;
    return true;
  });
}
function buildingFiltersHTML() {
  const chips = [['all', '全部']].concat(BT_CATS.map(c => [c, c]))
    .map(([id, label]) => `<button type="button" class="bt-chip${buildingFilter.cat === id ? ' is-on' : ''}" data-bt-cat="${id}" aria-pressed="${buildingFilter.cat === id}">${label}</button>`).join('');
  const opOpts = [['any', '不限'], ['max', '不超过'], ['eq', '正好']]
    .map(([v, l]) => `<option value="${v}"${buildingFilter.op === v ? ' selected' : ''}>${l}</option>`).join('');
  const cityOpts = [['all', '不限']].concat(BT_CITY_NAMES.map(c => [c, c]))
    .map(([v, l]) => `<option value="${v}"${buildingFilter.city === v ? ' selected' : ''}>${l}</option>`).join('');
  const maxN = Math.max(1, ...BUILDINGS.map(b => b.cities.length));
  const numOpts = Array.from({ length: maxN }, (_, i) => i + 1)
    .map(n => `<option value="${n}"${buildingFilter.n === n ? ' selected' : ''}>${n}</option>`).join('');
  return `<span class="bt-label">类别</span><span class="bt-chips">${chips}</span>
    <span class="bt-label">可用州府</span>
    <select id="btCity" class="bt-select" aria-label="可用州府">${cityOpts}</select>
    <span class="bt-label">可用州府数</span>
    <select id="btOp" class="bt-select" aria-label="可用州府数条件">${opOpts}</select>
    <select id="btNum" class="bt-select" aria-label="可用州府数"${buildingFilter.op === 'any' ? ' disabled' : ''}>${numOpts}</select><span class="bt-unit">个</span>`;
}
function buildingCountText() {
  return `共 ${BUILDINGS.length} 个建筑，当前显示 ${filterBuildings().length} 个`;
}
function buildingTableBodyHTML() {
  const vis = filterBuildings();
  if (!vis.length) return '<tr><td colspan="4" class="bt-empty">没有符合条件的建筑</td></tr>';
  const rows = [];
  for (let i = 0; i < vis.length;) {
    let j = i;
    while (j < vis.length && vis[j].cat === vis[i].cat) j++;
    for (let k = i; k < j; k++) {
      const b = vis[k];
      const mark = b.talent ? `<span class="bt-mark" title="有居民天赋点名，分配规则会用到">●</span>` : '';
      rows.push(`<tr>${k === i ? `<td rowspan="${j - i}">${esc(b.cat)}</td>` : ''}<td>${esc(b.name)}${mark}</td><td>${esc(b.cities.join('、'))}</td><td class="bt-n">${b.cities.length}</td></tr>`);
    }
    i = j;
  }
  return rows.join('');
}
// 筛选变化时只重画筛选条、计数和表体，不重绘整个弹窗（保留滚动位置）
function refreshBuildingTable() {
  const body = document.querySelector('#buildingBody');
  if (!body) return;
  const filters = body.querySelector('.bt-filters');
  if (filters) filters.innerHTML = buildingFiltersHTML();
  const tbody = body.querySelector('.bt-table tbody');
  if (tbody) tbody.innerHTML = buildingTableBodyHTML();
  const count = body.querySelector('.bt-count');
  if (count) count.textContent = buildingCountText();
}

/* ---------- 规则重排引擎 ---------- */
const RULE_TYPE_PRIORITY = {history:0, legend:1, adapted:2, original:3};
const RULE_BASE_INDEX = {};
Object.keys(NODES).forEach((n, i) => { RULE_BASE_INDEX[n] = i; });

function compareScoreTuples(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

// 补名额：人数不足的格子里，只在「移动后提升大于 0」的人里挑提升最大的挪进来，直到该格人数达到名额。
// 「提升」是同一个人在目标府与当前府的得分序列之差，按当前规则顺序做字典序比较。
// 不看入住上限：补进来的人如果让该府超限，由后面的上限处理挪走与配额无关的人。
function settleQuota(ctx) {
  const { cityIds, statAttrs, effQuotas, cellCount, assignment, names, candidatesFor, scoreFor, movable, qCats, compare, zero, applyMove } = ctx;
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
      if ((cellCount[cid][cat] || 0) >= effQuotas[cid][cat]) continue;
      for (const name of names) {
        if (!movable(name) || !qCats(name).includes(cat)) continue;
        if (assignment[name] === cid || !candidatesFor(name).includes(cid)) continue;
        const g = gainOf(name, cid);
        if (compare(g, zero) <= 0) continue;
        if (!pick || compare(g, pick.g) > 0) pick = {name, to: cid, g};
      }
    }
    if (!pick) break;
    applyMove(pick.name, pick.to);
  }
}

function computeRuleAssignment(opts) {
  const meta = RULE_META || {};
  const allowed = meta.allowed || {};
  const rareMap = meta.rare || {};
  const rareAllowed = meta.rareAllowed || {};
  const statueCities = meta.statueCities || {};
  const toushi = new Set(meta.toushi || []);
  const cityIds = BASE_EIGHT_VOLS.map(c => c.id);
  const order = [];
  state.ruleOrder.forEach(id => {
    if (id === 'unique') return;
    if (id === 'building') {
      if (state.ruleChecked.building) order.push('building');
      if (state.ruleChecked.rare) order.push('rare');
      if (state.ruleChecked.toushi) order.push('toushi');
    } else if (state.ruleChecked[id]) {
      order.push(id);
    }
  });
  const relIdx = order.indexOf('relation');
  const balIdx = order.indexOf('balance');
  const relationBeforeBalance = relIdx !== -1 && balIdx !== -1 && relIdx < balIdx;
  const bindingOn = !!state.ruleChecked.building;
  const rareOn = !!state.ruleChecked.rare;
  const ownedOnlyOn = !!state.ruleChecked.owned;
  const unlockedOn = !!state.ruleChecked.unlocked;
  const unlockedIdx = state.ruleOrder.indexOf('unlocked');
  const buildingIdx = state.ruleOrder.indexOf('building');
  const unlockedFirst = unlockedIdx !== -1 && (buildingIdx === -1 || unlockedIdx < buildingIdx);
  const unlockedSet = new Set((state.unlockedCities && state.unlockedCities.length) ? state.unlockedCities : cityIds);
  const allowedFor = name => {
    let eff = null;
    if (rareOn && rareMap[name] && rareMap[name].length) eff = rareMap[name];
    else if (bindingOn) {
      const full = rareAllowed[name] || allowed[name];
      eff = full && full.length ? full : null;
    }
    // 「限定分配州府」排在建筑之前时：若建筑 / 稀有建筑限定的州府都不在限定范围，放宽到限定范围（限定优先）
    if (eff && unlockedOn && unlockedFirst && !eff.some(c => unlockedSet.has(c))) return null;
    return eff;
  };

  const canAssign = name => !(ownedOnlyOn && !state.owned.has(name));
  // 暂住的人物在重排时固定：手动优先，建筑限定与限定分配州府对其让步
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
    // 暂住的人计入该府人数和配额名额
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
  // 配额是最少人数：名额未满时，算进前 N 个的人记 +1；名额已满或留空记 0，多出来的人不扣分、也不被赶走。
  // 「未满」按扣除本人之后的人数判断，所以已在名额内的人不会被后来者挤走；兼项的人同时算进两类名额。
  const cellFree = (name, cid, cat) => {
    const row = effQuotas[cid];
    const n = row ? row[cat] : null;
    if (n == null) return null;
    return n - (cellCount[cid][cat] || 0) + (assignment[name] === cid && qCats(name).includes(cat) ? 1 : 0);
  };
  const quotaScore = (name, cid) => {
    const row = effQuotas[cid];
    if (!row) return 0;
    return qCats(name).some(cat => row[cat] != null && cellFree(name, cid, cat) > 0) ? 1 : 0;
  };

  const adjEdges = {};
  EDGES.forEach(e => {
    (adjEdges[e.a] = adjEdges[e.a] || []).push(e);
    (adjEdges[e.b] = adjEdges[e.b] || []).push(e);
  });
  const EDGE_W = {history: 1.25, legend: 1.25, game: 1.0, theme: 0.4};
  const SPEC = {
    yingtian: {制作: 1.0, 农务: 0.9, 理财: 0.2},
    suzhou: {制作: 1.0, 农务: 0.4, 理财: 0.4},
    hangzhou: {理财: 1.0, 农务: 0.25, 制作: 0.25},
    songjiang: {农务: 1.0, 制作: 0.9},
    huizhou: {农务: 0.9, 理财: 0.9, 制作: 0.5},
    yangzhou: {制作: 0.9, 理财: 0.9},
    shaoxing: {制作: 0.85, 理财: 0.8},
    ningbo: {理财: 0.85, 制作: 0.8},
    jimingshan: {},
    jiangning: {},
    baixue: {},
    zongying: {},
    longgong: {},
    yezi: {}
  };
  const HISTORY_CUES = {
    yingtian: ['应天','金陵','南京','江宁','白下','建康','石头城'],
    suzhou: ['苏州','吴门','吴县','姑苏','长洲','吴江','吴中','虎丘','阊门'],
    hangzhou: ['杭州','钱塘','西湖','临安','仁和','余杭','孤山'],
    songjiang: ['松江','华亭','上海县','云间','青浦','九峰','川西','川沙'],
    huizhou: ['徽州','歙县','休宁','黟县','婺源','祁门','绩溪','徽商','新安','歙砚','徽墨'],
    yangzhou: ['扬州','广陵','江都','仪真','瓜洲','瘦西湖','淮扬'],
    shaoxing: ['绍兴','会稽','山阴','越州','余姚','诸暨','上虞','新昌','兰亭','鉴湖'],
    ningbo: ['宁波','鄞县','四明','明州','奉化','慈溪','定海','镇海','象山','天一阁'],
    jimingshan: ['鸡鸣山','观星台','步天观星','星宿关卡'],
    jiangning: ['江宁县','江宁府','江宁'],
    baixue: ['白雪镇','汤泉山庄','冰钓','冰雪竞速'],
    zongying: ['棕影岛'],
    longgong: ['龙宫','龙族','东海','潮汐','镇海神珍'],
    yezi: ['椰子岛']
  };
  const ownHistoryCache = {};
  const ownHistoryScores = name => {
    if (!ownHistoryCache[name]) {
      const nd = NODES[name] || {};
      const text = `${nd.desc || ''} ${nd.epithet || ''} ${nd.era || ''}`;
      const scores = {};
      Object.keys(HISTORY_CUES).forEach(c => {
        let sc = 0;
        HISTORY_CUES[c].forEach(k => {
          let idx = 0;
          while (true) {
            const at = text.indexOf(k, idx);
            if (at === -1) break;
            sc++; idx = at + k.length;
          }
        });
        if (sc > 0) scores[c] = sc;
      });
      ownHistoryCache[name] = scores;
    }
    return ownHistoryCache[name];
  };
  const historyScoreCache = {};
  const historyScore = (name, cid) => {
    if (!historyScoreCache[name]) {
      const total = Object.assign({}, ownHistoryScores(name));
      // 故事/同僚脉络：亲近人物传记中的地点提供较弱的历史归属线索
      (adjEdges[name] || []).forEach(e => {
        const other = e.a === name ? e.b : e.a;
        if (ownedOnlyOn && !state.owned.has(other)) return;
        const os = ownHistoryScores(other);
        Object.keys(os).forEach(c => { total[c] = (total[c] || 0) + os[c] * 0.12; });
      });
      historyScoreCache[name] = total;
    }
    return historyScoreCache[name][cid] || 0;
  };
  const catsOf = name => NODES[name].cats || [];
  const specialtyScore = (name, cid) => {
    const table = SPEC[cid] || {};
    let best = 0;
    catsOf(name).forEach(c => { if (table[c] != null) best = Math.max(best, table[c]); });
    return best;
  };
  const DEV_CAT = {建造: 1.0, 探险: 0.95, 理财: 0.9, 农务: 0.6, 制作: 0.55};
  const DEV_CITY = {yingtian: 1.0, suzhou: 0.98, hangzhou: 0.8, songjiang: 0.78, huizhou: 0.65, yangzhou: 0.6, shaoxing: 0.55, ningbo: 0.5, jimingshan: 0.2};
  const devScore = (name, cid) => {
    let w = 0;
    catsOf(name).forEach(c => { if (DEV_CAT[c] != null) w = Math.max(w, DEV_CAT[c]); });
    // 轻微拥挤惩罚：让应天/苏州两座开局城分摊，而不是所有人都压到应天
    return w * (DEV_CITY[cid] || 0) - (balCityCount[cid] || 0) * 0.0006;
  };
  // 州府均衡与人才补缺：补足各府缺失天赋，同时疏散人数与独行扎堆的州府（鸡鸣山为观星专图、新增的县/镇/岛/宫不参与均衡）
  const BALANCE_CAT_W = {农务: 1.0, 建造: 0.85, 制作: 0.8, 理财: 0.75, 探险: 0.7};
  const BALANCE_SKIP = new Set(['jimingshan', 'jiangning', 'baixue', 'zongying', 'longgong', 'yezi']);
  const BALANCE_CITY_IDS = cityIds.filter(c => !BALANCE_SKIP.has(c));
  const balanceNames = ownedOnlyOn ? Object.keys(NODES).filter(n => state.owned.has(n)) : Object.keys(NODES);
  const balanceNameSet = new Set(balanceNames);
  const balCityCount = {};
  const balCatCount = {};
  cityIds.forEach(cid => { balCityCount[cid] = 0; balCatCount[cid] = {}; });
  const balCatsOf = name => ((NODES[name] && NODES[name].cats) || []).filter(c => BALANCE_CAT_W[c] != null);
  balanceNames.forEach(n => {
    const c = assignment[n];
    if (balCityCount[c] == null) return;
    balCityCount[c]++;
    balCatsOf(n).forEach(cat => { balCatCount[c][cat] = (balCatCount[c][cat] || 0) + 1; });
  });
  const balMove = (name, from, to) => {
    if (!balanceNameSet.has(name) || from === to) return;
    const cats = balCatsOf(name);
    if (balCityCount[from] != null) {
      balCityCount[from]--;
      cats.forEach(cat => { balCatCount[from][cat] = Math.max(0, (balCatCount[from][cat] || 0) - 1); });
    }
    if (balCityCount[to] != null) {
      balCityCount[to]++;
      cats.forEach(cat => { balCatCount[to][cat] = (balCatCount[to][cat] || 0) + 1; });
    }
  };
  const balRelAt = (name, cid) => {
    let cnt = 0;
    (adjEdges[name] || []).forEach(e => {
      const other = e.a === name ? e.b : e.a;
      if (balanceNameSet.has(other) && assignment[other] === cid) cnt++;
    });
    return cnt;
  };
  const balHasAnyRelation = name => {
    const es = adjEdges[name] || [];
    for (const e of es) {
      const other = e.a === name ? e.b : e.a;
      if (balanceNameSet.has(other)) return true;
    }
    return false;
  };
  const balIsolatedAt = (cid, excludeName) => {
    let iso = 0;
    for (const n of balanceNames) {
      if (n === excludeName || assignment[n] !== cid) continue;
      let connected = false;
      const es = adjEdges[n] || [];
      for (const e of es) {
        const other = e.a === n ? e.b : e.a;
        if (other === excludeName) continue;
        if (balanceNameSet.has(other) && assignment[other] === cid) { connected = true; break; }
      }
      if (!connected) iso++;
    }
    return iso;
  };
  const balanceScore = (name, cid) => {
    if (!balanceNameSet.has(name)) return 0;
    // 关系优先级高于均衡时：已有（已拥有）关系的人物完全交给关系/历史规则，不用均衡去拆散
    if (relationBeforeBalance && balHasAnyRelation(name)) return 0;
    if (BALANCE_SKIP.has(cid)) return BASE_CITY_OF[name] === cid ? 1 : 0;
    if (BALANCE_SKIP.has(BASE_CITY_OF[name])) return 0;
    const myCats = balCatsOf(name);
    let coverage = 0;
    myCats.forEach(cat => {
      const cntCat = balCatCount[cid] ? (balCatCount[cid][cat] || 0) : 0;
      const self = (assignment[name] === cid) ? 1 : 0;
      if (cntCat - self === 0) coverage += BALANCE_CAT_W[cat];
    });
    const others = balanceNames.length - 1;
    const target = others / Math.max(1, BALANCE_CITY_IDS.length);
    const cnt = Math.max(0, (balCityCount[cid] || 0) - (assignment[name] === cid ? 1 : 0));
    const crowd = Math.max(0, cnt - target);
    const slack = Math.max(0, target - cnt);
    const rel = balRelAt(name, cid);
    const iso = rel > 0 ? 0 : balIsolatedAt(cid, name);
    return coverage * 5 + slack * 0.45 - crowd * 0.5 - iso * 0.22;
  };
  const scoreFor = (name, cid) => {
    const out = [];
    for (const kind of order) {
      if (kind === 'building') {
        const al = allowedFor(name);
        out.push(al ? (al.includes(cid) ? 0 : -1e6) : 0);
      } else if (kind === 'rare') {
        out.push(0);
      } else if (kind === 'toushi') {
        if (!toushi.has(name)) {
          out.push(0);
        } else {
          let cnt = 0;
          toushi.forEach(o => { if (o !== name && (!ownedOnlyOn || state.owned.has(o)) && assignment[o] === cid) cnt++; });
          out.push(-cnt * 2);
        }
      } else if (kind === 'statue') {
        out.push((statueCities[name] && statueCities[name].includes(cid)) ? 1 : 0);
      } else if (kind === 'specialty') {
        out.push(specialtyScore(name, cid));
      } else if (kind === 'dev') {
        out.push(devScore(name, cid));
      } else if (kind === 'balance') {
        out.push(balanceScore(name, cid));
      } else if (kind === 'relation') {
        let sc = 0;
        (adjEdges[name] || []).forEach(e => {
          const other = e.a === name ? e.b : e.a;
          if (ownedOnlyOn && !state.owned.has(other)) return;
          if (assignment[other] === cid) sc += (EDGE_W[e.type] || 1);
        });
        out.push(sc);
      } else if (kind === 'history') {
        out.push(historyScore(name, cid));
      } else if (kind === 'quota') {
        out.push(quotaScore(name, cid));
      }
    }
    return out;
  };

  const names = Object.keys(NODES).sort((a, b) => ((adjEdges[b] || []).length - (adjEdges[a] || []).length) || (RULE_BASE_INDEX[a] - RULE_BASE_INDEX[b]));
  const candidatesFor = name => {
    const fx = fixedCity(name);
    if (fx) return [fx];
    const eff = allowedFor(name);
    let cands = eff ? eff.slice() : cityIds.slice();
    if (unlockedOn) {
      const inter = cands.filter(c => unlockedSet.has(c));
      if (inter.length) {
        cands = inter;
      } else if (eff && !unlockedFirst) {
        // 建筑 / 稀有建筑规则排在限定分配州府之前：保留建筑限定州府
      } else {
        cands = cityIds.filter(c => unlockedSet.has(c));
        if (!cands.length) cands = cityIds.slice();
      }
    }
    return cands;
  };
  const curatedBaseline = !(opts && opts.forcePasses) && isCuratedRuleset(state.ruleOrder, state.ruleChecked, state.unlockedCities);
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
    settleQuota({ cityIds, statAttrs: STAT_ATTRS, effQuotas, cellCount, assignment, names, candidatesFor, scoreFor, movable, qCats, compare: compareScoreTuples, zero: order.map(() => 0), applyMove });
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

  // 各府入住上限（仅在规则勾选时生效）：超限人员迁往仍有空位且规则损失最小的州府，再在限额内做局部优化
  const caps = effectiveCaps(state.cityCaps, state.ruleChecked);
  if (Object.keys(caps).length) {
    const counts = capCounts;
    const hasRoomFor = (name, cid) => {
      if (caps[cid] == null) return true;
      return counts[cid] - (assignment[name] === cid ? 1 : 0) < caps[cid];
    };
    const roomFor = hasRoomFor;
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
              // 先挪走不影响配额的人：dq 是挪走后这个人配额得分的下降（0 或 1），再按原来的「变好 / 不变 / 变差」比较
              const dq = quotaScore(name, oc) - quotaScore(name, c);
              const cmp = compareScoreTuples(scoreFor(name, c), scoreFor(name, oc));
              if (!pick || dq < pick.dq || (dq === pick.dq && (cmp > pick.cmp || (cmp === pick.cmp && c === BASE_CITY_OF[name])))) {
                pick = {name, to: c, cmp, dq};
              }
            }
          }
        }
        if (!pick) break;
        applyMove(pick.name, pick.to);
      }
    };
    repairCaps();
    for (let cycle = 0; cycle < (curatedBaseline && !hasQuota ? 0 : 3); cycle++) {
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
  return assignment;
}

const RULE_DIRECTED_KEYS = ['师','父','母','子','女','弟','妹','谋','作品','笔下','著','建造','靖难','太祖识才','凉国公','镇塔','举荐','传位','托孤','提携','妻弟','父女'];
function isDirectedLabel(label) {
  return RULE_DIRECTED_KEYS.some(k => (label || '').includes(k)) && !(label || '').includes('夫妻') && !(label || '').includes('双');
}
const RULE_STAGE_W = 1100, RULE_FIG_W = 150, RULE_SLOT = 224, RULE_ROW_PITCH = 400, RULE_TOP = 132;
function round1(v) { return Math.round(v * 10) / 10; }

function orderMembersForRule(members) {
  if (members.length <= 2) return members.slice();
  const set = new Set(members);
  const adj = new Map();
  members.forEach(m => adj.set(m, new Set()));
  EDGES.forEach(e => {
    if (set.has(e.a) && set.has(e.b)) { adj.get(e.a).add(e.b); adj.get(e.b).add(e.a); }
  });
  const idx = new Map(members.map((m, i) => [m, i]));
  const remaining = new Set(members);
  const placed = new Set();
  const order = [];
  while (remaining.size) {
    let pick = null, best = -Infinity;
    if (!order.length) {
      for (const n of remaining) {
        const sc = adj.get(n).size * 1000 - idx.get(n);
        if (sc > best) { best = sc; pick = n; }
      }
    } else {
      const last = order[order.length - 1];
      for (const n of remaining) {
        let links = 0;
        adj.get(n).forEach(x => { if (placed.has(x)) links++; });
        const sc = (adj.get(n).has(last) ? 100000 : 0) + links * 1000 + adj.get(n).size * 10 - idx.get(n);
        if (sc > best) { best = sc; pick = n; }
      }
    }
    order.push(pick); placed.add(pick); remaining.delete(pick);
  }
  return order;
}

function layoutRuleSection(members, si, tone, label, cityId, cityOf, edgePool) {
  const ordered = orderMembersForRule(members);
  const n = ordered.length;
  const k = Math.max(1, Math.ceil(n / 5));
  const base = Math.floor(n / k), extra = n % k;
  const rows = [];
  let ptr = 0;
  for (let r = 0; r < k; r++) {
    const sz = base + (r < extra ? 1 : 0);
    rows.push(ordered.slice(ptr, ptr + sz)); ptr += sz;
  }
  const pos = {}, figures = [];
  rows.forEach((row, ri) => {
    const L = row.length;
    const total = (L - 1) * RULE_SLOT + RULE_FIG_W;
    const start = (RULE_STAGE_W - total) / 2;
    row.forEach((name, ci) => {
      const x = round1(start + RULE_FIG_W / 2 + ci * RULE_SLOT);
      const y = RULE_TOP + ri * RULE_ROW_PITCH;
      pos[name] = {x, y, row: ri, col: ci};
      figures.push({name, x, y, row: ri, col: ci, sectionIndex: si, secY: si});
    });
  });
  const stageH = RULE_TOP + (rows.length - 1) * RULE_ROW_PITCH + 226 + 12;
  const memberSet = new Set(ordered);
  const secEdges = (edgePool || EDGES).filter(e => memberSet.has(e.a) || memberSet.has(e.b));
  const connectors = [];
  const chipMap = {};
  const bracketCands = [];
  secEdges.forEach(e => {
    const pa = pos[e.a], pb = pos[e.b];
    if (pa && pb && pa.row === pb.row) {
      const d = Math.abs(pa.col - pb.col);
      if (d === 1) {
        const xa = Math.min(pa.x, pb.x), xb = Math.max(pa.x, pb.x);
        const directed = isDirectedLabel(e.label);
        const target = pos[e.b] ? e.b : e.a;
        connectors.push({
          edgeId: e.id, type: e.type, label: e.label, kind: 'adj',
          x1: round1(xa + 56), x2: round1(xb - 56), y: round1(pa.y + 104),
          labelX: round1((xa + xb) / 2), labelY: round1(pa.y + 104 - 16),
          directed, targetX: directed ? round1(pos[target].x) : null
        });
      } else if (d > 1) {
        bracketCands.push({e, pa, pb, d});
      } else {
        chipMap[e.id] = e;
      }
    } else {
      chipMap[e.id] = e;
    }
  });
  // 同排非相邻边：走上方括号线（首排）或行间泳道，避免只剩“其他关系”标签
  bracketCands.sort((a, b) => a.d - b.d);
  const lanes0 = [[], [], [], [], []];
  const LANES = [228, 250, 272, 294, 316, 338, 360, 382];
  const laneGapOcc = new Map();
  const allocRowLane = (gap, xa, xb) => {
    const a0 = Math.min(xa, xb) - 38, b0 = Math.max(xa, xb) + 38;
    for (let li = 0; li < LANES.length; li++) {
      const key = gap + ':' + li;
      const occ = laneGapOcc.get(key) || [];
      if (occ.every(o => b0 <= o[0] || a0 >= o[1])) {
        occ.push([a0, b0]); laneGapOcc.set(key, occ); return LANES[li];
      }
    }
    return null;
  };
  bracketCands.forEach(({e, pa, pb}) => {
    const xa = Math.min(pa.x, pb.x), xb = Math.max(pa.x, pb.x);
    let ly = null;
    if (pa.row === 0) {
      const c1 = Math.min(pa.col, pb.col), c2 = Math.max(pa.col, pb.col);
      for (let li = 0; li < 5; li++) {
        if (!lanes0[li].some(l => !(c2 < l[0] || c1 > l[1]))) {
          lanes0[li].push([c1, c2]); ly = pa.y - 18 - li * 24; break;
        }
      }
    } else {
      const gap = pa.row - 1;
      const off = allocRowLane(gap, xa, xb);
      if (off != null) ly = RULE_TOP + gap * RULE_ROW_PITCH + off;
    }
    if (ly === null) { chipMap[e.id] = e; return; }
    connectors.push({
      edgeId: e.id, type: e.type, label: e.label, kind: 'bracket',
      x1: round1(xa), x2: round1(xb), yTop: round1(ly), yBot: round1(pa.y + 6),
      labelX: round1((xa + xb) / 2), labelY: round1(ly), directed: false
    });
  });
  // 同组跨行关系：从上方人物脚下经行间泳道绕到下方人物头顶
  const crossCands = Object.values(chipMap).filter(e => pos[e.a] && pos[e.b] && pos[e.a].row !== pos[e.b].row);
  crossCands.sort((a, b) => ((a.type === 'history' || a.type === 'legend' ? 0 : 1) - (b.type === 'history' || b.type === 'legend' ? 0 : 1)) || (Math.abs(pos[a.a].x - pos[a.b].x) - Math.abs(pos[b.a].x - pos[b.b].x)));
  // 多条线汇入同一人物时：上方共用一条出发主干，下方共用同一条垂直汇入主干
  let corridorUse = [0, 0];
  crossCands.forEach(e => {
    const pa = pos[e.a], pb = pos[e.b];
    if (!pa || !pb || pa.row === pb.row) return;
    let pu, pd, upName, dnName;
    if (pa.row < pb.row) { pu = pa; pd = pb; upName = e.a; dnName = e.b; } else { pu = pb; pd = pa; upName = e.b; dnName = e.a; }
    const ru = pu.row, rd = pd.row;
    const yStart = round1(pu.y + 212), yEnd = round1(pd.y + 2);
    const xCU = round1(pu.x), xCD = round1(pd.x);
    const xUs = xCU, xDs = xCD;
    const topLead = `M${xCU} ${yStart}`;
    // 目标端直接沿人物中心线垂直汇入，多条关系在视觉上合并为同一条竖线
    const mergeLead = `L${xCD} ${yEnd}`;
    let dPath = '', labelX, labelY;
    if (rd > ru + 1) {
      // 多行跨行线走外侧走廊，每条线占独立走廊槽位，避免重叠
      const left = (xCU + xCD) / 2 < 550;
      const slot = corridorUse[left ? 1 : 0] % 5;
      corridorUse[left ? 1 : 0]++;
      const edgeX = left ? (8 + slot * 12) : (1092 - slot * 12);
      const off1 = allocRowLane(ru, xUs, edgeX), off2 = allocRowLane(rd - 1, edgeX, xDs);
      if (off1 == null || off2 == null) return;
      const yBand1 = RULE_TOP + ru * RULE_ROW_PITCH + off1, yBand2 = RULE_TOP + (rd - 1) * RULE_ROW_PITCH + off2;
      dPath = `${topLead} L${xUs} ${round1(yBand1)} L${edgeX} ${round1(yBand1)} L${edgeX} ${round1(yBand2)} L${xDs} ${round1(yBand2)} ${mergeLead}`;
      if (Math.abs(xUs - edgeX) >= Math.abs(edgeX - xDs)) { labelX = (xUs + edgeX) / 2; labelY = yBand1 - 1; }
      else { labelX = (edgeX + xDs) / 2; labelY = yBand2 - 1; }
    } else if (Math.abs(xCU - xCD) < 2) {
      dPath = `M${xCU} ${yStart} L${xCD} ${yEnd}`;
      labelX = xCD; labelY = round1((yStart + yEnd) / 2);
    } else {
      const off = allocRowLane(ru, xUs, xDs);
      if (off == null) return;
      const yBand = RULE_TOP + ru * RULE_ROW_PITCH + off;
      dPath = `${topLead} L${xUs} ${round1(yBand)} L${xDs} ${round1(yBand)} ${mergeLead}`;
      labelX = (xUs + xDs) / 2; labelY = yBand - 1;
    }
    delete chipMap[e.id];
    const directed = isDirectedLabel(e.label);
    const topEnd = {x: xCU, y: yStart, dirx: 0, diry: -1};
    const botEnd = {x: xCD, y: yEnd, dirx: 0, diry: 1};
    // 仅方向性关系（君臣/父子/师徒等）画一个指向目标的箭头；无向关系（游戏羁绊等）不画箭头
    const arrowEnds = directed ? [e.b === upName ? topEnd : botEnd] : [];
    const targetEnd = directed ? 0 : null;
    connectors.push({
      edgeId: e.id, type: e.type, label: e.label, kind: 'crossrow', d: dPath,
      labelX: round1(labelX), labelY: round1(labelY),
      directed, targetEnd, arrowEnds,
      fromName: e.a, toName: e.b
    });
  });
  const chips = Object.values(chipMap).map(e => ({
    edgeId: e.id, a: e.a, b: e.b, label: e.label, type: e.type, note: e.note,
    cross: !(cityOf[e.a] === cityId && cityOf[e.b] === cityId)
  }));
  chips.sort((a, b) => (a.cross - b.cross) || (a.label.length - b.label.length) || a.label.localeCompare(b.label));
  return {
    index: si, label, tone, members: ordered, rows, stageH, connectors, chips,
    _figures: figures
  };
}

function buildCustomEightVolumes(assignment) {
  const cityIds = BASE_EIGHT_VOLS.map(c => c.id);
  const cityOf = {};
  const membersByCity = {};
  cityIds.forEach(cid => { membersByCity[cid] = []; });
  const onlyOwned = !!(state.ruleChecked && state.ruleChecked.owned);
  const baseOrder = [];
  BASE_EIGHT_VOLS.forEach(c => c.figures.forEach(f => {
    if (!onlyOwned || state.owned.has(f.name)) baseOrder.push(f.name);
  }));
  const visibleSet = new Set(baseOrder);
  const relevantEdges = onlyOwned ? EDGES.filter(e => visibleSet.has(e.a) && visibleSet.has(e.b)) : EDGES;
  baseOrder.forEach(name => {
    const cid = assignment[name] || BASE_CITY_OF[name];
    cityOf[name] = membersByCity[cid] ? cid : cityIds[0];
    membersByCity[cityOf[name]].push(name);
  });
  return BASE_EIGHT_VOLS.map((baseVol) => {
    const cid = baseVol.id;
    const members = membersByCity[cid];
    const memberSet = new Set(members);
    const cityEdges = relevantEdges.filter(e => memberSet.has(e.a) || memberSet.has(e.b));
    const adj = new Map();
    members.forEach(m => adj.set(m, new Set()));
    relevantEdges.forEach(e => {
      if (memberSet.has(e.a) && memberSet.has(e.b)) { adj.get(e.a).add(e.b); adj.get(e.b).add(e.a); }
    });
    const seen = new Set(), comps = [];
    members.forEach(start => {
      if (seen.has(start)) return;
      const st = [start]; seen.add(start); const comp = [];
      while (st.length) {
        const x = st.pop(); comp.push(x);
        adj.get(x).forEach(y => { if (!seen.has(y)) { seen.add(y); st.push(y); } });
      }
      comps.push(comp);
    });
    const minIdx = cp => Math.min(...cp.map(n => members.indexOf(n)));
    comps.sort((a, b) => (b.length - a.length) || (minIdx(a) - minIdx(b)));
    const sections = [];
    const singles = [];
    comps.forEach(comp => {
      if (comp.length === 1) { singles.push(comp[0]); return; }
      const ranked = comp.slice().sort((a, b) => {
        const da = adj.get(a).size, db = adj.get(b).size;
        if (da !== db) return db - da;
        const pa = RULE_TYPE_PRIORITY[NODES[a].type] ?? 9, pb = RULE_TYPE_PRIORITY[NODES[b].type] ?? 9;
        if (pa !== pb) return pa - pb;
        return RULE_BASE_INDEX[a] - RULE_BASE_INDEX[b];
      });
      const label = ranked.length === 2 ? `${ranked[0]} · ${ranked[1]}` : `${ranked[0]} · 关系群`;
      sections.push({members: ranked, label, tone: sections.length % 4});
    });
    if (singles.length) {
      singles.sort((a, b) => ((RULE_TYPE_PRIORITY[NODES[a].type] ?? 9) - (RULE_TYPE_PRIORITY[NODES[b].type] ?? 9)) || (RULE_BASE_INDEX[a] - RULE_BASE_INDEX[b]));
      sections.push({members: singles, label: '同府独行', tone: 0});
    }
    const figures = [];
    const sectionsOut = sections.map((sec, si) => {
      const laid = layoutRuleSection(sec.members, si, sec.tone, sec.label, cid, cityOf, relevantEdges);
      laid._figures.forEach(f => figures.push(f));
      delete laid._figures;
      return laid;
    });
    return {
      id: cid, meta: baseVol.meta, title: baseVol.title,
      sections: sectionsOut,
      figures: figures.sort((a, b) => (a.sectionIndex - b.sectionIndex) || (a.row - b.row) || (a.col - b.col)),
      stats: {nodes: members.length, edges: cityEdges.length, drawn: sectionsOut.reduce((n, s) => n + s.connectors.length, 0)}
    };
  });
}

function capDraftDeficit() {
  if (!capsEnabled(state.ruleChecked)) return null;
  const vals = EIGHT_CITY_IDS.map(id => state.cityCaps[id]);
  if (vals.some(v => v == null)) return null;
  const nums = vals.map(Number);
  if (nums.some(v => !Number.isFinite(v) || v < 1)) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  const ownedOnly = !!state.ruleChecked.owned;
  const need = ownedOnly ? state.owned.size : Object.keys(NODES).length;
  return sum < need ? {sum, need, deficit: need - sum, ownedOnly} : null;
}
// 除必选的「唯一归属」外一条规则都没勾时，点「按当前规则重排」按「默认分配」预设处理：
// 勾上默认精调规则、清掉已填的上限 / 配额数值（否则默认预设里勾着的「各府入住上限」会突然生效），
// 让面板上的勾选与预设高亮和重排结果对得上
function ensureDefaultRuleset() {
  const optionalOn = ['owned','unlocked','quota','building','rare','toushi','dev','balance','statue','specialty','relation','history','caps']
    .some(id => !!state.ruleChecked[id]);
  if (optionalOn) return false;
  state.ruleOrder = RULE_ORDER_DEFAULT.slice();
  state.ruleChecked = Object.assign({}, RULE_CHECKED_DEFAULT);
  state.unlockedCities = PREF_CITY_IDS.slice();
  state.cityCaps = {};
  state.quotas = {};
  return true;
}
function applyRuleset() {
  const filledDefault = ensureDefaultRuleset();
  const deficitInfo = capDraftDeficit();
  if (deficitInfo) {
    updateCapWarn();
    const warnEl = $('#capWarn');
    if (warnEl && warnEl.scrollIntoView) warnEl.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    toast(`上限合计不足：至少 ${deficitInfo.deficit} 人无法满足上限，请先修改各府上限`);
    return;
  }
  const nextOrder = state.ruleOrder.slice();
  const nextChecked = Object.assign({}, state.ruleChecked, {unique: true});
  const nextUnlocked = state.unlockedCities.slice();
  const nextCaps = Object.assign({}, state.cityCaps);
  const nextQuotas = Object.assign({}, state.quotas);
  const effCaps = effectiveCaps(nextCaps, nextChecked);
  const hasOverlay = Object.keys(effCaps).length > 0 || Object.keys(effectiveQuotas(nextQuotas, nextChecked)).length > 0;
  const nextCustom = (isCuratedRuleset(nextOrder, nextChecked, nextUnlocked) && !hasOverlay) ? null : buildCustomEightVolumes(computeRuleAssignment());
  if (nextCustom) {
    const overflow = capOverflowInfo(nextCustom, effCaps);
    if (overflow.over) {
      const warnEl = $('#capWarn');
      if (warnEl) {
        warnEl.textContent = `上限无法全部满足：${overflow.detail.join('、')} 超出上限（受建筑限定或暂住影响），请调整各府上限后再点「按当前规则重排」。`;
        if (warnEl.scrollIntoView) warnEl.scrollIntoView({block: 'nearest', behavior: 'smooth'});
      }
      toast(`仍有 ${overflow.over} 人超出上限，请调整各府上限`);
      return;
    }
  }
  state.appliedOrder = nextOrder;
  state.appliedChecked = nextChecked;
  state.appliedUnlocked = nextUnlocked;
  state.appliedCaps = nextCaps;
  state.appliedQuotas = nextQuotas;
  state.rulesApplied = true;
  saveRuleset();
  customEightVols = nextCustom;
  closeRules();
  closeDrawer();
  applyMode(isCityMode(state.mode) ? state.mode : 'eight');
  if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
  saveView();
  renderModeNav(); renderTabs(); renderPoster();
  window.scrollTo({top: 0, behavior: 'smooth'});
  toast(filledDefault ? '未勾选任何规则，已切回「默认分配」预设并重排' : (customEightVols ? '已按当前勾选与排序重排分卷' : '已显示默认精调分配'));
}
function resetRuleset() {
  state.ruleOrder = RULE_ORDER_DEFAULT.slice();
  state.ruleChecked = Object.assign({}, RULE_CHECKED_DEFAULT);
  state.unlockedCities = PREF_CITY_IDS.slice();
  state.cityCaps = {};
  state.quotas = {};
  state.rulesApplied = false;
  state.appliedOrder = null;
  state.appliedChecked = null;
  state.appliedUnlocked = null;
  state.appliedCaps = null;
  state.appliedQuotas = null;
  customEightVols = null;
  saveRuleset();
  closeRules();
  closeDrawer();
  applyMode(isCityMode(state.mode) ? state.mode : 'eight');
  if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
  saveView();
  renderModeNav(); renderTabs(); renderPoster();
  toast('已恢复默认分配与默认规则');
}

function capOverflowInfo(vols, caps) {
  const shortNames = RULE_CITY_SHORT;
  const out = {over: 0, detail: []};
  if (!vols || !caps) return out;
  EIGHT_CITY_IDS.forEach(cid => {
    const raw = caps[cid];
    const cap = Number(raw);
    if (raw === '' || raw == null || !Number.isFinite(cap) || cap < 1) return;
    const vol = vols.find(v => v.id === cid);
    const count = vol && vol.figures ? vol.figures.length : 0;
    if (count > Math.floor(cap)) {
      out.over += count - Math.floor(cap);
      out.detail.push(`${shortNames[cid] || cid} ${count}/${Math.floor(cap)}`);
    }
  });
  return out;
}
// 天赋配额的实际结果：各格实际人数与最少名额的差异。兼项的人按类别各计一次，与「天赋统计」一致；暂住的人计入名额
function quotaIssues(quotas, vols) {
  const actual = {};
  (vols || []).forEach(v => {
    actual[v.id] = {};
    v.figures.forEach(f => {
      (NODES[f.name].cats || []).forEach(cat => {
        actual[v.id][cat] = (actual[v.id][cat] || 0) + 1;
      });
    });
  });
  const under = [];
  EIGHT_CITY_IDS.forEach(cid => {
    const row = quotas[cid];
    if (!row) return;
    STAT_ATTRS.forEach(([cat, label]) => {
      const n = row[cat];
      if (n == null) return;
      const got = (actual[cid] && actual[cid][cat]) || 0;
      if (got < n) under.push({cid, label, n, actual: got});
    });
  });
  return {under};
}
function quotaIssueText(quotas, vols) {
  const under = quotaIssues(quotas, vols).under;
  return under.length ? '未凑满：' + under.map(x => `${RULE_CITY_SHORT[x.cid]} ${x.label} ${x.actual}/${x.n}`).join('、') : '';
}
// 填写时就能看出的矛盾：某府配额合计超过入住上限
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
  return lines.join(' ');
}
// 规则面板里的配额提示：填写时的矛盾 + 未凑满。未改动草稿时直接用已应用的结果；改了草稿就按当前填写的值预估一次重排
function quotaPanelWarnText() {
  if (!quotaEnabled(state.ruleChecked)) return '';
  const parts = [];
  const draft = quotaDraftWarnText();
  if (draft) parts.push(draft);
  const effDraft = effectiveQuotas(state.quotas, state.ruleChecked);
  if (Object.keys(effDraft).length) {
    const clean = state.rulesApplied && !rulesDraftDirty();
    const issues = clean
      ? quotaIssueText(effectiveQuotas(state.appliedQuotas, state.appliedChecked), customEightVols)
      : quotaIssueText(effDraft, buildCustomEightVolumes(computeRuleAssignment()));
    if (issues) parts.push(issues);
  }
  return parts.join(' ');
}
function computeRulesStatusText() {
  const appliedBase = state.rulesApplied && state.appliedOrder ? isCuratedRuleset(state.appliedOrder, state.appliedChecked, state.appliedUnlocked || state.unlockedCities) : false;
  const appliedActive = state.appliedOrder ? state.appliedOrder.filter(id => id !== 'unique' && !OVERLAY_RULE_IDS.includes(id) && isRuleEnabled(state.appliedChecked, id)) : [];
  const dirty = rulesDraftDirty();
  if (dirty) return '规则已改动，尚未应用（点击「按当前规则重排」后生效）';
  if (!state.rulesApplied) return '当前：默认精调分配（尚未重排）';
  const effCaps = effectiveCaps(state.appliedCaps, state.appliedChecked);
  const effQuotas = effectiveQuotas(state.appliedQuotas, state.appliedChecked);
  let text = (appliedBase ? '当前：默认精调分配' : `当前：已重排（生效优先级：${appliedActive.map(id => RULE_NAMES[id]).join(' → ') || '仅唯一归属'}）`) + (Object.keys(effCaps).length ? ' · 各府入住上限已生效' : '');
  if (Object.keys(effQuotas).length) {
    const under = quotaIssues(effQuotas, customEightVols).under.length;
    text += under ? ` · 天赋配额：${under} 处未凑满` : ' · 天赋配额已满足';
  }
  const overflow = capOverflowInfo(customEightVols, effCaps);
  return overflow.over ? `${text} · 上限不足：${overflow.over} 人超出上限（${overflow.detail.join('、')}）` : text;
}
function refreshRulesStatusLine() {
  const el = document.querySelector('#rulesBody .rules-status');
  if (el) el.textContent = computeRulesStatusText();
}
function buildRulesHTML() {
  const tmp = document.createElement('div');
  tmp.innerHTML = RULES_HTML;
  const box = tmp.firstElementChild;
  const list = box.querySelector('.rules-list');
  const items = {};
  Array.from(list.children).forEach(li => { items[li.dataset.rule] = li; });
  const orderedIds = orderedRuleIds().filter(id => items[id]);
  const setupItem = (id, num) => {
    const li = items[id];
    const subOn = id === 'building' ? ['building','rare','toushi'].map(k => !!state.ruleChecked[k]) : null;
    const on = id === 'unique' ? true : (id === 'building' ? subOn.some(Boolean) : !!state.ruleChecked[id]);
    li.className = 'rule-item' + (on ? '' : ' is-off');
    if (id === 'unlocked') {
      const ucList = li.querySelector('.unlock-city-list');
      if (ucList) {
        const empty = !state.unlockedCities.length;
        ucList.innerHTML = BASE_EIGHT_VOLS.map(c => {
          const ck = state.unlockedCities.includes(c.id);
          return `<label class="unlock-city${ck ? ' is-on' : ''}"><input type="checkbox" data-unlock-city="${c.id}"${ck ? ' checked' : ''}><span>${esc(c.meta.short)}</span></label>`;
        }).join('') + (!on
          ? '<span class="unlock-note">未勾选本规则：不限制地点，全部 14 个地点都可分配</span>'
          : (empty ? '<span class="unlock-note">未勾选任何地点：等同不限制（全部 14 个地点都可分配）</span>' : ''));
      }
    }
    if (id === 'caps') {
      const grid = li.querySelector('.cap-grid');
      if (grid) grid.innerHTML = BASE_EIGHT_VOLS.map(c => {
        const val = state.cityCaps[c.id] != null ? state.cityCaps[c.id] : '';
        return `<label class="cap-item"><span>${esc(c.meta.short)}</span><input type="number" min="1" step="1" inputmode="numeric" placeholder="不限" data-city-cap="${c.id}" value="${val}"></label>`;
      }).join('');
      const hint = li.querySelector('.cap-hint');
      if (hint) hint.textContent = on ? '' : '未勾选：上限暂不生效，已填数值会保留';
      const warn = li.querySelector('.cap-warn');
      if (warn) warn.textContent = capWarnText();
    }
    if (id === 'quota') {
      const tbody = li.querySelector('.quota-table tbody');
      if (tbody) tbody.innerHTML = quotaRowsHTML();
      const hint = li.querySelector('.quota-hint');
      if (hint) hint.textContent = on ? '' : '未勾选：配额暂不生效，已填数值会保留';
      const warn = li.querySelector('.quota-warn');
      if (warn) warn.textContent = quotaPanelWarnText();
    }
    // 有序规则按显示顺序重新编号；硬性条件不编号
    const numEl = li.querySelector(':scope > i');
    if (num != null) { if (numEl) numEl.textContent = String(num); }
    else if (numEl) numEl.remove();
    const ctrl = document.createElement('span');
    ctrl.className = 'rule-ctrl';
    if (id === 'building') {
      const allOn = subOn.every(Boolean);
      ctrl.innerHTML = `<input type="checkbox" data-rule-group="building" aria-label="启用：天赋建筑与特殊去重"${allOn ? ' checked' : ''}${subOn.some(Boolean) && !allOn ? ' data-indeterminate="1"' : ''}>`;
      li.insertBefore(ctrl, li.firstChild);
      li.querySelectorAll('.rule-subitem [data-rule-check]').forEach(chk => {
        const cid = chk.dataset.ruleCheck;
        const ck = !!state.ruleChecked[cid];
        chk.checked = ck;
        if (ck) chk.setAttribute('checked', '');
        else chk.removeAttribute('checked');
        chk.setAttribute('aria-label', '启用：' + RULE_NAMES[cid]);
        if (chk.parentElement) chk.parentElement.classList.toggle('is-off', !ck);
      });
    } else {
      ctrl.innerHTML = `<input type="checkbox" data-rule-check="${id}" aria-label="启用：${RULE_NAMES[id]}"${on ? ' checked' : ''}${id === 'unique' ? ' disabled title="必选基础约束：每人必须且只能归入一个州府"' : ''}>`;
      li.insertBefore(ctrl, li.firstChild);
    }
    // 受顺序影响的规则保留右侧拖动柄；硬性条件（num == null）没有拖动柄
    if (num != null) {
      const move = document.createElement('span');
      move.className = 'rule-move';
      move.innerHTML = `<span class="rule-drag" draggable="true" data-rule-drag="${id}" title="按住拖动调整优先级" aria-label="拖动排序"><i></i><i></i><i></i><i></i><i></i><i></i></span>`;
      li.appendChild(move);
    }
    return li;
  };
  // 重新组装：必选与硬性条件（固定顺序、不编号、不可拖动）+ 按优先级依次比较（可拖动排序、编号）
  while (list.firstChild) list.removeChild(list.firstChild);
  const hardList = document.createElement('ol');
  hardList.className = 'rules-list rules-hard';
  RULE_HARD_IDS.filter(id => items[id]).forEach(id => hardList.appendChild(setupItem(id, null)));
  orderedIds.forEach((id, idx) => list.appendChild(setupItem(id, idx + 1)));
  list.className = 'rules-list rules-ordered';
  // 两个分区做成顶部 Tab 切换，一次只看一组（分区标题即 Tab，面板内只留一行说明）
  const tabKey = state.rulesTab === 'ordered' ? 'ordered' : 'hard';
  const makePanel = (key, hint) => {
    const panel = document.createElement('div');
    panel.className = 'rules-panel';
    panel.dataset.rulesPanel = key;
    const hintEl = document.createElement('div');
    hintEl.className = 'rules-panel-hint';
    hintEl.textContent = hint;
    panel.appendChild(hintEl);
    if (tabKey !== key) panel.hidden = true;
    return panel;
  };
  const hardPanel = makePanel('hard', '勾选即生效，不受排序影响');
  hardPanel.appendChild(hardList);
  const orderedPanel = makePanel('ordered', '可拖动右侧手柄调整顺序，从上到下依次比较');
  const tabs = document.createElement('div');
  tabs.className = 'rules-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = [['hard', '必选与硬性条件'], ['ordered', '按优先级依次比较']].map(([key, label]) =>
    `<button type="button" class="rules-tab${tabKey === key ? ' is-active' : ''}" role="tab" aria-selected="${tabKey === key}" data-rules-tab="${key}">${label}</button>`).join('');
  box.className = 'rules-box rules-tabbed';
  box.insertBefore(tabs, list);
  box.insertBefore(hardPanel, list);
  box.insertBefore(orderedPanel, list);
  orderedPanel.appendChild(list);
  const status = computeRulesStatusText();
  const presetNow = presetDraftName();
  const presetCls = id => `preset-btn${presetNow === id ? ' is-active' : ''}`;
  const actions = document.createElement('div');
  actions.className = 'rules-actions';
  actions.innerHTML = `<div class="rules-presets"><span>预设：</span><button type="button" class="${presetCls('default')}" data-rules-preset="default" title="默认精调：限定分配州府只勾 8 个州府，建筑限定 + 雕像/特色/关系/历史，不按拥有过滤">默认分配（推荐）</button><button type="button" class="${presetCls('early')}" data-rules-preset="early" title="前期：只排已拥有角色，限定分配州府只勾应天 / 苏州开荒">初期开荒</button><button type="button" class="${presetCls('mid')}" data-rules-preset="mid" title="后期：限定分配州府只勾 8 个州府，关系优先 + 均衡补缺 + 天赋配额">中后期八府</button></div>
    <div class="rules-status">${status}</div>
    <div class="rules-btns">
      <button type="button" class="rule-btn ghost" id="rulesResetBtn">恢复默认分配</button>
      <button type="button" class="rule-btn primary" id="rulesApplyBtn">按当前规则重排</button>
    </div>
    <details class="rules-more"><summary>使用说明</summary><div class="rules-tip"><ul>
        <li><b>必选</b>：规则「唯一归属」必选，其余规则按需勾选。</li>
        <li><b>硬性条件</b>（勾选即生效，不受排序影响）：仅按已拥有分配、限定分配州府、天赋建筑与特殊去重（建筑限定 / 稀有建筑 / 投食槽去重）、各府入住上限。</li>
        <li><b>排序</b>：受顺序影响的规则可拖动右侧手柄调整优先级（越靠上越优先）；「必选与硬性条件」不受顺序影响，没有拖动柄。</li>
        <li><b>暂住</b>：暂住人物重排时固定在暂住地点，计入该府人数和配额名额。</li>
        <li><b>预设</b>：填入规则勾选、顺序与限定分配州府；已填的上限 / 配额数值保留（未勾选时不生效）；「恢复默认分配」才清空已填数值。</li>
        <li><b>全部不勾</b>：点「按当前规则重排」会自动切回「默认分配」预设并勾选其规则（清空已填上限 / 配额）；重排后重新打开本面板即可查看当前勾选。</li>
      </ul></div></details>`;
  box.appendChild(actions);
  return box.outerHTML;
}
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
let quotaWarnTimer = 0;
function refreshQuotaWarn() {
  const warn = $('#quotaWarn');
  if (warn) warn.textContent = quotaPanelWarnText();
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
  // 「未凑满」要按草稿预估一次重排：稍等输入停顿再算，连续输入时不卡
  clearTimeout(quotaWarnTimer);
  quotaWarnTimer = setTimeout(refreshQuotaWarn, 120);
  refreshRulesStatusLine();
}
function capWarnText() {
  const info = capDraftDeficit();
  if (!info) return '';
  return `9 个州府上限合计 ${info.sum} 人，少于${info.ownedOnly ? `当前已拥有 ${info.need} 人` : ` ${info.need} 人`}，至少 ${info.deficit} 人无法满足上限；请先修改各府上限后再点「按当前规则重排」。${info.ownedOnly ? '（「仅按已拥有分配」只分配已拥有角色）' : ''}`;
}
function updateCapWarn() {
  const el = $('#capWarn');
  if (el) el.textContent = capWarnText();
}

function syncRuleGroupMaster() {
  const m = document.querySelector('#rulesBody [data-rule-group]');
  if (!m) return;
  const arr = ['building','rare','toushi'].map(k => !!state.ruleChecked[k]);
  m.checked = arr.every(Boolean);
  m.indeterminate = arr.some(Boolean) && !arr.every(Boolean);
  m.removeAttribute('data-indeterminate');
}
function renderRules() {
  const body = $('#rulesBody');
  if (!body) return;
  if (!isCityMode(state.mode)) {
    body.innerHTML = '';
    state.rulesOpen = false;
  } else {
    body.innerHTML = buildRulesHTML();
    syncRuleGroupMaster();
    updateCapWarn();
  }
  updateRulesModal();
}

function renderStaySectionHTML(city, inNames) {
  const cards = inNames.map(name => {
    const n = NODES[name];
    if (!n) return '';
    const lv = state.lived.has(name), ow = state.owned.has(name);
    const orig = ALL_CITY_BY_ID[CITY_OF[name]];
    const ownedOnly = ownedOnlyDisplay();
    const rels = EDGES.filter(e => e.a === name || e.b === name)
      .filter(e => !ownedOnly || (state.owned.has(e.a) && state.owned.has(e.b)))
      .map(e => {
      const other = e.a === name ? e.b : e.a;
      return {other, label: e.label, same: effCityId(other) === city.id};
    });
    const sameRels = rels.filter(r => r.same);
    const relText = sameRels.length
      ? `同府关系：${sameRels.map(r => `${esc(r.other)}（${esc(r.label)}）`).join('、')}`
      : '同府暂无直接关系';
    const tier = n.tier ? `<i class="tier t-${esc(n.tier)}">${esc(n.tier)}</i>` : '';
    return `<div class="stay-card${lv ? ' is-lived' : ''}${ow ? ' is-owned' : ''}" data-stay-name="${esc(name)}">
      <span class="stay-badge">暂住：${esc(city.meta.name)}</span>
      <button class="stay-main" type="button" data-stay-open="${esc(name)}" title="${esc(name)} · ${esc(n.epithet || '')}">
        <span class="stay-art"><img src="${esc(imgSrc(n))}" alt="${esc(name)}" draggable="false"></span>
        <span class="stay-name">${esc(name)}${tier}</span>
        <span class="stay-sub">原属 ${esc(orig ? orig.meta.name : '')} · ${esc(n.epithet || '')}</span>
        <span class="stay-rel">${relText}</span>
      </button>
      <div class="stay-actions">
        <button class="stay-btn stay-lived${lv ? ' is-on' : ''}" type="button" data-lived="${esc(name)}">${lv ? '✓ 已入住' : '＋ 入住'}</button>
        <button class="stay-btn stay-owned${ow ? ' is-on' : ''}" type="button" data-owned="${esc(name)}">${ow ? '✓ 已拥有' : '＋ 拥有'}</button>
        <button class="stay-back" type="button" data-cancel-stay="${esc(name)}" title="取消暂住，重排时不再固定">取消暂住</button>
      </div>
    </div>`;
  }).join('');
  return `<section class="poster-sec poster-sec-stay" data-stay="1">
    <div class="sec-head"><span class="sec-no">暂</span><h2>暂住人物 · ${esc(city.meta.short)}</h2><span class="sec-meta">${inNames.length} 位 · 现暂住${esc(city.meta.name)}</span></div>
    <div class="stay-list">${cards}</div>
  </section>`;
}

function renderPoster() {
  const city = CITY_BY_ID[state.cityId];
  const isEight = isCityMode(state.mode);
  const stayInfo = cityStayInfo(city);
  const outSet = stayInfo.outSet, inNames = stayInfo.inNames, currentNames = stayInfo.currentNames;
  const inSet = new Set(inNames);
  const total = currentNames.length;
  const livedN = currentNames.filter(n => state.lived.has(n)).length;
  const ownedN = currentNames.filter(n => state.owned.has(n)).length;
  const stayParts = [];
  if (isEight && inNames.length) stayParts.push(`含暂住 ${inNames.length} 人`);
  if (isEight && outSet.size) stayParts.push(`暂出 ${outSet.size} 人`);
  const stayNote = stayParts.length ? `（${stayParts.join('、')}）` : '';
  const countLabel = isEight ? `${total} 位居民${stayNote}` : `${total} 位居民`;
  const legendStatus = isEight
    ? `<span class="legend-count is-lived" title="当前州府已入住 / 本府当前人数"><i class="lg-seal">住</i>已入住 <b>${livedN}</b> / ${total}</span>
      <span class="legend-count is-owned" title="当前州府已拥有 / 本府当前人数"><i class="lg-seal lg-owned">有</i>已拥有 <b>${ownedN}</b> / ${total}</span>`
    : `<span><i class="lg-seal">住</i>已入住</span>`;
  let html = `<header class="poster-head">
    <div class="poster-seal-left">江南百景图 · 府城人物志</div>
    <div class="poster-seal-right">${esc(city.meta.motto)} · ${esc(city.meta.specialty)}</div>
    <h1>${esc(city.title)}</h1>
    <p class="poster-sub">${esc(city.meta.name)} · ${esc(city.meta.motto)} · ${countLabel} · ${city.stats.edges} 条关系</p>
    <p class="poster-sub2">依据游戏当前版本角色图鉴整理 · 每位居民默认归一处府城/卷 · 支持按规则重排与暂住</p>
    <div class="poster-legend">
      <span><i class="line-sample edge-history"></i>史实关系</span>
      <span><i class="line-sample edge-legend"></i>传说·文学</span>
      <span><i class="line-sample edge-game"></i>游戏关系</span>
      ${legendStatus}
    </div>
  </header>`;

  if (state.mode !== 'all') html += statsHTML(city, currentNames);
  if (isEight && inNames.length) html += renderStaySectionHTML(city, inNames);
  if (isEight && !total) html += '<p class="sec-empty rule-empty-tip">当前规则下该地点暂无居民；可调整规则勾选，或在人物详情里暂住到此后重新重排。</p>';

  city.sections.forEach((sec, si) => {
    const visMembers = isEight ? sec.members.filter(n => !outSet.has(n)) : sec.members;
    const nLived = visMembers.filter(n => state.lived.has(n)).length;
    if (state.mode === 'all' && sec.label.includes('暂无线索')) { html += renderNoLinkSecHTML(city, sec, si); return; }
    if (sec.children) { html += renderParentSecHTML(city, sec, si); return; }
    if (sec.map) { html += mapSectionHTML(sec, si, nLived); return; }
    if (isEight && !visMembers.length) return;
    const secIdx = sec.index != null ? sec.index : si;
    const figs = city.figures.filter(f => f.sectionIndex === secIdx && !(isEight && outSet.has(f.name)));
    const svg = sec.connectors.filter(c => {
      if (!isEight || !outSet.size) return true;
      const e = EDGE_BY_ID[c.edgeId];
      return !(e && (outSet.has(e.a) || outSet.has(e.b)));
    }).map(c => connectorSVG(c, state.lived)).join('');
    const visibleChips = sec.chips.filter(c => {
      if (!isEight || (!outSet.size && !inSet.size)) return true;
      const e = EDGE_BY_ID[c.edgeId];
      return !(e && (outSet.has(e.a) || outSet.has(e.b) || inSet.has(e.a) || inSet.has(e.b)));
    });
    const connCount = sec.connectors.filter(c => {
      if (!isEight || !outSet.size) return true;
      const e = EDGE_BY_ID[c.edgeId];
      return !(e && (outSet.has(e.a) || outSet.has(e.b)));
    }).length;
    const collapsed = state.mode === 'all' && state.collapsed.has(sec.label);
    const toggleBtn = state.mode === 'all'
      ? `<button class="sec-toggle" type="button" data-toggle-sec="${esc(sec.label)}" aria-expanded="${!collapsed}">${collapsed ? '展开 ▼' : '收起 ▲'}</button>`
      : '';
    html += `<section class="poster-sec${collapsed ? ' is-collapsed' : ''}" data-sec="${si}">
      <div class="sec-head${state.mode === 'all' ? ' is-toggleable' : ''}"${state.mode === 'all' ? ` data-toggle-sec="${esc(sec.label)}" title="点击展开 / 收起"` : ''}><span class="sec-no">${String(si + 1).padStart(2, '0')}</span><h2>${esc(sec.label)}</h2><span class="sec-meta">${visMembers.length} 位 · ${nLived} 位已入住</span>${toggleBtn}</div>
      <div class="sec-collapsible${collapsed ? ' is-collapsed' : ''}">
        ${state.mode === 'all' ? statsPanelHTML(sec.members, sec.label, null) : ''}
        <div class="sec-stage" style="height:${sec.stageH}px">
          ${figs.map(f => figureHTML(f, state.lived)).join('')}
          <svg class="sec-lines" viewBox="0 0 1100 ${sec.stageH}" width="1100" height="${sec.stageH}" aria-hidden="true">${svg}</svg>
        </div>
        ${visibleChips.length ? `<div class="sec-chips"><span class="chips-title">其他关系</span>${visibleChips.map(c => chipHTML(c, state.lived)).join('')}</div>` : ''}
        ${(!visibleChips.length && !connCount) ? '<p class="sec-empty">本组人物暂无直接关系线；点击人物可查看生平与相关关系。</p>' : ''}
      </div>
    </section>`;
  });

  const footScope = isCityMode(state.mode) ? '条关联关系（含跨府）' : '条关联关系（全部同卷）';
  const stayFoot = stayParts.length ? `（${stayParts.join('、')}）` : '';
  html += `<div class="poster-foot">
      <div>本卷共 ${total} 位居民${stayFoot} · ${city.stats.edges} ${footScope}；其中 ${livedN} 位已入住、${ownedN} 位已拥有。${isCityMode(state.mode) ? '跨府关系见「其他关系」标签与人物详情。' : '本卷内所有关系均可直接查看。'}</div>
      <div>人物立绘来自《江南百景图》官方角色图鉴；关系线仅采用可考的史实/传说关系与游戏内人物关系（文脉并置不属于人物关系，不画线），不作强行连线。</div>
    </div>`;

  const poster = $('#poster');
  poster.innerHTML = html;
  poster.className = 'poster' + (state.onlyLived ? ' only-lived' : '') + (state.onlyOwned ? ' only-owned' : '') + (state.onlyStay ? ' only-stay' : '') + (state.showLabels ? ' show-labels' : '') + TYPE_ORDER.filter(t => state.hidden.has(t)).map(t => ' hide-' + t).join('');
  renderFilters();
  renderOnlyPanel();
  renderRules();
  updateLivedCount();
  fitPoster();
}

function fitPoster() {
  const wrap = $('#posterWrap'), poster = $('#poster');
  if (!wrap || !poster) return;
  const avail = wrap.clientWidth;
  // 宽屏等比缩放；窗口较窄时保持原大，横向滚动查看，避免文字被缩得过小
  const scale = avail >= 1100 ? Math.min(1, avail / 1240) : 1;
  poster.style.transform = `scale(${scale})`;
  wrap.style.height = (poster.offsetHeight * scale) + 'px';
}

const DRAWER_ATTRS = [['建造','建造'],['农牧','农务'],['制作','制作'],['理财','理财'],['探险','探险']];
function drawerStatsHTML(n) {
  const st = n && n.stats;
  if (!st || !Object.keys(st).length) return '';
  return `<div class="drawer-stats">
    <div class="ds-head">五围属性 <small>游戏图鉴评定 · 农务即游戏内「农牧」</small></div>
    <div class="ds-grid">
      ${DRAWER_ATTRS.map(([k, label]) => {
        const r = st[k] || '—';
        return `<div class="ds-item r-${esc(r)}" title="${label}：${esc(r)}"><span>${label}</span><b>${esc(r)}</b></div>`;
      }).join('')}
    </div>
  </div>`;
}

/* ---------- drawer ---------- */
function nodeRelations(name) {
  const ownedOnly = ownedOnlyDisplay();
  return EDGES.filter(e => (e.a === name || e.b === name) && (!ownedOnly || (state.owned.has(e.a) && state.owned.has(e.b)))).sort((a, b) => {
    const order = {history: 0, legend: 1, game: 2, theme: 3};
    return (order[a.type] - order[b.type]) || (a.cross - b.cross);
  });
}

function openNode(name) {
  if (!NODES[name]) return;
  const cid = effCityId(name);
  if (state.drawer && !(state.drawer.kind === 'node' && state.drawer.name === name)) {
    state.drawerStack.push(state.drawer);
  }
  state.drawer = {kind: 'node', name};
  if (cid && cid !== state.cityId) {
    state.cityId = cid;
    saveView();
    renderTabs();
    renderPoster();
  }
  if (state.mode === 'all') {
    const vol = CITY_BY_ID[state.cityId];
    const sec = vol && vol.sections.find(s => (s.members || []).includes(name));
    let opened = false;
    if (sec && state.collapsed.has(sec.label)) { state.collapsed.delete(sec.label); opened = true; }
    if (sec && sec.children) {
      const ch = sec.children.find(c => c.members.includes(name));
      if (ch && state.collapsed.has(sec.label + '::' + ch.label)) { state.collapsed.delete(sec.label + '::' + ch.label); opened = true; }
    }
    if (opened) {
      const y = window.scrollY;
      renderPoster();
      window.scrollTo(0, y);
    }
  }
  renderDrawer();
  const q = CSS.escape(name);
  const fig = $(`.fig[data-name="${q}"]`) || $(`.stay-card[data-stay-name="${q}"]`);
  if (fig) {
    const rect = fig.getBoundingClientRect();
    const top = rect.top + window.scrollY - 140;
    window.scrollTo({top: Math.max(0, top), behavior: 'smooth'});
    fig.classList.add('is-hot');
    setTimeout(() => fig.classList.remove('is-hot'), 1600);
  }
}

function openEdge(id) {
  const e = EDGE_BY_ID[id];
  if (!e) return;
  if (state.drawer && !(state.drawer.kind === 'edge' && state.drawer.id === id)) {
    state.drawerStack.push(state.drawer);
  }
  state.drawer = {kind: 'edge', id};
  renderDrawer();
}

function formatEdgeNote(note) {
  const text = String(note || '');
  if (!text) return '';
  let marker = '游戏内人物关系对话：';
  let idx = text.indexOf(marker);
  if (idx < 0) { marker = '游戏内对话：'; idx = text.indexOf(marker); }
  let before = idx >= 0 ? text.slice(0, idx) : text;
  const dialogue = idx >= 0 ? text.slice(idx + marker.length) : '';
  const quotes = [];
  const re = /([^\s：「」]+)：「([^」]*)」/g;
  let m;
  while ((m = re.exec(dialogue))) quotes.push({speaker: m[1], quote: m[2]});
  if (!quotes.length) return `<div class="edge-card">${esc(text).replace(/\n/g, '<br>')}</div>`;
  let intro = before.trim().replace(/[。；;，,\s]+$/, '');
  if (before.trim() === '《江南百景图》') intro = '';
  const introHtml = intro ? `<p class="edge-note-text">${esc(intro)}${/[：:]$/.test(intro) ? '' : '。'}</p>` : '';
  const quoteHtml = quotes.map(q => `<div class="edge-quote"><b>${esc(q.speaker)}</b>：「${esc(q.quote)}」</div>`).join('');
  return `<div class="edge-card">${introHtml}<div class="edge-dialogue">${quoteHtml}</div></div>`;
}

function loreParagraphsHTML(text) {
  return String(text || '').split(/\n/).map(line => line.trim()).filter(Boolean).map(line => `<p>${esc(line)}</p>`).join('');
}
function characterLoreHTML(name, opts) {
  const l = LORE[name];
  if (!l) return '';
  const skipShape = !!(opts && opts.skipShape);
  const parts = [];
  if ((!skipShape && l.shape) || l.personality) {
    parts.push(`<div class="lore-intro">
      ${!skipShape && l.shape ? `<div class="lore-part"><b>外形特征</b>${loreParagraphsHTML(l.shape)}</div>` : ''}
      ${l.personality ? `<div class="lore-part"><b>性格及经历</b>${loreParagraphsHTML(l.personality)}</div>` : ''}
    </div>`);
  }
  if (l.story) parts.push(`<div class="lore-story"><b>故事</b>${loreParagraphsHTML(l.story)}</div>`);
  if (l.anecdotes && l.anecdotes.length) {
    parts.push(`<details class="lore-anecdotes"><summary>逸事（${l.anecdotes.length}）</summary>${l.anecdotes.map(a => `<div class="lore-ane"><b>${esc(a.title)}</b>${loreParagraphsHTML(a.text)}</div>`).join('')}</details>`);
  }
  return parts.join('');
}

function renderDrawer() {
  const d = $('#drawer'), mask = $('#drawerMask');
  if (!state.drawer) {
    d.classList.remove('is-open'); mask.classList.remove('is-open'); d.innerHTML = '';
    return;
  }
  const prevDrawer = state.drawerStack[state.drawerStack.length - 1];
  const backLabel = prevDrawer ? (prevDrawer.kind === 'node' && NODES[prevDrawer.name] ? NODES[prevDrawer.name].name : '关系考释') : '';
  const backHtml = prevDrawer ? `<button class="drawer-back" type="button" data-drawer-back>← 返回${esc(backLabel)}</button>` : '';
  if (state.drawer.kind === 'node') {
    const name = state.drawer.name, n = NODES[name];
    const lived = state.lived.has(name);
    const rels = nodeRelations(name);
    const city = ALL_CITY_BY_ID[CITY_OF[name]];
    const stayId = stayCityOf(name);
    const stayCity = stayId ? ALL_CITY_BY_ID[stayId] : null;
    d.innerHTML = `<button class="drawer-close" type="button" data-close-drawer>✕</button>${backHtml}
      <div class="drawer-head">
        <img src="${esc(imgSrc(n))}" alt="${esc(name)}">
        <div>
          <h3>${esc(name)}</h3>
          <p class="ep">${esc(n.epithet || '')}</p>
          <div class="drawer-badges">
            <span class="badge t-${esc(n.tier || '')}">${esc(n.tier || '')}级居民</span>
            <span class="badge">${esc(n.game || '可玩居民')}</span>
            <span class="badge">${NODE_TYPE_LABEL[n.type] || ''}</span>
            ${n.era ? `<span class="badge">${esc(n.era)}</span>` : ''}
            <span class="badge">${esc(city ? city.meta.name : '')}</span>
            ${stayCity ? `<span class="badge badge-stay">暂住：${esc(stayCity.meta.name)}</span>` : ''}
          </div>
        </div>
      </div>
      <button class="drawer-lived${lived ? ' is-lived' : ''}" type="button" data-lived="${esc(name)}">${lived ? '✓ 已入住本版图（点击取消）' : '＋ 标记为已入住'}</button>
      <button class="drawer-owned${state.owned.has(name) ? ' is-owned' : ''}" type="button" data-owned="${esc(name)}">${state.owned.has(name) ? '✓ 已拥有（点击取消）' : '＋ 标记为已拥有'}</button>
      ${isCityMode(state.mode) && city ? `<div class="drawer-stay">
        <div class="drawer-stay-head"><b>暂住州府</b><span>${stayCity ? `当前暂住 ${esc(stayCity.meta.name)}（原属 ${esc(city.meta.name)}）` : '按规则重排时固定在此府，计入该府人数和配额名额'}</span></div>
        <div class="stay-select" data-stay-dropdown="${esc(name)}">
          <button type="button" class="stay-select-btn" data-stay-toggle="${esc(name)}" aria-haspopup="listbox" aria-expanded="false">
            <span class="stay-select-label">${esc(stayCity ? `暂住 ${stayCity.meta.name}` : `不暂住（原府：${city.meta.name}）`)}</span>
            <span class="stay-select-arrow" aria-hidden="true">▾</span>
          </button>
          <div class="stay-select-menu" role="listbox" aria-label="暂住州府">
            <button type="button" class="stay-option${!stayId ? ' is-selected' : ''}" role="option" aria-selected="${!stayId}" data-stay-option="${esc(name)}" data-stay-value="">不暂住（原府：${esc(city.meta.name)}）</button>
            ${BASE_EIGHT_VOLS.filter(c => c.id !== city.id).map(c => `<button type="button" class="stay-option${stayId === c.id ? ' is-selected' : ''}" role="option" aria-selected="${stayId === c.id}" data-stay-option="${esc(name)}" data-stay-value="${esc(c.id)}">暂住 ${esc(c.meta.name)}</button>`).join('')}
          </div>
        </div>
      </div>` : ''}
      ${drawerStatsHTML(n)}
      <p class="drawer-desc">${esc(n.desc)}</p>
      ${n.talent ? `<div class="talent-box"><b>天赋 · ${esc(n.talent)}</b><br>${talentLines(n.talentDesc, name)}</div>` : ''}
      <h4>人物关系 <small>${rels.length} 条</small></h4>
      <div class="rel-list">
        ${rels.map(e => {
          const other = e.a === name ? e.b : e.a;
          const o = NODES[other];
          const isCross = isCityMode(state.mode) ? (effCityId(other) !== effCityId(name)) : !!e.cross;
          return `<div class="rel-row">
            <button class="rel-row-main" type="button" data-goto-node="${esc(other)}">
              <img src="${esc(imgSrc(o))}" alt="${esc(other)}">
              <span><span class="rel-label">${esc(e.label)}${isCross ? ' · 跨府' : ''}</span><span class="rel-type">${TYPE_LABEL[e.type]} · ${esc(other)}</span></span>
            </button>
            <button class="rel-note-btn" type="button" data-goto-edge="${e.id}" title="查看关系考释">释</button>
          </div>`;
        }).join('') || '<div class="empty-drawer">暂无直接关系</div>'}
      </div>`;
  } else {
    const e = EDGE_BY_ID[state.drawer.id];
    const a = NODES[e.a], b = NODES[e.b];
    d.innerHTML = `<button class="drawer-close" type="button" data-close-drawer>✕</button>${backHtml}
      <div class="drawer-head"><div><h3>${esc(e.label)}</h3><p class="ep">${TYPE_LABEL[e.type]}${e.cross ? ' · 跨府关系' : ''}</p></div></div>
      <div class="edge-people">
        <button type="button" data-goto-node="${esc(e.a)}"><img src="${esc(imgSrc(a))}" alt="${esc(e.a)}">${esc(e.a)}</button>
        <span class="op">↔</span>
        <button type="button" data-goto-node="${esc(e.b)}"><img src="${esc(imgSrc(b))}" alt="${esc(e.b)}">${esc(e.b)}</button>
      </div>
      ${formatEdgeNote(e.note || '')}
      <h4>关系性质</h4>
      <div class="edge-card">${TYPE_LABEL[e.type]}：${{history:'史实关系或学界公认脉络。', legend:'出自神话、传说、戏曲或小说，不能直接当作史实。', game:'《江南百景图》游戏内设定/人物关系，请与史实区分。', theme:'主题或文脉并置，不表示历史上相识或私人往来。'}[e.type]}</div>
      <h4>人物介绍 / 故事</h4>
      <div class="edge-intro-list">
        ${[e.a, e.b].map(n => {
          const nd = NODES[n] || {};
          const l = LORE[n];
          return `<div class="edge-intro-card is-collapsed">
            <div class="edge-intro-top">
              <button class="edge-intro-head" type="button" data-toggle-intro="${esc(n)}" aria-expanded="false" title="点击展开 / 收起 ${esc(n)} 的介绍与故事">
                <img src="${esc(imgSrc(nd))}" alt="${esc(n)}">
                <span class="edge-intro-meta"><b>${esc(n)}</b></span>
                <span class="edge-intro-arrow" aria-hidden="true">▾</span>
              </button>
              <button class="edge-intro-go" type="button" data-goto-node="${esc(n)}" title="查看 ${esc(n)} 的完整人物志">人物志</button>
            </div>
            ${l && l.shape ? `<div class="edge-intro-shape" data-toggle-intro="${esc(n)}" role="button" tabindex="0" aria-expanded="false" title="点击展开 / 收起后续介绍与故事"><b>外形特征</b>${loreParagraphsHTML(l.shape)}</div>` : ''}
            <div class="edge-intro-body">
              ${l ? `<div class="edge-intro-lore">${characterLoreHTML(n, {skipShape: true})}</div>` : `<p class="edge-intro-desc">${esc(nd.desc || '暂无介绍')}</p>`}
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }
  d.classList.add('is-open'); mask.classList.add('is-open');
  d.scrollTop = 0;
}
function closeDrawer() {
  state.drawer = null;
  state.drawerStack = [];
  renderDrawer();
}
function backDrawer() {
  if (state.drawerStack.length) {
    state.drawer = state.drawerStack.pop();
    renderDrawer();
  } else {
    closeDrawer();
  }
}

/* ---------- focus ---------- */
function setFocus(name) {
  const poster = $('#poster');
  if (!poster) return;
  if (!name) {
    poster.classList.remove('has-focus');
    $$('.is-hot,.is-focus', poster).forEach(el => el.classList.remove('is-hot', 'is-focus'));
    state.hoverName = null;
    return;
  }
  if (state.hoverName === name) return;
  state.hoverName = name;
  const rels = nodeRelations(name);
  const edgeIds = new Set(rels.map(e => e.id));
  const related = new Set([name]);
  rels.forEach(e => { related.add(e.a); related.add(e.b); });
  poster.classList.add('has-focus');
  $$('.fig', poster).forEach(el => {
    el.classList.toggle('is-focus', el.dataset.name === name);
    el.classList.toggle('is-hot', el.dataset.name !== name && related.has(el.dataset.name));
  });
  $$('.conn,.chip', poster).forEach(el => el.classList.toggle('is-hot', edgeIds.has(Number(el.dataset.edgeId))));
}

/* ---------- search ---------- */
function renderSearch(q) {
  const drop = $('#searchDrop');
  const kw = q.trim();
  if (!kw) { drop.classList.remove('is-open'); drop.innerHTML = ''; return; }
  const ownedOnlyActive = ownedOnlyDisplay();
  const hits = Object.values(NODES).filter(n => n.name.includes(kw) && (!ownedOnlyActive || state.owned.has(n.name))).slice(0, 12);
  drop.innerHTML = hits.length ? hits.map(n => `<button class="search-item" type="button" data-name="${esc(n.name)}">
      <img src="${esc(imgSrc(n))}" alt="" style="height:34px;width:auto;max-width:34px;object-fit:contain">
      <span><span class="s-name">${esc(n.name)}</span><span class="s-sub">${esc(cityLabelFor(n.name))} · ${NODE_TYPE_LABEL[n.type] || ''} · ${esc(n.epithet || '')}</span></span>
    </button>`).join('') : '<div class="search-empty">没有找到匹配的人物</div>';
  drop.classList.add('is-open');
}

/* ---------- events ---------- */
function toggleLived(name) {
  if (state.lived.has(name)) state.lived.delete(name); else state.lived.add(name);
  saveLived();
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  toast(state.lived.has(name) ? `${name} 已标记为入住` : `${name} 已取消入住`);
}

// 清空全部入住标记，返回清空的人数；确认框与界面刷新由点击处理负责（暂住另由 clearStays 清）
function clearLived() {
  const n = state.lived.size;
  if (!n) return 0;
  state.lived.clear();
  // 清空后没有人算「已入住」，筛选再开着整页都会变灰
  state.onlyLived = false;
  saveLived();
  return n;
}
async function confirmClearLived() {
  if (!state.lived.size) return;
  const ok = await confirmDialog({
    title: '清空已入住',
    message: `将清空 ${state.lived.size} 位居民的入住标记。`,
    notes: ['已拥有与暂住不受影响。'],
    okText: '清空',
  });
  if (!ok) return;
  const n = clearLived();
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  toast(`已清空 ${n} 人的入住标记`);
}
// 清空全部暂住，返回清空的人数；规则已应用且显示的是自定义分卷时，暂住是重排的输入，清空后立即重排
function clearStays() {
  const n = Object.keys(state.stays).length;
  if (!n) return 0;
  state.stays = {};
  // 清空后没有暂住的人，「只看暂住」再开着整页都会变灰
  state.onlyStay = false;
  saveStays();
  if (state.rulesApplied && customEightVols) {
    rebuildAppliedVolumes();
    applyMode(state.mode);
    if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
    saveView();
    renderTabs();
  }
  return n;
}
async function confirmClearStays() {
  const stays = Object.keys(state.stays).length;
  if (!stays) return;
  const ok = await confirmDialog({
    title: '清空暂住',
    message: `将清空 ${stays} 人的暂住记录。`,
    notes: ['已入住标记与已拥有不受影响。'].concat(state.rulesApplied && customEightVols ? ['暂住清空后，分卷会立即按已应用的规则重新排布。'] : []),
    okText: '清空',
  });
  if (!ok) return;
  const n = clearStays();
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  toast(`已清空 ${n} 人的暂住`);
}

function toggleOwned(name) {
  const wasOwned = state.owned.has(name);
  const liveOwnedOnly = !!(state.rulesApplied && state.appliedChecked && state.appliedChecked.owned && customEightVols && isCityMode(state.mode));
  if (wasOwned) state.owned.delete(name); else state.owned.add(name);
  saveOwned();
  if (liveOwnedOnly) {
    rebuildAppliedVolumes();
    applyMode(state.mode);
    if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
    saveView();
    renderTabs();
  }
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  toast(state.owned.has(name) ? `${name} 已标记为已拥有` : `${name} 已取消拥有`);
}

function setStay(name, destId) {
  if (!NODES[name] || !isCityMode(state.mode)) return;
  const origId = CITY_OF[name];
  if (!destId || destId === origId) delete state.stays[name];
  else state.stays[name] = destId;
  saveStays();
  // 规则已应用且显示的是自定义分卷时，暂住是重排的输入：立即重排，让其余名额重新补齐
  if (state.rulesApplied && customEightVols) {
    rebuildAppliedVolumes();
    applyMode(state.mode);
    if (!CITY_BY_ID[state.cityId]) state.cityId = CITIES[0].id;
    saveView();
    renderTabs();
  }
  const scrollY = window.scrollY;
  renderPoster();
  window.scrollTo(0, scrollY);
  if (state.drawer && state.drawer.kind === 'node') renderDrawer();
  const dest = destId ? ALL_CITY_BY_ID[destId] : null;
  toast(dest && destId !== origId ? `${name} 已暂住${dest.meta.name}（重排时固定在此府）` : `${name} 已取消暂住`);
}

document.addEventListener('click', ev => {
  // 只看筛选小头像面板：展开 / 收起、点头像看人物详情
  const onlyPanelToggle = ev.target.closest('#onlyPanelToggle');
  if (onlyPanelToggle) {
    state.onlyPanelOpen = !state.onlyPanelOpen;
    renderOnlyPanel();
    return;
  }
  const onlyPerson = ev.target.closest('[data-only-name]');
  if (onlyPerson) { openNode(onlyPerson.dataset.onlyName); return; }
  // 规则分组 tab：必选与硬性条件 / 按优先级依次比较
  const rulesTabBtn = ev.target.closest('[data-rules-tab]');
  if (rulesTabBtn) {
    const tab = rulesTabBtn.dataset.rulesTab;
    if ((tab === 'hard' || tab === 'ordered') && tab !== state.rulesTab) {
      state.rulesTab = tab;
      renderRules();
      const rb = $('#rulesBody');
      if (rb) rb.scrollTop = 0;
    }
    return;
  }
  // 工具弹层：点弹层外面收起（点按钮本身单独处理）
  if (!ev.target.closest('.tools-wrap')) closeToolsPop();
  if (ev.target.closest('#toolsBtn')) { toggleToolsPop(); return; }
  const openStaySelect = document.querySelector('.stay-select.is-open');
  if (openStaySelect && !ev.target.closest('.stay-select')) {
    openStaySelect.classList.remove('is-open');
    const btn = openStaySelect.querySelector('.stay-select-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  const stayToggle = ev.target.closest('[data-stay-toggle]');
  if (stayToggle) {
    const wrap = stayToggle.closest('.stay-select');
    const wasOpen = wrap.classList.contains('is-open');
    document.querySelectorAll('.stay-select.is-open').forEach(x => {
      x.classList.remove('is-open');
      const b = x.querySelector('.stay-select-btn');
      if (b) b.setAttribute('aria-expanded', 'false');
    });
    if (!wasOpen) {
      wrap.classList.add('is-open');
      stayToggle.setAttribute('aria-expanded', 'true');
    }
    return;
  }
  const stayOption = ev.target.closest('[data-stay-option]');
  if (stayOption) {
    ev.stopPropagation();
    const nm = stayOption.dataset.stayOption;
    const val = stayOption.dataset.stayValue || '';
    const wrap = stayOption.closest('.stay-select');
    if (wrap) wrap.classList.remove('is-open');
    setStay(nm, val);
    return;
  }
  const dataOpenBtn = ev.target.closest('#dataOpenBtn');
  if (dataOpenBtn) {
    closeToolsPop();
    state.dataOpen = true;
    renderDataModal();
    return;
  }
  const buildingOpenBtn = ev.target.closest('#buildingOpenBtn');
  if (buildingOpenBtn) { closeToolsPop(); state.buildingOpen = true; renderBuildingModal(); return; }
  const buildingCloseBtn = ev.target.closest('#buildingClose');
  if (buildingCloseBtn) { closeBuildingModal(); return; }
  const overviewOpenBtn = ev.target.closest('#overviewOpenBtn');
  if (overviewOpenBtn) { closeToolsPop(); state.overviewOpen = true; renderOverviewModal(); return; }
  const overviewCloseBtn = ev.target.closest('#overviewClose');
  if (overviewCloseBtn) { closeOverviewModal(); return; }
  const ovRow = ev.target.closest('.ov-row');
  if (ovRow) { gotoOverviewCity(ovRow.dataset.ovMode, ovRow.dataset.ovCity); return; }
  const dataCloseBtn = ev.target.closest('#dataClose');
  if (dataCloseBtn) { closeDataModal(); return; }
  const btCatBtn = ev.target.closest('[data-bt-cat]');
  if (btCatBtn) { buildingFilter.cat = btCatBtn.dataset.btCat; refreshBuildingTable(); return; }
  const confirmOkBtn = ev.target.closest('#confirmOk');
  if (confirmOkBtn) { closeConfirm(true); return; }
  const confirmCancelBtn = ev.target.closest('#confirmCancel');
  if (confirmCancelBtn) { closeConfirm(false); return; }
  const dataExportBtn = ev.target.closest('#dataExportBtn');
  if (dataExportBtn) { exportDataJSON(); return; }
  const dataImportBtn = ev.target.closest('#dataImportBtn');
  if (dataImportBtn) { const fi = $('#dataImportFile'); if (fi) fi.click(); return; }
  const rulesOpenBtn = ev.target.closest('#rulesOpenBtn');
  if (rulesOpenBtn) { closeToolsPop(); state.rulesOpen = true; renderRules(); return; }
  const rulesCloseBtn = ev.target.closest('#rulesClose');
  if (rulesCloseBtn) { closeRules(); return; }
  const capClearBtn = ev.target.closest('#capClearBtn');
  if (capClearBtn) { state.cityCaps = {}; renderRules(); return; }
  const quotaClearBtn = ev.target.closest('#quotaClearBtn');
  if (quotaClearBtn) { state.quotas = {}; renderRules(); return; }
  const presetBtn = ev.target.closest('[data-rules-preset]');
  if (presetBtn) { applyPresetDraft(presetBtn.dataset.rulesPreset); return; }
  const rulesApplyBtn = ev.target.closest('#rulesApplyBtn');
  if (rulesApplyBtn) { applyRuleset(); return; }
  const rulesResetBtn = ev.target.closest('#rulesResetBtn');
  if (rulesResetBtn) { resetRuleset(); return; }
  const modeBtn = ev.target.closest('.mode-btn[data-mode]');
  if (modeBtn) { if (modeBtn.dataset.mode !== state.mode) switchMode(modeBtn.dataset.mode); return; }
  const secToggle = ev.target.closest('[data-toggle-sec]');
  if (secToggle) {
    const key = secToggle.dataset.toggleSec;
    if (state.collapsed.has(key)) state.collapsed.delete(key); else state.collapsed.add(key);
    const y = window.scrollY;
    renderPoster();
    window.scrollTo(0, y);
    return;
  }
  const tab = ev.target.closest('.tab[data-city]');
  if (tab) {
    state.cityId = tab.dataset.city;
    closeToolsPop();
    saveView();
    renderTabs(); renderPoster();
    closeDrawer();
    window.scrollTo({top: 0, behavior: 'smooth'});
    return;
  }
  const livedBtn = ev.target.closest('[data-lived]');
  if (livedBtn) { ev.stopPropagation(); toggleLived(livedBtn.dataset.lived); return; }
  const ownedBtn = ev.target.closest('[data-owned]');
  if (ownedBtn) { ev.stopPropagation(); toggleOwned(ownedBtn.dataset.owned); return; }
  const cancelStayBtn = ev.target.closest('[data-cancel-stay]');
  if (cancelStayBtn) { ev.stopPropagation(); setStay(cancelStayBtn.dataset.cancelStay, ''); return; }
  const stayOpen = ev.target.closest('[data-stay-open]');
  if (stayOpen) { openNode(stayOpen.dataset.stayOpen); return; }
  const statName = ev.target.closest('[data-stat-name]');
  if (statName) { openNode(statName.dataset.statName); return; }
  const mapNode = ev.target.closest('[data-map-name]');
  if (mapNode) { openNode(mapNode.dataset.mapName); return; }
  const mapEdge = ev.target.closest('.map-edge');
  if (mapEdge) { openEdge(Number(mapEdge.dataset.edgeId)); return; }
  const pairMain = ev.target.closest('[data-pair-name]');
  if (pairMain) { openNode(pairMain.dataset.pairName); return; }
  const figMain = ev.target.closest('.fig-main');
  if (figMain) { openNode(figMain.dataset.name); return; }
  const introToggle = ev.target.closest('[data-toggle-intro]');
  if (introToggle) {
    const card = introToggle.closest('.edge-intro-card');
    if (card) {
      const collapsed = card.classList.toggle('is-collapsed');
      card.querySelectorAll('[data-toggle-intro]').forEach(btn => btn.setAttribute('aria-expanded', String(!collapsed)));
    }
    return;
  }
  const gotoNode = ev.target.closest('[data-goto-node]');
  if (gotoNode) { openNode(gotoNode.dataset.gotoNode); return; }
  const gotoEdge = ev.target.closest('[data-goto-edge]');
  if (gotoEdge) { openEdge(Number(gotoEdge.dataset.gotoEdge)); return; }
  const chip = ev.target.closest('.chip');
  if (chip) { openEdge(Number(chip.dataset.edgeId)); return; }
  const connHit = ev.target.closest('.conn');
  if (connHit) { openEdge(Number(connHit.dataset.edgeId)); return; }
  const backBtn = ev.target.closest('[data-drawer-back]');
  if (backBtn) { backDrawer(); return; }
  const closeBtn = ev.target.closest('[data-close-drawer]');
  if (closeBtn) { backDrawer(); return; }
  const labelToggleBtn = ev.target.closest('#labelToggle');
  if (labelToggleBtn) {
    state.showLabels = !state.showLabels;
    saveShowLabels();
    const poster = $('#poster');
    if (poster) poster.classList.toggle('show-labels', state.showLabels);
    labelToggleBtn.classList.toggle('is-on', state.showLabels);
    labelToggleBtn.setAttribute('aria-pressed', String(state.showLabels));
    toast(state.showLabels ? '已显示关系名称' : '已隐藏关系名称（悬停时显示）');
    return;
  }
  const filterBtn = ev.target.closest('.chip-btn[data-type]');
  if (filterBtn) {
    const t = filterBtn.dataset.type;
    if (state.hidden.has(t)) state.hidden.delete(t); else state.hidden.add(t);
    renderPoster();
    return;
  }
  const sItem = ev.target.closest('.search-item');
  if (sItem) {
    $('#searchDrop').classList.remove('is-open');
    $('#searchInput').value = '';
    openNode(sItem.dataset.name);
    return;
  }
  if (!ev.target.closest('.search-box')) $('#searchDrop').classList.remove('is-open');
});

$('#drawerMask').addEventListener('click', closeDrawer);
$('#dataMask').addEventListener('click', closeDataModal);
$('#buildingMask').addEventListener('click', closeBuildingModal);
$('#overviewMask').addEventListener('click', closeOverviewModal);
$('#rulesMask').addEventListener('click', closeRules);
$('#confirmMask').addEventListener('click', () => closeConfirm(false));
$('#livedFilter').addEventListener('click', () => {
  state.onlyLived = !state.onlyLived;
  renderPoster();
  toast(state.onlyLived ? '只看已入住居民' : '显示全部居民');
});
$('#livedClearBtn').addEventListener('click', confirmClearLived);
$('#stayClearBtn').addEventListener('click', confirmClearStays);
$('#stayFilter').addEventListener('click', () => {
  state.onlyStay = !state.onlyStay;
  renderPoster();
  toast(state.onlyStay ? '只看暂住居民' : '显示全部居民');
});
$('#ownedFilter').addEventListener('click', () => {
  state.onlyOwned = !state.onlyOwned;
  renderPoster();
  toast(state.onlyOwned ? '只看已拥有居民' : '显示全部居民');
});
$('#searchInput').addEventListener('input', ev => renderSearch(ev.target.value));
$('#searchInput').addEventListener('focus', ev => { if (ev.target.value.trim()) renderSearch(ev.target.value); });
document.addEventListener('input', ev => {
  const qCell = ev.target.closest('[data-quota-city]');
  if (qCell) {
    setQuotaDraft(qCell.dataset.quotaCity, qCell.dataset.quotaCat, qCell.value);
    refreshQuotaPanel();
    return;
  }
  const capEl = ev.target.closest('[data-city-cap]');
  if (!capEl) return;
  const cid = capEl.dataset.cityCap;
  const raw = capEl.value.trim();
  if (raw === '') delete state.cityCaps[cid];
  else {
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 1) state.cityCaps[cid] = n; else delete state.cityCaps[cid];
  }
  updateCapWarn();
  refreshQuotaPanel();
  refreshRulesStatusLine();
});
document.addEventListener('change', ev => {
  const btCityEl = ev.target.closest('#btCity');
  if (btCityEl) { buildingFilter.city = btCityEl.value; refreshBuildingTable(); return; }
  const btOpEl = ev.target.closest('#btOp');
  if (btOpEl) { buildingFilter.op = btOpEl.value; refreshBuildingTable(); return; }
  const btNumEl = ev.target.closest('#btNum');
  if (btNumEl) {
    const n = parseInt(btNumEl.value, 10);
    if (Number.isFinite(n) && n >= 1) buildingFilter.n = n;
    refreshBuildingTable();
    return;
  }
  const qCell = ev.target.closest('[data-quota-city]');
  if (qCell) {
    const n = setQuotaDraft(qCell.dataset.quotaCity, qCell.dataset.quotaCat, qCell.value);
    qCell.value = n == null ? '' : String(n);
    refreshQuotaPanel();
    return;
  }
  const capEl = ev.target.closest('[data-city-cap]');
  if (capEl) {
    const cid = capEl.dataset.cityCap;
    const raw = capEl.value.trim();
    if (raw === '') delete state.cityCaps[cid];
    else {
      const n = parseInt(raw, 10);
      if (Number.isFinite(n) && n >= 1) { state.cityCaps[cid] = n; capEl.value = String(n); } else { delete state.cityCaps[cid]; capEl.value = ''; }
    }
    updateCapWarn();
    refreshQuotaPanel();
    refreshRulesStatusLine();
    return;
  }
  const unlockChk = ev.target.closest('[data-unlock-city]');
  if (unlockChk) {
    const cid = unlockChk.dataset.unlockCity;
    if (!EIGHT_CITY_IDS.includes(cid)) return;
    if (unlockChk.checked) {
      if (!state.unlockedCities.includes(cid)) state.unlockedCities.push(cid);
    } else {
      state.unlockedCities = state.unlockedCities.filter(c => c !== cid);
    }
    state.unlockedCities = EIGHT_CITY_IDS.filter(c => state.unlockedCities.includes(c));
    renderRules();
    return;
  }
  const ruleGrp = ev.target.closest('[data-rule-group]');
  if (ruleGrp) {
    ['building','rare','toushi'].forEach(k => { state.ruleChecked[k] = ruleGrp.checked; });
    renderRules();
    return;
  }
  const ruleChk = ev.target.closest('[data-rule-check]');
  if (ruleChk) {
    const id = ruleChk.dataset.ruleCheck;
    if (id && id !== 'unique') { state.ruleChecked[id] = ruleChk.checked; renderRules(); }
    return;
  }
});

// 规则拖拽排序：只作用于「按优先级依次比较」的规则，硬性条件不能拖
let ruleDragState = null;
function clearRuleDropMarks() {
  document.querySelectorAll('#rulesBody .rule-item').forEach(el => el.classList.remove('drop-before', 'drop-after'));
}
document.addEventListener('dragstart', ev => {
  const handle = ev.target.closest('[data-rule-drag]');
  if (!handle) return;
  const id = handle.dataset.ruleDrag;
  if (!id || RULE_HARD_IDS.includes(id)) { ev.preventDefault(); return; }
  ruleDragState = {id, over: null, before: false};
  if (ev.dataTransfer) {
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', id); } catch (e) {}
  }
  const item = handle.closest('li.rule-item');
  if (item) setTimeout(() => item.classList.add('is-dragging'), 0);
});
document.addEventListener('dragover', ev => {
  if (!ruleDragState) return;
  const list = ev.target.closest('#rulesBody .rules-ordered');
  if (!list) return;
  ev.preventDefault();
  if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
  clearRuleDropMarks();
  const targetLi = ev.target.closest('li.rule-item');
  if (targetLi && targetLi.dataset.rule !== ruleDragState.id && !RULE_HARD_IDS.includes(targetLi.dataset.rule)) {
    const rect = targetLi.getBoundingClientRect();
    const before = ev.clientY < rect.top + rect.height / 2;
    ruleDragState.over = targetLi.dataset.rule;
    ruleDragState.before = before;
    targetLi.classList.add(before ? 'drop-before' : 'drop-after');
  } else {
    ruleDragState.over = null;
  }
});
document.addEventListener('drop', ev => {
  if (!ruleDragState) return;
  const list = ev.target.closest('#rulesBody .rules-ordered');
  if (!list) return;
  ev.preventDefault();
  const st = ruleDragState;
  ruleDragState = null;
  clearRuleDropMarks();
  if (reorderOrderedRules(st.id, st.over, st.before)) renderRules();
});
document.addEventListener('dragend', () => {
  ruleDragState = null;
  clearRuleDropMarks();
  document.querySelectorAll('#rulesBody .rule-item.is-dragging').forEach(el => el.classList.remove('is-dragging'));
});

// hover focus
const onlyPanelEl = $('#onlyPanel');
if (onlyPanelEl) {
  onlyPanelEl.addEventListener('mouseover', ev => {
    const cell = ev.target.closest('.only-person');
    if (cell) setOnlyFocus(cell.dataset.onlyPerson); else clearOnlyFocus();
  });
  onlyPanelEl.addEventListener('mouseleave', clearOnlyFocus);
}
const posterEl = $('#poster');
posterEl.addEventListener('mouseover', ev => {
  const mapNode = ev.target.closest('.map-node');
  if (mapNode) { setMapFocus(mapNode.dataset.mapName); return; }
  const fig = ev.target.closest('.fig');
  if (fig) setFocus(fig.dataset.name);
});
posterEl.addEventListener('mouseout', ev => {
  const mapNode = ev.target.closest('.map-node');
  if (mapNode) {
    if (ev.relatedTarget && mapNode.contains(ev.relatedTarget)) return;
    setMapFocus(null); return;
  }
  const fig = ev.target.closest('.fig');
  if (!fig) return;
  if (ev.relatedTarget && fig.contains(ev.relatedTarget)) return;
  setFocus(null);
});
posterEl.addEventListener('mouseleave', () => { setFocus(null); setMapFocus(null); });

document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') {
    // 确认框压在其他弹窗上面：先只关它
    if (state.confirm) { closeConfirm(false); return; }
    if (state.buildingOpen) closeBuildingModal();
    if (state.dataOpen) closeDataModal();
    if (state.overviewOpen) closeOverviewModal();
    if (state.rulesOpen) closeRules();
    if (state.drawer) closeDrawer();
    closeToolsPop();
    $('#searchDrop').classList.remove('is-open');
  } else if ((ev.key === 'Enter' || ev.key === ' ') && state.overviewOpen) {
    const ovRow = ev.target.closest && ev.target.closest('.ov-row');
    if (ovRow) { ev.preventDefault(); gotoOverviewCity(ovRow.dataset.ovMode, ovRow.dataset.ovCity); }
  }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { fitPoster(); drawOnlyLines(); positionOnlyActs(); }, 120);
});

/* init */
let savedView = {};
try { savedView = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}') || {}; } catch (e) {}
rebuildAppliedVolumes();
const savedCityId = savedView.cityId && ALL_CITY_BY_ID[savedView.cityId] ? savedView.cityId : null;
const initMode = viewModeFor(MODE_BY_ID[savedView.mode] ? savedView.mode : 'all', savedCityId);
applyMode(initMode);
// 全人物总卷默认只展开「江南群英 · 千年风云」，其余模块默认收起
const allVol = MODE_BY_ID.all && MODE_BY_ID.all.volumes[0];
if (allVol) {
  allVol.sections.forEach(s => { if (!s.map) state.collapsed.add(s.label); });
}
state.cityId = (savedView.cityId && CITY_BY_ID[savedView.cityId]) ? savedView.cityId : CITIES[0].id;
saveView();
renderModeNav();
renderTabs();
renderPoster();
updateLivedCount();
