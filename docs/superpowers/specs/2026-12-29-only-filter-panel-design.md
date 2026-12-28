# 只看筛选：当前页小头像面板（展开 / 收起） 设计说明

日期：2026-12-29
状态：已实施（用户确认：展开/收起条；当前页全部地点分组；保留海报淡化）

## 背景

- 「只看已入住 / 只看已拥有 / 只看暂住」原本只在海报上淡化不匹配的人物，匹配者散落在长卷各处，难以一次看全。
- 用户希望在这三个筛选开启时，用小头像以「展开/收起」条或弹框的形式集中显示匹配的居民（截图里的小圆头像）。

## 已确认的决定

| 问题 | 决定 |
| --- | --- |
| 展示形式 | 顶栏下方出现**展开/收起条**：一行摘要（筛选名 + 人数）+「展开 ▾ / 收起 ▴」按钮；展开后为小头像网格（圆形立绘 + 姓名），过高时面板内部滚动；点头像打开人物详情抽屉 |
| 范围 | **当前页全部地点**：八府分卷页按 8 个州府分组、其他地点页按 6 个地点分组；每页只列本页海报上实际显示的人（含暂住到该地点的人、排除暂出到别处的人）；全人物总卷不显示该面板 |
| 海报淡化 | 保留现有淡化效果；小头像面板只是额外的快速总览 |
| 多个只看筛选同时开启 | 取交集（同时满足），摘要标题用「+」连接（如 只看已入住 + 只看已拥有） |

## 行为细节

- 位置：`index.html` 的 `.page-shell` 内、`<main class="wrap">` 之前：`<div class="only-panel" id="onlyPanel" hidden></div>`；非贴顶（不占顶栏高度）。
- 数据：`onlyFilterData()`（纯函数，可测）返回 `{active, label, groups:[{id,name,color,names}], total, global}`：
  - 只筛选 `state.mode` 为 eight / other 且有任一只看筛选开启；全人物总卷返回 `null`。
  - 按 `CITIES` 逐个地点用 `cityStayInfo(city).currentNames` 取该地点当前显示的人，再按条件过滤：
    - lived → `state.lived.has(name)`；owned → `state.owned.has(name)`；stay → `state.stays[name] === city.id`。
  - `total` = 本页符合条件人数；`global` = 全部 258 人中符合条件人数（stay 视为有暂住即可）。
- 渲染：`renderOnlyPanel()`（在 `renderPoster()` 中调用）：无数据时 `hidden` 并清空 `state.onlyPanelOpen`；摘要标题 `label · 共 N 人`（本页与全部一致时）或 `label · 本页 M 人 / 全部 N 人`；展开状态存在 `state.onlyPanelOpen`（不持久化）；切换地点页签/勾选标记/重排都会刷新面板，展开状态保留；所有筛选关闭后重置为收起。
- 交互：`#onlyPanelToggle` 只重绘面板（不重排海报、不丢滚动）；`[data-only-name]` 小头像点击调用 `openNode(name)` 打开人物详情抽屉；悬停 title 显示「姓名 · 地点 · 名号 · 点击查看人物详情」。
- 样式：纸色半透明卡片、圆角 10、虚线分隔；分组标题带地点色点 + 人数；头像 40px 圆形（`imgSrc(NODES[name])`），姓名 10.5px 省略号；展开区 `max-height:44vh` 内部滚动。

## 测试与验证

- 新增测试 `onlyFilterData()`：全人物总卷返回 null；八府页按当前页分组且每人只出现一次、total/global 正确；组合筛选取交集；只看暂住列出暂住到应天的钟馗；其他地点页暂住龙宫的李煜出现在龙宫分组。
- 浏览器：开启只看已入住 → 面板出现（默认收起：`只看已入住 · 共 N 人` / 展开 ▾）；展开后按地点分组显示小头像（头像图片正常加载）；点头像打开对应人物详情；叠加只看已拥有 → 标题变「只看已入住 + 只看已拥有 · 共 2 人」且只留交集；关闭筛选 → 面板隐藏并重置展开状态；只看暂住只列暂住到应天的钟馗；切全人物总卷不显示面板、切回八府显示。

## 追加：只展示当前选中地点的关系群 + 高亮匹配者 + 默认展开（2026-12-29，用户调整）

用户最终要求：「当在应天府点击“只看已拥有”，下拉框默认展开，展示应天府关系群的人物，已拥有的人物需高亮显示，参考截图样式」。经确认：
- **范围/分组**：只展示**当前选中的地点页签**（应天府就只列应天府；切到苏州府就列苏州府；其他地点页同理）；面板内按该地点的**关系群**（`city.sections` 的 label 与成员）分组，暂时显示的人排除 `outSet`，来此暂住的人单独成一组「暂住人物」（`inNames`）。空地点（如默认的龙宫）分组为空、显示「本府暂无可展示的人物」、人数 0。
- **人物与高亮**：每个关系群列出**全部人物**，`on` 标记 = 是否同时符合当前开启的只看筛选（lived/owned/stay 取交集；stay 判断 `state.stays[name] === city.id`）。匹配者 `.only-person.is-on`：彩色头像 + 金色圆环（`border:2px solid var(--gold)` + 光晕）+ 姓名加深加粗（参考截图的小蛮/李青溪样式）；不匹配者 `.only-person.is-off`：灰度 + 透明度 .42、姓名变淡。组标题 `关系群名 + em(onCount / total 人)`。
- **默认展开**：新增 `state.onlyPanelSeen` —— 从无只看筛选（或从全人物总卷）首次进入面板可见状态时自动 `onlyPanelOpen = true`；手动点「收起」后保持收起（切换页签/标记仍保持收起）；关闭全部只看筛选（`onlyFilterData()` 为 null）时隐藏面板并重置 `onlyPanelSeen = false`、`onlyPanelOpen = false`，下次再开启筛选时重新默认展开。
- 摘要标题：`筛选名(+ 连接) · 当前地点名 匹配人数 / 总人数 人`，例如 `只看已拥有 · 应天府 4 / 44 人`。
- 测试改为：只列当前地点（应天/苏州各自的关系群标题）、每组列出全部人物且 on 正确（李煜 on、白居易 off）、暂住人物组（钟馗 off）、组合筛选 on 集合、只看暂住只有钟馗 on、龙宫默认空 → 暂住李煜后出现「暂住人物」组 `[{name:'李煜', on:true}]`。
- 浏览器验证：应天府点「只看已拥有」→ 面板直接展开（`收起 ▴`）、标题 `只看已拥有 · 应天府 4 / 44 人`、13 个关系群组（含末尾暂住人物组），已拥有的白居易/苏轼/李煜/钟馗为金环彩色、其余灰淡；收起后切到苏州府仍保持收起、组标题换成苏州府的「钟馗 · 关系群」；关闭再开启筛选重新展开；点头像打开人物详情；只看暂住时只有钟馗高亮。

## 追加：关系线 + 入住/拥有操作按钮（2026-12-29，用户追问）

用户指出面板里「关系线呢？而且为什么没有显示入住、拥有的操作按钮？」：
- **关系线**：`renderOnlyPanel()` 渲染完后调用 `drawOnlyLines()` —— 对每个 `.only-group`，读取 `.only-person` 中 `.only-avatar` 的圆心位置（相对 `.only-group`），把两端都在该关系群内的 `EDGES` 画成 `<svg class="only-lines">` 的 `<line class="only-edge edge-${type}">`：史实墨线、传说·文学金色虚线、游戏改编朱色点线（与海报配色一致，悬停有 `<title>` 显示「A ↔ B · 关系名（类型）」）；svg 绝对定位 inset 0、z-index 0、pointer-events none，头像/按钮在 z-index 1 之上。面板展开/收起、勾选切换、切页签/模式、窗口 resize 后都会在 `renderOnlyPanel` 或 resize 回调中重画。
- **入住/拥有操作按钮**：每个 `.only-person` 改为 `<div>` 容器（`data-only-person`），内含打开详情的 `<button class="only-person-open" data-only-name>`（头像 + 姓名）和 `.only-acts` 两个小胶囊按钮：`data-lived`（`＋入住` / `✓已入住`，朱砂色）与 `data-owned`（`＋拥有` / `✓已拥有`，金色），复用原有 `data-lived` / `data-owned` 点击委托（toggleLived / toggleOwned → renderPoster 重绘面板、计数与高亮同步）；非匹配者的淡化只作用在 `.only-person-open` 上（opacity .42），操作按钮保持可点。单元格宽 100px，按钮 9.5px 字号。
- 浏览器验证：应天府 44 人 → 44 个入住按钮 + 44 个拥有按钮、13 组中 11 组有连线共 28 条（白居易 · 关系群 8 条，含 edge-history / edge-game）；点「＋入住」变 `✓已入住` 且标题计数 +1；点「＋拥有」元稹 → 变 `✓已拥有`、`only-person` 从 is-off 变 is-on、标题 3/44 → 4/44；再点取消恢复 is-off；点 `.only-person-open` 正常打开人物详情；svg 覆盖层不影响点击。

## 追加修正：操作按钮改为悬停显示（2026-12-29，用户更正「错了，参考截图样式，鼠标停留才会显示操作按钮」）

- 取消每个人头像下方常驻的按钮行；`.only-person` 宽度恢复 52px（紧凑），`.only-acts` 改为绝对定位在人物单元上方（`left:50%; bottom:calc(100% - 2px); transform:translateX(-50%)`）、默认 `display:none`；`.only-person:hover .only-acts, .only-person:focus-within .only-acts { display:flex }`，`.only-person{position:relative}` 且 `:hover/:focus-within` 时 `z-index:9` 浮到相邻头像之上（参考星图 `.map-actions` 的悬停操作区）；`@media (hover:none)` 时仍显示按钮（触屏兜底）。
- 按钮样式改为参考图的描边胶囊：高 20px、字号 10px，「＋入住」朱砂描边、「＋拥有」金色描边，已标记时填充实色；hover 通过 `.only-person` 的后代关系保持不消失。
- 浏览器验证：未悬停时 `.only-acts` 的 `display` 为 none；鼠标移到白居易头像上（cua.move）后该单元 `:hover` 且按钮 `display:flex`，按钮区位于头像正上方（159–179 vs 头像 179–219，水平居中对齐）；把鼠标移到「✓已拥有」按钮上点击，白居易由已拥有切为未拥有、按钮文字变「＋拥有」，面板重绘后按钮随鼠标离开隐藏；移开即隐藏。

## 追加：每个关系群改为近似正方形网格（2026-12-29，用户：「排版不能用正方形这种样式吗？为什么非要都在同一排？」）

- `.only-people` 由横向 flex-wrap 改为 CSS grid：渲染时按每组人数计算列数 `cols = Math.max(1, Math.ceil(Math.sqrt(总人数)))`，写进行内 `style="--only-cols:${cols}"`；CSS `.only-people{display:grid;grid-template-columns:repeat(var(--only-cols,4),52px);column-gap:6px;row-gap:8px;justify-content:start}`，块靠左排在组标题下方。
  - 人数 → 列×行：7→3×3、8→3×3、3→2×2、2→2×1、6→3×2、16→4×4、44→7 列。
- `drawOnlyLines()` 读取头像的实时 rect，网格换行后关系线自动按新位置重画（跨行斜线/竖线）。
- 浏览器验证：应天府 12 组中 白居易(7) 3 列 3 行 8 条线、董其昌(7) 3×3 7 条线、王昭君(3) 2×2 2 条线、丽娘(2) 2 列 1 行 1 条线、同府独行(8) 3×3 无连线；svg 高度随块高更新（如 225px）；悬停操作按钮仍正常。

## 追加：关系群方块横向流式排列（2026-12-29，用户：「目前右侧太空了」）

- `.only-panel-body` 改为 `flex-direction:row; flex-wrap:wrap; align-items:flex-start; align-content:flex-start; gap:14px 24px`，`.only-group{flex:0 0 auto}` —— 关系群方块按自身网格宽度（3 列 168px、2 列约 111–135px 等）横向排列，排满一行自动换行，右侧空白被利用起来。
- 关系线仍按每组内的头像 rect 局部绘制（不变）；悬停操作按钮、图标尺寸、淡化样式不变。
- 浏览器验证（应天府 12 组）：第一行并排 7 组（白居易、董其昌、王昭君、向斜阳、梁山伯、丽娘·柳春莺、陈随·杨婳），第二行 5 组，右侧剩余仅 75px（面板宽 1195px，内容右边界 1230/1270），28 条连线正常。

## 追加：悬停按钮被裁切修正（2026-12-29，用户：「按钮显示不全」）

- 问题：悬停按钮以 52px 单元格为中心、宽约 97px，最左一列（如白居易）的按钮左缘会超出 `.only-panel-body`（`overflow-y:auto` 形成裁剪），显示被切掉一半。
- 修法：`.only-panel-body{padding-left:24px;padding-right:24px}`，给每行最左/最右单元格的悬停按钮各留出约 22px 余量（同时组块右侧仍落在面板内）。
- 验证：白居易（最左列）悬停时按钮区 36–133 vs body 35–1230（左缘在滚动区内部）；杨婳（首行最右组）悬停时按钮区 1107–1197，右缘 1197 ≤ 1230；两侧按钮完整显示。

## 追加：每个关系群加圆角淡彩卡片边框（2026-12-29，用户：「每个关系群，可以用边框圈起来吗？类似截图这种样式」）

- `ONLY_GROUP_COLORS = ['#b5533c','#3f7f86','#b28a3e','#8a4f6b','#5f8a5a','#4c6b8a']`，`onlyFilterData()` 按组顺序轮换赋给每组 `color`；`renderOnlyPanel()` 在 `.only-group` 上输出 `style="--cc:${color}"`，组头圆点也改用该色。
- CSS（参考星图 `.map-cluster`）：
  `.only-group{padding:7px 10px 9px;border:1px solid color-mix(in srgb,var(--cc,#8a7a5c) 34%,transparent);background:color-mix(in srgb,var(--cc,#8a7a5c) 6%,#fffdf7);border-radius:8px}`；
  `.only-group-head{color:color-mix(in srgb,var(--cc,#8a7a5c) 72%,var(--ink))}`；群间距 `gap:12px 16px`。
- 卡片 padding 使首列悬停按钮左缘内移（白居易按钮区左 47 ≥ 滚动区左 35），仍完整显示；关系线按含 padding 后的头像 rect 重算，28 条连线正常。
- 浏览器验证：前四组 `--cc` 依次为 #b5533c / #3f7f86 / #b28a3e / #8a4f6b，边框为同色 34% 透明、底色为同色 6% 混纸色、圆角 8px，标题与圆点同色；组宽约 190px（7 人）、157px（3 人）。

## 追加：悬停人物聚焦相关人物与关系线（2026-12-29，用户：「当鼠标移动到人物上时，会只显示与该人员相关的人物，具体实现方式请参考全人物总卷“江南群英”」）

- 参考「江南群英」星图的 hover focus：
  - `onlyRelatedNames(name)`（纯函数，可测）：当前面板可见人物集合内，取 `name` 及其通过 `EDGES` 直接相连、且同样在当前地点面板内的邻居，返回 Set。
  - `setOnlyFocus(name)` / `clearOnlyFocus()`：给 `#onlyPanel` 加/去 `has-focus`，给人物单元加 `is-focus`（悬停者）/ `is-hot`（相关者），给 `.only-edge` 与 `.only-elabel` 加/去 `is-lit`（`data-a`/`data-b` 等于该人物）。
  - `drawOnlyLines()` 为每条边同时输出 `<line data-a data-b>` 与 `<text class="only-elabel edge-${type}" data-a data-b>`（边中点上方，显示关系名；默认 `opacity:0`，仅 `.is-lit` 时显示，带纸色描边以免压在头像上看不清）。
  - 监听：`#onlyPanel` 的 `mouseover` 委托（找到 `.only-person` 就 `setOnlyFocus`，否则 `clearOnlyFocus`，因此移到卡片空白也会恢复）与 `mouseleave` 清除；悬停在 `＋入住 / ＋拥有` 按钮上时按钮在人物单元内，聚焦保持。
  - CSS：`.only-panel.has-focus .only-person:not(.is-focus):not(.is-hot){opacity:.14}`；聚焦/相关人物 open 与头像强制不透明并去掉偏移灰化、姓名加深；`.only-edge:not(.is-lit){opacity:.06}`、`.only-edge.is-lit{stroke-width:1.8;stroke-opacity:.95}`；`.only-elabel.is-lit{opacity:1}`（传说金 / 游戏朱 / 文脉青配色）。
- 测试：新增 `onlyRelatedNames('白居易')` 等于「自己 + 应天府内与其直接相连的人」，无同城关系的人只返回自己。
- 浏览器验证：应天府悬停白居易 → `has-focus`、`is-focus`=白居易、`is-hot`=刘禹锡/元稹/李白/杜甫/苏轼；相关连线 5 条 `is-lit`（白居易–苏轼 先后治杭、刘禹锡/元稹/李白/杜甫 游戏羁绊）并显示标签（opacity 1）；无关人物 opacity .14、无关连线 opacity .06；鼠标移开面板后 `has-focus` 清空、标记全部移除并恢复。

## 追加修正：关系名压字问题（2026-12-29，用户：「字体重叠了」）

- 问题：聚焦时画在连线中点的 `.only-elabel` 标签在 52px 紧凑网格里会压在下方人物姓名上（如「董其昌/鹿溪隐/董夫人」被「游戏羁绊」盖住）。
- 修法：不再在画布上生成 `.only-elabel` 文字；关系名改显示在面板标题行右侧新增的 `#onlyFocusNote`（`.only-focus-note` 单行省略、title 显示全文）：`setOnlyFocus()` 拼出 `${name} 的关系：邻居（关系名）、…`，无同城关系时显示 `${name}：本府暂无直接关系`；`clearOnlyFocus()` 清空；`renderOnlyPanel()` 重绘后调用 `clearOnlyFocus()` 防止 DOM 重建后残留 `has-focus` 把所有人物淡化。连线本身的 `<title>` 保留（悬停连线仍可看单条关系）。
- 浏览器验证：悬停董其昌 → 标题行显示「董其昌 的关系：董夫人（夫妻）、计成（游戏羁绊）、鹿溪隐（游戏羁绊）、袁可立（游戏羁绊）」（一行内不溢出）；`.only-elabel` 与 svg text 数量为 0；`is-hot`=鹿溪隐/董夫人/袁可立/计成，4 条连线 `is-lit`，其余人物/连线淡出。

## 追加：样式全面对齐「江南群英」星图（2026-12-29，用户：「两边的样式不统一，请参考全人物总卷“江南群英”把样式统一一下」）

把只看筛选面板的 CSS（原多轮追加的 `.only-*` 规则）整体重写为一套对齐星图 `.map-*` 的样式：
- **节点**：`.only-person` 52px 宽；`.only-avatar` 38px 圆形（border 1px rgba(83,64,39,.28)、bg #fffdf7、box-shadow 0 1px 2px、img object-fit: contain）；`.only-name` 11px 衬线、margin-top 1px、letter-spacing -.02em、color ink。
- **状态类改用星图口径**：`renderOnlyPanel` 输出 `is-lived` / `is-owned` / `is-stay`（真实标记，而非筛选匹配）与 `is-off`（不符合当前只看筛选）。`.is-owned` → 金色描边 + `box-shadow 0 0 0 2px rgba(162,119,47,.3)`，姓名 #7a571d 加粗；`.is-lived` → 头像右下角 13px 朱砂 ✓ 圆点（`::after`，同 `.map-node.is-lived .map-art::after`）；`.is-off` → 人物整体 opacity .14、头像/姓名 `grayscale(1)`。
- **悬停聚焦**：悬停者 `.is-focus` → 头像 `translateY(-2px) scale(1.12)` + 朱砂描边投影，姓名朱砂加粗；相关者 `.is-hot` → 金环（0 0 0 2px rgba(162,119,47,.28)）、姓名加粗；其余 `opacity:.28`；相关连线 `opacity:1; stroke-width:1.8`，无关连线 `.035`。
- **连线**：默认 `.8px` 宽、history .32 / legend 3 2 虚线 .34 / game 2 2 虚线 .24（同 `.map-edge`）；每条线按两端是否都符合筛选加 `is-on-edge`，非聚焦时只保留匹配者之间的线（.is-on-edge），其余 `.06`。
- **分组卡片/标题**：卡片边框 34% 透明、底色 6% 混纸色、圆角 8（同 `.map-cluster`）；群标题改为星图分组标题样式（10.5px 衬线加粗、纯 `--cc` 色、letter-spacing .03em、无圆点），人数 `<em>` 9px 灰 sans、margin-left 4px。
- **悬停操作按钮**：文案与星图 `.map-actions` 一致 —— `＋ 入住` / `✓ 取消入住`、`＋ 拥有` / `✓ 取消拥有`；白底 + 1px 描边胶囊（朱砂 / 金），hover 才填充实色；移除此前常驻的 `.is-on` 填充样式；位置仍在人物上方、悬停/聚焦时显示。
- 浏览器验证（应天府 只看已拥有）：头像 38×38、img contain、已拥有金环与 #7a571d 姓名、已入住 ✓ 角标、未匹配 opacity .14 + grayscale；群标题 10.5px 衬线 `rgb(181,83,60)`；默认边 .8px/`.32`，非 on 边 .06；悬停白居易 → 头像 `matrix(1.12…-2)` + 朱砂描边、姓名朱砂加粗、相关苏轼金环、无关 opacity .28、lit 边 1 / 非 lit .035、按钮白底描边「✓ 取消入住」「✓ 取消拥有」；标题行关系说明正常。

## 追加修正：悬停按钮裁切 + 高亮线调细调淡（2026-12-29，用户：「按钮显示不全，且黑色线是否颜色太深、太粗了？」）

- 悬停按钮裁切：按钮文字变长（「✓ 取消入住」等）后，居中定位在第一列/最后一列仍会溢出卡片被滚动区裁掉。`renderOnlyPanel()` 按网格列号给人物单元加 `is-col-first` / `is-col-last`（`col = idx % cols`；最后一项也算末列；单独一行时两者都有）；CSS：
  `.is-col-last .only-acts{left:auto;right:0;transform:none}`、`.is-col-first .only-acts{left:0;right:auto;transform:none}`（首列规则写在后面，一个人同时是首列与末列时按首列左对齐）。
  验证：白居易（首列）按钮 70–181 在卡片 59–248 内；元稹（末列）126–238 在卡片内；柳宗元（首列+末列）70–164 在卡片内；均在滚动区内。
  - **修正（用户：「按钮的位置是否太偏了？」）**：按列强制贴边会让按钮明显偏向邻座人物（如末列人物的按钮大部分压在左侧人物上方）。改成**始终以悬停人物为中心**：移除 is-col-first / is-col-last 规则；`.only-acts` 改为常驻布局但 `visibility:hidden; opacity:0; pointer-events:none`（hover/focus-within 时 `visibility:visible; opacity:1; pointer-events:auto`），由 `positionOnlyActs()` 在渲染后/窗口 resize 时逐个测量按钮宽度，按「人物中心 − 按钮宽/2」设置 `left`，只有按钮会超出 `.only-panel-body` 左右 4px 内边距时才向内夹取（`left = body.left+4-cell.left` 或 `body.right-4-cell.left-w`）。
  - 验证：陈随、杜甫、白居易、元稹悬停时按钮中心与头像中心偏差均为 0px（shift 0），且按钮完整落在滚动区内（如白居易 40–151、元稹 156–267，body 35–1230）。
- 高亮线太黑太粗：`.only-panel.has-focus .only-edge.is-lit{opacity:.82;stroke-width:1.3}`（原 1.8px/0.95），史实线高亮改用稍柔的墨色 `var(--ink2)`；金色传说线、朱色游戏线颜色不变。
- 测试 62 项、`node --check` 与构建通过。

## 追加修正：跨关系群 / 暂住人物也画关系线（2026-12-29，用户：「暂住人物，不显示线条吗？」）

- 原因：关系线原来是每个关系群卡片内单独画一份 SVG（只连同组内的人），所以「暂住人物」组与各关系群之间、以及任何跨卡片的关系（如暂住的苏小妹 ↔ 白居易·关系群里的苏轼）都没有线。
- 修法：`drawOnlyLines()` 改为在 `.only-panel-body` 上只生成**一张覆盖整个滚动区的 SVG**（`body.insertBefore(svg, body.firstChild)`，`viewBox` 取 `max(scrollWidth, clientWidth) × max(scrollHeight, clientHeight)`）；坐标按头像相对 body 的 `rect - bodyRect - clientLeft/clientTop + scrollLeft/scrollTop` 计算（滚动时 SVG 随内容一起滚动）。遍历全部 `EDGES`：只要两端人物都在当前面板（含暂住人物）就画线，`is-on-edge` 按两端是否都符合筛选判断。
- 层级：`.only-panel-body{position:relative}`；`body > .only-lines{left:0;top:0;width:auto;height:auto;z-index:2;overflow:visible}`；`.only-group-head{z-index:4}`、`.only-person{z-index:3}`（悬停 9）→ 跨卡片线画在卡片底色/边框之上、人物与群标题之下，不挡点击；聚焦的 `is-lit`/淡化、`onlyRelatedNames`（本就按全面板可见人物算）自动跨组生效。
- 浏览器验证：应天府中苏小妹暂住应天后进入「暂住人物」组，面板 1 张 SVG（组内 SVG 0 张）共 29 条线，其中 苏小妹–苏轼（传说兄妹）跨卡片线存在（x 177→1004, y 114→276）；悬停苏小妹：`is-focus`=苏小妹、跨组的苏轼 `is-hot`、唯一 `is-lit` 线为 苏轼-苏小妹（1.3px / .82），标题行「苏小妹 的关系：苏轼（传说兄妹）」。测试 62 项、`node --check` 与构建通过。