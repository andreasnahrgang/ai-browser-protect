<#
.SYNOPSIS
Uninstalls the Privacy Guardrail Company Secrets Native Messaging Host.
Idempotent: running it twice is safe.
#>
[CmdletBinding()]
param(
    [string]$InstallDir = (Join-Path $env:ProgramData "PrivacyGuardrail")
)

$ErrorActionPreference = "Continue"

$hostName = "com.privacyguardrail.secrets"
$installDir = $InstallDir

Get-Process -Name "CompanySecretsHost" -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue

$registryKeys = @(
    "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome Beta\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome Dev\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome SxS\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge Beta\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge Dev\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Chromium\NativeMessagingHosts\$hostName"
)

foreach ($key in $registryKeys) {
    Remove-Item -Path $key -Recurse -Force -ErrorAction SilentlyContinue
}

Remove-Item -Path "HKLM:\SOFTWARE\Policies\PrivacyGuardrail" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$installDir.bak" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $installDir -Recurse -Force -ErrorAction SilentlyContinue

# Fleet status files live in each user's roaming profile, the SIEM spool in
# each user's local profile. Remove both so an uninstall does not leave
# metadata behind (ADR 0021 §6, T45).
$statusDirs = @()
if ($env:APPDATA) { $statusDirs += Join-Path $env:APPDATA "PrivacyGuardrail" }
$spoolDirs = @()
if ($env:LOCALAPPDATA) { $spoolDirs += Join-Path $env:LOCALAPPDATA "PrivacyGuardrail\siem" }
$usersRoot = Join-Path $env:SystemDrive "Users"
if (Test-Path -LiteralPath $usersRoot) {
    Get-ChildItem -LiteralPath $usersRoot -Directory -ErrorAction SilentlyContinue |
        ForEach-Object {
            $statusDirs += Join-Path $_.FullName "AppData\Roaming\PrivacyGuardrail"
            $spoolDirs += Join-Path $_.FullName "AppData\Local\PrivacyGuardrail\siem"
        }
}
foreach ($statusDir in $statusDirs | Select-Object -Unique) {
    Remove-Item -LiteralPath $statusDir -Recurse -Force -ErrorAction SilentlyContinue
}
foreach ($spoolDir in $spoolDirs | Select-Object -Unique) {
    Remove-Item -LiteralPath $spoolDir -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "Uninstall completed"
exit 0
