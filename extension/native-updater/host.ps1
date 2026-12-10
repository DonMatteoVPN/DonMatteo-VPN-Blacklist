# ============================================================================
# DonMatteo Eco System — VPN Blacklist Native Messaging Auto-Updater Host
# ============================================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()

$SETUP_GUIDE_SHORT = "1. Скопируйте папку extension в постоянную папку (например, C:\DonMatteo-Extension — не из ZIP). 2. Запустите install-autoupdate.bat на ПК или ./install-autoupdate.command на Mac. 3. Нажмите ↻ на карточке расширения в браузере. Проверка: внизу расширения загорится зелёный индикатор «1-клик автообновление активно»."

function Read-ExactBytes([System.IO.Stream]$stream, [int]$count) {
  $buf = New-Object byte[] $count
  $offset = 0
  while ($offset -lt $count) {
    $read = $stream.Read($buf, $offset, $count - $offset)
    if ($read -le 0) { return $null }
    $offset += $read
  }
  return $buf
}

function Read-NativeMessage {
  $lenBytes = Read-ExactBytes $stdin 4
  if ($null -eq $lenBytes) { return $null }
  $len = [BitConverter]::ToInt32($lenBytes, 0)
  if ($len -le 0 -or $len -gt 1048576) { return $null }
  $msgBytes = Read-ExactBytes $stdin $len
  if ($null -eq $msgBytes) { return $null }
  return ([System.Text.Encoding]::UTF8.GetString($msgBytes) | ConvertFrom-Json)
}

function Send-NativeMessage($obj) {
  $json = ($obj | ConvertTo-Json -Compress -Depth 6)
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $lenBytes = [BitConverter]::GetBytes([int]$bytes.Length)
  $stdout.Write($lenBytes, 0, 4)
  $stdout.Write($bytes, 0, $bytes.Length)
  $stdout.Flush()
}

try {
  $req = Read-NativeMessage
  if ($null -eq $req) { exit 0 }

  $configPath = Join-Path $PSScriptRoot 'config.json'
  if (-not (Test-Path $configPath)) {
    Send-NativeMessage @{
      ok = $false
      error = "Мост ещё не настроен. $SETUP_GUIDE_SHORT"
    }
    exit 0
  }

  $cfg = Get-Content $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $extDir = [string]$cfg.extensionDir
  if (-not $extDir -or -not (Test-Path $extDir)) {
    Send-NativeMessage @{
      ok = $false
      error = "Папка расширения не найдена ($extDir). $SETUP_GUIDE_SHORT"
    }
    exit 0
  }

  if ($req.action -eq 'ping') {
    Send-NativeMessage @{ ok = $true; ready = $true; extensionDir = $extDir }
    exit 0
  }

  if ($req.action -eq 'update') {
    $url = [string]$req.url
    if (-not $url) { $url = 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' }

    if ($url -notmatch '^https://github\.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/') {
      Send-NativeMessage @{ ok = $false; error = "Недопустимый источник релиза. $SETUP_GUIDE_SHORT" }
      exit 0
    }

    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $guid = [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $zipPath = Join-Path $env:TEMP "dm-bl-upd-$guid.zip"
    $extractDir = Join-Path $env:TEMP "dm-bl-ext-$guid"

    try {
      Invoke-WebRequest -Uri $url -OutFile $zipPath -UseBasicParsing -TimeoutSec 45
      Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

      $sourceRoot = $extractDir
      if (-not (Test-Path (Join-Path $sourceRoot 'manifest.json'))) {
        $sub = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
        if ($sub -and (Test-Path (Join-Path $sub.FullName 'manifest.json'))) {
          $sourceRoot = $sub.FullName
        } else {
          throw 'Скачанный архив не содержит manifest.json'
        }
      }

      Copy-Item -Path (Join-Path $sourceRoot '*') -Destination $extDir -Recurse -Force

      $newHostPs1 = Join-Path $sourceRoot 'native-updater\host.ps1'
      if (Test-Path $newHostPs1) {
        Copy-Item -Path $newHostPs1 -Destination (Join-Path $PSScriptRoot 'host.ps1') -Force -ErrorAction SilentlyContinue
      }

      $newManifest = Get-Content (Join-Path $extDir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
      Send-NativeMessage @{ ok = $true; version = [string]$newManifest.version }
    } finally {
      Remove-Item -Path $zipPath -Force -ErrorAction SilentlyContinue
      Remove-Item -Path $extractDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    exit 0
  }

  Send-NativeMessage @{ ok = $false; error = "Неизвестная команда. $SETUP_GUIDE_SHORT" }
} catch {
  Send-NativeMessage @{
    ok = $false
    error = "$($_.Exception.Message). Инструкция: $SETUP_GUIDE_SHORT"
  }
}
