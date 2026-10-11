<#
.SYNOPSIS
Uninstalls Privacy Guardrail Company Secrets Native Messaging Host
#>

$ErrorActionPreference = "Continue"

$hostName = "com.privacyguardrail.secrets"
$installDir = "$env:ProgramData\PrivacyGuardrail"

# Unregister Native Messaging Hosts
$chromeRegPath = "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
$edgeRegPath   = "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName"
Remove-Item -Path $chromeRegPath, $edgeRegPath -Recurse -Force -ErrorAction SilentlyContinue

# Remove install directory
Remove-Item -Path $installDir -Recurse -Force -ErrorAction SilentlyContinue

# Remove detection registry
Remove-Item -Path "HKLM:\SOFTWARE\Policies\PrivacyGuardrail" -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Uninstall completed"
exit 0