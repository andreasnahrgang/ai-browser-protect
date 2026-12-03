<#
.SYNOPSIS
Builds the Company Secrets host and the Intune Win32 package.

Signing is optional for local builds. For a production package set
PG_RULES_SIGNING_KEY (base64 Ed25519 seed) and PG_RULES_PUBLIC_KEY
(base64 public key), or PG_RULES_PUBLIC_KEYS for a comma-separated
rotation key ring. The host then embeds the trusted keys and rejects
unsigned or tampered rules. Policy bundles use PG_POLICY_PUBLIC_KEY or
PG_POLICY_PUBLIC_KEYS with the same key-ring semantics.
#>
[CmdletBinding()]
param(
    [string]$Version = "1.1.0",
    [string]$RulesPath = (Join-Path $PSScriptRoot "company-secrets.json"),
    [string]$OutputDir = (Join-Path $PSScriptRoot "dist\intune"),
    [switch]$SkipIntunePackage,
    [string]$TrustedKeysPath = (Join-Path $PSScriptRoot "trusted-keys")
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path $RulesPath)) {
    throw "Rules file not found: $RulesPath"
}

Write-Host "Running Go tests..."
go test ./...
if ($LASTEXITCODE -ne 0) {
    throw "go test failed"
}

Write-Host "Building CompanySecretsHost.exe..."
$previousGoOS = $env:GOOS
$previousGoArch = $env:GOARCH
$previousCgo = $env:CGO_ENABLED
try {
    $env:GOOS = "windows"
    $env:GOARCH = "amd64"
    $env:CGO_ENABLED = "0"

    $ldflags = "-s -w -X main.hostVersion=$Version"
    if ($env:PG_RULES_PUBLIC_KEY) {
        $ldflags = "$ldflags -X main.rulesPublicKeyBase64=$env:PG_RULES_PUBLIC_KEY"
    }
    if ($env:PG_RULES_PUBLIC_KEYS) {
        $ldflags = "$ldflags -X main.rulesPublicKeysBase64=$env:PG_RULES_PUBLIC_KEYS"
    }
    if ($env:PG_POLICY_PUBLIC_KEY) {
        $ldflags = "$ldflags -X main.policyPublicKeyBase64=$env:PG_POLICY_PUBLIC_KEY"
    }
    if ($env:PG_POLICY_PUBLIC_KEYS) {
        $ldflags = "$ldflags -X main.policyPublicKeysBase64=$env:PG_POLICY_PUBLIC_KEYS"
    }

    go build -ldflags $ldflags -o CompanySecretsHost.exe .
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path "CompanySecretsHost.exe")) {
        throw "go build failed"
    }
}
finally {
    $env:GOOS = $previousGoOS
    $env:GOARCH = $previousGoArch
    $env:CGO_ENABLED = $previousCgo
}

$signaturePath = "$RulesPath.sig"
if ($env:PG_RULES_SIGNING_KEY) {
    Write-Host "Signing rules..."
    go run ./cmd/sign-rules -in $RulesPath -out $signaturePath
    if ($LASTEXITCODE -ne 0) {
        throw "rules signing failed"
    }
}
elseif (Test-Path $signaturePath) {
    Write-Host "Using existing signature: $signaturePath"
}
else {
    Write-Warning "No signing key configured. A production host with an embedded public key will reject these rules."
}

# Fail closed: a staged pack must carry its verifying key, or the installed
# host rejects the pack (PACK_KEY_UNKNOWN). Runs before -SkipIntunePackage so
# verification builds check it too.
$rulesMeta = $null
try { $rulesMeta = Get-Content -Path $RulesPath -Raw | ConvertFrom-Json } catch { }
if ($rulesMeta -and $rulesMeta.keyId) {
    $verifyingKey = Join-Path $TrustedKeysPath "$($rulesMeta.keyId).pub"
    if (-not (Test-Path $verifyingKey)) {
        throw "The rules pack names keyId $($rulesMeta.keyId) but $TrustedKeysPath has no $($rulesMeta.keyId).pub. Stage the tenant public key first."
    }
    Write-Host "Pack keyId $($rulesMeta.keyId) has a matching trusted key."
}

$packageDir = Join-Path $OutputDir "CompanySecretsSyncTool_$Version"
if (Test-Path $packageDir) { Remove-Item -Path $packageDir -Recurse -Force }
New-Item -ItemType Directory -Path $packageDir -Force | Out-Null

Copy-Item "CompanySecretsHost.exe" $packageDir
Copy-Item $RulesPath (Join-Path $packageDir "company-secrets.json")
if (Test-Path $signaturePath) {
    Copy-Item $signaturePath (Join-Path $packageDir "company-secrets.json.sig")
}

# The trust root travels with the package: the installer copies it into
# %ProgramData%\PrivacyGuardrail\trusted-keys\.
if (Test-Path $TrustedKeysPath) {
    $packagedTrustRoot = Join-Path $packageDir "trusted-keys"
    New-Item -ItemType Directory -Path $packagedTrustRoot -Force | Out-Null
    Copy-Item (Join-Path $TrustedKeysPath "*") $packagedTrustRoot -Recurse -Force
    Write-Host "Staged the trusted keys from $TrustedKeysPath."
}
else {
    Write-Warning "No trusted keys at $TrustedKeysPath. The package accepts no signed pack until an operator installs a key."
}

Copy-Item "install.ps1" $packageDir
Copy-Item "install-pack.ps1" $packageDir
Copy-Item "uninstall.ps1" $packageDir
Copy-Item "detection.ps1" $packageDir

if ($SkipIntunePackage) {
    Write-Host "Skipping the .intunewin wrap (verification build); the staged package stays for build-msi.ps1."
    exit 0
}

$utilPath = Join-Path $env:USERPROFILE ".intune\IntuneWinAppUtil.exe"
if (-not (Test-Path $utilPath)) {
    Write-Host "Downloading IntuneWinAppUtil..."
    $url = "https://raw.githubusercontent.com/Microsoft/Microsoft-Win32-Content-Prep-Tool/master/IntuneWinAppUtil.exe"
    New-Item -ItemType Directory -Path (Split-Path $utilPath) -Force | Out-Null
    Invoke-WebRequest -Uri $url -OutFile $utilPath
}

Write-Host "Creating .intunewin package..."
& $utilPath -c $packageDir -s install.ps1 -o $OutputDir -q

# IntuneWinAppUtil names the output after the setup file (install.intunewin),
# not the version. Rename to the versioned name the workflow and release expect.
$intuneOutput = Join-Path $OutputDir "install.intunewin"
$outputFile = Join-Path $OutputDir "CompanySecretsSyncTool_$Version.intunewin"
if (Test-Path $intuneOutput) {
    Move-Item -Path $intuneOutput -Destination $outputFile -Force
}

if (-not (Test-Path $outputFile)) {
    throw "IntuneWinAppUtil did not produce $outputFile. Check the tool output above."
}

Write-Host "Package created: $outputFile"
Write-Host "Install command: powershell.exe -ExecutionPolicy Bypass -File install.ps1 -ExtensionId <id>"
Write-Host "Upload to Intune: Apps > Windows > Add > Windows app (Win32)"
