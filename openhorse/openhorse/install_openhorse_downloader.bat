@echo off

if /I not "%~1"=="__RUN__" (

    cmd /c ""%~f0" __RUN__ %*" 

    set "RC=%ERRORLEVEL%"

    echo.

    if not "%RC%"=="0" (

        echo [FAILED] Exit code %RC%. See log: %TEMP%\openhorse_install.log

    ) else (

        echo [SUCCESS] Installation finished.

    )

    echo.

    pause

    exit /b %RC%

)



setlocal EnableDelayedExpansion

cd /d "%~dp0"



set "ND=%SystemRoot%\System32\nul"

set "LOG=%TEMP%\openhorse_install.log"

set "ZIP_URL=http://cdn.zhytcloud.com/openhorse.zip"

set "ZIP_FILE=%TEMP%\openhorse.zip"

set "EXTRACT_DRIVE=D:"

set "EXTRACT_DIR=D:\openhorse"



chcp 65001 >"%ND%" 2>&1

title OpenHorse One Click Install



echo === OpenHorse install %DATE% %TIME% === > "%LOG%"

echo ============================================

echo   OpenHorse Agent - One Click Install

echo ============================================

echo.

echo Install path: %EXTRACT_DIR%

echo Log file: %LOG%

echo.



if not exist "%EXTRACT_DRIVE%\" (

    echo [ERROR] Drive %EXTRACT_DRIVE% not found.>>"%LOG%"

    echo [ERROR] Drive %EXTRACT_DRIVE% not found.

    exit /b 1

)



set "FOUND=0"

if exist "D:\openhorse\install_openhorse.bat" set "FOUND=1"

if exist "C:\openhorse\install_openhorse.bat" set "FOUND=1"

if exist "%USERPROFILE%\.hermes" set "FOUND=1"



if "!FOUND!"=="1" (

    echo [INFO] Previous installation detected.>>"%LOG%"

    echo [INFO] Previous installation detected.

    echo        Will remove old install, user config, and shortcuts.

    echo        To keep settings, use upgrade_openhorse.bat instead.

    echo.

    pause

)



echo [0/4] Cleaning previous installation...>>"%LOG%"

echo [0/4] Cleaning previous installation...

call :CLEANUP_FULL

if errorlevel 1 exit /b 1

echo.



echo [1/4] Downloading package (~81MB)...>>"%LOG%"

echo [1/4] Downloading package (~81MB)...

echo Source: %ZIP_URL%

where curl.exe >"%ND%" 2>&1

if errorlevel 1 (

    echo [ERROR] curl.exe not found>>"%LOG%"

    echo [ERROR] curl.exe not found

    exit /b 1

)

curl.exe -L -o "%ZIP_FILE%" "%ZIP_URL%"

if errorlevel 1 (

    echo [ERROR] Download failed>>"%LOG%"

    echo [ERROR] Download failed: %ZIP_URL%

    exit /b 1

)

if not exist "%ZIP_FILE%" (

    echo [ERROR] Zip missing after download>>"%LOG%"

    echo [ERROR] Download file missing

    exit /b 1

)

echo [OK] Download complete>>"%LOG%"

echo [OK] Download complete

echo.



echo [2/4] Extracting to %EXTRACT_DIR%...>>"%LOG%"

echo [2/4] Extracting to %EXTRACT_DIR%...

powershell -NoProfile -Command "try { Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%EXTRACT_DRIVE%\' -Force; exit 0 } catch { Write-Error $_.Exception.Message; exit 1 }"

if errorlevel 1 (

    echo [ERROR] Expand-Archive failed>>"%LOG%"

    echo [ERROR] Extraction failed

    exit /b 1

)

if not exist "%EXTRACT_DIR%\install_openhorse.bat" (

    echo [ERROR] install_openhorse.bat missing>>"%LOG%"

    echo [ERROR] install_openhorse.bat not found after extract

    echo Check zip layout: openhorse\install_openhorse.bat under %EXTRACT_DRIVE%\

    exit /b 1

)

findstr /C:"--no-launch" "%EXTRACT_DIR%\install_openhorse.bat" >"%ND%" 2>&1

if errorlevel 1 (

    echo [WARN] CDN zip looks outdated - install_openhorse.bat missing --no-launch>>"%LOG%"

    echo [WARN] CDN package may be outdated. Upload latest openhorse.zip to CDN.

)

echo [OK] Extracted>>"%LOG%"

echo [OK] Extracted

echo.



echo [3/4] Running installer...>>"%LOG%"

echo [3/4] Running installer...

cd /d "%EXTRACT_DIR%"

call install_openhorse.bat --no-launch

set "INSTALL_RC=!ERRORLEVEL!"

if not "!INSTALL_RC!"=="0" (

    echo [ERROR] install_openhorse.bat failed code !INSTALL_RC!>>"%LOG%"

    echo [ERROR] install_openhorse.bat failed with code !INSTALL_RC!

    exit /b !INSTALL_RC!

)

echo [OK] Installer finished>>"%LOG%"

echo [OK] Installer finished

echo.



echo [4/4] Finishing...>>"%LOG%"

echo [4/4] Finishing...

del "%ZIP_FILE%" >"%ND%" 2>&1

echo.

echo ============================================

echo   OpenHorse Installation Complete

echo ============================================

echo.

echo Dashboard: http://localhost:9119

echo Double-click "OpenHorse Dashboard" on desktop to start.

echo.

exit /b 0



:CLEANUP_FULL

echo   Stopping OpenHorse processes...

powershell -NoProfile -Command "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(python|pythonw)\.exe$' -and $_.CommandLine -match 'openhorse|hermes_cli\.main' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >"%ND%" 2>&1

for /f "tokens=5" %%P in ('netstat -aon 2^>nul ^| find ":9119 " ^| find "LISTENING"') do taskkill /f /pid %%P >"%ND%" 2>&1

timeout /t 2 /nobreak >"%ND%"



echo   Removing desktop shortcuts...

powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); 'OpenHorse.lnk','OpenHorse Dashboard.lnk' | ForEach-Object { $p=Join-Path $d $_; if (Test-Path $p) { Remove-Item -Force $p } }" >"%ND%" 2>&1



echo   Removing user config...

if exist "%USERPROFILE%\.hermes" (

    rmdir /s /q "%USERPROFILE%\.hermes" 2>"%ND%"

    if exist "%USERPROFILE%\.hermes" (

        echo [ERROR] Could not remove %USERPROFILE%\.hermes

        exit /b 1

    )

)



echo   Removing install folders...

if exist "D:\openhorse" (

    rmdir /s /q "D:\openhorse" 2>"%ND%"

    if exist "D:\openhorse" (

        echo [ERROR] Could not remove D:\openhorse

        exit /b 1

    )

)

if exist "C:\openhorse" (

    rmdir /s /q "C:\openhorse" 2>"%ND%"

    if exist "C:\openhorse" (

        echo [ERROR] Could not remove C:\openhorse

        exit /b 1

    )

)



del "%TEMP%\openhorse.zip" >"%ND%" 2>&1

echo [OK] Cleanup complete

exit /b 0


