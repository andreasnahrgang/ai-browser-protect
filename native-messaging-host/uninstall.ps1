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

# Fleet status files live in each user's roaming profile. Remove them so an
# uninstall does not leave metadata behind.
$statusDirs = @(Join-Path $env:APPDATA "PrivacyGuardrail")
$usersRoot = Join-Path $env:SystemDrive "Users"
if (Test-Path -LiteralPath $usersRoot) {
    Get-ChildItem -LiteralPath $usersRoot -Directory -ErrorAction SilentlyContinue |
        ForEach-Object {
            $statusDirs += Join-Path $_.FullName "AppData\Roaming\PrivacyGuardrail"
        }
}
foreach ($statusDir in $statusDirs | Select-Object -Unique) {
    Remove-Item -LiteralPath $statusDir -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "Uninstall completed"
exit 0
