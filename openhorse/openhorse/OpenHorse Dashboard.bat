@echo off
cd /d "%~dp0"
set "_NUL=%SystemRoot%\System32\NUL"
chcp 65001 >"%_NUL%" 2>&1
title OpenHorse Dashboard

where python >"%_NUL%" 2>&1 || set "PATH=%LOCALAPPDATA%\Programs\Python\Python313;%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python311;%PATH%"

if not exist ".venv\Scripts\activate.bat" (
    echo [ERROR] Virtual environment not found.
    echo Please run install_openhorse.bat first.
    pause
    exit /b 1
)

call ".venv\Scripts\activate.bat"
if errorlevel 1 (
    echo [ERROR] Failed to activate virtual environment.
    pause
    exit /b 1
)

echo Starting messaging gateway in background (WeChat / messaging)...
python -m hermes_cli.main gateway start >"%_NUL%" 2>&1

python -m hermes_cli.main dashboard --port 9119
pause
