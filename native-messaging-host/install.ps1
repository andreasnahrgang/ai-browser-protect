<#
.SYNOPSIS
Installs the Privacy Guardrail Company Secrets native messaging host for
all users of a machine (Intune Win32 app install command).

.DESCRIPTION
Copies the host, verifies and stages the tenant pack, writes the machine-local
native messaging manifest, and registers it for Chrome and Edge under HKLM.

Pack layout (C6):
  packs\<packId>\<version>\company-secrets.json  staged pack
  packs\current.json                            atomic active-version pointer

An upgrade to a new packVersion never overwrites the active pack. It stages the
new version, asks
the host to verify the signature, and only then rewrites current.json. A failed
verification leaves the previous version active. Pass -RollbackPackId and
-RollbackVersion to repoint at an already-installed version.

-ExtensionId is the 32-character Chrome extension ID of the deployed
Privacy Guardrail extension (chrome://extensions with Developer mode
enabled shows it as "ID"). Native messaging only accepts origins listed in
the manifest's allowed_origins, so the ID must be baked into the installed
manifest — the packaged manifest ships with an <EXTENSION_ID> placeholder.
#>

[CmdletBinding(DefaultParameterSetName = "Install")]
param(
    [Parameter(Mandatory = $true, ParameterSetName = "Install")]
    [string]$ExtensionId,

    [Parameter(Mandatory = $true, ParameterSetName = "Rollback")]
    [string]$RollbackPackId,

    [Parameter(Mandatory = $true, ParameterSetName = "Rollback")]
    [string]$RollbackVersion
)

$ErrorActionPreference = "Stop"

$companyName = "PrivacyGuardrail"
$installDir = Join-Path $env:ProgramData $companyName
$hostName = "com.privacyguardrail.secrets"
$packsDir = Join-Path $installDir "packs"
$currentPointerPath = Join-Path $packsDir "current.json"
$legacyRulesPath = Join-Path $installDir "company-secrets.json"
$hostExe = Join-Path $installDir "CompanySecretsHost.exe"

# Language-neutral SIDs: the built-in group names are localized on Windows.
$systemSid = "*S-1-5-18"
$administratorsSid = "*S-1-5-32-544"
$usersSid = "*S-1-5-32-545"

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

function Test-PackIdentity([string]$PackId, [string]$Version) {
    if ($PackId -notmatch '^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$') {
        throw "Pack id is not valid: '$PackId'"
    }
    if ($Version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$') {
        throw "Pack version is not a semantic version: '$Version'"
    }
}

# Restrict ProgramData\PrivacyGuardrail so only SYSTEM and Administrators can
# write; ordinary users keep read/execute so the per-user Chrome process can
# launch the host and read the active pack. /T applies the ACEs to files that
# already exist, and /inheritance:r drops inherited grants (including any
# inherited Users:Modify).
function Set-PrivateGuardrailAcl([string]$Path) {
    & icacls $Path /inheritance:r `
        /grant:r "${systemSid}:(OI)(CI)F" `
        /grant:r "${administratorsSid}:(OI)(CI)F" `
        /grant:r "${usersSid}:(OI)(CI)RX" /T | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "icacls failed for $Path (exit $LASTEXITCODE)"
    }
}

# Verify every staged file against the package manifest before installing.
# This catches a truncated package; it is not a substitute for Intune's package
# signing, because anyone who can rewrite files can rewrite the manifest too.
function Test-PackageChecksums {
    $checksumsPath = Join-Path $PSScriptRoot "checksums.txt"
    if (-not (Test-Path $checksumsPath)) {
        Write-Host "No checksums.txt in the package; skipping the checksum pass"
        return
    }
    $root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\', '/')
    $rootPrefix = $root + [System.IO.Path]::DirectorySeparatorChar
    foreach ($line in Get-Content $checksumsPath) {
        if ($line -notmatch '^([0-9a-fA-F]{64})\s{2}(.+)$') { continue }
        $expected = $Matches[1].ToLowerInvariant()
        $relative = $Matches[2]
        if ([System.IO.Path]::IsPathRooted($relative)) {
            throw "Checksum entry is absolute: $relative"
        }
        $file = [System.IO.Path]::GetFullPath((Join-Path $root $relative))
        if (-not $file.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Checksum entry escapes the package root: $relative"
        }
        if (-not (Test-Path $file)) {
            throw "Package file is missing: $relative"
        }
        $actual = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            throw "Checksum mismatch: $relative"
        }
    }
    Write-Host "Package checksums verified"
}

# The host is the authority on signature and revocation state. Ask it before
# the pointer moves, so an unsigned or tampered upgrade can never become active.
function Invoke-HostVerification([string]$PackPath) {
    & $hostExe -verify $PackPath
    if ($LASTEXITCODE -ne 0) {
        throw "Host rejected the staged pack: $PackPath (exit $LASTEXITCODE)"
    }
}

# Replace current.json atomically: write a sibling temp file, then rename over
# the pointer. Nothing reads a half-written pointer.
function Write-CurrentPackPointer([string]$PackId, [string]$Version) {
    $payload = @{ packId = $PackId; version = $Version } | ConvertTo-Json -Compress
    $temp = Join-Path $packsDir "current.json.tmp"
    Set-Content -Path $temp -Value $payload -Encoding Ascii
    Move-Item -Path $temp -Destination $currentPointerPath -Force
}

function Set-DetectionRegistry(
    [string]$PackPath,
    [string]$PackVersion,
    [string]$SignatureState
) {
    $detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
    if (-not (Test-Path $detectPath)) { New-Item -Path $detectPath -Force | Out-Null }
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsVersion" -Value $PackVersion -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsPath" -Value $PackPath -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsSignatureState" -Value $SignatureState -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "NativeMessagingHostPath" -Value $hostExe -Type String -Force
}

# Chrome extension IDs are exactly 32 characters of a-p. A wrong ID here
# produces a manifest Chrome silently ignores, and the tenant finds out only
# because company secrets never load — so fail loudly at install time.
if ($PSCmdlet.ParameterSetName -eq "Install" -and $ExtensionId -notmatch '^[a-p]{32}$') {
    Write-Error "ExtensionId must be 32 characters from a-p (a Chrome extension ID, see chrome://extensions). Got: '$ExtensionId'"
    exit 1
}

try {
    if ($PSCmdlet.ParameterSetName -eq "Rollback") {
        Test-PackIdentity $RollbackPackId $RollbackVersion
        if (-not (Test-Path $hostExe)) {
            throw "The host is not installed at $hostExe"
        }
        $rollbackPath = Join-Path $packsDir (Join-Path $RollbackPackId $RollbackVersion)
        $rollbackPack = Join-Path $rollbackPath "company-secrets.json"
        if (-not (Test-Path $rollbackPack)) {
            throw "Pack version $RollbackPackId/$RollbackVersion is not staged"
        }
        $rollbackJson = Get-Content -Path $rollbackPack -Raw | ConvertFrom-Json
        if ($rollbackJson.schemaVersion -ne 2) {
            throw "Rollback requires a schema v2 pack; $rollbackPack is legacy"
        }
        if ([string]$rollbackJson.packId -ne $RollbackPackId -or
            [string]$rollbackJson.packVersion -ne $RollbackVersion) {
            throw "Staged pack identity does not match $RollbackPackId/$RollbackVersion"
        }
        Invoke-HostVerification $rollbackPack
        Write-CurrentPackPointer $RollbackPackId $RollbackVersion
        Set-DetectionRegistry $rollbackPack $RollbackVersion "verified"
        Write-Host "Rolled back to $RollbackPackId $RollbackVersion"
        exit 0
    }

    Test-PackageChecksums

    # 1. Create install directories
    foreach ($dir in $installDir, $packsDir) {
        if (-not (Test-Path $dir)) {
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
        }
    }
    # Lock the new tree down before any pack bytes land in it. The final pass
    # below re-applies the ACLs to every copied file.
    Set-PrivateGuardrailAcl $installDir

    # 2. Copy the host and manifest. The pack is staged separately below.
    $files = @("CompanySecretsHost.exe", "com.privacyguardrail.secrets.json")
    foreach ($file in $files) {
        $source = Join-Path $PSScriptRoot $file
        $dest = Join-Path $installDir $file
        Copy-Item -Path $source -Destination $dest -Force
        Write-Host "Copied $file to $dest"
    }

    # 3. Install trusted keys without deleting anything an administrator added.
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

    # 4. Stage the pack, verify it with the host, then switch the pointer.
    $packSource = Join-Path $PSScriptRoot "company-secrets.json"
    if (-not (Test-Path $packSource)) {
        throw "The package has no company-secrets.json"
    }
    $packSignatureSource = [System.IO.Path]::ChangeExtension($packSource, ".sig")
    $packJson = Get-Content -Path $packSource -Raw | ConvertFrom-Json

    if ($packJson.schemaVersion -eq 2) {
        $packId = [string]$packJson.packId
        $packVersion = [string]$packJson.packVersion
        $keyId = [string]$packJson.keyId
        Test-PackIdentity $packId $packVersion
        if (-not (Test-Path $packSignatureSource)) {
            throw "A v2 pack requires company-secrets.sig"
        }
        if (-not (Test-Path (Join-Path $trustedDest "$keyId.pub"))) {
            throw "The pack keyId '$keyId' has no trusted key in $trustedDest"
        }

        $versionDir = Join-Path $packsDir (Join-Path $packId $packVersion)
        New-Item -ItemType Directory -Path $versionDir -Force | Out-Null
        $stagedPack = Join-Path $versionDir "company-secrets.json"
        Copy-Item -Path $packSource -Destination $stagedPack -Force
        Copy-Item -Path $packSignatureSource -Destination (Join-Path $versionDir "company-secrets.sig") -Force

        Invoke-HostVerification $stagedPack
        Write-CurrentPackPointer $packId $packVersion
        # The flat file predates the versioned layout. Remove it only after the
        # pointer is live, so a failed upgrade cannot destroy the active pack.
        if (Test-Path $legacyRulesPath) { Remove-Item -Path $legacyRulesPath -Force }
        if (Test-Path (Join-Path $installDir "company-secrets.sig")) {
            Remove-Item -Path (Join-Path $installDir "company-secrets.sig") -Force
        }
        $activePackPath = $stagedPack
        $signatureState = "verified"
        Write-Host "Activated $packId $packVersion"
    } else {
        # Legacy flat layout: no identity to version. Keep working, but make
        # sure a stale pointer does not shadow the file.
        Copy-Item -Path $packSource -Destination $legacyRulesPath -Force
        if (Test-Path $packSignatureSource) {
            Copy-Item -Path $packSignatureSource -Destination (Join-Path $installDir "company-secrets.sig") -Force
        }
        Invoke-HostVerification $legacyRulesPath
        if (Test-Path $currentPointerPath) { Remove-Item -Path $currentPointerPath -Force }
        $activePackPath = $legacyRulesPath
        $packVersion = "0.0.0"
        $signatureState = "unsigned-legacy"
        Write-Host "Activated the legacy flat rules file"
    }

    # 5. Fix the manifest for this machine by string replacement on the RAW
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

    # 6. Register Native Messaging Host (HKLM - all users)
    $chromeRegPath = "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
    $edgeRegPath   = "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName"

    foreach ($regPath in $chromeRegPath, $edgeRegPath) {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name "(Default)" -Value $manifestPath -Type String -Force
        Write-Host "Registered Native Messaging Host at $regPath"
    }

    # 7. Write detection registry (for Intune detection rule)
    Set-DetectionRegistry $activePackPath $packVersion $signatureState

    # 8. Lock the tree down last, after every file exists. Users keep RX so the
    # per-user host process can read the pack; they cannot write any of it.
    Set-PrivateGuardrailAcl $installDir

    Write-Host "Installation completed successfully"
    exit 0

} catch {
    Write-Error "Installation failed: $_"
    exit 1
}
