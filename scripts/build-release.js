const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const version = pkg.version;
const folderName = `LaTeX-Paper-Live-Editor-v${version}`;
const distRoot = path.join(REPO, 'dist');
const outDir = path.join(distRoot, folderName);

fs.mkdirSync(distRoot, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const html = fs.readFileSync(path.join(REPO, 'index.html'));
if (!html.toString('utf8').includes(`window.__APP_VERSION = '${version}'`)) {
  throw new Error(`index.html version marker mismatch: expected ${version}`);
}

// Self-contained release folder: main HTML + versioned HTML + local vendor assets
fs.writeFileSync(path.join(outDir, 'index.html'), html);
fs.writeFileSync(path.join(outDir, `${folderName}.html`), html);
fs.cpSync(path.join(REPO, 'vendor'), path.join(outDir, 'vendor'), { recursive: true });
// Bundle the local LaTeX compile bridge so release ZIP users can also run real pdflatex without Overleaf
fs.mkdirSync(path.join(outDir, 'scripts'), { recursive: true });
fs.copyFileSync(path.join(REPO, 'scripts', 'local_compile_server.js'), path.join(outDir, 'scripts', 'local_compile_server.js'));
fs.copyFileSync(path.join(REPO, '启动本地编译.bat'), path.join(outDir, '启动本地编译.bat'));

const note = [
  `LaTeX Paper Live Editor v${version} — 使用说明`,
  '',
  '一、本机一键真编译 PDF（推荐，免 Overleaf，使用真正的 LaTeX 排版）',
  '  1. 双击本文件夹中的「启动本地编译.bat」（需要本机装有 Node.js LTS；也可在源码目录运行 npm run serve）。',
  '  2. 浏览器自动打开本地页面后，点顶栏「导出 LaTeX」->「本机一键编译 PDF」，即可生成并预览 pdflatex+bibtex 编出的真实 PDF。',
  '  3. 若提示未检测到 TeX 引擎，请先免费安装 MiKTeX（https://miktex.org/download，勾选自动安装缺失宏包）并在 MiKTeX Console 整体更新一次，装好后点「重新检测」。',
  '',
  '二、纯网页直接打开（无需任何环境，用于写作与浏览器打印 PDF）',
  '  双击文件夹里的 LaTeX-Paper-Live-Editor-v' + version + '.html（或 index.html）即可在现代浏览器（推荐 Edge / Chrome）中打开。',
  '  联网时会自动加载在线 KaTeX 公式引擎；本地 vendor/ 目录请与 HTML 保持在同一文件夹内，以保证数学编辑器与离线兜底正常。',
  '',
  '三、五套界面主题（v2 正式内置）',
  '  顶栏右侧「浅蓝 / 黑蓝 / 紫罗兰 / 玫瑰粉 / 暖橙」胶囊按钮可打开可视化主题卡菜单。',
  '  · 菜单打开时按数字键 1–5 立即切换主题，↑↓ 键移动选择，Enter 确认。',
  '  · 深海黑蓝为暗色外壳，其余四套为亮色外壳；论文正文输入字体与 PDF 预览始终跟随所选期刊模板，不受换肤影响。',
  '',
  '四、核心功能与本次更新（v' + version + '）',
  '  0. 【v2.0.1 新增】中英双语界面切换：顶栏「中 / EN」按钮一键在简体中文与英文间切换，覆盖进门页、顶栏、左侧全部面板、模板库及主要弹窗与输入框提示；自动记忆偏好，支持网址加 ?lang=en 英文直达，正文与 LaTeX 代码不受任何影响。',
  '  以下为既有核心功能回顾：',
  '  1. 五主题可视化选择卡 + 顶栏版本标识 + 主题切换平滑过渡与确认提示。',
  '  2. 统一动效与点击渐进节奏：按压缩放反馈、无字重抖动、菜单互斥与键盘导航、减少动态效果适配。',
  '  3. 顶栏「隐藏预览 / 显示预览」一键开关与 Alt+P 快捷键，支持记忆，隐藏预览时仍可正常导出 PDF。',
  '  4. 更多菜单「键盘快捷键速查」弹窗（支持搜索筛选与 Mac 键位显示），也可按 Ctrl+/ 或输入状态外按 ? 打开。',
  '  5. 门厅进场页：打开网页先见金渐层迎客与五主题预选，点击或按 Enter 干净退场进入编辑器（Esc 防误触、减少动态适配、不进 PDF）。',
  '  6. LaTeX 本机真编译与源码包导出（顶栏「导出 LaTeX」）：连接本地服务后一键用 MiKTeX/TeX Live 编译出 PDF 并在弹窗预览下载，或用 TeXstudio 打开；也可下载 main.tex + 图片 + references.bib + 自检清单 ZIP。',
  '     已在本机 MiKTeX 用 pdflatex + bibtex 真编译验证 elsarticle(preprint/review)、achemso、article 四类全部通过；achemso 作者信息按官方规范置于导言区并自动管理文献样式；siunitx/mhchem 按正文使用情况自动引入。',
  '  7. 上传自定义 LaTeX 模板（模板选择弹窗「自定义」页签或「导出 LaTeX」弹窗内上传）：支持官网模板 .zip 整包直接拖入，自动识别类名、文档类参数、文献样式与前言结构，上传的 .cls/.sty/.bst 自动捆绑进导出 ZIP 和本机一键编译；支持通过「备份分享 / 导出全部备份」生成 .zip 发给课题组，对方拖回上传框或点「导入备份包」即可恢复。',
  '  8. 金渐层卡通品牌 Logo（无蓝点纯奶油方章）、陪伴小卡（更多菜单）、章节/图库空状态插画与 PDF 导出庆祝卡。',
  '  9. AI Agent / Computer Use 友好模式：用「启动本地编译.bat」启动后在浏览器地址后加 ?agent=1 打开即可自动跳过门厅与庆祝弹窗、屏蔽正文 $ 自动弹公式框与括号自动补对，并在底部显示常驻 AI Agent 状态条（持久保留最近操作与编译状态，带「AI 初稿导入」「LaTeX 编译」「复制操作指南」「收起弹窗」一键按钮）。支持将 AI 生成的 Markdown 或 JSON 全文一次性粘贴导入（自动识别标题、作者单位、摘要、关键词、章节、文献表并映射 [1] 引用为 \\cite，支持撤销上次导入）；左侧大纲下方提供普通文本框「快速录入本节 LaTeX 正文」一键写入，全程鼠标键盘即可闭环写稿与本机真编译。',
  '  10. 新功能与使用指南模块（顶栏「更多 → 新功能与使用指南」）：用简洁文案分「三步上手 / 本机编译与投稿包 / 自定义期刊模板 / AI 初稿与 Agent / 主题与写作」五块讲清用法，顶部胶囊一键跳转；内置本机编译服务与 MiKTeX/TeX Live 实时检测提示，各节配直达按钮一键跳到对应功能弹窗，全程 Esc 关闭归还焦点、Tab 不逃逸、不混入 PDF。本轮另做全界面无障碍精修：侧栏、工具栏与各弹窗存量微标签统一提升至 12px（论文正文与公式排版仍严格跟随期刊模板），五套主题下文字、状态提示与输入框占位符对比度均实测 ≥4.5:1。',
  '',
  '提示：顶栏「Export PDF」（系统打印选「另存为 PDF」）导出的是浏览器打印稿，供预览参考；正式投稿请用「导出 LaTeX」里的本机真编译 PDF 或投稿 ZIP。',
  '',
  '=== Quick Start (English) ===',
  '1. Prerequisites (for real PDF compilation): Node.js LTS and MiKTeX (enable auto-install of missing packages) or TeX Live.',
  '2. Keep the extracted folder together. Run the local server: double-click the .bat launcher on Windows, or run: node scripts/local_compile_server.js',
  '3. Your browser opens http://127.0.0.1:7865/ automatically. Click the 中 / EN button on the top bar (or open ?lang=en) to use the English UI.',
  '4. Write visually like Word (or paste an AI draft via More -> Import AI Draft), then click Export LaTeX -> Local One-Click Compile PDF to build and download a real LaTeX PDF, or download the submission ZIP.',
  '5. English online demo: https://jiahanwang0411.github.io/latex-paper-editor/?lang=en'
].join('\r\n');
fs.writeFileSync(path.join(outDir, '使用说明.txt'), note, 'utf8');

// Also place a single-file copy directly under dist/ for one-file sharing
const singleHtml = path.join(distRoot, `${folderName}.html`);
fs.writeFileSync(singleHtml, html);

// Zip the release folder
const zipPath = path.join(distRoot, `${folderName}.zip`);
execFileSync('python', ['-c',
  "import sys,zipfile,os;src,out=sys.argv[1],sys.argv[2];z=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED);[z.write(os.path.join(r,f),os.path.relpath(os.path.join(r,f),os.path.dirname(src))) for r,_,fs in os.walk(src) for f in fs];z.close()",
  outDir, zipPath
]);

console.log('Release built:');
console.log('  Folder:', outDir);
console.log('  HTML  :', singleHtml);
console.log('  Zip   :', zipPath, `(${(fs.statSync(zipPath).size / 1024).toFixed(0)} KB)`);
