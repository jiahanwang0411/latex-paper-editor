# LaTeX Paper Live Editor

[![GitHub Pages](https://img.shields.io/badge/demo-live-brightgreen)](https://jiahanwang0411.github.io/latex-paper-editor/)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](#license)

<p align="center">
  <img src="assets/demo-preview.gif" alt="LaTeX Paper Live Editor Demo" width="720">
</p>

<p align="center">
  <a href="https://www.bilibili.com/video/BV1MTju67EKT">
    <img src="assets/demo-hero.jpg" alt="Watch full demo video on Bilibili" width="720">
  </a>
  <br>
  <em>📹 点击观看完整项目介绍视频（B站）</em>
</p>

**AI + 实时排版，从初稿到可投稿 PDF 的一站式论文编辑器。**

本工具天然适配 **Codex、Claude Code、Kimi Work、QoderWork** 等 AI 编程工具的工作流：AI 生成的论文初稿通过 JSON 一键导入编辑器，自动按照目标期刊格式渲染排版，用户在所见即所得的双栏界面中精修内容，最终一键导出为可投稿的 A4 PDF。

> **定位说明**：本工具不是 LaTeX 编译器（如 Overleaf、TeX Live），而是一个所见即所得的排版预览编辑器。它让你在无需编写 LaTeX 源码的情况下实时预览论文排版效果，并通过内置的 PDF 导出功能直接生成可投稿文件。如需更精细的排版控制，也可将内容迁移到 Overleaf 等平台。

**在线体验 → [https://jiahanwang0411.github.io/latex-paper-editor/](https://jiahanwang0411.github.io/latex-paper-editor/)**

## v2.0.0 版本亮点与新版获取

- **内置「新功能与使用指南」介绍模块（上线前 UI/UX 专项打磨）**：在顶栏「更多 → 新功能与使用指南」打开（或点导览内各节按钮直达对应功能）。模块按「三步完成一篇投稿稿、本机一键编译 PDF 与投稿包（免 Overleaf）、上传任意期刊 LaTeX 模板、AI 初稿一键导入与 Agent 协作、主题与写作效率」五部分用凝练语言说明用法，配顶部胶囊章节跳转与各节直达按钮；打开时自动探测本地编译服务与 MiKTeX/TeX Live 状态并显示彩色状态点。支持 Esc 关闭并归还可见触发按钮、Tab/Shift+Tab 焦点循环不逃逸、`prefers-reduced-motion` 减少动画、打印与 PDF 导出完全隐藏，五套主题下所有文字与按钮对比度均 ≥ 4.5:1。同时修复了菜单项折行高度不一、弹窗内按 `?`/`Ctrl+/` 叠出快捷键窗、初稿弹窗 Esc 焦点掉到页面外、深色主题 Agent 徽章对比度偏低等细节问题。**界面微标签统一 ≥12px 与全主题 WCAG AA 对比度专项**：将全部侧栏面板、工具栏、弹窗、公式工坊、选图/图编辑浮层中 10–11.8px 的存量 UI 微标签（含动态渲染的图表卡片与状态胶囊）统一提升到 12px（工具条按钮加 `nowrap` 防折行裁剪；论文纸张内部与公式数学排版仍严格跟随期刊模板不变）；摘要字数状态色改为按深浅主题分色的 CSS 类（修复亮琥珀/亮绿在白底仅 2.2:1 的问题），并修复删除按钮灰字、引用标签、深色「导出 LaTeX」按钮、预检状态红绿蓝字、表格网格行列号与全局输入框占位符等低对比项。全界面五套主题独立扫描结果：<12px UI 文字 0 组、对比度 <4.5:1 文字 0 组、对比度 <4.5:1 占位符 0 组；静态 `impeccable detect` 的 `tiny-text` / `undersized-ui-text` / `low-contrast` 三项全部清零，并已在 `tests/guide_module.browser.js` 中加入五主题永久回归断言。
- **AI Agent / Computer Use 友好模式（外部模型像人一样用键鼠操作网页写完整论文）**：专为操控浏览器/桌面的 AI Agent（Computer Use、浏览器自动化模型）设计，解决进门页遮挡、庆祝弹窗抢焦、正文敲 `$` 弹公式窗、3 秒消失的 Toast 状态不可读、逐字敲长文容易漏字等痛点。通过 `?agent=1` 打开（如 `http://127.0.0.1:7865/?agent=1`），或点顶栏「更多 → 开启 AI Agent 协作模式」即可启用：
  - **自动清场**：自动跳过门厅、屏蔽 PDF 导出庆祝弹窗、关闭 `$` 自动弹公式框与文本框括号/`$` 智能补对（外部 Agent 一次性输入完整 LaTeX 时不会被自动插入的多余闭括号破坏）。
  - **AI 初稿一键导入（Markdown / JSON）**：状态条一键打开（或更多菜单进入），把 AI 写好的整篇初稿粘贴进一个大文本框即可自动识别 `#` 标题、`Authors/单位`、摘要、关键词、`##` 正文小节、`###` 子标题（转为 `\subsection{}`）、粗体、列表与 `## References` 文献列表；正文 `[1]`、`[1,2]`、`[1-3]` 自动映射为 `\cite{}` 并生成 `thebibliography`，未转义的 `%` 和 `&` 在非公式段自动转义，LaTeX 表格/公式环境内保留对齐符 `&` 并安全处理 `%`。支持解析预览、自动识别或指定格式、追加或替换模式、带代码围栏的 JSON 直接粘贴，以及「撤销上次导入」完整回退。
  - **章节快速录入框**：当前小节下方常驻普通 `<textarea>`（不经过富文本光标与弹窗），填好 LaTeX 后点「写入本节并刷新预览」一次写入模型并同步预览与本地保存。
  - **常驻底部状态条（z-index 14000，高于所有业务弹窗）**：持久显示当前面板/当前小节/小节数/保存状态/最近操作结果（`aria-live`），并实时镜像本机编译进度；右侧内置「AI 初稿导入」「LaTeX 编译」「复制操作指南」「收起弹窗」（即使两层弹窗同时遮挡，也能真实鼠标点击一击清场）和「退出」。
  - **可访问语义与操作指南**：核心按钮带 `data-agent-action`，标题/摘要/正文/导入文本框均关联 `<label>` 或 `aria-label`，支持 Playwright `getByLabel()` 与无障碍树定位；「复制操作指南」一键把完整 GUI 操作说明写入剪贴板，直接发给外部 Agent 模型。

- **上传自定义 LaTeX 模板（不限内置期刊类，自动识别 + 一键真编译闭环）**：在模板选择弹窗新增「自定义」页签与「上传 / 管理自定义模板」入口，「导出 LaTeX」弹窗内也有上传按钮。作者可直接把期刊官网下载的整包 `.zip` 拖入（浏览器内置零依赖解压，支持 STORE/DEFLATE），也可多选 `.cls/.sty/.bst/.tex` 文件；自动识别 `.cls` 类名、示例 `.tex` 中的 `\documentclass[选项]` 与 `\bibliographystyle`、关键词环境写法及前言结构（Elsevier `frontmatter` / ACS `achemso` / Springer `svjour` / IEEE `IEEEtran` / 通用 `article` 五种模式），并以可编辑表单与可点击选项芯片让非 LaTeX 用户确认。无模板包时也可一键套用 `cas-sc`/`cas-dc`/`IEEEtran`/`svjour3`/`WileyNJD-v2` 常见预设。上传的 `.cls/.sty/.bst` 自动捆绑进导出的 ZIP 和本机一键编译目录，使本机编译直接调用官方类出真实 PDF；模板列表与当前启用项保存在浏览器 `localStorage` 中刷新不丢。**模板备份与课题组分享**：每套模板行提供「备份分享」、列表顶部提供「导出全部备份 (.zip)」与「导入备份包」；备份包用标准 ZIP（含清单 `latex-templates-backup.json` + 每模板独立子目录存放 `.cls/.sty/.bst`，避免不同模板同名 `common.sty` 冲突）打包全部文件与识别好的选项/前言配置，换电脑或发给同学后直接拖回上传框或点「导入备份包」即可完整恢复（同名模板幂等更新不重复建项，且不强制改动当前论文模板）。
- **本机一键真编译 PDF（顶栏「导出 LaTeX」，全程本地免费、彻底免 Overleaf）**：新增零第三方依赖的 Node 本地编译服务（`scripts/local_compile_server.js`），双击发布目录里的 **`启动本地编译.bat`**（或源码目录运行 `npm run serve`）即可启动本地页面。点击「本机一键编译 PDF」，后台自动用你电脑上的 `pdflatex + bibtex` 跑完整四遍流水线，**真正的 LaTeX 排版 PDF 直接在弹窗里预览、下载**，也可一键「用 TeXstudio 打开」精修。服务会自动探测 PATH、MiKTeX 常见安装目录以及 TeXstudio `texstudio.ini` 里配置的引擎路径；若用户尚未安装 TeX，弹窗内直接给出免费 MiKTeX 安装步骤与「重新检测」按钮。编译失败时自动提取日志中的行号、错误原因与出错代码片段生成错误卡片（不遮挡报错）。支持导入 `.bib`、自定义文档类名（如 `cas-sc`）以及上传期刊官网下载的官方 `.cls/.sty/.bst` 附加文件一同编译。
- **LaTeX 投稿源码包导出（同一弹窗一键下载 ZIP）**：同时支持下载完整 `main.tex`、`figures/` 独立图片、`references.bib`、`highlights.txt` 与 `CHECKLIST.txt` 自检报告。`\todo` 提供兜底定义、手写章节序号自动剥除、`siunitx`/`mhchem` 按需引入并预警 `\celsius` 旧写法风险。已通过本机 MiKTeX 真编译验证 `elsarticle [preprint,12pt]`、`elsarticle [review,12pt]`、`achemso`、通用 `article` 四类零错误通过、交叉引用与文献编号全部解析；`achemso` 标题/作者/单位/邮箱按官方规范放在导言区并由类自动管理文献样式。注意：顶栏「Export PDF」仍是浏览器打印稿，正式 LaTeX 投稿请用「导出 LaTeX」弹窗内本机直出的 PDF 或源码包。
- **金渐层门厅进场页**：每次打开或刷新网页先进入暖米白纸质的品牌门厅（插画与字标错峰轻落、按钮仅淡入故立即可点），可在门前直接预选五套界面主题；点击「进入编辑器」、点击空白处或按 `Enter` 即 280ms 干净退场进入编辑器，`Esc` 在门前不会误触底层编辑器，系统「减少动态效果」下自动取消位移并瞬时进入，打印导出不含门厅。

- **五套界面主题正式内置主编辑器**：顶栏右侧胶囊按钮打开可视化主题卡（含迷你窗口缩略预览），支持苹果浅蓝、深海黑蓝（暗色）、紫罗兰、玫瑰粉、暖阳琥珀五套差异化色系；菜单打开时按 `1–5` 快切、`↑↓` 选择、`Enter` 确认，切换带平滑背景过渡与确认提示。换肤只改界面外壳，**正文输入字体与 PDF 预览字体始终严格跟随期刊 LaTeX 模板**。
- **统一动效与点击渐进规律**：按下 0–80ms 即时按压反馈、120ms 悬停/颜色过渡（清除 `transition: all` 字重抖动）、120–200ms 面板入场、Toast 出口快于入口，并完整适配系统「减少动态效果」。
- **键盘快捷键速查弹窗**：`···` 更多菜单内点击「键盘快捷键速查」（或按 `Ctrl+/`，非输入状态下按 `?`）打开；收录 33 条经代码核对的真实快捷键，支持关键词搜索、分类筛选与 `Mac 键位` 一键切换 `⌘/⌥` 显示，不会混入导出 PDF。
- **一键隐藏/打开 PDF 预览**：顶栏新增常驻「隐藏预览 / 显示预览」按钮（快捷键 Alt+P），隐藏后编辑区自动占满全宽并记忆状态，刷新也不丢；顶部常驻按钮随时一键恢复，隐藏预览状态下导出 PDF 页数与排版完全一致。
- **金渐层卡通品牌与陪伴彩蛋**：纯卡通奶油方章 Logo（含 favicon）、更多菜单「金渐层陪伴小卡」、章节/图库空状态插画卡，以及点击 Export PDF 完成打印流程后的庆祝小卡（不混入导出 PDF）。

### 打包与运行

```bash
npm run build        # 生成 dist/LaTeX-Paper-Live-Editor-v2.0.0/ 文件夹、单文件 HTML 与 ZIP 压缩包
npm run serve        # 启动本机真编译服务（默认 http://127.0.0.1:7865/，自动打开浏览器）
npm test             # 单元测试（含本机 MiKTeX 真编译与本地编译服务接口测试，无 TeX 环境自动跳过编译项）
npm run test:e2e     # 浏览器端到端测试（含本机一键编译出 PDF 与下载的完整浏览器流程）
```

**使用「本机一键真编译」需要什么环境？**
- **本机一键真编译服务**只需本机有 **Node.js**（推荐 LTS）；此外本地出 LaTeX PDF 需要 **MiKTeX**（Windows 免费轻量首选，安装时把 `Install missing packages on-the-fly` 设为 Yes，并在 MiKTeX Console → Updates 整体更新一次）或 **TeX Live / MacTeX**。不想启动本地服务时，直接双击 `dist/LaTeX-Paper-Live-Editor-v2.0.0.html` 仍可正常写作、公式预览和导出浏览器打印 PDF。
- 本地服务只监听 `127.0.0.1` 并校验请求 `Origin`，限制可写入文件扩展名（仅 `.tex/.bib/.cls/.sty/.png` 等排版文件），每次编译在系统临时目录进行且结束后清理，编译子进程超时自动清理进程树。点「用 TeXstudio 打开」生成的工程保存在项目根目录 `.latex-compile-builds/` 下。

## 核心工作流

```
AI 生成初稿 → JSON 导入编辑器 → 选择期刊模板自动排版 → 人工精修 → 导出 PDF 投稿
```

这一工作流的关键在于：编辑器的数据格式（JSON）对 AI 工具极为友好。Codex、Claude Code 等 AI 可以直接生成符合编辑器数据结构的 JSON 文件，导入后内容立即按照所选期刊（Elsevier / Wiley / ACS 等）的格式规范渲染，省去了手动调整排版的繁琐步骤。

## 功能概览

**界面设计打磨与无障碍（参考 UI UX Pro Max 规则体系）** — 参照开源项目 [`nextlevelbuilder/ui-ux-pro-max-skill`](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)（MIT）的优先级规则（无障碍与交互优先 > 高密度工具型 App Shell > 统一字体/间距/层级 token）做了一轮系统 UI 优化：左侧导航栏带中文小标签、左侧选中指示条与 `aria-current` 状态同步（不只靠颜色传达选中）；辅助/提示文字对比度提升至 WCAG AA 标准（浅色 `#646b75` 对比度 5.38:1，深色 `#a1a1ae` 对比度 6.72:1）；所有按钮和选择框具备清晰的 `:focus-visible` 键盘焦点环（弹窗内同样可见），大纲删除按钮不再键盘聚焦隐形；全部纯图标按钮（含弹窗动态生成的按钮）自动补齐 `aria-label`，装饰图标 `aria-hidden`；增加键盘「跳到正文编辑区」跳转链接、支持系统 `prefers-reduced-motion` 减少动态效果、统一阴影与过渡时长 token、修复深色模式下卡片标签蓝字对比不足的问题。所有打印与 PDF 导出样式保持隔离。

**双栏实时预览 & 自由分栏** — 左侧结构化编辑面板 + 右侧 A4 比例分页预览，左右分隔条可在大区间内自由拖拽（双击恢复默认、方向键微调、宽度自动记忆），支持左侧面板折叠（点图标栏重新展开）和右侧预览折叠（全宽写作）。内容自动分页，段落跨页智能断行，KaTeX 数学公式实时渲染。预览顶部提供悬浮工具胶囊（页码跳转、缩放显示、光标跟随开关），支持一键切换深色外壳（A4 纸张保持纯白）。

**无代码图文模式（所见即所得，默认开启）** — 专为没学过 LaTeX 的作者设计：正文中不再出现段落开头的 `\noindent`、整段包裹的 `\indenttwo{}`，以及夹在段落之间的 `\begin{figure}...\end{figure}`、`\begin{equation}` 等代码。段落顶格/首行缩进通过「段落格式」下拉框直接切换；加粗、斜体、下划线直接显示真实样式；图片显示为内嵌可视化卡片（单击即可调宽度、改图注、替换或删除），编号公式显示为渲染好的公式卡片（双击弹出实时预览窗口修改公式内容），行内公式渲染为数学样式，引用显示为蓝色标签（双击改 key，按 Backspace 整体删除）。所有修改实时自动写回标准 LaTeX 数据，右侧论文预览、PDF 导出和 JSON 结构完全不变。`\begin{itemize}` / `\begin{enumerate}` 直接显示为可编辑的项目符号列表和编号列表（点「• 列表」「1. 编号」按钮、段落格式下拉或快捷键 `Ctrl+Shift+L` 都能一键转换段落为列表，支持多段批量转换、项目符号↔编号互切和再点一次取消列表；列表内按 Enter 新增条目、Shift+Enter 条目内换行、空白条目回车自动退出列表；从 Word 粘贴列表也会自动转成标准 `itemize`/`enumerate` 并实时显示在右侧论文页上）。遇到嵌套列表或 `tikzpicture` 等不认识的复杂 LaTeX 环境时，仍会封装成独立卡片原样保留，绝不拆碎或吞掉。表格同样显示为排版好的三线表卡片（正文里不出现 `tabular` 代码），双击卡片或点右上角「编辑表格」即可打开类 Excel 的可视化网格编辑器：支持直接从 Excel 粘贴多格数据（自动扩行扩列）、在最后一格按 Tab 自动加新行、Enter 上下移动、增删行列、每列左/中/右对齐与表头行数设置、当前格公式实时预览，表题、标签、位置与表格备注均有独立输入框。插入交叉引用 `Ref` 时会列出论文中已有的 `\label` 标签供一键点选（自动避开找不到标签的 `??`）。点击顶部「</> 源码」可随时切回原始 LaTeX 源码编辑（放大写作视图内也有同样的「图文模式 / 源码模式」切换）。

**无门槛公式工坊（可视化编辑 + 模板面板 + 快捷输入）** — 点击工具栏 `$x$`、`Eq`、双击正文公式标签/卡片，或在正文中按 `Alt+=`（行内公式）、`Alt+Shift+=` / `Ctrl+Shift+M`（编号公式）即可打开。弹窗上半部分是 **MathLive 类 Word 可视化公式区**：分数是真实的上下两层格子，点击任意空位直接输入，敲 `/` 自动变分式、`^` / `_` 进入上下标；点「屏幕数学键盘」可展开软键盘（打开时弹窗自动上移避让，关闭即复位）。下半部分是同步的 LaTeX 源码小框，两边实时双向同步并附 KaTeX 渲染预览。中间还有 **5 类纯图形模板面板**（结构模板、希腊字母、符号关系、光伏常用公式/单位、化学式），按钮上直接画公式图标而非代码；在源码框输入 `\` 会弹出带图形预览的自动补全（↑↓ 选择、回车补全，`Tab` 在 `□` 空位间跳转）。支持整段 `\begin{equation}...\end{equation}`、`$...$`、`\(...\)` 等粘贴进弹窗时**自动剥壳**只留公式主体（并提取 `\label` 标签）；正文里直接敲 `$` 也会弹出公式框，若按 Esc 取消会自动恢复字面 `$`，不误伤输入美元金额。内置 KaTeX `mhchem` 化学式扩展（`\ce{...}` 直立下标化学式，如 `MAPbI3`、`CH3NH3PbI3`）。MathLive 优先从 `repo/vendor/mathlive/` 本地加载（双击 HTML 本地打开也可直接用），单文件拷走时自动回退 jsDelivr CDN；若彻底离线连不上组件，会自动降级为「图标模板 + `□` 占位符 + LaTeX 源码」，功能不断档。`Ctrl+Enter` 快速确定插入。

**Word 式写作与放大稿纸** — 正文输入支持 Word 习惯的 Enter 直接分段（LaTeX 空行）、Shift+Enter 段内换行、Ctrl+B / I / U 加粗斜体下划线、选区括号/公式自动配对、保留原生 Ctrl+Z 撤销栈，以及 Ctrl+F / Ctrl+H 编辑器内查找替换（摘要、声明等标签页同样可用）。从 Word / 网页复制的富文本（加粗、斜体、下划线、上下标、子标题、段落、列表）粘贴时自动转换为 LaTeX。点击「放大写作」（或摘要/声明旁的「放大」）可打开 Word 风格稿纸视图：白色稿纸页面、衬线字体、随内容自动向下延展、整页缩放（80%–150%）、顶部功能区、底部字数/行列状态栏、上一节/下一节连续写作，并可开启「对照预览」在右侧并排查看论文实时排版。Esc 一键退出。

**直观的图片插入与点图编辑** — 支持在正文中直接 Ctrl+V 粘贴截图自动入库并插入、把图片文件拖入正文光标处或拖到右侧预览段落/占位图上插入、正文工具栏「图片 ▾」打开缩略图选图器一键插入（含上传新图即选即插），图库卡片「插入正文」一键插入到上次光标处并显示论文中的真实图号徽章。「复制代码」与「定位」按钮保留。点击右侧预览中的任意图片即可弹出悬浮工具条直接调宽度、改图注（实时写回 LaTeX 源码）、替换图片、定位源码或删除图块；灰色空图位点击即可选择图片填入。

**12 种期刊模板（封面弹窗切换）** — 支持 Elsevier（elsarticle、Solar Energy、J. Power Sources、Applied Energy）、Wiley（Standard、Adv. Mater.、Angew. Chem.、Adv. Energy Mater.）、ACS（Standard、JACS、ACS Nano、ACS Energy Lett.）。点击顶栏期刊胶囊或图标栏模板入口即可打开带期刊真实封面的选择弹窗，切换样式时完整保留正文数据。

**结构化编辑（窄图标导航栏 + 属性面板）** — 图标导航栏覆盖六个模块：Meta（标题/作者卡片/摘要放大编辑/关键词/术语表）、Sections（可折叠章节大纲 + Word 式 LaTeX 快捷工具条 + 选图插入器）、Figures（多选上传 + 一键插入正文 + 图号徽章 + 宽度滑块实时写回正文）、Tables（三线表可视化编辑）、Highlights（≤85 字符实时校验 + 可选在预览中显示开关）、Back（CRediT/声明/致谢，均支持放大编辑）。

**光标同步与高亮** — 左侧光标移动时右侧预览自动跟随滚动，当前单词以黄色脉冲动画高亮，支持重复词精确定位。

**数据管理** — 自动保存到浏览器 localStorage，支持 JSON 导出/导入（这也是 AI 工作流的数据交换格式），重置入口收纳在顶栏 `⋯` 菜单中并带二次确认。

**PDF 导出** — 点击顶栏 **Export PDF** 按钮通过浏览器打印功能直接导出为标准 A4 PDF（界面预览缩放不影响 PDF 页数与版式），文字可选中可搜索。

## 为什么适合 AI 工作流

本项目采用**纯 HTML 单文件**架构（CSS、JS、Inter 界面字体与期刊封面缩略图全部内联），这一设计带来了与 AI 编程工具协作的天然优势：

- **零构建**：不需要 `npm install` 或任何构建工具，AI 修改后刷新浏览器即见效果
- **单文件即完整应用**：所有 CSS、JS、HTML 内联，AI 只需理解一个文件就能添加功能或修复问题
- **数据结构透明**：JSON 格式的论文数据对 AI 完全可读可写，AI 可以直接生成结构化的论文内容并通过 Import 导入
- **轻松扩展模板**：添加新期刊模板只需一条配置 + 几行 CSS，AI 工具可以秒级完成

**典型场景**：让 AI 添加 Nature 模板、调整排版细节、修复渲染问题、扩展新功能（如参考文献管理器），AI 在单文件中增量修改即可。

## 使用说明

### 在线使用（推荐）

直接访问在线地址，无需安装：

👉 **[https://jiahanwang0411.github.io/latex-paper-editor/](https://jiahanwang0411.github.io/latex-paper-editor/)**

1. 打开页面直接进入编辑器（默认 `elsarticle [review]` 浅色界面）
2. 点击左侧图标导航栏切换 Meta、正文、图片、表格、Highlights、声明模块，在面板中编辑论文
3. 数据自动保存在浏览器中，下次打开自动加载
4. 点击顶栏的**期刊胶囊**（如 `elsarticle [review] ⌄`）在封面弹窗中随时切换期刊模板
5. 点击右上角 **Export PDF** 导出为标准 A4 PDF 文件

### 本地使用

下载 `index.html` 文件后双击用浏览器打开即可。唯一的外部依赖是 KaTeX 数学公式库（从 CDN 加载），需要网络。

```bash
# 方式一：直接双击 index.html 打开

# 方式二：使用本地服务器（推荐）
python -m http.server 8080   # 然后访问 http://localhost:8080
npx serve .                  # 然后访问 http://localhost:3000
```

跨设备迁移数据：使用 **Export** 导出 JSON，在另一台设备上 **Import** 导入。

### AI 工作流使用

**方式 A：Computer Use / 浏览器 Agent 直接操作网页（推荐，已按外部 Agent 键鼠闭环验收）**

1. 双击 `启动本地编译.bat`（或运行 `npm run serve`）启动本地服务，在 Agent 浏览器中打开带 `?agent=1` 的地址（例如 `http://127.0.0.1:7865/?agent=1`）。
2. 让 Agent 点击底部状态条「复制操作指南」并把剪贴板文本作为操作说明，或直接按本指南告诉它：点「AI 初稿导入」→ 在标签为「粘贴 AI 生成的 Markdown 或 JSON 全文」的框中填入整篇 Markdown/JSON → 点「确认导入到编辑器」。
3. 局部修改时：点左侧大纲目标小节 → 在「快速录入本节 LaTeX 正文」框中填写 → 点「写入本节并刷新预览」。
4. 编译与投稿导出：点状态条「LaTeX 编译」→ 在「本机编译 PDF」卡片点「本机一键编译 PDF」→ 下载真编译 PDF，或点「下载 LaTeX 投稿包 (.zip)」。遇到弹窗遮挡时点状态条「收起弹窗」。

**方式 B：让对话式 AI 生成文件，再手动导入**

1. 在 Codex / Kimi Work / QoderWork 等中让 AI 生成 Markdown 初稿（`# 标题`、`## 小节`、`## Abstract`、`## References`）或符合编辑器结构的 JSON（`title`、`abstract`、`sections` 等字段）。
2. Markdown 初稿：点顶部菜单「AI 初稿导入（Markdown / JSON）」直接粘贴文本导入；JSON 备份文件：也可点击顶栏 **Import** 选择文件导入。
3. 内容自动按照所选期刊格式渲染，直接在编辑器中修改润色。
4. 正式投稿导出用顶栏「导出 LaTeX」（本机真编译 PDF 或 LaTeX 投稿 ZIP 包）；浏览器打印稿用 **Export PDF**。

## 支持的 LaTeX 语法

预览器支持渲染：项目符号列表 `\begin{itemize}` 与编号列表 `\begin{enumerate}`（含嵌套列表与条目内数学公式）、编号公式 `\begin{equation}`（自动编号 + `\label` 引用）、多行公式 `\begin{align}`、行内/行间数学公式（KaTeX）、`\subsection{}`、`\begin{figure}`（含 `\includegraphics`）、`\begin{table}` 三线表（booktabs）、`\cite{}` → `[N]`、`\ref{}` → "Fig. N" / "Table N"、`\textbf{}` / `\textit{}` / `\emph{}`、`\todo{}`、`\noindent` / `\indenttwo{}`。

## 技术说明

纯前端单文件应用，无后端依赖。数学公式渲染依赖 [KaTeX](https://katex.org/) (cdnjs CDN)。数据持久化使用浏览器 localStorage。分页算法通过离屏测量 + 二分查找实现精确断页。模板切换通过 `body.tpl-*` CSS 类名 + `TEMPLATES` 配置对象实现。

解析器采用两遍处理：第一遍预扫描全文收集图、表、公式和章节 `\label` 编号，第二遍再渲染正文，因此正文、摘要中的前向/跨节 `\ref`、`\eqref` 均可准确解析；数学公式和 `\SI` 单位在 HTML 转义与粗体替换之前提取，公式中的 `<`、`>` 或 `\textbf` 不会被破坏。

## 测试

测试代码位于 `tests/`，依赖仅用于开发测试，不影响编辑器本身的“单文件双击即用”特性。测试会自动将 KaTeX CDN 请求拦截到本地 `node_modules` 副本，因此测试过程不依赖外网。

```bash
npm install        # 首次安装测试依赖（jsdom、katex、playwright-core）
npm test           # 运行解析器与数据逻辑回归测试（Node + jsdom + 真实 KaTeX）
npm run test:e2e   # 使用本机 Edge/Chrome 运行真实 UI 与 PDF 导出端到端测试
```

E2E 测试会在 `test-results/` 下生成导出的 PDF（自动校验页数与提取文本中无泄漏的 `\label`/`\SI`）以及页面截图。其中 `tests/agent_mode.browser.js` 是**严格黑盒 GUI-Agent 验收**：测试脚本不调用任何编辑器内部 JS API，只用 `goto ?agent=1`、`<label>` 定位、`fill`、真实 `keyboard.type` 逐字输入与真实鼠标点击完成整篇初稿导入、JSON 导入与撤销、正文写入，并在本机 MiKTeX 上真编译出 PDF、跨弹窗点击底部状态条「收起弹窗」。

## 贡献

欢迎提 Issue 反馈问题或提交 PR。

## 支持本项目

如果这个项目帮助到了你，欢迎给个 **Star** ⭐ 支持一下！

也可以通过支付宝请作者喝杯咖啡 ☕

<p align="center">
  <img src="assets/tips-alipay.jpg" alt="支付宝赞赏码" width="280">
</p>

<p align="center"><em>感谢每一位支持者的鼓励 🙏</em></p>

## License

MIT License
