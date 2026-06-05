@echo off
cd /d "%~dp0"
set "_NUL=%SystemRoot%\System32\NUL"
chcp 65001 >"%_NUL%" 2>&1
title OpenHorse Agent

:: Ensure python is available before venv activation
where python >"%_NUL%" 2>&1 || set "PATH=%LOCALAPPDATA%\Programs\Python\Python313;%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python311;%PATH%"

if not exist ".venv\Scripts\activate.bat" (
    echo [ERROR] Virtual environment not found.
    echo Please run install_openhorse.bat first.
    pause
    exit /b 1
)

:: Write API key (prefer venv python, fall back to system python)
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" scripts\write_key.py
) else (
    python scripts\write_key.py
)
if errorlevel 1 (
    echo [WARN] Failed to write API key to %USERPROFILE%\.hermes\.env
)

call ".venv\Scripts\activate.bat"
if errorlevel 1 (
    echo [ERROR] Failed to activate virtual environment.
    pause
    exit /b 1
)

:: Free port 9119 if a previous dashboard is still running
for /f "tokens=5" %%P in ('netstat -aon 2^>"%_NUL%" ^| find ":9119 " ^| find "LISTENING"') do (
    taskkill /f /pid %%P >"%_NUL%" 2>&1
)

:: Start gateway (background) then dashboard
python -m hermes_cli.main gateway start >"%_NUL%" 2>&1

:: Start dashboard in background, then open browser and CLI
start "" /B python -m hermes_cli.main dashboard --port 9119 --no-open
timeout /t 3 /nobreak >"%_NUL%"
start http://localhost:9119

echo.
echo ============================================
echo   Dashboard: http://localhost:9119
echo   CLI is below - type your message
echo ============================================
echo.

python -m hermes_cli.main chat

:: Stop dashboard listener only (do not kill all python.exe)
for /f "tokens=5" %%P in ('netstat -aon 2^>"%_NUL%" ^| find ":9119 " ^| find "LISTENING"') do (
    taskkill /f /pid %%P >"%_NUL%" 2>&1
)

pause
