param(
  [string]$Ip,
  [string]$Hostname = 'contaduria.local',
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) {
  $arg = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', $PSCommandPath
  )
  if ($Ip) { $arg += @('-Ip', $Ip) }
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $arg
  exit 0
}

$scriptDir = Split-Path -Parent $PSCommandPath
$ipFile = Join-Path $scriptDir 'oficina-ip.txt'

if (-not $Ip -and (Test-Path $ipFile)) {
  $Ip = (Get-Content -LiteralPath $ipFile -TotalCount 1).Trim()
}

if (-not $Ip) {
  $Ip = Read-Host 'IP actual del servidor (ej. 192.168.1.43)'
}

$Ip = $Ip.Trim()
if ($Ip -notmatch '^\d{1,3}(?:\.\d{1,3}){3}$') {
  Write-Host "IP invalida: $Ip"
  Write-Host 'Uso: CONECTAR-PC.bat'
  pause
  exit 1
}

Write-Host ''
Write-Host '=== Conectar PC de trabajo — Contaduria ==='
Write-Host "Servidor: $Ip"
Write-Host ''

# 1) hosts
$hostsPath = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$line = "$Ip    $Hostname"
$raw = Get-Content -LiteralPath $hostsPath
$pattern = '^\s*\d{1,3}(?:\.\d{1,3}){3}\s+' + [regex]::Escape($Hostname) + '\s*$'
$out = New-Object System.Collections.Generic.List[string]
$replaced = $false
foreach ($l in $raw) {
  if ($l -match $pattern) {
    [void]$out.Add($line)
    $replaced = $true
  } else {
    [void]$out.Add($l)
  }
}
if (-not $replaced) {
  [void]$out.Add($line)
}
Set-Content -LiteralPath $hostsPath -Value $out -Encoding ASCII
Write-Host "OK hosts: $Hostname -> $Ip"

# 2) certificado raiz (primera vez; si ya esta, certutil lo deja igual)
$caPem = Join-Path $scriptDir 'rootCA.pem'
if (Test-Path $caPem) {
  Write-Host 'Instalando certificado de confianza (rootCA.pem)...'
  & certutil -addstore -f Root $caPem | Out-Null
  if ($LASTEXITCODE -eq 0) {
    Write-Host 'OK certificado raiz instalado'
  } else {
    Write-Host 'AVISO: no se pudo instalar rootCA.pem. Chrome puede mostrar "No es seguro".'
  }
} else {
  Write-Host 'AVISO: no hay rootCA.pem en esta carpeta. Copie todo el kit, no solo el .bat.'
}

# 3) ping
Write-Host ''
Write-Host "Comprobando si esta PC ve al servidor $Ip ..."
$pingOk = $false
try {
  $pingOk = Test-Connection -ComputerName $Ip -Count 2 -Quiet -ErrorAction SilentlyContinue
} catch {
  $pingOk = $false
}

if ($pingOk) {
  Write-Host 'OK: la red llega al servidor. Puede abrir el navegador.'
} else {
  Write-Host 'NO llega el ping al servidor.'
  Write-Host '  - Misma WiFi que la PC principal (no datos del celular).'
  Write-Host '  - En el servidor: ejecutar Cambiar red (como administrador).'
  Write-Host '  - Si el ping sigue fallando, el router puede estar aislando las PCs.'
}

Write-Host ''
Write-Host 'Abra Chrome o Edge en:'
Write-Host "  https://${Hostname}:${Port}"
Write-Host ''
Write-Host 'No use la IP para instalar la aplicacion. Use siempre esa direccion.'
Write-Host ''
pause
