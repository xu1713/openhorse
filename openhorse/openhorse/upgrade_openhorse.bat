@echo off

if /I not "%~1"=="__RUN__" (

    cmd /c ""%~f0" __RUN__ %*"

    set "RC=%ERRORLEVEL%"

    echo.

    if not "%RC%"=="0" echo [FAILED] Exit code %RC%

    pause

    exit /b %RC%

)



setlocal EnableDelayedExpansion

cd /d "%~dp0"



set "ND=%SystemRoot%\System32\nul"

set "LOG=%TEMP%\openhorse_upgrade.log"

set "ZIP_URL=http://cdn.zhytcloud.com/openhorse.zip"

set "ZIP_FILE=%TEMP%\openhorse.zip"

set "EXTRACT_DRIVE=D:"

set "EXTRACT_DIR=D:\openhorse"



chcp 65001 >"%ND%" 2>&1

title OpenHorse Upgrade



echo === OpenHorse upgrade %DATE% %TIME% === > "%LOG%"

echo ============================================

echo   OpenHorse Agent - Incremental Upgrade

echo ============================================

echo.

echo Keeps %%USERPROFILE%%\.hermes

echo Log: %LOG%

echo.



if not exist "%EXTRACT_DRIVE%\" (

    echo [ERROR] Drive %EXTRACT_DRIVE% not found.

    exit /b 1

)



set "FOUND=0"

if exist "D:\openhorse\install_openhorse.bat" set "FOUND=1"

if exist "C:\openhorse\install_openhorse.bat" set "FOUND=1"

if "!FOUND!"=="0" (

    echo [ERROR] No existing install. Use install_openhorse_downloader.bat

    exit /b 1

)



echo [1/4] Cleanup (keep config)...

call "%~dp0openhorse_cleanup.bat" upgrade 2>>"%LOG%"

if errorlevel 1 call :CLEANUP_UPGRADE

echo.



echo [2/4] Downloading...

curl.exe -L -o "%ZIP_FILE%" "%ZIP_URL%"

if errorlevel 1 (

    echo [ERROR] Download failed

    exit /b 1

)

echo [OK]

echo.



echo [3/4] Extracting...

powershell -NoProfile -Command "try { Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%EXTRACT_DRIVE%\' -Force; exit 0 } catch { Write-Error $_.Exception.Message; exit 1 }"

if not exist "%EXTRACT_DIR%\install_openhorse.bat" (

    echo [ERROR] Extract failed

    exit /b 1

)

echo [OK]

echo.



echo [4/4] Installing...

cd /d "%EXTRACT_DIR%"

call install_openhorse.bat --no-launch

set "RC=!ERRORLEVEL!"

del "%ZIP_FILE%" >"%ND%" 2>&1

if not "!RC!"=="0" exit /b !RC!



echo.

echo Upgrade complete. Restart OpenHorse Dashboard.

exit /b 0



:CLEANUP_UPGRADE

powershell -NoProfile -Command "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(python|pythonw)\.exe$' -and $_.CommandLine -match 'openhorse|hermes_cli\.main' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >"%ND%" 2>&1

for /f "tokens=5" %%P in ('netstat -aon 2^>nul ^| find ":9119 " ^| find "LISTENING"') do taskkill /f /pid %%P >"%ND%" 2>&1

if exist "D:\openhorse" rmdir /s /q "D:\openhorse" 2>"%ND%"

if exist "C:\openhorse" rmdir /s /q "C:\openhorse" 2>"%ND%"

del "%TEMP%\openhorse.zip" >"%ND%" 2>&1

exit /b 0


