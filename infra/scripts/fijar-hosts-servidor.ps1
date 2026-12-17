$ErrorActionPreference = 'Stop'

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) {
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath
  )
  exit 0
}

$hostsPath = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$hostname = 'contaduria.local'
$line = "127.0.0.1    $hostname"
$raw = @(Get-Content -LiteralPath $hostsPath)
$pattern = '^\s*(\d{1,3}(?:\.\d{1,3}){3}|::1)\s+' + [regex]::Escape($hostname) + '\s*$'
$out = New-Object System.Collections.Generic.List[string]
$replaced = $false
foreach ($l in $raw) {
  if ($l -match $pattern) {
    if (-not $replaced) {
      [void]$out.Add($line)
      $replaced = $true
    }
  } else {
    [void]$out.Add($l)
  }
}
if (-not $replaced) { [void]$out.Add($line) }
Set-Content -LiteralPath $hostsPath -Value $out -Encoding ASCII
Write-Host "OK: $hostname apunta a 127.0.0.1 en ESTA PC (servidor)"
