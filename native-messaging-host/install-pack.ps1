<#
.SYNOPSIS
Installs a signed Company Secrets pack and points the host at it.

.DESCRIPTION
Copies the pack and its detached signature into
%ProgramData%\PrivacyGuardrail\packs\ and writes packs\active.json, the
pointer the host reads ({"pack":"<file name>"}). The signature must sit next
to the pack under the name the host opens: <pack>.sig.

The pack's bytes are not verified here (Windows PowerShell has no Ed25519);
the host verifies the pack when it loads it, and the packaging gate
(scripts/checks/check-company-packs.js) verifies it before release.

Rollback is the same command with the previous pack file: the pointer changes
and the previous pack stays on disk. Removing packs\active.json returns the
host to the flat legacy rules file.

.PARAMETER PackPath
Path to the signed pack JSON. Its .sig must sit next to it.

.PARAMETER PackName
File name inside packs\. Defaults to the pack's own file name. Must be a
bare file name; the host rejects a pointer that names a path.

.PARAMETER InstallDir
Defaults to %ProgramData%\PrivacyGuardrail. Override only for tests or
side-by-side validation.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$PackPath,

    [string]$PackName = "",

    [string]$InstallDir = (Join-Path $env:ProgramData "PrivacyGuardrail")
)

$ErrorActionPreference = "Stop"

function Assert-Administrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw "This installer must run elevated (Run as administrator)."
    }
}

Assert-Administrator

if (-not (Test-Path $PackPath)) {
    throw "Pack not found: $PackPath"
}

$signaturePath = "$PackPath.sig"
if (-not (Test-Path $signaturePath)) {
    throw "Signature not found: $signaturePath. The host rejects a pack without one (PACK_SIGNATURE_MISSING)."
}

# Shape check only: schema v2 with pack identity. The host is the authority.
$pack = Get-Content -Path $PackPath -Raw | ConvertFrom-Json
if (-not $pack.schemaVersion -or $pack.schemaVersion -ne 2) {
    throw "$PackPath is not a schema v2 pack. Legacy rules belong to the flat company-secrets.json path."
}
if (-not $pack.packId) {
    throw "$PackPath declares no packId."
}
if (-not $pack.keyId) {
    throw "$PackPath declares no keyId, so it cannot be a signed pack."
}

# Pre-flight only: warn when the endpoint trust root cannot verify this pack.
# The key may arrive by separate distribution; the host is the authority.
$expectedKey = Join-Path (Join-Path $InstallDir "trusted-keys") "$($pack.keyId).pub"
if (-not (Test-Path $expectedKey)) {
    Write-Warning "No trusted key for keyId $($pack.keyId) in $(Join-Path $InstallDir 'trusted-keys'); the host will reject this pack (PACK_KEY_UNKNOWN). Install the key first."
}

if (-not $PackName) {
    $PackName = Split-Path -Path $PackPath -Leaf
}
if ([System.IO.Path]::GetFileName($PackName) -ne $PackName) {
    throw "PackName must be a bare file name; the host rejects a pointer that names a path."
}

$packsDir = Join-Path $InstallDir "packs"
if (-not (Test-Path $packsDir)) {
    New-Item -ItemType Directory -Path $packsDir -Force | Out-Null
}

Copy-Item -Path $PackPath -Destination (Join-Path $packsDir $PackName) -Force
Copy-Item -Path $signaturePath -Destination (Join-Path $packsDir "$PackName.sig") -Force

$pointer = @{ pack = $PackName } | ConvertTo-Json -Compress
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $packsDir "active.json"), $pointer, $utf8NoBom)

# Same ACL model as the trust root: Administrators and SYSTEM keep full
# control, Users read and execute. A user must not be able to swap the active
# pack or its signature.
$packsAclArgs = @($packsDir, "/inheritance:r", "/grant:r") + @(
    "*S-1-5-32-544:(OI)(CI)F",
    "*S-1-5-18:(OI)(CI)F",
    "*S-1-5-32-545:(OI)(CI)RX"
)
& icacls.exe @packsAclArgs | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "icacls failed on the packs directory (exit $LASTEXITCODE)"
}

Write-Host "Installed pack $PackName (packId $($pack.packId), version $($pack.packVersion)) into $packsDir."
Write-Host "The host serves it on the next GET_RULES request."
Write-Host "Rollback: rerun with the previous pack file, or remove packs\active.json to fall back to the flat rules file."
