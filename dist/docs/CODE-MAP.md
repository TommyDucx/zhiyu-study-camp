# 代码导图

## 1. 文件地图

| 文件 | 责任 |
| --- | --- |
| `index.html` | 页面骨架、outline、知识点搜索、星图、阅读器、全屏 |
| `assets/styles.css` | 暗夜营地、outline、星图、知识点页、全屏与移动布局 |
| `src/data.js` | 五科、8 个成就、4 个奖励、等级名称 |
| `src/engine.js` | 知识点掌握、每日委托、连续、宝箱、成就、兑换 |
| `src/storage.js` | 账号、会话、按学习者隔离的进度 |
| `src/library.js` | 扁平原文目录 + 知识点树、搜索、标题清洗 |
| `src/content-source.js` | 文件夹句柄 / FileList / 原文 Blob / 滚动位置桥 |
| `src/app.js` | 知识点索引装载、大纲、星图、阅读器、掌握操作、全屏 |
| `scripts/build-knowledge-pack.mjs` | 原始 HTML → 知识点小页面 + manifest |
| `scripts/build-markdown-shell-pack.py` | Markdown-shell 大页面的拆分回退 |
| `scripts/build.mjs` | 公开 dist + 内嵌索引的本地完整入口 |
| `scripts/check.mjs` | 产物、关键界面与离线约束 |
| `knowledge-pack/manifest.json` | 2,868 个知识点的索引（gitignored） |
| `knowledge-pack/points/*.html` | 每个最小知识点一个页面 |
| `knowledge-pack/styles/*.css` | 原文共享样式 |
| `dist/index.html` | 公开入口，内嵌 2,868 点索引，约 2.9 MB |

## 2. 数据流

```mermaid
flowchart TB
  HTML[99 篇完整复习 HTML] --> EXTRACT[标题切片]
  EXTRACT --> POINTS[2,868 个知识点页面]
  EXTRACT --> INDEX[manifest.json]
  INDEX -->|内嵌| LOCAL[知屿学习营地.html]
  POINTS -->|相对路径| IFRAME[阅读器 iframe]
  INDEX --> LIB[buildPointLibrary]
  LIB --> OUTLINE[outline / 搜索 / 星图]
  OUTLINE --> IFRAME
  IFRAME --> MASTER[点击掌握]
  MASTER --> ENGINE[masterPoint]
  ENGINE --> STORE[进度仓储]
```

## 3. 知识点树

`library.buildPointLibrary(manifest)`：

```text
学科
└─ 原目录（必修一 / 圆锥曲线 …）
   └─ 原资料（第1章 · 物质及其变化）
      └─ 标题分支（一、基础知识）
         └─ 叶级知识点（1.1 物质的分类）
```

- 叶级知识点是唯一可点击打开的节点；
- 每个知识点有稳定 `pointId`、共享 CSS URL 和搜索摘要；
- 排序优先使用 manifest 中的 `order`，保留原文阅读顺序；
- `filterLibrary` 同时匹配知识点标题、路径和 260 字正文摘要；
- 原始整篇导入仍使用 `buildLibrary`，不属于知识点模式。

## 4. 掌握与奖励

```mermaid
sequenceDiagram
  actor Learner
  participant UI as app.js
  participant Engine as engine.js
  participant Store as storage.js

  Learner->>UI: 点击知识点「掌握」
  UI->>Engine: masterPoint({pointId, documentPath, title, subject})
  Engine->>Engine: 检查 points[pointId] 是否已存在
  Engine->>Engine: 写入 points + daily.points
  Engine-->>UI: effects: +10 XP / +3 叶币
  UI->>UI: renderAll / 目录勾选 / 阅读器按钮
  UI->>Store: saveProgress()
```

约束：

- `openDocument` 只记录打开，不发奖；
- 滚动进度只更新位置条，**不调用**任何奖励接口；
- 同一 `pointId` 重复掌握返回 `already-mastered`；
- 每日委托按不同 `pointId` 计数：3 个、6 个；
- 全航线 = 打卡 + 6 个知识点；宝箱每天一次。

当前奖励表：

| 行为 | XP | 叶币 |
| --- | ---: | ---: |
| 首次掌握知识点 | +10 | +3 |
| 当日 3 个知识点 | +30 | +10 |
| 当日 6 个知识点 | +25 | +8 |
| 打卡 | +20 | +10 |
| 全航线 | +40 | +15 |
| 今日宝箱 | +20 | +10 |

## 5. 阅读器与全屏

- 知识点页面：`iframe.src = knowledge-pack/points/<id>.html`，只用这一节内容；
- 原文回退：用户选择文件夹后通过 Blob 加载整篇；滚动桥只发位置；
- 全屏：优先 `#reader-panel.requestFullscreen()`，被拒绝时 fallback 到 fixed 全屏层；
- 关闭阅读器会退出全屏并恢复大纲或星图原位。

数学 Markdown-shell 知识点页需要运行原页 KaTeX 脚本，所以 iframe 使用 `allow-scripts allow-same-origin`。静态知识点页虽同样设置，但生成时已删除脚本。

## 6. 进度状态

```text
version=4, xp, coins, lastLevel
documents[path] { opens, lastOpen, title, subject }
points[pointId] { documentPath, headingId, title, subject, masteredAt }
checkins[YYYY-MM-DD] { ts }
daily[YYYY-MM-DD] { points: [pointId] }
achievements[id], awarded[key], rewards[id]
redemptions[], transactions[]
```

## 7. 构建

```bash
npm test       # 27 tests
npm run build  # dist + 本地入口，均内嵌索引
npm run check
```

- `dist/index.html`：约 2.9 MB，内嵌 2,868 点索引；Pages 工作流在部署前复制 `knowledge-pack/` 到 `dist/`；
- `知屿学习营地.html`：与在线版内容相同的本地入口。

## 8. 扩展位置

- **调整知识点切分**：`scripts/build-knowledge-pack.mjs` 的叶级标题算法与 `isTocTitle`。
- **修改掌握奖励**：`engine.masterPoint` 与 `settleDaily`；不要在其他地方发 XP。
- **增加搜索字段**：生成器写入 `excerpt`，`library.filterLibrary` 匹配。
- **调整星图**：`renderGraph` 的径向 / 双列 / dense 网格阈值。
- **换内容来源**：实现与 `buildPointLibrary` 同形状的 manifest 适配器。
- **浏览器烟测**：`tests/fixtures/高中校内/` 可作为最小原文资料库。
