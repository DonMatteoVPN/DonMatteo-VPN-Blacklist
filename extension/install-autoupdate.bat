@echo off
chcp 65001 >nul
title DonMatteo Eco System — Подключение автообновления в 1 клик
echo ============================================================================
echo   DonMatteo Eco System — VPN Blacklist — Подключение 1-клик автообновления
echo ============================================================================
echo.
echo [1/2] Копирование службы обновления и регистрация в браузерах (без прав админа)...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$extDir = '%~dp0'.TrimEnd('\');" ^
  "$hostDir = Join-Path $env:LOCALAPPDATA 'DonMatteo-VPN-Blacklist-Updater';" ^
  "New-Item -ItemType Directory -Path $hostDir -Force | Out-Null;" ^
  "Copy-Item (Join-Path $extDir 'native-updater\host.bat') (Join-Path $hostDir 'host.bat') -Force;" ^
  "Copy-Item (Join-Path $extDir 'native-updater\host.ps1') (Join-Path $hostDir 'host.ps1') -Force;" ^
  "$utf8 = New-Object System.Text.UTF8Encoding($false);" ^
  "$cfgJson = (@{ extensionDir = $extDir } | ConvertTo-Json -Depth 4);" ^
  "[System.IO.File]::WriteAllText((Join-Path $hostDir 'config.json'), $cfgJson, $utf8);" ^
  "$nmManifest = @{ name = 'com.donmatteo.vpnblacklist.updater'; description = 'DonMatteo Eco System — VPN Blacklist 1-Click Auto-Updater'; path = (Join-Path $hostDir 'host.bat'); type = 'stdio'; allowed_origins = @('chrome-extension://ijgdapkbdamnefboageaamjeejdpffhd/') } | ConvertTo-Json -Depth 4;" ^
  "$nmPath = Join-Path $hostDir 'com.donmatteo.vpnblacklist.updater.json';" ^
  "[System.IO.File]::WriteAllText($nmPath, $nmManifest, $utf8);" ^
  "$regRoots = @('HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts', 'HKCU:\Software\Vivaldi\NativeMessagingHosts', 'HKCU:\Software\Chromium\NativeMessagingHosts', 'HKCU:\Software\Yandex\YandexBrowser\NativeMessagingHosts');" ^
  "foreach ($r in $regRoots) { $key = Join-Path $r 'com.donmatteo.vpnblacklist.updater'; New-Item -Path $key -Force | Out-Null; Set-ItemProperty -Path $key -Name '(Default)' -Value $nmPath; };" ^
  "Write-Host '[OK] Мост автообновления подключён для Chrome / Edge / Brave / Vivaldi / Yandex!' -ForegroundColor Green;" ^
  "Write-Host ('     Папка расширения: ' + $extDir) -ForegroundColor Cyan;" ^
  "Write-Host ('     ID расширения:    ijgdapkbdamnefboageaamjeejdpffhd') -ForegroundColor Cyan;"

if errorlevel 1 (
  echo.
  echo [ОШИБКА] Не удалось зарегистрировать автообновление.
  pause
  exit /b 1
)

echo.
echo [2/2] Готово!
echo Теперь в расширении кнопка «Обновить сейчас» сама скачает, установит
echo новую версию и автоматически перезапустит расширение без ручных действий!
echo.
pause
