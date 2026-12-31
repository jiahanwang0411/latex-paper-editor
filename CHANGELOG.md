# Changelog

本文件记录面向用户的版本变更摘要，按时间倒序排列。详细下载包与发布说明见 [GitHub Releases](https://github.com/jiahanwang0411/latex-paper-editor/releases)。

## [v2.0.0](https://github.com/jiahanwang0411/latex-paper-editor/releases/tag/v2.0.0)

本机 LaTeX 编译与投稿闭环版本，首次支持不依赖 Overleaf 的本地完整投稿流程。

### 新增

- 本机 LaTeX 编译桥（纯 Node.js 零依赖服务），本地执行 `pdflatex + bibtex` 流水线。
- 编译弹窗内预览并下载真编译 PDF，编译错误按行号与上下文展示。
- 支持导入 `.bib`、自定义文档类与附加 `.cls/.sty/.bst` 文件，支持 TeXstudio 打开源码。
- LaTeX 投稿 ZIP 导出，包含源码、图片、文献库与自检清单。
- 自定义期刊模板上传：支持官网 `.zip` 整包或 `.cls/.sty/.bst` 多选，自动识别参数与前言结构。
- 模板「备份分享」与批量备份导入导出，方便跨电脑迁移与课题组共享。
- Markdown / JSON 初稿一键导入，自动解析章节、摘要、文献列表并支持撤销。
- AI Agent 协作模式（`?agent=1`）：跳过门厅与干扰弹窗、常驻状态条、单节快速录入框。
- 「新功能与使用指南」内置导览模块（顶栏「更多 → 新功能与使用指南」）。
- 五套界面主题：浅蓝、深海黑蓝（暗色）、紫罗兰、玫瑰粉、暖橙。
- 一键隐藏/显示右侧预览（`Alt+P`）、可搜索键盘快捷键速查（`Ctrl+/` 或 `?`）。
- 金渐层品牌图标、进门页与插画元素；导出庆祝卡片不进入打印稿。

### 改进与修复

- 正文输入与预览字体严格跟随期刊模板，不受界面主题切换影响。
- 界面微标签统一提升至 12px，五套主题下文字与占位符对比度达到 WCAG AA 标准。
- 弹窗 Esc 焦点归还与 Tab 焦点循环、跨弹窗快捷键防叠窗与减少动态效果适配。
- 修复无 `.bib` 时导入文献表在导出中被跳过、表格内百分号未转义导致的编译错误。

## 更早版本

早期单文件编辑器版本（内置期刊预览与浏览器打印导出）请参见 [提交历史](https://github.com/jiahanwang0411/latex-paper-editor/commits/main/)。
