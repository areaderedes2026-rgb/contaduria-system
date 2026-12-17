param(
  [int]$Port = 3000
)

$ErrorActionPreference = 'Continue'

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) {
  Write-Host 'ERROR: hace falta Administrador para abrir el firewall.'
  exit 1
}

function Set-ContaduriaRule {
  param(
    [string]$Name,
    [scriptblock]$Create
  )
  Get-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  & $Create
}

Set-ContaduriaRule -Name 'Contaduria Municipal HTTP' -Create {
  New-NetFirewallRule `
    -DisplayName 'Contaduria Municipal HTTP' `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $Port `
    -Profile Any `
    -Description 'Sistema Contaduria: otras PCs de la oficina entran al puerto 3000' | Out-Null
}

Set-ContaduriaRule -Name 'Contaduria Municipal Ping' -Create {
  New-NetFirewallRule `
    -DisplayName 'Contaduria Municipal Ping' `
    -Direction Inbound `
    -Action Allow `
    -Protocol ICMPv4 `
    -IcmpType 8 `
    -Profile Any `
    -Description 'Sistema Contaduria: ping desde PCs de trabajo para comprobar la red' | Out-Null
}

Write-Host "OK firewall: TCP $Port y ping ICMP permitidos"

Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object {
  $_.InterfaceAlias -notmatch 'vEthernet|WSL|Hyper-V|Loopback|Bluetooth|VirtualBox|VMware'
} | ForEach-Object {
  if ($_.NetworkCategory -ne 'Private') {
    try {
      Set-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -NetworkCategory Private
      Write-Host "OK red privada: $($_.Name) ($($_.InterfaceAlias))"
    } catch {
      Write-Host "AVISO: no se pudo marcar privada $($_.InterfaceAlias)"
    }
  } else {
    Write-Host "OK ya privada: $($_.Name) ($($_.InterfaceAlias))"
  }
}

exit 0
