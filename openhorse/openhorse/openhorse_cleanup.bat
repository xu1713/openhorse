@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "ND=%SystemRoot%\System32\nul"
set "MODE=%~1"
if /I not "%MODE%"=="upgrade" set "MODE=full"

echo.
echo ============================================
echo   OpenHorse Cleanup - %MODE%
echo ============================================
echo.

echo [1/5] Stopping processes...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(python|pythonw)\.exe$' -and $_.CommandLine -match 'openhorse|hermes_cli\.main' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >"%ND%" 2>&1
for /f "tokens=5" %%P in ('netstat -aon 2^>nul ^| find ":9119 " ^| find "LISTENING"') do taskkill /f /pid %%P >"%ND%" 2>&1
timeout /t 2 /nobreak >"%ND%"
echo [OK]

echo [2/5] Removing desktop shortcuts...
powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); 'OpenHorse.lnk','OpenHorse Dashboard.lnk' | ForEach-Object { $p=Join-Path $d $_; if (Test-Path $p) { Remove-Item -Force $p } }" >"%ND%" 2>&1
echo [OK]

if /I "%MODE%"=="full" (
    echo [3/5] Removing user config...
    if exist "%USERPROFILE%\.hermes" (
        rmdir /s /q "%USERPROFILE%\.hermes" 2>"%ND%"
        if exist "%USERPROFILE%\.hermes" (
            echo [ERROR] Could not remove %USERPROFILE%\.hermes
            exit /b 1
        )
    )
    echo [OK]
) else (
    echo [3/5] Keeping user config
)

echo [4/5] Removing install folders...
set "REMOVED=0"
if exist "D:\openhorse" (
    rmdir /s /q "D:\openhorse" 2>"%ND%"
    if exist "D:\openhorse" (
        echo [ERROR] Could not remove D:\openhorse
        exit /b 1
    )
    set "REMOVED=1"
)
if exist "C:\openhorse" (
    rmdir /s /q "C:\openhorse" 2>"%ND%"
    if exist "C:\openhorse" (
        echo [ERROR] Could not remove C:\openhorse
        exit /b 1
    )
    set "REMOVED=1"
)
if "!REMOVED!"=="0" echo   No install folder found
echo [OK]

echo [5/5] Removing temp zip...
del "%TEMP%\openhorse.zip" >"%ND%" 2>&1
echo [OK]
echo.
exit /b 0
