<#
.SYNOPSIS
Uninstalls the Privacy Guardrail Company Secrets native messaging host.

.DESCRIPTION
Removes the Chrome and Edge native-messaging registrations, the detection
registry key, and the whole ProgramData\PrivacyGuardrail tree — including the
versioned packs, current.json pointer, trusted keys, revocation list, and the
legacy flat rules file. It leaves no active registration and no active policy.

The script verifies each removal and exits 1 if anything remains, so Intune
does not record a partial uninstall as success.
#>

$ErrorActionPreference = "Continue"

$hostName = "com.privacyguardrail.secrets"
$installDir = Join-Path $env:ProgramData "PrivacyGuardrail"
$detectKey = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
$chromeRegPath = "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
$edgeRegPath = "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName"

Remove-Item -Path $chromeRegPath, $edgeRegPath -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $detectKey -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $installDir -Recurse -Force -ErrorAction SilentlyContinue

$remaining = @()
foreach ($path in $chromeRegPath, $edgeRegPath, $detectKey, $installDir) {
    if (Test-Path $path) {
        $remaining += $path
    }
}

if ($remaining.Count -gt 0) {
    Write-Error "Uninstall incomplete; still present: $($remaining -join ', ')"
    exit 1
}

Write-Host "Uninstall completed"
exit 0
