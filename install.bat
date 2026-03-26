@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   第二大脑 - 首次安装
echo ============================================
echo.

:: Check Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装:
    echo        https://nodejs.org/
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do echo [√] Node.js 版本: %%v

:: Install dependencies
echo.
echo [*] 正在安装依赖 (npm install)...
echo.
call npm install
if %errorlevel% neq 0 (
    echo.
    echo [错误] 依赖安装失败，请检查网络连接
    pause
    exit /b 1
)

:: Build
echo.
echo [*] 正在构建项目 (npm run build)...
echo.
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo [错误] 构建失败
    pause
    exit /b 1
)

echo.
echo ============================================
echo   安装完成！双击 start.bat 即可启动
echo ============================================
echo.
pause
