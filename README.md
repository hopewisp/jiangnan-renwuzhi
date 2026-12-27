# 江南人物志

《江南百景图》人物关系与九府分配图谱（全人物总卷 + 九府分卷）。

## 目录结构

```
jiangnan-renwuzhi/
├─ index.html          开发入口（引用 styles / scripts / data 外部文件）
├─ styles/poster.css   样式
├─ scripts/poster.js   交互与渲染逻辑
├─ data/app-data.js    数据（RULE_META 规则数据 + LORE 游戏内介绍/故事 + DATA 人物关系数据）
├─ jnbj_assets/        258 张人物立绘 cXXX.png
├─ build.py            合并脚本：生成最终单文件 HTML
├─ 江南人物志.html     最终成品（与 jnbj_assets 同级，可直接双击打开）
└─ README.md
```

## 开发方式

1. 直接双击 `index.html` 即可预览（通过 `scripts` / `data` 外链加载，避免本地 `file://` fetch JSON 跨域限制；立绘直接读取同目录 `jnbj_assets/`）。
2. 日常修改：
   - 样式 → `styles/poster.css`
   - 交互 → `scripts/poster.js`
   - 数据 → `data/app-data.js`
3. 修改完成后在项目目录执行构建，生成最终单文件：

```bash
python -I build.py
```

构建脚本会：
- 将 `styles/poster.css` 内联进 `<style>`；
- 将 `data/app-data.js` 内联进 `<script>`；
- 将 `scripts/poster.js` 内联进 `<script>`；
- 输出到项目根目录 `江南人物志.html`（图片仍引用同级 `jnbj_assets/`）。

可选自定义输出路径：

```bash
python -I build.py --out D:/somewhere/江南人物志.html
```

> 注意：自定义输出时，若输出文件不在项目根目录，仍需保证其同级有 `jnbj_assets/` 目录，否则立绘无法加载。
