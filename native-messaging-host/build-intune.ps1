<#
.SYNOPSIS
Builds the Company Secrets native messaging host and stages an Intune
Win32 package directory, optionally wrapping it into a .intunewin file.

.DESCRIPTION
Stages CompanySecretsHost.exe, the native messaging manifest, the tenant
rules file and the install scripts into
dist\intune\CompanySecretsSyncTool_<Version>\ and — when the Microsoft Win32
Content Prep Tool is available — wraps that directory into
CompanySecretsSyncTool_<Version>.intunewin.

IntuneWinAppUtil.exe cannot be downloaded programmatically: Microsoft's
official link (https://go.microsoft.com/fwlink/?linkid=2065730) now points at
the GitHub repository, whose releases ship source but no binary assets.
Pass -IntuneWinAppUtilPath pointing at a locally extracted
IntuneWinAppUtil.exe, or pass -SkipWrap to only stage the package directory
(CI does this; an operator with the tool runs the wrap locally).
#>

param(
    [string]$Version = "1.0.0",
    [string]$RulesPath = ".\company-secrets.json",
    [string]$OutputDir = ".\dist\intune",
    [string]$IntuneWinAppUtilPath = "",
    [switch]$SkipWrap
)

$ErrorActionPreference = "Stop"

# 1. Build Native Messaging Host (Go, cross-compiled for Windows x64).
Write-Host "Building Native Messaging Host..."
Set-Location $PSScriptRoot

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

# 3. Copy files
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
Write-Host "Staged package directory: $packageDir"

# 4. Create .intunewin (requires the Microsoft Win32 Content Prep Tool).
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
