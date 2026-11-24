<#
.SYNOPSIS
Intune Win32 app detection script for the Company Secrets native host.

.DESCRIPTION
Returns 0 only when the install is complete and the active pack still verifies:

- the detection registry values exist and match the active pack;
- current.json (or the legacy flat file) resolves to a readable pack;
- a v2 pack's version matches its pointer directory, its detached Ed25519
  signature decodes to 64 bytes, its keyId has a trusted public key, and the
  registry says the installer verified it;
- the host itself re-verifies the signature (`CompanySecretsHost.exe -verify`).

Anything else exits 1, so Intune reports the app as not detected rather than
leaving a broken or tampered deployment looking healthy.
#>

$ErrorActionPreference = "Stop"

function Exit-NotDetected([string]$Reason) {
    Write-Output "NOT_DETECTED: $Reason"
    exit 1
}

$detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
$requiredValues = @(
    "CompanySecretsPath",
    "CompanySecretsVersion",
    "CompanySecretsSignatureState",
    "NativeMessagingHostPath"
)

if (-not (Test-Path $detectPath)) {
    Exit-NotDetected "detection registry key is missing"
}
$values = Get-ItemProperty -Path $detectPath -ErrorAction Stop
foreach ($name in $requiredValues) {
    if ($null -eq $values.$name -or [string]::IsNullOrWhiteSpace([string]$values.$name)) {
        Exit-NotDetected "registry value $name is missing"
    }
}

$installDir = Join-Path $env:ProgramData "PrivacyGuardrail"
$pointerPath = Join-Path (Join-Path $installDir "packs") "current.json"

if (Test-Path $pointerPath) {
    try {
        $pointer = Get-Content -Path $pointerPath -Raw | ConvertFrom-Json
    } catch {
        Exit-NotDetected "current.json is malformed"
    }
    $packId = [string]$pointer.packId
    $packVersion = [string]$pointer.version
    if ($packId -notmatch '^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$') {
        Exit-NotDetected "current.json has an invalid pack id"
    }
    if ($packVersion -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$') {
        Exit-NotDetected "current.json has an invalid version"
    }
    $packPath = Join-Path $installDir "packs\$packId\$packVersion\company-secrets.json"
} else {
    # Pre-C6 flat layout. Treated as legacy by the host; keep it detectable so
    # an upgrade can still run.
    $packPath = Join-Path $installDir "company-secrets.json"
    $packVersion = "0.0.0"
}

if (-not (Test-Path $packPath)) {
    Exit-NotDetected "active pack file is missing: $packPath"
}
if (-not (Test-Path ([string]$values.NativeMessagingHostPath))) {
    Exit-NotDetected "host executable is missing"
}

try {
    $pack = Get-Content -Path $packPath -Raw | ConvertFrom-Json
} catch {
    Exit-NotDetected "active pack is not valid JSON"
}

if ($pack.schemaVersion -eq 2) {
    if ([string]$pack.packVersion -ne $packVersion) {
        Exit-NotDetected "pointer version does not match the pack file"
    }
    $signaturePath = [System.IO.Path]::ChangeExtension($packPath, ".sig")
    if (-not (Test-Path $signaturePath)) {
        Exit-NotDetected "detached pack signature is missing"
    }
    try {
        $signature = [Convert]::FromBase64String((Get-Content -Path $signaturePath -Raw).Trim())
    } catch {
        Exit-NotDetected "detached pack signature is not base64"
    }
    if ($signature.Length -ne 64) {
        Exit-NotDetected "detached pack signature is not an Ed25519 value"
    }
    $keyPath = Join-Path $installDir "trusted-keys\$($pack.keyId).pub"
    if (-not (Test-Path $keyPath)) {
        Exit-NotDetected "pack keyId has no trusted public key"
    }
    if ([string]$values.CompanySecretsSignatureState -ne "verified") {
        Exit-NotDetected "registry does not report a verified signature"
    }
} elseif ($null -ne $pack.schemaVersion) {
    Exit-NotDetected "active pack declares an unsupported schema version"
} else {
    # A flat rules file predates the pack contract. It remains detectable so an
    # upgrade can run, but only under the explicit unsigned-legacy state.
    if ([string]$values.CompanySecretsSignatureState -ne "unsigned-legacy") {
        Exit-NotDetected "legacy pack is not in the unsigned-legacy state"
    }
}

# Registry must describe the pack that is actually active.
if ([string]$values.CompanySecretsPath -ne $packPath) {
    Exit-NotDetected "registry pack path does not match the active pack"
}
if ([string]$values.CompanySecretsVersion -ne $packVersion) {
    Exit-NotDetected "registry pack version does not match the active pack"
}

# Structural checks only prove shape. Let the host perform the Ed25519
# verification before reporting the app healthy.
& ([string]$values.NativeMessagingHostPath) -verify $packPath
if ($LASTEXITCODE -ne 0) {
    Exit-NotDetected "host verification failed with exit code $LASTEXITCODE"
}

Write-Output "DETECTED: $packPath"
exit 0
