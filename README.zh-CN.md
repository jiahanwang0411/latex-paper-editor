# LaTeX Paper Live Editor

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/jiahanwang0411/latex-paper-editor)](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest)

浏览器里的论文排版与投稿编辑器：所见即所得，可调用本机 LaTeX 环境编译 PDF，无需 Overleaf。

[English](README.md) · [在线体验](https://jiahanwang0411.github.io/latex-paper-editor/) · [下载 v2.0.1](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest) · [演示视频（MP4）](https://github.com/jiahanwang0411/latex-paper-editor/releases/download/v2.0.0/LaTeX-Paper-Live-Editor-v2.0.0-Demo.mp4) · [版本记录](CHANGELOG.md)

<p align="center">
  <img src="assets/demo-preview.gif" alt="LaTeX Paper Live Editor 界面演示" width="720">
</p>

> 在线体验运行在纯网页环境，适合免安装写作与预览；「本机一键编译 PDF」需要下载发布包并启动本地服务。

## 快速开始

### 方式一：本机一键编译（推荐，完整投稿流程）

前置环境：Windows 推荐本机安装 [Node.js LTS](https://nodejs.org/) 与 [MiKTeX](https://miktex.org/download)（安装时开启自动安装缺失宏包）；也支持 TeX Live，需 `pdflatex` 和 `bibtex` 可用。

1. 从 [Releases](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest) 下载 `LaTeX-Paper-Live-Editor-v2.0.1.zip` 并完整解压。
2. 双击 `启动本地编译.bat`，浏览器会自动打开本地页面（默认 `http://127.0.0.1:7865/`）。
3. 点顶栏「导出 LaTeX」→「本机一键编译 PDF」，即可在弹窗中预览并下载 LaTeX 真编译 PDF。

Mac / Linux 用户或源码目录用户可在项目根目录运行 `node scripts/local_compile_server.js`（或 `npm run serve`）。若已安装 TeXstudio，编译弹窗内可点「用 TeXstudio 打开」继续修改源码。

### 方式二：纯网页写作（无需 Node 或 TeX 环境）

- 下载 Release 中的单文件 `LaTeX-Paper-Live-Editor-v2.0.1.html`，或克隆仓库后直接双击 `index.html`，用 Edge / Chrome 打开即可。
- 打开后点 `Export PDF` 可在系统打印对话框选择「另存为 PDF」导出浏览器打印稿，正式投稿建议仍使用本机 LaTeX 真编译 PDF。
- 公式渲染使用在线 KaTeX，打开页面时请保持联网。

## 核心功能

- **双栏实时预览**：左侧编辑、右侧分页预览，支持图文模式与 LaTeX 源码模式切换，界面换肤不影响期刊字体。
- **期刊模板**：内置 Elsevier、Wiley、ACS 共 12 种样式；支持上传任意期刊官网模板包（`.zip` 或 `.cls/.sty/.bst` 文件）并分享备份。
- **本机编译与投稿 ZIP**：本地运行 `pdflatex + bibtex` 生成 PDF 并提供预览与报错行号；导出含 `main.tex`、图片、`references.bib` 和自检清单的投稿包。
- **写作工具**：图文模式免写代码、可视化公式工坊（支持化学式）、图片粘贴/拖入、三线表网格编辑与 Excel 粘贴、放大写作稿纸视图。
- **期刊信息项**：作者单位与通讯标记、Highlights、CRediT、利益声明、致谢等均有独立编辑面板。
- **中英双语界面与五套主题**：点顶栏 **中 / EN** 即可在简体中文与英文之间切换界面，覆盖进门页、顶栏与菜单、左侧全部面板、模板库，以及 AI 初稿导入、导出与本地编译、公式编辑、快捷键与使用指南等主要弹窗（含输入框占位提示）。选择自动记忆，切换绝不改动正文或 LaTeX 源码；也支持网址参数 `?lang=en`（英文）或 `?lang=zh`（中文）指定打开语言。

## 导出文件怎么选

| 入口 | 产物 | 适用场景 |
| --- | --- | --- |
| 「导出 LaTeX」→「本机一键编译 PDF」 | LaTeX 真编译 PDF | 正式投稿、核对最终排版 |
| 「导出 LaTeX」→「下载 LaTeX 投稿包 (.zip)」 | 完整 LaTeX 源码 ZIP | 期刊系统要求上传源码、在 TeXstudio 中修改 |
| 顶栏 `Export PDF` | 浏览器打印稿 PDF | 快速预览和日常分享 |
| 顶栏 `Export` / `Import` | 项目备份 JSON | 换电脑、跨浏览器迁移项目数据 |

项目内容会自动保存在当前浏览器的 `localStorage` 中。直接双击 HTML（`file://`）和本地服务地址（`http://127.0.0.1`）的存档互不相同；切换入口或清理浏览器数据前，请先点 `Export` 备份，再到新入口 `Import` 恢复。

## AI 协作

### 对话式 AI 写初稿：Markdown / JSON 一键导入

适合让 ChatGPT、DeepSeek、Kimi、Claude 等对话模型先出文字稿：

1. 让 AI 按 `# 论文标题`、`## Abstract`、`## 1. 章节名`、`## References` 结构输出 Markdown（也可生成包含 `title`、`abstract`、`sections` 字段的 JSON）。
2. 在编辑器顶栏「更多 → AI 初稿导入…」中粘贴全文，查看解析预览后点「确认导入到编辑器」。
3. 导入会自动识别标题、作者单位、摘要、关键词和文献列表，并将正文 `[1]` 数字引用转为 `\cite`；点「撤销上次导入」可完整回退。
4. 局部修改可在左侧选中章节后，用下方的「快速录入本节 LaTeX 正文」文本框直接填写或粘贴 LaTeX。

> AI 生成的文献条目、邮箱和基金信息请人工核对后再投稿。Markdown 中的网络图片链接不会自动生成图片，请在「图片」面板上传本地图片。

### AI Agent 直接操作网页：`?agent=1` 模式

适合能通过鼠标键盘操作网页的 Computer Use 或浏览器自动化 Agent：

1. 用 `启动本地编译.bat` 启动本地服务，在 Agent 浏览器中打开 `http://127.0.0.1:7865/?agent=1`（若端口顺延，以启动窗口显示的地址为准）。
2. 该模式自动跳过进门页与庆祝弹窗，关闭公式自动弹窗与括号自动补对；底部常驻状态条保留最近操作结果与编译状态。
3. 点状态条「复制操作指南」可将完整操作说明交给 Agent 模型；遇到弹窗遮挡时点「收起弹窗」即可回到主界面。

## 自定义期刊模板

在模板弹窗的「自定义」页签中可上传官网模板整包 `.zip`（无需手动解压）或单个 `.cls/.sty/.bst` 文件，也可套用 `cas-sc`、`IEEEtran`、`svjour3` 等常见预设。确认识别出的类名、参数与文献样式后保存即可用于本机编译和 ZIP 打包；点「备份分享」可导出模板 ZIP 发给他人复用。

## 开发、测试与打包

编辑器本体是无构建步骤的单文件 HTML；以下命令仅用于本地开发、测试与发布打包：

```bash
npm install          # 安装测试依赖（jsdom、katex、playwright-core），仅开发测试需要
npm run serve        # 启动本地编译服务（http://127.0.0.1:7865/）
npm test             # 运行单元与本机 LaTeX 真编译测试
npm run test:e2e     # 使用本机 Edge / Chrome 运行浏览器端到端测试
npm run build        # 生成 dist/ 下的发布目录、单文件 HTML 与 ZIP
```

快捷键速查可在编辑器内按 `Ctrl+/` 或 `?` 打开（支持搜索与 Mac 键位显示）；`Alt+P` 可隐藏或显示右侧预览。

## 版本记录、贡献与许可

- 更新记录：[CHANGELOG.md](CHANGELOG.md) 与 [GitHub Releases](https://github.com/jiahanwang0411/latex-paper-editor/releases)
- 问题反馈与代码贡献：欢迎提交 Issue 或 Pull Request
- 开源许可：[MIT License](LICENSE)

<details>
<summary>支持作者（支付宝赞赏码）</summary>

如果这个项目对你的投稿有帮助，欢迎点个 Star。也可以扫码请作者喝杯咖啡：

<p align="center">
  <img src="assets/tips-alipay.jpg" alt="支付宝赞赏码" width="240">
</p>

</details>
