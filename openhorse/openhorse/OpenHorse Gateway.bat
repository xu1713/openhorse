@echo off
cd /d "%~dp0"
set "_NUL=%SystemRoot%\System32\NUL"
chcp 65001 >"%_NUL%" 2>&1
title OpenHorse Gateway

where python >"%_NUL%" 2>&1 || set "PATH=%LOCALAPPDATA%\Programs\Python\Python313;%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python311;%PATH%"

if not exist ".venv\Scripts\activate.bat" (
    echo [ERROR] Virtual environment not found.
    echo Please run install_openhorse.bat first.
    pause
    exit /b 1
)

call ".venv\Scripts\activate.bat"

echo Installing/updating background gateway service...
python -m hermes_cli.main gateway install
python -m hermes_cli.main gateway start
python -m hermes_cli.main gateway status

echo.
echo Gateway runs in the background. Closing this window does NOT stop WeChat.
echo To stop: python -m hermes_cli.main gateway stop
echo.
pause
