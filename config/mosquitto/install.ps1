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
# mosquitto_passwd leaves passwords.txt readable by its creator only; the service runs as SYSTEM.
# SIDs: S-1-5-18 = SYSTEM, S-1-5-32-544 = Administrators (names differ on localized Windows).
icacls "$data\passwords.txt" /grant '*S-1-5-18:R' '*S-1-5-32-544:F' | Out-Null
if ((Test-Path $conf) -and -not (Test-Path "$conf.orig")) { Copy-Item $conf "$conf.orig" }
Copy-Item "$src\mosquitto.conf" $conf -Force
# mosquitto.conf includes conf.d (bridges); Mosquitto will not start if the folder is missing.
New-Item -ItemType Directory -Force "$data\conf.d" | Out-Null

if (-not (Get-NetFirewallRule -DisplayName 'Mosquitto MQTT 1883 (IoT LAN)' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'Mosquitto MQTT 1883 (IoT LAN)' -Direction Inbound -Protocol TCP -LocalPort 1883 -RemoteAddress 192.168.137.0/24 -Action Allow | Out-Null
}

Set-Service mosquitto -StartupType Automatic
Restart-Service mosquitto
Start-Sleep -Seconds 2
# The service creates its log readable by SYSTEM only; let administrators read it.
if (Test-Path "$data\mosquitto.log") { icacls "$data\mosquitto.log" /grant '*S-1-5-32-544:R' | Out-Null }
Get-Service mosquitto | Select-Object Status, StartType
Get-NetTCPConnection -State Listen -LocalPort 1883, 1884 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort
