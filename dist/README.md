# 知屿 · 暗夜学习营地

[![verify](https://github.com/TommyDucx/zhiyu-study-camp/actions/workflows/ci.yml/badge.svg)](https://github.com/TommyDucx/zhiyu-study-camp/actions/workflows/ci.yml)

> 把完整复习资料拆成一个个最小知识点：从侧栏进入单节内容，读完后点击「掌握」，获得经验与叶币。

[在线界面](https://tommyducx.github.io/zhiyu-study-camp/) · [在线架构报告](https://tommyducx.github.io/zhiyu-study-camp/docs/architecture-review.html) · [架构说明](docs/ARCHITECTURE.md) · [代码导图](docs/CODE-MAP.md)

![知屿知识点大纲预览](docs/assets/preview.png)

![知屿知识点星图预览](docs/assets/preview-graph.png)

## 它是什么

知屿是一个把**完整复习资料拆成最小知识点**的阅读与成长系统。所有资料、知识点页面和学习游戏都直接发布在 GitHub Pages 上，打开网址即可使用，不再需要手动选择或上传文件夹。

- **最小知识点拆分**：解析每篇原文的标题层级，每个叶级标题重新排版成一个独立小 HTML。
- **目录进入侧栏**：原文档内部的目录标题进入应用侧栏，成为「学科 → 教材 / 专题 → 原资料 → 章节 → 知识点」的层级 outline；知识点页面本身不再出现侧栏目录。
- **只读这一节**：点击一个知识点，右侧只加载这个知识点的内容，同时保留原资料的字体、公式、图片、提示框和表格样式。
- **知识点搜索**：在侧栏搜索标题或正文摘要，直接定位到对应知识点。
- **逐点掌握**：每个知识点都有独立的掌握开关。首次掌握 `+10 XP / +3 叶币`，重复点击不会重复发奖。
- **全屏阅读**：原文区域可以进入真正的浏览器全屏，工具栏仍保留掌握、返回与退出全屏。
- **网状星图**：除了 outline，还可以从五科总目录逐层点进教材、资料、章节和知识点；节点过多时自动切换为可读的知识点网格。
- **星火速答小游戏**：首页内置一个热身小游戏，随机抽取知识点摘录，让你判断它属于哪一科；不计经验，只帮你回忆知识的归属。
- **开场与氛围动画**：营火摇曳、星点闪烁、宝箱待领取时的微光，以及页面切换过渡与启动帷幕，让首页更有“夜晚营地”的质感。

## 当前内容包

本机已从个人复习库生成：

| 指标 | 数量 |
| --- | ---: |
| 原始完整复习 HTML | 99 篇 |
| 最小知识点小页面 | 2,868 个 |
| 学科 | 5 |
| 语文 / 数学 / 物理 / 化学 / 生物 | 62 / 357 / 312 / 1,062 / 1,075 |

生成位置：

```text
zhiyu-study-camp/
├── 知屿学习营地.html          # 完整入口（自动载入知识点清单）
└── knowledge-pack/
    ├── manifest.json          # 2,868 个知识点的索引
    ├── points/                # 每个知识点一个小 HTML
    ├── styles/                # 每篇原资料共享的样式与图片
    └── dynamic/               # 个别 Markdown-shell 数学页的共享渲染脚本
```

`knowledge-pack/` 约 250 MB，包含全部知识点小页面；它已经随仓库一起发布到 GitHub Pages，访问在线地址即可读取，无需任何手动操作。

## 直接使用

打开在线地址，或双击项目根目录的 `知屿学习营地.html`。二者都会自动载入 `knowledge-pack/` 中的全部 2,868 个知识点，不需要选择文件夹。

在线地址：https://tommyducx.github.io/zhiyu-study-camp/

也可以启动本地服务器：

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080
```

## 奖励规则

| 行为 | 经验 | 叶币 | 条件 |
| --- | ---: | ---: | --- |
| 首次掌握一个知识点 | +10 | +3 | 每个知识点独立、永久幂等 |
| 今日掌握 3 个知识点 | +30 | +10 | 每个自然日一次 |
| 今日掌握 6 个知识点 | +25 | +8 | 每个自然日一次 |
| 今日打卡 | +20 | +10 | 每天一次 |
| 完成全部每日委托 | +40 | +15 | 打卡 + 掌握 3 个 + 掌握 6 个 |
| 开启今日宝箱 | +20 | +10 | 三项委托完成后，每天一次 |

**滚动只更新阅读位置，不发放任何奖励。** 奖励唯一来源是主动点击知识点旁边的「掌握」或阅读器右上角的掌握按钮。

## 开发

```bash
npm test       # 27 条领域、目录、仓储测试
npm run build  # 生成 dist/index.html 与本地完整入口，均内嵌知识点索引
npm run check  # 校验离线产物与知识点入口
npm run verify # 测试 + 构建 + 校验
```

构建产物：

- `dist/index.html`：约 2.9 MB 的公开入口，内嵌 2,868 个知识点的索引；正文从同目录 `knowledge-pack/` 读取；
- `知屿学习营地.html`：与在线版完全相同的本地入口，双击即可使用。

### 重新生成知识点包

需要 `playwright-core` 与 Chromium：

```bash
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core \
CHROMIUM_PATH="/path/to/Google Chrome for Testing" \
node scripts/build-knowledge-pack.mjs --source .. --out knowledge-pack
```

脚本会按文档写入 sidecar，可断点续跑；`--force` 强制重建，`--only "关键词"` 只处理匹配文件。

极个别把全文放在 `script#md-src[type=text/markdown]` 的超大数学页无法在受限内存下由浏览器渲染，可用 Markdown 源拆分器补生成：

```bash
python3 scripts/build-markdown-shell-pack.py \
  --source "../数学/圆锥曲线/圆锥曲线知识点整理.html" \
  --pack knowledge-pack
node scripts/build-knowledge-pack.mjs --only "__none__"
```

该脚本需要 Python 3 + `lxml`。

## 项目结构

```text
zhiyu-study-camp/
├── 知屿学习营地.html          # 本地完整入口（构建生成，gitignored）
├── index.html                 # 开发入口
├── assets/
│   ├── styles.css             # 暗夜营地、outline、星图、知识点阅读器
│   └── characters/            # 原创角色、苔猫、宝箱 SVG
├── src/
│   ├── data.js                # 学科、成就、奖励、等级
│   ├── engine.js              # 知识点掌握、每日委托、宝箱、成就
│   ├── storage.js             # 本机账号与进度仓储
│   ├── library.js             # 知识点树构建、搜索、扁平资料库回退
│   ├── content-source.js      # 文件夹导入与原文 Blob 适配器
│   └── app.js                 # outline、星图、阅读器、全屏、账号
├── scripts/
│   ├── build.mjs              # 公开构建 + 本地完整入口
│   ├── check.mjs              # 产物与关键界面校验
│   ├── build-knowledge-pack.mjs
│   └── build-markdown-shell-pack.py
├── tests/                     # 27 条测试 + 浏览器夹具
├── knowledge-pack/            # 全部知识点小页面与索引（随仓库发布）
├── dist/index.html            # GitHub Pages / 公开构建
├── legacy/                    # 旧原型备份（gitignored）
└── docs/                      # 架构、代码地图、ADR、美术说明、审查报告
```

## 隐私与边界

- 原始复习 HTML 与拆分后的知识点已公开到 GitHub Pages，方便随时在线复习；不再需要本机手动上传。
- 学习记录仍保存在浏览器 `localStorage`，不随网页公开；本机账号不是生产级身份认证。
- 数学 Markdown-shell 知识点页需要运行原页的 KaTeX 脚本，因此该 iframe 允许脚本和同源资源；内容为你自己的学习资料。
- 清理浏览器数据前，请在「我的档案 → 数据备份」中导出 JSON。

## 素材与授权

角色、苔猫、宝箱和界面图形均为原创像素风 SVG。视觉氛围参考了《星露谷物语》的农场手账与《元气骑士》的地牢 HUD，但不包含两款游戏的原版立绘、贴图、商标或音频。详见 [ART-DIRECTION.md](docs/ART-DIRECTION.md)。

代码以 [MIT License](LICENSE) 发布。
