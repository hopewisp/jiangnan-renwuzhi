# 江南人物志

[![Release](https://img.shields.io/github/v/release/hopewisp/jiangnan-renwuzhi?label=Release)](https://github.com/hopewisp/jiangnan-renwuzhi/releases)

《江南百景图》人物关系与八府分配图谱：收录游戏当前版本 **258 位居民**，配官方立绘、谱系连线与关系考释。纯静态单页，**无需安装、无需联网**，下载解压即可使用。

![全人物总卷首屏](docs/screenshots/overview.png)

## 功能特性

- **三种视图**：「全人物总卷」按题材分模块纵览全部居民；「八府分卷」按 8 个州府成卷（应天 / 苏州 / 杭州 / 松江 / 徽州 / 扬州 / 绍兴 / 宁波）；「其他地点」收鸡鸣山、江宁县、白雪镇、棕影岛、龙宫、椰子岛 6 处。分配规则、配额、入住上限与暂住统一覆盖这 14 个地点；默认分配只按 8 个州府，因此其他地点默认空，需要时可暂住在那里或手动改「限定分配州府」。模块可展开 / 收起。
- **人物关系图谱**：史实、传说·文学、游戏改编三类关系连线，可在「工具」弹层按类型筛选、开关关系名称；悬停人物高亮其关系，点击连线查看关系考释。
- **人物详情**：点击人物查看名号与身份、五围属性、生平与天赋、全部人物关系。
- **入住 / 拥有标记**：悬停即可标记“已入住”“已拥有”，顶栏实时统计，支持“只看已入住 / 已拥有”；顶栏可一键清空已入住（先确认，不影响已拥有与暂住）。
- **分卷分配规则**：14 条规则可勾选，一键重排分卷（八府分卷与其他地点共用同一份分配结果）；规则面板用顶部两个 Tab 切换：**必选与硬性条件**（唯一归属、仅按已拥有分配、限定分配州府、天赋建筑与特殊去重、各府入住上限）勾选即生效、不受排序影响、没有拖动柄；**按优先级依次比较**：其余规则按面板上的序号（1 → N）依次比较，可拖动右侧手柄调整优先级（越靠上越优先）。**限定分配州府**勾选后只在勾选的地点内分配、未勾选的地点不会分到人；取消勾选 = 不限制（14 个地点都可分配）。另有各府入住上限（取消勾选即暂停，数值保留）与天赋配额（为每府设定五类天赋至少要几人，至少 N 人，谁来补由后面的规则决定）。内置三套预设：**默认分配**（默认精调：限定分配州府只勾 8 个州府 + 建筑限定 + 雕像/特色/关系/历史；默认分卷全员落在 8 州府，其他地点默认空）、**初期开荒**（只排已拥有、限定分配州府只勾应天/苏州、开荒发展优先）、**中后期八府**（限定分配州府只勾 8 个州府、关系优先 + 均衡补缺 + 天赋配额）。预设只填入规则勾选、顺序与限定分配州府，不改已填的上限/配额数值；若一条规则都没勾就点「按当前规则重排」，会自动切回「默认分配」预设并勾选其规则（同时清空已填的上限/配额、限定分配州府恢复为 8 个州府），面板会高亮「默认分配」。
- **暂住地点**：把人物安排到其他州府或地点（14 个地点任选，可跨「八府分卷 / 其他地点」两页），人物卡带「暂住」徽章；按规则重排时固定在该地点，占该地点的入住上限和天赋配额名额；顶栏显示暂住人数，支持只看暂住，可一键清空。
- **分卷总览**：城市页顶栏「总览」打开总览弹窗，按八府分卷 / 其他地点分组列出各地点分配人数、五类天赋构成、配额缺口与已入住 / 已拥有 / 暂住，点击任意一行跳到该地点查看。
- **紧凑顶栏**：两行顶栏（主栏 + 状态条）；关系筛选、关系名称、建筑可用州府、导入导出收进「工具」弹层，搜索保留在主栏。
- **搜索**：按姓名即时搜索，结果带立绘与所属州府。
- **本地保存与导入导出**：所有标记与设置保存在浏览器本地，可导出 JSON 备份或迁移到其他设备。

## 界面预览

| 八府分卷 · 应天府 | 人物详情 |
| :---: | :---: |
| ![八府分卷](docs/screenshots/volume.png) | ![人物详情](docs/screenshots/character.png) |
| **八府分配规则** | **搜索人物** |
| ![分配规则](docs/screenshots/rules.png) | ![搜索人物](docs/screenshots/search.png) |

## 下载使用

1. 到 [Releases](https://github.com/hopewisp/jiangnan-renwuzhi/releases) 下载最新版的 `jiangnan-renwuzhi-vX.Y.Z.zip`
2. 解压到任意目录
3. 双击 `index.html`，用浏览器打开即可

> - `portraits/`（人物立绘）必须与 `index.html` 保持同级，请勿单独移动。
> - 入住 / 拥有等个人数据保存在当前浏览器本地；清除浏览器数据或更换设备前，请在「导入 / 导出」中导出备份。

## 目录结构

```text
jiangnan-renwuzhi/
├── index.html               开发入口：双击即可预览
├── src/                     源码
│   ├── styles/poster.css    样式
│   ├── js/poster.js         交互与渲染逻辑
│   └── data/app-data.js     数据：RULE_META 分配规则元数据 + LORE 人物介绍/故事 + DATA 人物与关系
├── public/
│   └── portraits/           258 张人物立绘 cXXX.png，构建时原样拷贝
├── scripts/
│   └── build.py             构建脚本：内联源码 → dist/，可打包 zip
├── tests/                   分配引擎的单元测试（Node 内置测试器，无依赖）
├── docs/screenshots/        README 截图
├── .github/workflows/       CI：推送 tag 自动构建并发布 Release
├── dist/                    构建产物（已加入 .gitignore，不入库）
└── README.md
```

## 本地开发

目录按 Vite 等主流前端项目的惯例组织：根目录 `index.html` 是开发入口，直接引用 `src/` 下的样式、脚本和数据；立绘放在 `public/`，开发时通过 `index.html` 中的 `window.ASSET_BASE = 'public/'` 定位，构建时由脚本改写为与页面同级。

1. 无需安装依赖，直接双击 `index.html` 即可预览（数据以 `<script>` 外链加载而非 fetch，不受 `file://` 跨域限制）。
2. 日常修改：
   - 样式 → `src/styles/poster.css`
   - 交互 → `src/js/poster.js`
   - 数据 → `src/data/app-data.js`（立绘路径写相对产物根目录的 `portraits/cXXX.png`）
   - 立绘 → `public/portraits/`
3. 如需通过本地服务器访问（可选）：

   ```bash
   python -m http.server 8080
   ```

   然后打开 <http://127.0.0.1:8080/>。
4. 运行测试（只测分配引擎等纯逻辑，不参与构建，需 Node 18+）：

   ```bash
   node --test tests/engine.test.js
   ```

## 构建与发布

构建只依赖 Python 3.8+ 标准库，无需 Node：

```bash
python -I scripts/build.py                      # 输出 dist/（index.html + portraits/）
python -I scripts/build.py --zip                # 另外打包为 dist/jiangnan-renwuzhi.zip
python -I scripts/build.py --out D:/somewhere   # 自定义输出目录
```

构建脚本会：

- 将 `src/styles/poster.css`、`src/data/app-data.js`、`src/js/poster.js` 内联进 `index.html`；
- 把 `public/` 原样拷贝到输出目录，使产物自包含、可离线打开；
- 自检页面引用的每张立绘都已存在于产物中，缺任何一张则构建失败；
- 使用 `--zip` 时，把产物打包为带同名顶层目录的 zip（如 `jiangnan-renwuzhi-v1.0.0.zip` 解压得到 `jiangnan-renwuzhi-v1.0.0/`）。

### 自动发布

推送 `v` 开头的 tag 会触发 [release.yml](.github/workflows/release.yml)：自动构建、打包，并创建 GitHub Release 附上 zip 产物。

```bash
git tag -a v1.0.0 -m "江南人物志 v1.0.0"
git push origin v1.0.0
```

也可以在 Actions 页面手动运行该 workflow，产物以 artifact 形式提供，不会创建 Release。

## 说明

- 人物、关系与介绍内容依据《江南百景图》当前版本游戏内角色图鉴整理，仅供参考，以游戏内实际为准。
- 人物立绘等素材版权归游戏官方所有；本项目为玩家自发整理的非商业资料，如有不当请联系删除。
