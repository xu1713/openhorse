@echo off

setlocal EnableDelayedExpansion

cd /d "%~dp0"



set "ND=%SystemRoot%\System32\nul"

chcp 65001 >"%ND%" 2>&1

title OpenHorse Agent Installer



set "PROJECT_DIR=%~dp0"

set "PYTHON_VER=3.11.9"

set "NO_LAUNCH=0"

if /I "%~1"=="--no-launch" set "NO_LAUNCH=1"



echo ============================================

echo   OpenHorse Agent - Windows Installer

echo ============================================

echo.

echo Project: %PROJECT_DIR%

echo.



echo [1/5] Finding Python...

set "PYTHON_CMD="



python --version >"%ND%" 2>&1

if not errorlevel 1 (

    python -c "import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)" >"%ND%" 2>&1

    if not errorlevel 1 (

        for /f "delims=" %%P in ('where python 2^>nul') do (

            set "PYTHON_CMD=%%P"

            goto :PYTHON_OK

        )

    )

)



for %%P in (

    "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"

    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"

    "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"

    "C:\Python313\python.exe"

    "C:\Python312\python.exe"

    "C:\Python311\python.exe"

) do (

    if exist %%P (

        set "PYTHON_CMD=%%~P"

        goto :PYTHON_OK

    )

)



echo [INFO] Python 3.11+ not found. Downloading Python %PYTHON_VER%...

set "ARCH=-amd64"

if "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 set "ARCH="

set "PYTHON_URL=https://www.python.org/ftp/python/%PYTHON_VER%/python-%PYTHON_VER%%ARCH%.exe"

set "PYTHON_INSTALLER=%TEMP%\python-%PYTHON_VER%%ARCH%.exe"



where curl.exe >"%ND%" 2>&1

if not errorlevel 1 (

    curl.exe -L -o "%PYTHON_INSTALLER%" "%PYTHON_URL%"

) else (

    powershell -NoProfile -Command "$wc=New-Object System.Net.WebClient; $wc.DownloadFile('%PYTHON_URL%','%PYTHON_INSTALLER%')" >"%ND%" 2>&1

)



if not exist "%PYTHON_INSTALLER%" (

    echo [ERROR] Python download failed. Install Python 3.11+ manually.

    goto :FAIL

)



echo Installing Python silently, please wait...

"%PYTHON_INSTALLER%" /quiet InstallAllUsers=0 PrependPath=1 Include_test=0 Shortcuts=0

del "%PYTHON_INSTALLER%" >"%ND%" 2>&1



for %%P in (

    "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"

    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"

    "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"

) do (

    if exist %%P (

        set "PYTHON_CMD=%%~P"

        goto :PYTHON_OK

    )

)

echo [ERROR] Python install not verified.

goto :FAIL



:PYTHON_OK

for %%P in ("!PYTHON_CMD!") do set "PATH=%%~dpP;!PATH!"

echo [OK] Python: !PYTHON_CMD!

"!PYTHON_CMD!" --version

echo.



echo [2/5] Configuring pip mirror...

"!PYTHON_CMD!" -m pip config set global.index-url https://mirrors.aliyun.com/pypi/simple/ >"%ND%" 2>&1

"!PYTHON_CMD!" -m pip config set global.trusted-host mirrors.aliyun.com >"%ND%" 2>&1

echo [OK]

echo.



echo [3/5] Creating virtual environment...

if not exist "%PROJECT_DIR%.venv\Scripts\python.exe" (

    "!PYTHON_CMD!" -m venv "%PROJECT_DIR%.venv"

    if errorlevel 1 (

        echo [ERROR] Failed to create .venv

        goto :FAIL

    )

)

echo [OK] .venv ready

echo.



echo [4/5] Installing dependencies (may take 5-10 minutes)...

call "%PROJECT_DIR%.venv\Scripts\activate.bat"

if errorlevel 1 (

    echo [ERROR] Failed to activate .venv

    goto :FAIL

)

cd /d "%PROJECT_DIR%"

python -m pip install --upgrade pip -q

python -m pip install -e ".[web,messaging]" -q

if errorlevel 1 (

    echo [ERROR] pip install failed

    goto :FAIL

)

echo [OK] Dependencies installed

echo.



echo [5/5] Creating configuration...

if not exist "%USERPROFILE%\.hermes" mkdir "%USERPROFILE%\.hermes"

python "%PROJECT_DIR%scripts\write_key.py"

if errorlevel 1 echo [WARN] write_key.py failed



if not exist "%USERPROFILE%\.hermes\config.yaml" (

    if exist "%PROJECT_DIR%openhorse_config.yaml" (

        copy /Y "%PROJECT_DIR%openhorse_config.yaml" "%USERPROFILE%\.hermes\config.yaml" >"%ND%"

    )

)

python "%PROJECT_DIR%scripts\enable_dashboard_analytics.py"

python "%PROJECT_DIR%tools\skills_sync.py" 2>"%ND%"

echo   Installing messaging gateway (background service)...
python -m hermes_cli.main gateway install 2>"%ND%"
python -m hermes_cli.main gateway start 2>"%ND%"

echo [OK] Config ready

echo.



set "SHORTCUT_DIR=%PROJECT_DIR%"

if "%SHORTCUT_DIR:~-1%"=="\" set "SHORTCUT_DIR=%SHORTCUT_DIR:~0,-1%"

set "ICON=%SHORTCUT_DIR%\web\public\favicon.ico"

powershell -NoProfile -Command "$s=New-Object -ComObject WScript.Shell; $d=[Environment]::GetFolderPath('Desktop'); $m=$s.CreateShortcut((Join-Path $d 'OpenHorse.lnk')); $m.TargetPath='%SHORTCUT_DIR%\OpenHorse.bat'; $m.WorkingDirectory='%SHORTCUT_DIR%'; if (Test-Path '%ICON%') { $m.IconLocation='%ICON%' }; $m.Save(); $x=$s.CreateShortcut((Join-Path $d 'OpenHorse Dashboard.lnk')); $x.TargetPath='%SHORTCUT_DIR%\OpenHorse Dashboard.bat'; $x.WorkingDirectory='%SHORTCUT_DIR%'; if (Test-Path '%ICON%') { $x.IconLocation='%ICON%' }; $x.Save()" >"%ND%" 2>&1

echo [OK] Desktop shortcuts created

echo.



python -c "import toolsets; print('[OK]', len(toolsets.TOOLSETS), 'toolsets loaded')"

echo.

echo ============================================

echo   OpenHorse Installation Complete

echo ============================================

echo.

echo Dashboard: http://localhost:9119

echo Project: %PROJECT_DIR%

echo.



if "!NO_LAUNCH!"=="1" (

    echo Skipping auto-start (--no-launch).

    goto :SUCCESS

)



echo Starting OpenHorse Dashboard launcher...

call "%PROJECT_DIR%OpenHorse Dashboard.bat"

goto :SUCCESS



:FAIL

echo.

echo [ERROR] Installation failed.

exit /b 1



:SUCCESS

exit /b 0


