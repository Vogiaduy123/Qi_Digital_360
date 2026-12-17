# Installs the Qi Mosquitto config. Run in an elevated PowerShell:
#   powershell -ExecutionPolicy Bypass -File config\mosquitto\install.ps1
# Before this, C:\ProgramData\mosquitto\passwords.txt must hold the "backend" user (see README.md).
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$data = 'C:\ProgramData\mosquitto'
$conf = 'C:\Program Files\mosquitto\mosquitto.conf'

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this script in PowerShell opened with "Run as administrator".'
}
if (-not (Test-Path "$data\passwords.txt")) { throw "$data\passwords.txt is missing." }

Copy-Item "$src\acl-devices.txt", "$src\acl-backend.txt" $data -Force
if ((Test-Path $conf) -and -not (Test-Path "$conf.orig")) { Copy-Item $conf "$conf.orig" }
Copy-Item "$src\mosquitto.conf" $conf -Force

if (-not (Get-NetFirewallRule -DisplayName 'Mosquitto MQTT 1883 (IoT LAN)' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'Mosquitto MQTT 1883 (IoT LAN)' -Direction Inbound -Protocol TCP -LocalPort 1883 -RemoteAddress 192.168.137.0/24 -Action Allow | Out-Null
}

Set-Service mosquitto -StartupType Automatic
Restart-Service mosquitto
Get-Service mosquitto | Select-Object Status, StartType
Get-NetTCPConnection -State Listen -LocalPort 1883, 1884 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort
