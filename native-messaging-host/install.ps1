<#
.SYNOPSIS
Installs the Privacy Guardrail Company Secrets native messaging host for
all users of a machine (Intune Win32 app install command).

.DESCRIPTION
Copies the host, writes the machine-local native messaging manifest, and
registers it for Chrome and Edge under HKLM.

-ExtensionId is the 32-character Chrome extension ID of the deployed
Privacy Guardrail extension (chrome://extensions with Developer mode
enabled shows it as "ID"). Native messaging only accepts origins listed in
the manifest's allowed_origins, so the ID must be baked into the installed
manifest — the packaged manifest ships with an <EXTENSION_ID> placeholder.
#>

param(
    [Parameter(Mandatory = $true)]
    [string]$ExtensionId
)

$ErrorActionPreference = "Stop"

$companyName = "PrivacyGuardrail"
$installDir = "$env:ProgramData\$companyName"
$hostName = "com.privacyguardrail.secrets"

# Chrome extension IDs are exactly 32 characters of a-p. A wrong ID here
# produces a manifest Chrome silently ignores, and the tenant finds out only
# because company secrets never load — so fail loudly at install time.
if ($ExtensionId -notmatch '^[a-p]{32}$') {
    Write-Error "ExtensionId must be 32 characters from a-p (a Chrome extension ID, see chrome://extensions). Got: '$ExtensionId'"
    exit 1
}

try {
    # 1. Create install directory
    if (-not (Test-Path $installDir)) {
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
    }

    # 2. Copy files
    $files = @("CompanySecretsHost.exe", "com.privacyguardrail.secrets.json", "company-secrets.json")
    foreach ($file in $files) {
        $source = Join-Path $PSScriptRoot $file
        $dest = Join-Path $installDir $file
        Copy-Item -Path $source -Destination $dest -Force
        Write-Host "Copied $file to $dest"
    }

    # 3. Fix the manifest for this machine by string replacement on the RAW
    # file text. ConvertFrom-Json/ConvertTo-Json would rewrite the whole
    # document, and Windows PowerShell 5.1 unwraps a single-element array
    # during the round-trip: allowed_origins (one chrome-extension:// entry)
    # would come back as a plain string, which Chrome rejects. Text
    # replacement keeps the document exactly as packaged.
    #
    # %ProgramData% is expanded too. Chrome does expand environment variables
    # in the host path on Windows, but writing the literal path works on every
    # Chromium fork and needs no interpreter behavior to be right.
    $manifestPath = Join-Path $installDir "com.privacyguardrail.secrets.json"
    $manifest = Get-Content $manifestPath -Raw
    $manifest = $manifest.Replace('<EXTENSION_ID>', $ExtensionId)
    $manifest = $manifest.Replace('%ProgramData%', $installDir)
    if ($manifest.Contains('<EXTENSION_ID>') -or $manifest.Contains('%ProgramData%')) {
        Write-Error "Manifest placeholder substitution failed; manifest left unchanged in packaged form."
        exit 1
    }
    # ASCII on purpose: PS 5.1's -Encoding UTF8 writes a BOM, and the manifest
    # content is pure ASCII anyway.
    Set-Content -Path $manifestPath -Value $manifest -Encoding Ascii
    Write-Host "Manifest updated for extension $ExtensionId"

    # 4. Register Native Messaging Host (HKLM - all users)
    $chromeRegPath = "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
    $edgeRegPath   = "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName"

    foreach ($regPath in $chromeRegPath, $edgeRegPath) {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name "(Default)" -Value $manifestPath -Type String -Force
        Write-Host "Registered Native Messaging Host at $regPath"
    }

    # 5. Write detection registry (for Intune detection rule)
    $detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
    if (-not (Test-Path $detectPath)) { New-Item -Path $detectPath -Force | Out-Null }
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsVersion" -Value "1.0.0" -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsPath" -Value (Join-Path $installDir "company-secrets.json") -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "NativeMessagingHostPath" -Value (Join-Path $installDir "CompanySecretsHost.exe") -Type String -Force

    Write-Host "Installation completed successfully"
    exit 0

} catch {
    Write-Error "Installation failed: $_"
    exit 1
}
