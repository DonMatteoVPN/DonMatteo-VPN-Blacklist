# DonMatteo Eco System - VPN Blacklist Native Messaging Auto-Updater Host v5.5.1 (Pure ASCII)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$InformationPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'

$EXT_ID = 'ijgdapkbdamnefboageaamjeejdpffhd'
$DEFAULT_URL = 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip'
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()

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

function Is-ValidExtensionDir([string]$dirPath) {
  if (-not $dirPath) { return $false }
  $norm = $dirPath.Trim().TrimEnd('\', '/')
  if ($norm.Length -lt 4) { return $false }
  if (-not [System.IO.Path]::IsPathRooted($norm)) { return $false }
  return (Test-Path -LiteralPath $norm) -and (Test-Path -LiteralPath (Join-Path $norm 'manifest.json'))
}

function Find-BrowserExtensionDirs([string]$extId) {
  $found = New-Object System.Collections.Generic.List[string]
  $roots = @(
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data'),
    (Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\User Data'),
    (Join-Path $env:LOCALAPPDATA 'Vivaldi\User Data'),
    (Join-Path $env:LOCALAPPDATA 'Chromium\User Data'),
    (Join-Path $env:LOCALAPPDATA 'Yandex\YandexBrowser\User Data'),
    (Join-Path $env:APPDATA 'Opera Software\Opera Stable'),
    (Join-Path $env:APPDATA 'Opera Software\Opera GX Stable')
  )

  foreach ($root in $roots) {
    if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
    $prefFiles = New-Object System.Collections.Generic.List[string]
    foreach ($fn in @('Preferences', 'Secure Preferences')) {
      $direct = Join-Path $root $fn
      if (Test-Path -LiteralPath $direct) { $prefFiles.Add($direct) }
    }
    try {
      $subDirs = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue
      foreach ($sd in $subDirs) {
        if ($sd.Name -eq 'Default' -or $sd.Name -like 'Profile *') {
          foreach ($fn in @('Preferences', 'Secure Preferences')) {
            $pf = Join-Path $sd.FullName $fn
            if (Test-Path -LiteralPath $pf) { $prefFiles.Add($pf) }
          }
        }
      }
    } catch {}

    foreach ($pf in $prefFiles) {
      try {
        $raw = [System.IO.File]::ReadAllText($pf, [System.Text.Encoding]::UTF8)
        if ($raw.IndexOf($extId, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        $parsed = $raw | ConvertFrom-Json
        $extEntry = $parsed.extensions.settings.$extId
        if ($extEntry -and $extEntry.path) {
          $norm = ([string]$extEntry.path).Trim().TrimEnd('\', '/')
          if ((Is-ValidExtensionDir $norm) -and (-not ($found -contains $norm))) {
            $found.Add($norm)
          }
        }
      } catch {}
    }
  }
  return ,$found.ToArray()
}

function Resolve-TargetDirs([string]$configPath) {
  $targets = New-Object System.Collections.Generic.List[string]
  [string[]]$liveDirs = @(Find-BrowserExtensionDirs $EXT_ID)
  foreach ($d in $liveDirs) {
    if ((Is-ValidExtensionDir $d) -and (-not ($targets -contains $d))) {
      $targets.Add($d)
    }
  }

  if (Test-Path -LiteralPath $configPath) {
    try {
      $cfg = [System.IO.File]::ReadAllText($configPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
      $cfgDir = ([string]$cfg.extensionDir).Trim().TrimEnd('\', '/')
      if (Is-ValidExtensionDir $cfgDir) {
        if (-not ($targets -contains $cfgDir)) { $targets.Add($cfgDir) }
      } elseif ($targets.Count -gt 0) {
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        $newCfg = ([ordered]@{ extensionDir = $targets[0] } | ConvertTo-Json -Depth 4)
        [System.IO.File]::WriteAllText($configPath, $newCfg, $utf8)
      }
    } catch {}
  } elseif ($targets.Count -gt 0) {
    try {
      $utf8 = New-Object System.Text.UTF8Encoding($false)
      $newCfg = ([ordered]@{ extensionDir = $targets[0] } | ConvertTo-Json -Depth 4)
      [System.IO.File]::WriteAllText($configPath, $newCfg, $utf8)
    } catch {}
  }

  return ,$targets.ToArray()
}

try {
  $req = Read-NativeMessage
  if ($null -eq $req) { exit 0 }

  $configPath = Join-Path $PSScriptRoot 'config.json'
  [string[]]$targetDirs = @(Resolve-TargetDirs $configPath)

  if ($req.action -eq 'ping') {
    if ($targetDirs.Length -eq 0) {
      Send-NativeMessage @{
        ok = $false
        ready = $false
        error = 'Extension folder not found. Run install-autoupdate.bat inside your extension folder.'
      }
      exit 0
    }
    Send-NativeMessage @{
      ok = $true
      ready = $true
      extensionDir = [string]$targetDirs[0]
      targetCount = $targetDirs.Length
    }
    exit 0
  }

  if ($req.action -eq 'update') {
    if ($targetDirs.Length -eq 0) {
      Send-NativeMessage @{
        ok = $false
        error = 'Extension folder not found. Run install-autoupdate.bat inside your extension folder.'
      }
      exit 0
    }

    $url = [string]$req.url
    if (-not $url) { $url = $DEFAULT_URL }
    if ($url -notmatch '^https://github\.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/') {
      Send-NativeMessage @{ ok = $false; error = 'Invalid release URL.' }
      exit 0
    }

    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor 3072 } catch {}
    $guid = [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $zipPath = Join-Path $env:TEMP ("dm-bl-upd-" + $guid + ".zip")
    $extractDir = Join-Path $env:TEMP ("dm-bl-ext-" + $guid)

    try {
      $null = Invoke-WebRequest -Uri $url -OutFile $zipPath -UseBasicParsing -TimeoutSec 45
      $null = Expand-Archive -LiteralPath $zipPath -DestinationPath $extractDir -Force

      $sourceRoot = $extractDir
      if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot 'manifest.json'))) {
        $sub = Get-ChildItem -LiteralPath $extractDir -Directory | Select-Object -First 1
        if ($sub -and (Test-Path -LiteralPath (Join-Path $sub.FullName 'manifest.json'))) {
          $sourceRoot = $sub.FullName
        } else {
          throw 'Downloaded archive does not contain manifest.json'
        }
      }

      foreach ($dir in $targetDirs) {
        if (-not (Is-ValidExtensionDir $dir)) { continue }
        $items = Get-ChildItem -LiteralPath $sourceRoot -Force
        foreach ($it in $items) {
          $null = Copy-Item -LiteralPath $it.FullName -Destination $dir -Recurse -Force
        }
      }

      foreach ($hf in @('host.ps1', 'host.bat')) {
        $newHf = Join-Path $sourceRoot ("native-updater\" + $hf)
        if (Test-Path -LiteralPath $newHf) {
          try { $null = Copy-Item -LiteralPath $newHf -Destination (Join-Path $PSScriptRoot $hf) -Force } catch {}
        }
      }

      $primaryDir = [string]$targetDirs[0]
      $manifestRaw = [System.IO.File]::ReadAllText((Join-Path $primaryDir 'manifest.json'), [System.Text.Encoding]::UTF8)
      $newManifest = $manifestRaw | ConvertFrom-Json
      Send-NativeMessage @{
        ok = $true
        version = [string]$newManifest.version
        extensionDir = $primaryDir
        updatedDirs = $targetDirs.Length
      }
    } finally {
      if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue | Out-Null }
      if (Test-Path -LiteralPath $extractDir) { Remove-Item -LiteralPath $extractDir -Recurse -Force -ErrorAction SilentlyContinue | Out-Null }
    }
    exit 0
  }

  Send-NativeMessage @{ ok = $false; error = 'Unknown action.' }
} catch {
  Send-NativeMessage @{
    ok = $false
    error = [string]$_.Exception.Message
  }
}
