LaTeX Paper Live Editor v2.0.0 支持在你的电脑上直接调用 LaTeX 环境编译投稿 PDF，并新增任意期刊模板上传、Markdown / JSON 初稿导入和 AI Agent 网页协作模式。全程本地运行，无需 Overleaf。

## 下载与安装

- **`LaTeX-Paper-Live-Editor-v2.0.0.zip`（完整发布包，推荐）**：含本地一键启动脚本与离线可视化公式组件。请完整解压后使用，不要单独移动其中的 HTML 文件。
- **`LaTeX-Paper-Live-Editor-v2.0.0.html`（单文件版）**：双击即可用浏览器写作和预览，适合免安装体验；本机一键编译 PDF 仍需使用完整 ZIP 包。

也可直接访问 [GitHub Pages 在线体验版](https://jiahanwang0411.github.io/latex-paper-editor/)（纯网页模式，不含本机编译服务）。

## 三步运行本机一键编译

前置条件：Windows 10/11、Node.js LTS，以及已安装好的 MiKTeX（推荐，开启自动安装缺失宏包）或 TeX Live。

1. 完整解压 ZIP 后双击 `启动本地编译.bat`，浏览器自动打开本地编辑器。
2. 编辑正文，或通过「更多 → AI 初稿导入…」粘贴 AI 生成的 Markdown 初稿。
3. 点顶栏「导出 LaTeX」→「本机一键编译 PDF」，预览并下载 PDF；也可点「下载 LaTeX 投稿包 (.zip)」获取完整源码。

首次编译若 MiKTeX 自动下载宏包可能耗时 1–2 分钟，之后通常数秒完成。

## 主要更新

- **本机真编译**：本地运行 `pdflatex + bibtex` 生成 PDF 并在弹窗预览下载，报错显示行号与原因；支持一键用 TeXstudio 打开源码。
- **投稿 ZIP 导出**：包含 `main.tex`、独立图片、`references.bib`、`highlights.txt` 与自检清单 `CHECKLIST.txt`。
- **自定义期刊模板**：支持官网模板 `.zip` 整包拖入或 `.cls/.sty/.bst` 多选，自动识别类名与参数；支持备份分享 ZIP 跨设备恢复。
- **初稿一键导入**：粘贴 Markdown 或 JSON 自动拆分为标题、作者、摘要、关键词、章节与文献表，支持预览与撤销上次导入。
- **AI Agent 协作**：网址后加 `?agent=1` 开启免门厅、免弹窗干扰界面，附常驻状态条、单节快速录入框与一键收起弹窗。
- **界面与易用性**：内置五套界面主题（换肤不影响期刊字体）、分栏自由拖拽、`Alt+P` 隐藏预览、「新功能与使用指南」导览模块与快捷键速查弹窗。

## 升级注意事项

- **两种 PDF 用途不同**：顶栏 `Export PDF` 导出的是浏览器打印稿，供快速预览；正式投稿请使用「导出 LaTeX」中的本机真编译 PDF 或投稿 ZIP。
- **本地存档按来源隔离**：直接双击 HTML（`file://`）与本地服务地址（`http://127.0.0.1`）的自动保存数据互不相通。换打开方式前请先点顶栏 `Export` 导出 JSON 备份，再到新入口点 `Import` 恢复。
- **AI 内容请人工核对**：AI 生成的文献、作者邮箱和基金号请逐条确认；Markdown 中的图片链接需在「图片」面板上传本地文件。

完整变更记录见仓库 [CHANGELOG.md](https://github.com/jiahanwang0411/latex-paper-editor/blob/main/CHANGELOG.md)。