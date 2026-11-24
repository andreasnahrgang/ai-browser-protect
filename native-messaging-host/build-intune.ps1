<#
.SYNOPSIS
Builds the Company Secrets native messaging host and stages an Intune
Win32 package directory, optionally wrapping it into a .intunewin file.

.DESCRIPTION
Stages CompanySecretsHost.exe, the native messaging manifest, the selected
tenant pack (default: the starter pack), the starter pack for reference, the
pack JSON schema, trusted keys, the optional revocation list, install/uninstall/
detection scripts, and a SHA-256 checksums manifest into
dist\intune\CompanySecretsSyncTool_<Version>\ — then, when the Microsoft Win32
Content Prep Tool is available, wraps that directory into
CompanySecretsSyncTool_<Version>.intunewin.

The staged package is verified with the built host (`-verify`) before wrapping,
so a package that would fail signature verification on the endpoint fails the
build instead.

IntuneWinAppUtil.exe cannot be downloaded programmatically: Microsoft's
official link (https://go.microsoft.com/fwlink/?linkid=2065730) now points at
the GitHub repository, whose releases ship source but no binary assets.
Pass -IntuneWinAppUtilPath pointing at a locally extracted
IntuneWinAppUtil.exe, or pass -SkipWrap to only stage the package directory
(CI does this; an operator with the tool runs the wrap locally).
#>

param(
    [string]$Version = "1.0.0",
    [string]$RulesPath = "..\packs\starter\company-secrets.json",
    [string]$OutputDir = ".\dist\intune",
    [string]$IntuneWinAppUtilPath = "",
    [switch]$SkipWrap
)

$ErrorActionPreference = "Stop"

# 1. Build Native Messaging Host (Go, cross-compiled for Windows x64).
Write-Host "Building Native Messaging Host..."
Set-Location $PSScriptRoot

# Callers pass the rules file either relative to this directory (the default)
# or relative to the repository root (the Intune workflow input). Resolve both
# so a manual dispatch does not silently fail on a doubled path.
if (-not [System.IO.Path]::IsPathRooted($RulesPath)) {
    $localCandidate = Join-Path $PSScriptRoot $RulesPath
    $repoCandidate = Join-Path (Split-Path $PSScriptRoot -Parent) $RulesPath
    if (-not (Test-Path $localCandidate) -and (Test-Path $repoCandidate)) {
        $localCandidate = $repoCandidate
    }
    $RulesPath = $localCandidate
}
if (-not (Test-Path $RulesPath)) {
    Write-Error "Rules file not found: $RulesPath"
    exit 1
}

# Bash-style 'GOOS=windows GOARCH=amd64 go build' is not PowerShell. The
# environment must be set through $env: (and cleaned up, so a later
# same-arch build in the same shell is not surprised).
$env:GOOS = "windows"
$env:GOARCH = "amd64"
try {
    go build -trimpath -ldflags "-s -w" -o CompanySecretsHost.exe .
} finally {
    Remove-Item Env:GOOS -ErrorAction SilentlyContinue
    Remove-Item Env:GOARCH -ErrorAction SilentlyContinue
}
if ($LASTEXITCODE -ne 0 -or -not (Test-Path "CompanySecretsHost.exe")) {
    Write-Error "Failed to build CompanySecretsHost.exe (go build exit code: $LASTEXITCODE)"
    exit 1
}

# 2. Prepare package directory. Branch/tag names can contain characters that
# are illegal in file paths, so keep only a safe charset.
$safeVersion = $Version -replace '[^A-Za-z0-9._-]', '-'
$packageDir = Join-Path $OutputDir "CompanySecretsSyncTool_$safeVersion"
if (Test-Path $packageDir) { Remove-Item $packageDir -Recurse -Force }
New-Item -ItemType Directory -Path $packageDir -Force | Out-Null
# Resolve once: checksum entries are built by trimming this prefix from
# FullName, which is always absolute.
$packageDir = [System.IO.Path]::GetFullPath($packageDir)

# 3. Copy runtime files and scripts.
Copy-Item "CompanySecretsHost.exe" $packageDir
Copy-Item "com.privacyguardrail.secrets.json" $packageDir
Copy-Item $RulesPath (Join-Path $packageDir "company-secrets.json")
Copy-Item "install.ps1" $packageDir
Copy-Item "uninstall.ps1" $packageDir
Copy-Item "detection.ps1" $packageDir

# The detached signature lives next to the pack. A legacy rules file has none;
# a v2 pack without one is rejected by the host at load time.
$signaturePath = [System.IO.Path]::ChangeExtension($RulesPath, ".sig")
if (Test-Path $signaturePath) {
    Copy-Item $signaturePath (Join-Path $packageDir "company-secrets.sig")
    Write-Host "Staged pack signature from $signaturePath"
}

# Trusted keys and the optional revocation list travel with the installer.
# install.ps1 preserves anything already on the endpoint.
if (Test-Path "trusted-keys") {
    Copy-Item "trusted-keys" (Join-Path $packageDir "trusted-keys") -Recurse
    Write-Host "Staged trusted-keys directory"
}

# Schema for administrators and auditors; the extension validates packs against
# the same contract, but shipping it makes the package self-describing.
$schemaPath = "..\packs\schema\company-secrets.schema.json"
if (Test-Path $schemaPath) {
    Copy-Item $schemaPath (Join-Path $packageDir "company-secrets.schema.json")
    Write-Host "Staged pack JSON schema"
} else {
    Write-Error "Pack schema not found at $schemaPath"
    exit 1
}

# The starter pack is the documented reference and the default managed policy.
# Stage it even when a tenant pack is selected, so an administrator can compare
# or roll back to it after the package is deployed.
$starterPath = "..\packs\starter\company-secrets.json"
if (Test-Path $starterPath) {
    $starterDir = Join-Path $packageDir "starter"
    New-Item -ItemType Directory -Path $starterDir -Force | Out-Null
    Copy-Item $starterPath (Join-Path $starterDir "company-secrets.json")
    $starterSignature = [System.IO.Path]::ChangeExtension($starterPath, ".sig")
    if (Test-Path $starterSignature) {
        Copy-Item $starterSignature (Join-Path $starterDir "company-secrets.sig")
    }
    Write-Host "Staged the starter pack reference"
} else {
    Write-Error "Starter pack not found at $starterPath"
    exit 1
}

# 4. Verify the staged pack with the built host. It must read the staged trust
# root, not whatever happens to be installed on the build machine, so point the
# documented override at the package.
$stagedPack = Join-Path $packageDir "company-secrets.json"
$stagedKeys = Join-Path $packageDir "trusted-keys"
$previousTrust = $env:PRIVACY_GUARDRAIL_TRUSTED_KEYS
$env:PRIVACY_GUARDRAIL_TRUSTED_KEYS = $stagedKeys
try {
    & (Join-Path $packageDir "CompanySecretsHost.exe") -verify $stagedPack
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Staged pack failed host verification (exit code: $LASTEXITCODE)"
        exit 1
    }
} finally {
    if ($null -eq $previousTrust) {
        Remove-Item Env:PRIVACY_GUARDRAIL_TRUSTED_KEYS -ErrorAction SilentlyContinue
    } else {
        $env:PRIVACY_GUARDRAIL_TRUSTED_KEYS = $previousTrust
    }
}
Write-Host "Staged pack verified by the host"

# 5. Write the checksums manifest last, covering every other staged file.
$checksumLines = Get-ChildItem -Path $packageDir -Recurse -File |
    Where-Object { $_.Name -ne "checksums.txt" } |
    Sort-Object FullName |
    ForEach-Object {
        $relative = $_.FullName.Substring($packageDir.Length).TrimStart('\', '/')
        $hash = (Get-FileHash -Algorithm SHA256 -Path $_.FullName).Hash.ToLowerInvariant()
        "$hash  $relative"
    }
# ASCII keeps PS 5.1 from writing a BOM that would corrupt the first hash line.
Set-Content -Path (Join-Path $packageDir "checksums.txt") -Value $checksumLines -Encoding Ascii
Write-Host "Staged checksums.txt ($($checksumLines.Count) files)"

Write-Host "Staged package directory: $packageDir"

# 6. Create .intunewin (requires the Microsoft Win32 Content Prep Tool).
if ($SkipWrap) {
    Write-Host "-SkipWrap set: package directory staged without .intunewin wrap."
    exit 0
}

if (-not $IntuneWinAppUtilPath) {
    Write-Error @"
IntuneWinAppUtil.exe is required to wrap the staged package. Microsoft no
longer distributes a ready-made binary download: the official link
(https://go.microsoft.com/fwlink/?linkid=2065730) leads to
https://github.com/Microsoft/Microsoft-Win32-Content-Prep-Tool, whose
releases contain source only. Obtain/extract the tool, then re-run with:

    -IntuneWinAppUtilPath <path-to-IntuneWinAppUtil.exe>

(Or pass -SkipWrap to only stage the package directory.)
"@
    exit 1
}
if (-not (Test-Path $IntuneWinAppUtilPath)) {
    Write-Error "IntuneWinAppUtilPath does not exist: $IntuneWinAppUtilPath"
    exit 1
}

Write-Host "Creating .intunewin package..."
& $IntuneWinAppUtilPath -c $packageDir -s install.ps1 -o $OutputDir -q
if ($LASTEXITCODE -ne 0) {
    Write-Error "IntuneWinAppUtil failed (exit code: $LASTEXITCODE)"
    exit 1
}

$outputFile = Join-Path $OutputDir "CompanySecretsSyncTool_$safeVersion.intunewin"
Write-Host "Package created: $outputFile"
Write-Host "Upload to Intune: Apps > Windows > Add > Windows app (Win32)"
