# LaTeX Paper Live Editor

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/jiahanwang0411/latex-paper-editor)](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest)

A browser-based WYSIWYG LaTeX paper editor. Write like Word — no LaTeX code required — preview in journal layouts, compile real PDFs locally on your machine, and export submission-ready LaTeX ZIPs. Free and open source (MIT), no Overleaf required.

[Live Demo](https://jiahanwang0411.github.io/latex-paper-editor/) · [Download v2.0.0](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest) · [Demo Video (MP4)](https://github.com/jiahanwang0411/latex-paper-editor/releases/download/v2.0.0/LaTeX-Paper-Live-Editor-v2.0.0-Demo.mp4) · [Changelog](CHANGELOG.md) · [简体中文](README.zh-CN.md)

<p align="center">
  <img src="assets/demo-preview.gif" alt="LaTeX Paper Live Editor demo" width="720">
</p>

> The live web demo runs entirely in your browser and is ideal for writing and previewing without any setup. **Local one-click PDF compilation** requires downloading the release ZIP, starting the bundled local server, and having a TeX distribution installed on your computer.

## Quick Start

### Option 1: Local compilation (recommended, full submission workflow)

Prerequisites: on Windows, install [Node.js LTS](https://nodejs.org/) and [MiKTeX](https://miktex.org/download) (enable automatic installation of missing packages during setup); TeX Live is also supported. Make sure `pdflatex` and `bibtex` are available on your PATH.

1. Download `LaTeX-Paper-Live-Editor-v2.0.0.zip` from [Releases](https://github.com/jiahanwang0411/latex-paper-editor/releases/latest) and extract it completely.
2. On Windows, double-click `启动本地编译.bat` (Start Local Compile). Your browser opens automatically at `http://127.0.0.1:7865/`.
3. Click **导出 LaTeX** (Export LaTeX) in the top bar → **本机一键编译 PDF** (Local one-click PDF compile) to preview and download a real LaTeX-compiled PDF.

On macOS / Linux, or when running from a source checkout, run `node scripts/local_compile_server.js` (or `npm run serve`) in the project root. If TeXstudio is installed, you can also open the generated sources directly from the compile dialog.

### Option 2: Browser-only writing (no Node.js or TeX required)

- Download the single-file `LaTeX-Paper-Live-Editor-v2.0.0.html` from Releases, or clone this repo and open `index.html` directly in Edge or Chrome.
- Click `Export PDF` to export via your browser's print dialog ("Save as PDF"). For formal journal submission, use the real LaTeX-compiled PDF instead.
- In-page math preview uses KaTeX from a CDN, so keep an internet connection when opening the page.

## Core Features

- **Two-pane live preview**: edit on the left and see paginated output on the right. Switch between visual (rich-text) mode and LaTeX source mode; UI themes never change journal fonts.
- **Journal templates**: 12 built-in styles for Elsevier, Wiley, and ACS. Upload template packages from any journal website (`.zip` or `.cls/.sty/.bst` files) and export them for backup or sharing.
- **Local compile & submission ZIP**: runs `pdflatex + bibtex` locally to produce a PDF with preview and error line numbers. Exports a complete submission ZIP containing `main.tex`, figures, `references.bib`, and a self-check list.
- **Code-free writing tools**: visual paragraph and figure/table editing, a visual equation builder (including chemical formulas), paste/drag-and-drop images, booktabs table grid editing with Excel paste support, and a distraction-free full-page writing view.
- **Journal metadata panels**: dedicated forms for author affiliations and corresponding-author marks, Highlights, CRediT author contributions, declarations of interest, and acknowledgements.
- **UI appearance & language**: five themes (Light Blue, Deep Ocean Dark, Violet, Rose Pink, Warm Amber), with built-in guides under top bar **More → New Features & Guide**. Click the **中 / EN** switch in the top bar to toggle interface language (currently covers the welcome gate, top bar & menus, left icon rail, and template chooser modal; other panels remain in Chinese for now). Choice is remembered in `localStorage`, and you can open `index.html?lang=en` directly in English.

## Which Export Should I Use?

| Entry point | Output | Best for |
| --- | --- | --- |
| **导出 LaTeX** → **本机一键编译 PDF** | Real LaTeX-compiled PDF | Formal submission and checking final typesetting |
| **导出 LaTeX** → **下载 LaTeX 投稿包 (.zip)** | Complete LaTeX source ZIP | Journals requiring source upload, or further editing in TeXstudio |
| Top bar `Export PDF` | Browser print PDF | Quick sharing and everyday previews |
| Top bar `Export` / `Import` | Project backup JSON | Moving projects between computers or browsers |

Your work is saved automatically to the current browser's `localStorage`. Data saved when opening the HTML file directly (`file://`) is separate from data saved under the local server address (`http://127.0.0.1`). Before switching entry points or clearing browser data, click `Export` to back up and use `Import` to restore in the new entry point.

## AI Collaboration

### Turn a conversational AI draft into a paper: Markdown / JSON one-click import

Best for drafts written first in ChatGPT, DeepSeek, Kimi, or similar chat models:

1. Ask the AI for Markdown structured with `# Title`, `## Abstract`, `## 1. Section Name`, `## References` (or JSON with `title`, `abstract`, and `sections` fields).
2. In the editor, open top bar **更多 → AI 初稿导入…** (More → Import AI Draft), paste the full text, review the parse preview, and click confirm.
3. The importer detects title, authors, affiliations, abstract, keywords, and references, converts inline `[1]` numeric citations to `\cite`, and supports one-click undo.
4. For small local edits, select a section on the left and paste text or LaTeX into the quick-entry box below it.

> Always verify AI-generated references, emails, and grant numbers before submitting. Remote image URLs in Markdown are not imported automatically; upload local image files via the Figures panel.

### Let an AI Agent operate the editor directly: `?agent=1` mode

Built for Computer Use agents or browser-automation agents that can operate a webpage with mouse and keyboard:

1. Start the local server and open `http://127.0.0.1:7865/?agent=1` in the agent's browser (check the startup window for the actual port if it rolls over).
2. This mode skips the welcome screen and celebration popups, disables automatic equation dialogs and bracket auto-pairing, and keeps a persistent status bar at the bottom with recent action results and compile status.
3. Click **复制操作指南** (Copy agent guide) on the status bar to give the model complete operating instructions; click **收起弹窗** (Dismiss popups) if a modal blocks the page.

## Custom Journal Templates

Under the **自定义** (Custom) tab of the template dialog, you can upload a full official template `.zip` archive (no manual extraction needed) or individual `.cls/.sty/.bst` files, or start from presets such as `cas-sc`, `IEEEtran`, and `svjour3`. After confirming the detected class name, options, and bibliography style, save it to use in local compilation and ZIP exports. Use **备份分享** (Backup & Share) to export a template ZIP for others.

## Development, Tests & Packaging

The editor itself is a single HTML file with no build step. The commands below are only needed for development, testing, and release packaging:

```bash
npm install          # Install dev/test dependencies (jsdom, katex, playwright-core)
npm run serve        # Start local compile server (http://127.0.0.1:7865/)
npm test             # Run unit tests and local LaTeX compilation tests
npm run test:e2e     # Run browser end-to-end tests with local Edge / Chrome
npm run build        # Build release folder, single-file HTML, and ZIP into dist/
```

Press `Ctrl+/` or `?` in the editor for the searchable keyboard shortcuts cheat sheet (Mac key symbols supported); `Alt+P` toggles the preview pane.

## Changelog, Contributing & License

- Releases and history: [CHANGELOG.md](CHANGELOG.md) and [GitHub Releases](https://github.com/jiahanwang0411/latex-paper-editor/releases)
- Bug reports and contributions: Issues and Pull Requests are welcome. New to the project? Look for issues labeled [`good first issue`](https://github.com/jiahanwang0411/latex-paper-editor/issues?q=label%3A%22good+first+issue%22).
- License: [MIT](LICENSE)

If this project helps with your paper submission, a GitHub Star helps other researchers discover it.
