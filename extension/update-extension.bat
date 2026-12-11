@echo off
if not "%~1"=="--inner" (
  start "DonMatteo VPN Blacklist - Manual Extension Updater" cmd /c ""%~f0" --inner"
  exit /b
)
setlocal
set "RAW_EXT_DIR=%~dp0"
echo ============================================================================
echo   DonMatteo Eco System - VPN Blacklist (Manual Extension Update)
echo ============================================================================
echo.
echo [1/2] Downloading latest release from GitHub...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor 3072 } catch {};" ^
  "$dir = $env:RAW_EXT_DIR.TrimEnd('\','/');" ^
  "$zip = Join-Path $env:TEMP 'dm-vpn-bl-ext-latest.zip';" ^
  "Invoke-WebRequest -Uri 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' -OutFile $zip -UseBasicParsing -TimeoutSec 45;" ^
  "Expand-Archive -LiteralPath $zip -DestinationPath $dir -Force;" ^
  "Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue;" ^
  "$ver = ([System.IO.File]::ReadAllText((Join-Path $dir 'manifest.json'), [System.Text.Encoding]::UTF8) | ConvertFrom-Json).version;" ^
  "Write-Host ('[OK] Updated to v' + $ver + ' in ' + $dir) -ForegroundColor Green;"

if errorlevel 1 (
  echo.
  echo [ERROR] Update failed. Check your internet/VPN connection.
) else (
  echo.
  echo [2/2] Done! Click Reload on the extension card in your browser extensions page.
)
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 0
