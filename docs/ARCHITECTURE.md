# 架构说明

## 1. 设计目标

1. **知识点粒度**：把完整 HTML 的叶级标题拆成独立小页面，一次只读一节。
2. **侧栏即原文目录**：原文档内部目录不再出现在内容页，而是提升为学科、资料、章节、知识点层级。
3. **掌握才奖励**：奖励只来自主动标记掌握一个知识点；任何滚动、停留或打开行为都不发奖。
4. **内容随站点发布**：知识点小页面和索引与代码一起发布到 GitHub Pages，打开网址即用，无需本机选择文件夹。
5. **可定位与全屏**：outline、知识点搜索、逐层星图三种查找方式共用同一内容入口；阅读器支持浏览器全屏。

## 2. 模块图

```mermaid
flowchart TB
  SRC[原始复习 HTML] --> PACK[build-knowledge-pack<br/>标题切片 + 小页面]
  PACK --> MANIFEST[manifest + points/]
  MANIFEST -->|构建时内嵌索引| APP[app.js]
  LIB[library.js<br/>知识点树 / 搜索] --> APP
  APP --> ENGINE[engine.js<br/>掌握 · 动态委托 · 奖励]
  APP <--> STORE[storage.js]
  APP --> BUILD[build.mjs]
  BUILD --> PUBLIC[dist/index.html<br/>公开外壳]
  BUILD --> LOCAL[知屿学习营地.html<br/>内嵌 2,868 点索引]
  ENGINE --> TESTS[27 Node tests]
```

## 3. 知识点内容包

### 3.1 生成流程

`scripts/build-knowledge-pack.mjs`：

1. 扫描五科目录，复用 `library.isReviewHtml()` 过滤完整资料；
2. 用 Chromium 加载原文，等待动态 KaTeX / Markdown 渲染；
3. 在渲染后 DOM 中收集 `h1–h4`，排除导航、侧栏和 TOC；
4. 识别叶级标题（其后没有更深标题）；
5. 用 `Range.cloneContents()` 只截取该标题到下一个同级/更高级标题之间的内容；
6. 移除截取片段中的 `script/nav/aside/header/footer` 与 `toc/rail/sidebar`；
7. 将共享样式写到 `styles/<docId>.css`，每个知识点写成一个独立小 HTML；
8. 为每篇资料写 sidecar，最后汇总 `manifest.json`。

当前实测：**99 篇资料 → 2,868 个知识点**。

极个别把全文放在 `script#md-src[type=text/markdown]` 的超大数学页无法在受限内存下完成浏览器渲染，使用 `scripts/build-markdown-shell-pack.py` 直接拆分 Markdown 源，生成同形状的 sidecar 与小页面。

### 3.2 小页面约束

- 只包含一个叶级标题及其内容；
- 不包含原文导航、章节侧栏或“目录”条目；
- 共享原资料样式，保留公式、图片、表格、提示框与学科配色；
- 数学 Markdown-shell 页保留原页的 KaTeX 渲染脚本，因此该 iframe 需要 `allow-scripts allow-same-origin`；
- 知识点页面的 URL 与索引通过 `manifest.json` 注入本地完整入口。

### 3.3 完整入口

`build.mjs` 的行为：

- 生成公开的 `dist/index.html`，内嵌 `knowledge-pack` 的索引 JSON；
- 同时生成内容相同的 `知屿学习营地.html`；
- 正文仍从相对路径 `knowledge-pack/points/` 读取，不把它塞进 HTML；
- GitHub Pages 工作流在部署前把 `knowledge-pack/` 复制进 `dist/`，因此在线地址直接载入全部知识点。

因此 `知屿学习营地.html` 必须与 `knowledge-pack/` 文件夹一起移动。

## 4. 核心接缝

### 4.1 知识点索引

`library.buildPointLibrary(manifest)` 把 manifest 转成统一目录树：

```text
学科 → 来源目录 → 原资料 → 标题分支 → 叶级知识点
```

每个叶级知识点记录：

```text
id, title, subject, documentPath, documentTitle, headingPath,
excerpt, level, url, isPoint=true
```

搜索使用标题、路径与正文摘要。原始整篇导入模式仍由 `buildLibrary()` 支持，但不提供知识点级掌握。

### 4.2 学习引擎

| 操作 | 责任 | 奖励 |
| --- | --- | --- |
| `openDocument` | 记录打开次数 | 不发 |
| `masterPoint` | 首次掌握一个知识点，加入当日唯一集合 | +10 XP / +3 叶币 |
| `checkIn` | 打卡 | +20 / +10 |
| `openChest` | 三项委托完成后开箱 | +20 / +10 |
| `redeem` | 兑换装扮或自我奖励 | 不发 |

每日委托：

- 当日掌握 3 个知识点：+30 / +10；
- 当日掌握 6 个知识点：+25 / +8；
- 打卡 + 掌握 6 个：全航线 +40 / +15。

关键不变量：

- 同一 `pointId` 永久只能获得一次掌握奖励；
- 滚动、打开、重载不调用奖励接口；
- 每日只统计不同 `pointId`；
- 操作可注入时间，跨日测试不依赖系统时钟。

### 4.3 阅读器

- 知识点模式：iframe 直接加载 `knowledge-pack/points/<id>.html`；顶部显示「掌握」，底部不显示滚动进度。
- 原始整篇回退模式：通过 `readHtml` 创建 Blob；滚动桥只回传位置，不发奖励。
- 浏览器全屏：对 `#reader-panel` 调用 Fullscreen API；拒绝时降级为 fixed 的全页 layer。
- 关闭阅读器会退出全屏并返回原 outline / 星图层级。

## 5. 数据模型

```text
version=4, xp, coins, lastLevel
documents[path] { opens, lastOpen, title, subject }
points[pointId] { documentPath, headingId, title, subject, masteredAt }
checkins[YYYY-MM-DD] { ts }
daily[YYYY-MM-DD] { points: [pointId] }
achievements[id] = unlockedAt
awarded[key] = grantedAt
rewards[id] = count
redemptions[] / transactions[]
```

旧版按“读完文档”产生的 XP/成就保留；旧 `reads` 不再参与奖励，迁移后从 0 个已掌握知识点开始。

## 6. 测试与验证

```bash
npm test
```

共 27 条：

- 15 条学习领域规则：打开不发奖、首次掌握、重复掌握、每日 3/6、宝箱、连续、学科、兑换、规范化、等级、日期；
- 8 条目录/知识点索引规则：扁平原文导入、知识点树、标题清洗、搜索摘要、排序；
- 4 条仓储规则。

浏览器验证使用真实 Chromium / 本地完整入口：

- 自动载入 2,868 个知识点；
- 搜索“施旺”命中 15 个知识点；
- 侧栏掌握与阅读器掌握都能发奖，重复点击禁用；
- 数学知识点页 KaTeX 正常渲染且无可见旧目录；
- 全屏覆盖 1440×1000；
- 390px 视口无横向溢出，阅读器底部不与导航重叠；
- 17 个直属知识点时星图自动切换网格模式。

## 7. 已知边界

- 标题切片以叶级标题为边界；父标题下的少量前言内容可能不会成为独立知识点。
- 同一内容在“全书合订本”和分章资料中各生成一份知识点，搜索会出现重复命中。
- 知识点 ID 基于源路径与标题位置；原文件重命名/大量重排后旧掌握记录不会自动映射。
- 数学 Markdown-shell 点页需要执行原页脚本，iframe 因此允许脚本与同源访问；只应加载自己的本地资料。
- 掌握是自我报告行为，适合个人成长记录，不是可兑换真实权益的防作弊系统。
- `knowledge-pack/` 约 250 MB，需与完整入口一起保留。

## 8. 架构决策记录

- [ADR-0001：本地优先与单文件交付](adr/0001-local-first-single-file.md)
- [ADR-0002：以学习引擎作为领域接缝](adr/0002-learning-engine-seam.md)
- [ADR-0003：复习内容不进入公开仓库](adr/0003-local-content-boundary.md)
- [ADR-0004：将原文实体化为知识点小页面](adr/0004-knowledge-point-pack.md)
- [ADR-0005：把知识点包作为公开站点内容发布](adr/0005-publish-knowledge-pack.md)
