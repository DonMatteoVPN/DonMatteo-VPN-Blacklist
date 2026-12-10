@echo off
if not "%~1"=="--inner" (
  start "DonMatteo VPN Blacklist - Auto-Updater Setup" cmd /c ""%~f0" --inner"
  exit /b
)

setlocal
echo ============================================================================
echo   DonMatteo Eco System - VPN Blacklist (1-Click Auto-Updater Setup)
echo ============================================================================
echo.

set "RAW_EXT_DIR=%~dp0"
set "HOST_DIR=%LOCALAPPDATA%\DonMatteo-VPN-Blacklist-Updater"
set "HOST_NAME=com.donmatteo.vpnblacklist.updater"
set "EXT_ID=ijgdapkbdamnefboageaamjeejdpffhd"

echo [1/3] Checking extension folder:
echo       %RAW_EXT_DIR%

if not exist "%RAW_EXT_DIR%manifest.json" (
  echo.
  echo [ERROR] manifest.json not found in %RAW_EXT_DIR%
  echo If you opened this script inside a .zip archive, extract the folder first.
  echo Make sure install-autoupdate.bat is inside the 'extension' folder containing manifest.json.
  goto :finish_pause
)

if not exist "%RAW_EXT_DIR%native-updater\host.ps1" (
  echo.
  echo [ERROR] native-updater\host.ps1 not found in %RAW_EXT_DIR%
  goto :finish_pause
)

echo [2/3] Copying bridge files to %HOST_DIR%...
if not exist "%HOST_DIR%" mkdir "%HOST_DIR%" 2>nul
copy /Y "%RAW_EXT_DIR%native-updater\host.bat" "%HOST_DIR%\host.bat" >nul 2>&1
copy /Y "%RAW_EXT_DIR%native-updater\host.ps1" "%HOST_DIR%\host.ps1" >nul 2>&1

if not exist "%HOST_DIR%\host.ps1" (
  echo.
  echo [ERROR] Failed to copy host.ps1 to %HOST_DIR%
  goto :finish_pause
)

echo [3/3] Registering Native Messaging host for Chrome, Edge, Brave, Vivaldi, Yandex...
powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$extDir = $env:RAW_EXT_DIR.TrimEnd('\','/');" ^
  "$hostDir = $env:HOST_DIR.TrimEnd('\','/');" ^
  "$hostName = $env:HOST_NAME;" ^
  "$extId = $env:EXT_ID;" ^
  "$utf8 = New-Object System.Text.UTF8Encoding($false);" ^
  "$cfgObj = [ordered]@{ extensionDir = $extDir };" ^
  "[System.IO.File]::WriteAllText((Join-Path $hostDir 'config.json'), ($cfgObj | ConvertTo-Json -Depth 4), $utf8);" ^
  "$nmObj = [ordered]@{ name = $hostName; description = 'DonMatteo VPN Blacklist 1-Click Auto-Updater'; path = (Join-Path $hostDir 'host.bat'); type = 'stdio'; allowed_origins = @('chrome-extension://' + $extId + '/') };" ^
  "$nmPath = Join-Path $hostDir ($hostName + '.json');" ^
  "[System.IO.File]::WriteAllText($nmPath, ($nmObj | ConvertTo-Json -Depth 4), $utf8);" ^
  "$roots = @('HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts', 'HKCU:\Software\Vivaldi\NativeMessagingHosts', 'HKCU:\Software\Chromium\NativeMessagingHosts', 'HKCU:\Software\Yandex\YandexBrowser\NativeMessagingHosts');" ^
  "foreach ($r in $roots) { $k = Join-Path $r $hostName; New-Item -Path $k -Force | Out-Null; Set-ItemProperty -Path $k -Name '(Default)' -Value $nmPath; }"

if errorlevel 1 (
  echo.
  echo [ERROR] Failed to register Native Messaging host in registry.
  echo Manual setup steps:
  echo   1. Copy the 'extension' folder to a permanent path, e.g. C:\DonMatteo-Extension ^(not inside ZIP^).
  echo   2. Double-click install-autoupdate.bat inside that folder.
  echo   3. Reload the extension in browser extensions page.
  echo   Verification: Popup shows green '1-click auto-update active'.
  goto :finish_pause
)

echo.
echo [OK] Done! Bridge installed to: %HOST_DIR%
echo [OK] Extension folder:        %RAW_EXT_DIR%
echo.
echo Verification:
echo   1. Open browser extensions page and click Reload on the extension card.
echo   2. Open extension popup -> green dot '1-click auto-update active' appears at bottom.

:finish_pause
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 0
