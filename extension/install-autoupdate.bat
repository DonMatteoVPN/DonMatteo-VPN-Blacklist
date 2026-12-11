@echo off
if not "%~1"=="--inner" (
  start "DonMatteo VPN Blacklist - Auto-Updater Setup" cmd /c ""%~f0" --inner"
  exit /b
)

setlocal
echo ============================================================================
echo   DonMatteo Eco System - VPN Blacklist (1-Click Auto-Updater Setup v5.5.1)
echo ============================================================================
echo.

set "RAW_EXT_DIR=%~dp0"
set "HOST_DIR=%LOCALAPPDATA%\DonMatteo-VPN-Blacklist-Updater"
set "HOST_NAME=com.donmatteo.vpnblacklist.updater"
set "EXT_ID=ijgdapkbdamnefboageaamjeejdpffhd"

echo [1/4] Checking extension folder:
echo       %RAW_EXT_DIR%

if not exist "%RAW_EXT_DIR%manifest.json" (
  echo.
  echo [ERROR] manifest.json not found in %RAW_EXT_DIR%
  echo Extract the ZIP archive first, then run install-autoupdate.bat inside the extracted folder.
  goto :finish_pause
)

if not exist "%RAW_EXT_DIR%native-updater\host.ps1" (
  echo.
  echo [ERROR] native-updater\host.ps1 not found in %RAW_EXT_DIR%
  goto :finish_pause
)

echo [2/4] Copying bridge files to %HOST_DIR%...
if not exist "%HOST_DIR%" mkdir "%HOST_DIR%" 2>nul
copy /Y "%RAW_EXT_DIR%native-updater\host.bat" "%HOST_DIR%\host.bat" >nul 2>&1
copy /Y "%RAW_EXT_DIR%native-updater\host.ps1" "%HOST_DIR%\host.ps1" >nul 2>&1

if not exist "%HOST_DIR%\host.ps1" (
  echo.
  echo [ERROR] Failed to copy host.ps1 to %HOST_DIR%
  goto :finish_pause
)

echo [3/4] Registering Native Messaging host for Chrome, Edge, Brave, Vivaldi, Yandex, Opera...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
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
  "$roots = @('HKCU:\Software\Google\Chrome\NativeMessagingHosts', 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts', 'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts', 'HKCU:\Software\Vivaldi\NativeMessagingHosts', 'HKCU:\Software\Chromium\NativeMessagingHosts', 'HKCU:\Software\Yandex\YandexBrowser\NativeMessagingHosts', 'HKCU:\Software\Opera Software\NativeMessagingHosts');" ^
  "foreach ($r in $roots) { $k = Join-Path $r $hostName; New-Item -Path $k -Force | Out-Null; Set-ItemProperty -Path $k -Name '(Default)' -Value $nmPath; }"

if errorlevel 1 (
  echo.
  echo [ERROR] Failed to register Native Messaging host in registry.
  goto :finish_pause
)

echo [4/4] Running live Native Messaging PING self-test...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$bat = Join-Path $env:HOST_DIR 'host.bat';" ^
  "$psi = New-Object System.Diagnostics.ProcessStartInfo;" ^
  "$psi.FileName = 'cmd.exe';" ^
  "$psi.Arguments = '/c \"' + $bat + '\"';" ^
  "$psi.UseShellExecute = $false;" ^
  "$psi.RedirectStandardInput = $true;" ^
  "$psi.RedirectStandardOutput = $true;" ^
  "$psi.RedirectStandardError = $true;" ^
  "$psi.CreateNoWindow = $true;" ^
  "$p = [System.Diagnostics.Process]::Start($psi);" ^
  "$msg = [System.Text.Encoding]::UTF8.GetBytes('{\"action\":\"ping\"}');" ^
  "$p.StandardInput.BaseStream.Write([BitConverter]::GetBytes([int]$msg.Length), 0, 4);" ^
  "$p.StandardInput.BaseStream.Write($msg, 0, $msg.Length);" ^
  "$p.StandardInput.BaseStream.Flush();" ^
  "$p.StandardInput.Close();" ^
  "$lb = New-Object byte[] 4;" ^
  "$n = $p.StandardOutput.BaseStream.Read($lb, 0, 4);" ^
  "$err = $p.StandardError.ReadToEnd();" ^
  "$p.WaitForExit(10000) | Out-Null;" ^
  "if ($n -ne 4) { Write-Error ('Host returned no binary header. STDERR: ' + $err); exit 1 }" ^
  "$rl = [BitConverter]::ToInt32($lb, 0);" ^
  "$rb = New-Object byte[] $rl;" ^
  "$p.StandardOutput.BaseStream.Read($rb, 0, $rl) | Out-Null;" ^
  "$txt = [System.Text.Encoding]::UTF8.GetString($rb);" ^
  "Write-Host ('[OK] Live PING passed: ' + $txt) -ForegroundColor Green;" ^
  "$obj = $txt | ConvertFrom-Json;" ^
  "if (-not $obj.ok -or -not $obj.ready -or ([string]$obj.extensionDir).Length -lt 4 -or -not (Test-Path -LiteralPath (Join-Path $obj.extensionDir 'manifest.json'))) { Write-Error ('PING returned invalid path: ' + $txt); exit 1 }"

if errorlevel 1 (
  echo.
  echo [ERROR] Live PING test failed! See error details above.
  goto :finish_pause
)

echo.
echo [OK] ALL DONE! Bridge installed to: %HOST_DIR%
echo [OK] Active extension folder:       %RAW_EXT_DIR%
echo [OK] Auto-discovery enabled: works from ANY folder where extension is loaded!
echo.
echo Next step: Open the extension popup and click "Update now" (or reload extension).

:finish_pause
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 0
