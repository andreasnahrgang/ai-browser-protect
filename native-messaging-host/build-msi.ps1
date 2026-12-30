<#
.SYNOPSIS
Builds the Privacy Guardrail Company Secrets Host MSI from a signed intune
staging directory.

.DESCRIPTION
Fail-closed like build-intune.ps1: the MSI requires a signed schema v2 pack
whose keyId has a staged trusted key. It generates the Chrome native
messaging manifest for one extension id (default: the Enterprise extension),
the packs\ staging with the active.json pointer, a WiX fragment for the trusted
keys, and runs `wix build`. Unsigned local builds stay on the intunewin path.

.PARAMETER Version
Numeric MSI version (x.y.z).

.PARAMETER ExtensionId
Chrome extension id baked into the NMH manifest (32 characters, a-p).

.PARAMETER CwsExtensionId
Optional Chrome Web Store item ID (32 characters, a-p) appended to the NMH
manifest allowed_origins. When empty, PG_CWS_EXTENSION_ID is used if set. The
store assigns this ID after upload; do not guess it.

.PARAMETER StagingDir
The intune staging directory (CompanySecretsSyncTool_<version>) produced by
build-intune.ps1. It must contain CompanySecretsHost.exe, the signed pack,
its signature, and trusted-keys\.

.PARAMETER OutputDir
Output directory for PrivacyGuardrailHost_<version>.msi.

Prerequisite: the WiX toolset CLI (`dotnet tool install --global wix`).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^\d+(\.\d+){0,2}$')]
    [string]$Version,

    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId = "kbjpjdaankeccmhcpkcleimcmhlahhlk",

    [string]$CwsExtensionId = "",

    [string]$StagingDir = "",

    [string]$OutputDir = (Join-Path $PSScriptRoot "dist\msi")
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not $CwsExtensionId -and $env:PG_CWS_EXTENSION_ID) {
    $CwsExtensionId = $env:PG_CWS_EXTENSION_ID
}
if ($CwsExtensionId -and $CwsExtensionId -notmatch '^[a-p]{32}$') {
    throw "CwsExtensionId must be 32 characters a-p."
}

if (-not $StagingDir) {
    $StagingDir = Join-Path $PSScriptRoot "dist\intune\CompanySecretsSyncTool_$Version"
}
if (-not (Test-Path $StagingDir)) {
    throw "Staging directory not found: $StagingDir (run build-intune.ps1 first)."
}

$hostExe = Join-Path $StagingDir "CompanySecretsHost.exe"
$rulesPath = Join-Path $StagingDir "company-secrets.json"
$signaturePath = "$rulesPath.sig"
$trustDir = Join-Path $StagingDir "trusted-keys"

foreach ($required in @($hostExe, $rulesPath, $signaturePath)) {
    if (-not (Test-Path $required)) {
        throw "MSI builds require a signed staging; missing: $required"
    }
}

$pack = $null
try { $pack = Get-Content -Path $rulesPath -Raw | ConvertFrom-Json } catch { }
if (-not $pack -or -not $pack.packId -or -not $pack.keyId) {
    throw "The staged rules are not a signed schema v2 pack (packId/keyId missing). Unsigned builds use the intunewin path."
}
$stagedKey = Join-Path $trustDir "$($pack.keyId).pub"
if (-not (Test-Path $stagedKey)) {
    throw "MSI_KEY_MISSING: trusted-keys\$($pack.keyId).pub is not staged; the host would reject the pack (PACK_KEY_UNKNOWN)."
}

New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$msiStaging = Join-Path $OutputDir "staging"
if (Test-Path $msiStaging) { Remove-Item $msiStaging -Recurse -Force }
$msiPacks = Join-Path $msiStaging "packs"
$msiTrust = Join-Path $msiStaging "trusted-keys"
New-Item -ItemType Directory -Path $msiPacks -Force | Out-Null
New-Item -ItemType Directory -Path $msiTrust -Force | Out-Null

Copy-Item $hostExe (Join-Path $msiStaging "CompanySecretsHost.exe") -Force
Copy-Item $rulesPath (Join-Path $msiStaging "company-secrets.json") -Force
Copy-Item $signaturePath (Join-Path $msiStaging "company-secrets.json.sig") -Force
Copy-Item $rulesPath (Join-Path $msiPacks "company-secrets.json") -Force
Copy-Item $signaturePath (Join-Path $msiPacks "company-secrets.json.sig") -Force

$pointer = @{ pack = "company-secrets.json" } | ConvertTo-Json -Compress
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $msiPacks "active.json"), $pointer, $utf8NoBom)

foreach ($keyFile in Get-ChildItem -Path $trustDir -Filter "*.pub" -File) {
    Copy-Item $keyFile.FullName (Join-Path $msiTrust $keyFile.Name) -Force
}
$revocation = Join-Path $trustDir "revoked.json"
if (Test-Path $revocation) {
    Copy-Item $revocation (Join-Path $msiTrust "revoked.json") -Force
}

# The NMH manifest is static at build time: the local Enterprise id, an optional
# Chrome Web Store item id appended when supplied, and the standard ProgramData
# path (install.ps1 resolves it per install; MSI files cannot).
$manifestPath = Join-Path $env:ProgramData "PrivacyGuardrail\CompanySecretsHost.exe"
$allowedOrigins = @("chrome-extension://$ExtensionId/")
if ($CwsExtensionId -and $allowedOrigins -notcontains "chrome-extension://$CwsExtensionId/") {
    $allowedOrigins += "chrome-extension://$CwsExtensionId/"
}
$manifest = [ordered]@{
    name            = "com.privacyguardrail.secrets"
    description     = "Privacy Guardrail Company Secrets Provider"
    path            = $manifestPath
    type            = "stdio"
    allowed_origins = $allowedOrigins
}
$manifestJson = $manifest | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText((Join-Path $msiStaging "com.privacyguardrail.secrets.json"), $manifestJson, $utf8NoBom)

# WiX fragment for the staged trust root, regenerated per build. The files
# ride in a ComponentGroup that the package references explicitly: WiX links
# fragments only when referenced, and command-line input alone drops them.
# Each component binds to the directory through the Directory attribute and
# carries the directory ACL; a CreateFolder-only component would have no key
# path. The ACL uses the native SDDL form: BA/SY/BU aliases are
# language-independent; util:PermissionEx with a SID string fails at install
# time (LookupAccountName), so it is not used anywhere in this package.
$fragment = New-Object System.Text.StringBuilder
[void]$fragment.AppendLine('<?xml version="1.0" encoding="utf-8"?>')
[void]$fragment.AppendLine('<Wix xmlns="http://wixtoolset.org/schemas/v4/wxs">')
[void]$fragment.AppendLine('  <Fragment>')
[void]$fragment.AppendLine('    <ComponentGroup Id="TrustRootComponents">')
$trustFiles = Get-ChildItem -Path $msiTrust -File
$index = 0
foreach ($file in $trustFiles) {
    $safeId = ($file.BaseName -replace '[^0-9a-zA-Z]', '')
    [void]$fragment.AppendLine("      <Component Id=""TrustRoot.$safeId$index"" Guid=""*"" Directory=""TRUSTEDKEYSDIR"">")
    [void]$fragment.AppendLine("        <File Id=""TrustRootFile.$safeId$index"" Source=""`$(var.StageDir)\trusted-keys\$($file.Name)"" />")
    if ($index -eq 0) {
        # The directory ACL is authored once; a second PermissionEx on the
        # same folder is a duplicate MsiLockPermissionsEx row (WIX0091).
        [void]$fragment.AppendLine('        <CreateFolder>')
        [void]$fragment.AppendLine('          <PermissionEx Sddl="O:SYG:SYD:P(A;OICI;FA;;;BA)(A;OICI;FA;;;SY)(A;OICI;GRGX;;;BU)" />')
        [void]$fragment.AppendLine('        </CreateFolder>')
    }
    [void]$fragment.AppendLine('      </Component>')
    $index++
}
[void]$fragment.AppendLine('    </ComponentGroup>')
[void]$fragment.AppendLine('  </Fragment>')
[void]$fragment.AppendLine('</Wix>')
$fragmentPath = Join-Path $PSScriptRoot "installer\generated-trusted-keys.wxs"
[System.IO.File]::WriteAllText($fragmentPath, $fragment.ToString(), $utf8NoBom)

Write-Host "Building MSI with wix..."
$mainWxs = Join-Path $PSScriptRoot "installer\privacy-guardrail-host.wxs"
$msiPath = Join-Path $OutputDir "PrivacyGuardrailHost_$Version.msi"
& wix build -arch x64 $mainWxs $fragmentPath `
    -d "MsiVersion=$Version" `
    -d "ExtensionId=$ExtensionId" `
    -d "StageDir=$msiStaging" `
    -o $msiPath
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $msiPath)) {
    throw "wix build failed with exit code $LASTEXITCODE"
}

Write-Host "MSI: $msiPath"
exit 0
