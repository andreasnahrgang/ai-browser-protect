<#
.SYNOPSIS
Detection script for Intune Win32 App - returns 0 if installed, non-zero if not
#>

$detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
$requiredValues = @("CompanySecretsPath", "NativeMessagingHostPath", "CompanySecretsVersion")

if (-not (Test-Path $detectPath)) { exit 1 }

foreach ($val in $requiredValues) {
    if (-not (Get-ItemProperty -Path $detectPath -Name $val -ErrorAction SilentlyContinue)) {
        exit 1
    }
}

# Verify files exist
$secretsPath = (Get-ItemProperty -Path $detectPath -Name "CompanySecretsPath").CompanySecretsPath
$hostPath    = (Get-ItemProperty -Path $detectPath -Name "NativeMessagingHostPath").NativeMessagingHostPath

if (-not (Test-Path $secretsPath)) { exit 1 }
if (-not (Test-Path $hostPath)) { exit 1 }

exit 0