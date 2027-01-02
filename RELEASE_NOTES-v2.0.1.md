LaTeX Paper Live Editor v2.0.1 的主题是「给用户多语言选择的权利」：在保留默认简体中文的同时，正式提供可一键切换的英文界面（Bilingual UI），方便中文作者自用，也方便直接分享给英语国家的合作者或导师。

## 下载与安装

- **`LaTeX-Paper-Live-Editor-v2.0.1.zip`（完整发布包，推荐）**：含本地一键启动脚本与离线可视化公式组件。请完整解压后使用。
- **`LaTeX-Paper-Live-Editor-v2.0.1.html`（单文件版）**：双击即可用浏览器写作和预览；本机一键编译 PDF 仍需完整 ZIP 包与本地服务。

在线体验：
- 中文在线体验：https://jiahanwang0411.github.io/latex-paper-editor/?lang=zh
- English online demo: https://jiahanwang0411.github.io/latex-paper-editor/?lang=en

## 本次更新：简体中文 / English 双语界面

- **顶栏一键切换**：点顶栏新增的 **中 / EN** 按钮即可即时切换界面语言，无需刷新页面。默认简体中文，刷新后自动记住你的选择。
- **覆盖完整写作与投稿流程**：英文界面覆盖进门页、顶栏与下拉菜单、左侧六个工作面板（概要、正文、图片、表格、亮点、声明）、期刊模板库与自定义模板上传、AI 初稿一键导入、导出 LaTeX 与本机一键编译、可视化公式编辑器、放大写作、快捷键速查和内置使用指南，以及输入框占位提示。
- **正文与代码不受干扰**：界面语言只影响界面文字；已写好的正文、标题、文献与 LaTeX 源码绝不因换语言而被改写。字典严格双向对应，切回中文可无损还原。
- **支持链接指定语言**：网址后加 `?lang=en` 打开即为英文界面，`?lang=zh` 打开即为中文界面（用于分享链接，不会覆盖本地已记忆的偏好）。
- **补充英文指南**：压缩包内 `使用说明.txt` 新增英文快速上手说明，英文用户可阅读包内指引运行本机编译。

## 三步运行本机一键编译

前置条件：Windows 10/11、Node.js LTS，以及已安装好的 MiKTeX（开启自动安装缺失宏包）或 TeX Live。

1. 完整解压 ZIP 后双击 `启动本地编译.bat`，浏览器自动打开本地编辑器。
2. 如需英文界面，点顶栏 `中 / EN` 切到英文（或直接用 `http://127.0.0.1:7865/?lang=en` 打开）。
3. 编辑正文或导入 AI 初稿，点 `Export LaTeX`（顶栏）→ `Local One-Click Compile PDF` 即可预览并下载本地 LaTeX 真编译 PDF，或下载投稿 ZIP 包。

## 升级注意事项

- **浏览器原生文件选择按钮**：`<input type="file">` 的「选择文件」字样由浏览器和操作系统语言决定，不属于网页自绘文字，因此切换界面语言后它仍跟随系统语言显示，不影响使用。
- **两种 PDF 用途不同**：顶栏 `Export PDF` 为浏览器打印稿；正式投稿请使用「导出 LaTeX / Export LaTeX」中的本机真编译 PDF 或投稿 ZIP。
- **本地存档按来源隔离**：`file://` 双击打开与本地服务 `http://127.0.0.1` 的自动保存数据相互独立，切换入口前请先 `Export` 备份 JSON 再 `Import` 恢复。

完整变更记录见仓库 [CHANGELOG.md](https://github.com/jiahanwang0411/latex-paper-editor/blob/main/CHANGELOG.md)。
