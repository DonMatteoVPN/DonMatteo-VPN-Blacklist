@echo off
chcp 65001 >nul
title DonMatteo Eco System — Автообновление расширения Chrome
echo ============================================================================
echo   DonMatteo Eco System — VPN Blacklist — Автообновление расширения
echo ============================================================================
echo.
echo [1/3] Скачивание последней версии с GitHub Releases...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$dir = '%~dp0'.TrimEnd('\');" ^
  "$zip = Join-Path $env:TEMP 'dm-vpn-bl-ext-latest.zip';" ^
  "Invoke-WebRequest -Uri 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' -OutFile $zip -UseBasicParsing;" ^
  "Expand-Archive -Path $zip -DestinationPath $dir -Force;" ^
  "Remove-Item $zip -Force;" ^
  "$ver = (Get-Content (Join-Path $dir 'manifest.json') -Raw | ConvertFrom-Json).version;" ^
  "Write-Host ('[OK] Установлена актуальная версия: v' + $ver) -ForegroundColor Green;"

if errorlevel 1 (
  echo.
  echo [ОШИБКА] Не удалось скачать обновление. Проверьте подключение к интернету/VPN.
  pause
  exit /b 1
)

echo.
echo [2/3] Файлы расширения обновлены!
echo [3/3] Откройте chrome://extensions/ и нажмите кнопку обновления (стрелка) на карточке расширения.
echo.
pause
