# Bridges the local Mosquitto to HiveMQ Cloud. Run in an elevated PowerShell from the repo root:
#   powershell -ExecutionPolicy Bypass -File config\mosquitto\install-bridge.ps1 -BrokerHost <id>.s1.eu.hivemq.cloud -Username qi-edge
# The password is asked for here and written only to C:\ProgramData\mosquitto\conf.d\bridge-hivemq.conf,
# readable by SYSTEM and Administrators. To remove the bridge: delete that file and restart the service.
param(
  [Parameter(Mandatory = $true)][string]$BrokerHost,
  [Parameter(Mandatory = $true)][string]$Username,
  [string]$Site = 'site1'
)
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$data = 'C:\ProgramData\mosquitto'

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this script in PowerShell opened with "Run as administrator".'
}
$BrokerHost = $BrokerHost.Trim() -replace '^(mqtts?|ssl|tls)://', '' -replace ':\d+/?$', ''
if ($BrokerHost -notmatch '^[A-Za-z0-9.-]+$') { throw "BrokerHost '$BrokerHost' is not a host name." }
if ($Username -match '\s') { throw 'Username must not contain spaces.' }
if ($Site -notmatch '^[A-Za-z0-9_-]+$') { throw 'Site may hold only letters, digits, - and _.' }

$secure = Read-Host -AsSecureString "HiveMQ Cloud password for '$Username'"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if (-not $password) { throw 'Empty password.' }
if ($password -match '\s') { throw 'Mosquitto config cannot hold a password with spaces; create one without spaces in HiveMQ Cloud.' }

New-Item -ItemType Directory -Force "$data\conf.d", "$data\certs" | Out-Null
Copy-Item "$src\certs\cloud-roots.pem" "$data\certs\cloud-roots.pem" -Force

$conf = Get-Content "$src\bridge-hivemq.conf.template" -Raw
$conf = $conf.Replace('{{HOST}}', $BrokerHost).Replace('{{USERNAME}}', $Username)
$conf = $conf.Replace('{{PASSWORD}}', $password).Replace('{{SITE}}', $Site)
$bridgeFile = "$data\conf.d\bridge-hivemq.conf"
[IO.File]::WriteAllText($bridgeFile, $conf.Replace("`r`n", "`n"))
$password = $null; $conf = $null
# Only SYSTEM (the service) and Administrators may read the file: it holds the password.
icacls $bridgeFile /inheritance:r /grant:r '*S-1-5-18:R' '*S-1-5-32-544:F' | Out-Null

# Installs the main config (with include_dir) and restarts the service.
& "$src\install.ps1"

Write-Host ''
Write-Host 'Waiting for the bridge to connect...'
Start-Sleep -Seconds 6
$log = "$data\mosquitto.log"
if (Test-Path $log) {
  Get-Content $log -Tail 40 | Where-Object { $_ -match 'hivemq|bridge|Bridge|refused|Refused|certificate|TLS|SSL' } | Select-Object -Last 8
}
Write-Host ''
Write-Host "Cloud topic: qi/$Site/mqttsub on $BrokerHost"
