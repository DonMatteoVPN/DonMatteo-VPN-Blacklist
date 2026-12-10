@echo off
setlocal
title DonMatteo Eco System - 1-Click Auto-Updater Setup
echo ============================================================================
echo   DonMatteo Eco System - VPN Blacklist (Auto-Updater Setup)
echo ============================================================================
echo.
echo [1/2] Registering Native Messaging bridge for Chromium browsers...

set "EXT_DIR=%~dp0"
if "%EXT_DIR:~-1%"=="\" set "EXT_DIR=%EXT_DIR:~0,-1%"
set "HOST_DIR=%LOCALAPPDATA%\DonMatteo-VPN-Blacklist-Updater"
set "HOST_NAME=com.donmatteo.vpnblacklist.updater"
set "EXT_ID=ijgdapkbdamnefboageaamjeejdpffhd"

if not exist "%HOST_DIR%" mkdir "%HOST_DIR%"
copy /Y "%EXT_DIR%\native-updater\host.bat" "%HOST_DIR%\host.bat" >nul
copy /Y "%EXT_DIR%\native-updater\host.ps1" "%HOST_DIR%\host.ps1" >nul

powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$extDir = $env:EXT_DIR;" ^
  "$hostDir = $env:HOST_DIR;" ^
  "$hostName = $env:HOST_NAME;" ^
  "$extId = $env:EXT_ID;" ^
  "$utf8 = New-Object System.Text.UTF8Encoding($false);" ^
  "$cfgObj = [ordered]@{ extensionDir = $extDir };" ^
  "$cfgJson = ($cfgObj | ConvertTo-Json -Depth 4);" ^
  "[System.IO.File]::WriteAllText((Join-Path $hostDir 'config.json'), $cfgJson, $utf8);" ^
  "$nmObj = [ordered]@{ name = $hostName; description = 'DonMatteo VPN Blacklist 1-Click Auto-Updater'; path = (Join-Path $hostDir 'host.bat'); type = 'stdio'; allowed_origins = @('chrome-extension://' + $extId + '/') };" ^
  "$nmJson = ($nmObj | ConvertTo-Json -Depth 4);" ^
  "$nmPath = Join-Path $hostDir ($hostName + '.json');" ^
  "[System.IO.File]::WriteAllText($nmPath, $nmJson, $utf8);" ^
  "$roots = @('HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts', 'HKCU:\Software\Vivaldi\NativeMessagingHosts', 'HKCU:\Software\Chromium\NativeMessagingHosts', 'HKCU:\Software\Yandex\YandexBrowser\NativeMessagingHosts');" ^
  "foreach ($r in $roots) { $k = Join-Path $r $hostName; New-Item -Path $k -Force | Out-Null; Set-ItemProperty -Path $k -Name '(Default)' -Value $nmPath; }"

if errorlevel 1 (
  echo.
  echo [ERROR] Failed to configure Native Messaging host.
  pause
  exit /b 1
)

echo.
echo [2/2] Done! Bridge installed to: %HOST_DIR%
echo Extension folder: %EXT_DIR%
echo Reload the extension in browser extensions page and click "Update now"!
echo.
pause
endlocal
