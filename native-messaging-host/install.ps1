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

# The host trusts only Ed25519 PKIX public keys. Validate the file shape here so
# a truncated or wrong-algorithm key fails at install time instead of turning
# every pack into "signature invalid" on the endpoint.
function Test-Ed25519PublicKey([string]$Path) {
    $text = Get-Content -Path $Path -Raw
    $match = [regex]::Match($text, '(?s)-----BEGIN PUBLIC KEY-----(.*?)-----END PUBLIC KEY-----')
    if (-not $match.Success) {
        throw "Trusted key $Path is not a PEM PUBLIC KEY block."
    }
    $bytes = [Convert]::FromBase64String(($match.Groups[1].Value -replace '\s', ''))
    # Ed25519 SubjectPublicKeyInfo prefix: SEQUENCE(42) / AlgorithmIdentifier
    # (1.3.101.112) / BIT STRING(33), followed by the 32-byte key.
    $prefix = [byte[]](0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00)
    if ($bytes.Length -ne 44) {
        throw "Trusted key $Path is not a 44-byte Ed25519 SPKI value."
    }
    for ($i = 0; $i -lt $prefix.Length; $i++) {
        if ($bytes[$i] -ne $prefix[$i]) {
            throw "Trusted key $Path is not an Ed25519 key."
        }
    }
}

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

    # The detached signature is optional: a legacy rules file is accepted as
    # unsigned-legacy, while a v2 pack without its .sig is rejected by the host.
    $signatureSource = Join-Path $PSScriptRoot "company-secrets.sig"
    if (Test-Path $signatureSource) {
        Copy-Item -Path $signatureSource -Destination (Join-Path $installDir "company-secrets.sig") -Force
        Write-Host "Copied company-secrets.sig to $installDir"
    }

    # 2b. Install trusted keys without deleting anything an administrator added.
    # A missing default key on upgrade is filled in; an existing key with the
    # same name is left untouched so an administrator can pin a replacement.
    $trustedSource = Join-Path $PSScriptRoot "trusted-keys"
    $trustedDest = Join-Path $installDir "trusted-keys"
    if (Test-Path $trustedSource) {
        if (-not (Test-Path $trustedDest)) {
            New-Item -ItemType Directory -Path $trustedDest -Force | Out-Null
        }
        Get-ChildItem -Path $trustedSource -Filter "*.pub" -File | ForEach-Object {
            Test-Ed25519PublicKey $_.FullName
            $dest = Join-Path $trustedDest $_.Name
            if (-not (Test-Path $dest)) {
                Copy-Item -Path $_.FullName -Destination $dest
                Write-Host "Installed trusted key $($_.Name)"
            } else {
                Write-Host "Preserved existing trusted key $($_.Name)"
            }
        }
    }

    # A revocation list is administrator-owned. Install the packaged default
    # only when none exists; never overwrite local revocations.
    $revocationsSource = Join-Path $trustedSource "revoked.json"
    if ((Test-Path $revocationsSource) -and -not (Test-Path (Join-Path $trustedDest "revoked.json"))) {
        Copy-Item -Path $revocationsSource -Destination (Join-Path $trustedDest "revoked.json")
        Write-Host "Installed the default revocation list"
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
