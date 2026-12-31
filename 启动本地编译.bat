@echo off
chcp 65001 >nul
title LaTeX Paper Live Editor - 本地真编译服务
cd /d "%~dp0"

echo ========================================================
echo   LaTeX Paper Live Editor - 本机真编译模式（免 Overleaf）
echo   正在启动本地服务，稍后会自动打开浏览器...
echo   使用过程中请勿关闭本窗口；关闭本窗口即停止本地编译服务。
echo ========================================================
echo.

where node.exe >nul 2>nul
if %errorlevel%==0 (
    node "%~dp0scripts\local_compile_server.js" %*
    goto :finish
)

if exist "C:\Program Files\nodejs\node.exe" (
    "C:\Program Files\nodejs\node.exe" "%~dp0scripts\local_compile_server.js" %*
    goto :finish
)

echo [提示] 未在系统 PATH 中找到 Node.js，暂时无法启动本机编译服务。
echo 解决方法：
echo   1. 安装 Node.js LTS（https://nodejs.org/ ，一路默认下一步即可），装好后重新双击本文件；
echo   2. 若你本机使用 Python 而非 Node，也可以直接双击 HTML 使用编辑器并下载 LaTeX 源码包用 TeXstudio 编译。
echo.

:finish
pause
