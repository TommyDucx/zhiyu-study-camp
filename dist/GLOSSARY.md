# 领域词汇

| 术语 | 定义 | 代码入口 |
| --- | --- | --- |
| **知识点（Knowledge Point）** | 原文中一个叶级标题及其直属内容；被重新排版成一个独立小 HTML。 | `knowledge-pack/points/*.html` |
| **知识点包（Knowledge Pack）** | 由 99 篇原文生成的私有内容目录：清单、知识点页面、共享样式、动态渲染脚本。 | `knowledge-pack/` |
| **知识点清单（Manifest）** | 记录每篇原资料与每个知识点的标题、路径、摘要和层级关系。 | `knowledge-pack/manifest.json` |
| **标题切片（Heading Sectioning）** | 按叶级标题与下一同级/更高级标题的边界截取正文的流程。 | `scripts/build-knowledge-pack.mjs` |
| **知识点树（Point Tree）** | 学科 → 原目录 → 原资料 → 标题分支 → 叶级知识点。 | `library.buildPointLibrary()` |
| **原资料（Source Document）** | 拆分前的完整复习 HTML；在知识点树中作为一个可折叠分支。 | `manifest.documents[]` |
| **大纲（Outline）** | 按科目筛选、可逐层展开的侧栏知识点树。 | `renderLibrary()` |
| **星图（Constellation）** | 每次显示当前层与直属子节点的网状导航；点击分支深入、点击知识点阅读。 | `renderGraph()` |
| **知识点搜索** | 按知识点标题、路径和正文摘要过滤大纲。 | `library.filterLibrary()` |
| **掌握（Mastery）** | 用户主动确认掌握某个知识点；唯一会产生掌握奖励的行为。 | `engine.masterPoint()` |
| **每日委托（Daily Route）** | 打卡、掌握 3 个知识点、掌握 6 个知识点。 | `engine.quests()` |
| **学习引擎** | 管理掌握、打卡、宝箱、成就、兑换的深层模块，无 DOM / 存储依赖。 | `src/engine.js` |
| **进度状态** | 某学习者的可序列化 XP、叶币、知识点掌握、打卡、流水与奖励。 | `engine.defaultState()` |
| **阅读器（Reader）** | 显示单个知识点或原文的 iframe 容器；支持全屏。 | `#reader-panel` |
| **全屏阅读** | 浏览器 Fullscreen API 或 fixed 降级层，只放大阅读器，不重排知识点。 | `toggleReaderFullscreen()` |
| **原文回退模式** | 没有知识点包时，选择本机文件夹并按整篇 HTML 阅读；没有知识点掌握。 | `indexRecords()` |
| **本机完整入口** | 内嵌知识点清单、正文读取 `knowledge-pack/` 的 `知屿学习营地.html`。 | `scripts/build.mjs` |
| **叶币（Leaf Coin）** | 由掌握、打卡、成就产生的本机货币，用于兑换。 | `state.coins` |
| **星火速答（Spark Quiz）** | 首页热身小游戏：根据知识点摘录判断所属学科，不计经验。 | `startQuiz()` |
