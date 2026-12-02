<#
.SYNOPSIS
Installs the Privacy Guardrail Company Secrets Native Messaging Host.

.PARAMETER ExtensionId
The Chrome extension ID (32 characters, a-p). Required.

.PARAMETER EdgeExtensionId
Optional Edge extension ID when it differs from the Chrome ID.

.PARAMETER RulesPath
Path to company-secrets.json. Defaults to the file next to this script.
When this file is a signed schema v2 pack (packId and keyId, with a .sig
next to it), it is additionally staged under packs\ with an active.json
pointer; the flat copy stays as the legacy fallback.

.PARAMETER RulesServiceAccount
Optional dedicated service/automation account that may update the installed
rules file. It gets read/execute on the install directory and modify rights on
company-secrets.json and its signature only. It never gets write access to the
host executable or the manifest. Broad principals (Everyone, Users,
Authenticated Users, Interactive, Administrators, SYSTEM) are rejected.

.PARAMETER InstallDir
Install directory. Defaults to %ProgramData%\PrivacyGuardrail. Override only
for tests or side-by-side validation.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId,

    [string]$EdgeExtensionId = "",

    [string]$RulesPath = (Join-Path $PSScriptRoot "company-secrets.json"),

    [string]$RulesServiceAccount = "",

    [string]$InstallDir = (Join-Path $env:ProgramData "PrivacyGuardrail"),

    [string]$TrustedKeysPath = (Join-Path $PSScriptRoot "trusted-keys")
)

$ErrorActionPreference = "Stop"

$hostName = "com.privacyguardrail.secrets"
$companyName = "PrivacyGuardrail"
$hostVersion = "1.1.0"
$installDir = $InstallDir
$backupDir = "$installDir.bak"
$manifestPath = Join-Path $installDir "$hostName.json"
$hostExePath = Join-Path $installDir "CompanySecretsHost.exe"
$installedRulesPath = Join-Path $installDir "company-secrets.json"
$installedTrustRoot = Join-Path $installDir "trusted-keys"

function Assert-Administrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw "This installer must run elevated (Run as administrator)."
    }
}

function Test-Ed25519PublicKey {
    # A public key file is a PEM SubjectPublicKeyInfo holding an Ed25519 key.
    # Windows PowerShell has no Ed25519 API, so the shape is checked on the
    # DER: the AlgorithmIdentifier of an Ed25519 key is the fixed prefix
    # 30 2a 30 05 06 03 2b 65 70, and the whole structure is 44 bytes.
    param([string]$Path)

    $lines = Get-Content -Path $Path
    $body = ($lines | Where-Object { $_ -notmatch '^-----' }) -join ""
    if ([string]::IsNullOrWhiteSpace($body)) {
        throw "Trusted key $Path has no key body."
    }

    try {
        $der = [Convert]::FromBase64String($body)
    }
    catch {
        throw "Trusted key $Path is not valid base64."
    }

    if ($der.Length -ne 44) {
        throw "Trusted key $Path is $($der.Length) bytes, an Ed25519 SubjectPublicKeyInfo is 44."
    }

    $expected = [byte[]](0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70)
    for ($index = 0; $index -lt $expected.Length; $index++) {
        if ($der[$index] -ne $expected[$index]) {
            throw "Trusted key $Path is not an Ed25519 key."
        }
    }
}

function Install-TrustedKeys {
    # The trust root holds the keys the host will accept. Key files belong to
    # the operator: a key already present is kept, so an upgrade of the host
    # never drops the key the tenant signed its packs with.
    #
    # The revocation list is the opposite: it ships with the package and must
    # be replaceable, or a revoked key stays trusted after an upgrade.
    param(
        [string]$SourceDir,
        [string]$TargetDir,
        [string]$ServiceAccountSid
    )

    if (-not (Test-Path $SourceDir)) {
        Write-Warning "No trusted keys directory at $SourceDir. The host accepts no signed pack until one is installed."
        return
    }

    if (-not (Test-Path $TargetDir)) {
        New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    }

    $installed = 0
    foreach ($keyFile in Get-ChildItem -Path $SourceDir -Filter "*.pub" -File) {
        Test-Ed25519PublicKey -Path $keyFile.FullName
        $target = Join-Path $TargetDir $keyFile.Name
        if (Test-Path $target) {
            Write-Host "Kept the existing trusted key $($keyFile.Name)."
            continue
        }
        Copy-Item -Path $keyFile.FullName -Destination $target -Force
        $installed++
    }

    $revocationSource = Join-Path $SourceDir "revoked.json"
    if (Test-Path $revocationSource) {
        Copy-Item -Path $revocationSource -Destination (Join-Path $TargetDir "revoked.json") -Force
        Write-Host "Installed the revocation list."
    }

    if ($installed -gt 0) {
        Write-Host "Installed $installed trusted key(s)."
    }

    # The trust root is read by the host, never written by it. Administrators
    # and SYSTEM keep full control; the publisher reads it.
    $trustAclArgs = @($TargetDir, "/inheritance:r", "/grant:r") + @(
        "*S-1-5-32-544:(OI)(CI)F",
        "*S-1-5-18:(OI)(CI)F",
        "*S-1-5-32-545:(OI)(CI)RX"
    )
    & icacls.exe @trustAclArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "icacls failed on the trusted keys directory (exit $LASTEXITCODE)"
    }

    if ($ServiceAccountSid) {
        & icacls.exe $TargetDir "/grant:r" "*${ServiceAccountSid}:(OI)(CI)RX" | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "icacls failed to grant service-account read access to the trusted keys (exit $LASTEXITCODE)"
        }
    }
}

function Stop-RunningHost {
    Get-Process -Name "CompanySecretsHost" -ErrorAction SilentlyContinue |
        Stop-Process -Force -ErrorAction SilentlyContinue
}

function Set-InstallDirectoryAcl {
    param(
        [string]$Path,
        [string]$RulesPath,
        [string]$SignaturePath,
        [string]$ServiceAccountSid
    )

    # Language-independent SIDs: Administrators, SYSTEM, Users.
    $aclArgs = @($Path, "/inheritance:r", "/grant:r") + @(
        "*S-1-5-32-544:(OI)(CI)F",
        "*S-1-5-18:(OI)(CI)F",
        "*S-1-5-32-545:(OI)(CI)RX"
    )

    & icacls.exe @aclArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "icacls failed with exit code $LASTEXITCODE"
    }

    if ($ServiceAccountSid) {
        # Least privilege: the publisher may read and traverse the install
        # directory, and may modify only the rules and signature files.
        & icacls.exe $Path "/grant:r" "*${ServiceAccountSid}:(OI)(CI)RX" | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "icacls failed to grant service-account read access (exit $LASTEXITCODE)"
        }

        $writableFiles = @($RulesPath)
        if (Test-Path $SignaturePath) { $writableFiles += $SignaturePath }
        foreach ($file in $writableFiles) {
            & icacls.exe $file "/grant:r" "*${ServiceAccountSid}:M" | Out-Null
            if ($LASTEXITCODE -ne 0) {
                throw "icacls failed to grant service-account write access (exit $LASTEXITCODE)"
            }
        }
    }
}

function Resolve-RulesServiceAccountSid {
    param([string]$Account)

    if (-not $Account) { return "" }

    try {
        $sid = (New-Object System.Security.Principal.NTAccount($Account)).Translate(
            [System.Security.Principal.SecurityIdentifier]
        ).Value
    } catch {
        throw "Cannot resolve RulesServiceAccount '$Account' to a SID."
    }

    # Reject principals that would widen write access beyond one dedicated
    # identity. Read-only Users access is already part of the base ACL.
    # LOCAL SERVICE (S-1-5-19) and NETWORK SERVICE (S-1-5-20) stay allowed.
    $rejected = @(
        "S-1-1-0",      # Everyone
        "S-1-5-4",      # Interactive
        "S-1-5-11",     # Authenticated Users
        "S-1-5-18",     # SYSTEM
        "S-1-5-32-544", # Administrators
        "S-1-5-32-545", # Users
        "S-1-5-32-546"  # Guests
    )

    if ($rejected -contains $sid) {
        throw "RulesServiceAccount '$Account' ($sid) is too broad for rule publishing."
    }

    return $sid
}

$registryKeys = @(
    "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome Beta\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome Dev\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Google\Chrome SxS\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge Beta\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Microsoft\Edge Dev\NativeMessagingHosts\$hostName",
    "HKLM:\SOFTWARE\Chromium\NativeMessagingHosts\$hostName"
)

Assert-Administrator

if (-not (Test-Path $RulesPath)) {
    throw "Rules file not found: $RulesPath"
}

if ($EdgeExtensionId -and $EdgeExtensionId -notmatch '^[a-p]{32}$') {
    throw "EdgeExtensionId must be 32 characters a-p."
}

$rulesServiceAccountSid = Resolve-RulesServiceAccountSid -Account $RulesServiceAccount

$createdKeys = @()
$installDirExisted = Test-Path $installDir

try {
    Stop-RunningHost

    if ($installDirExisted) {
        if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }
        Copy-Item -Path $installDir -Destination $backupDir -Recurse -Force
    }

    if (-not (Test-Path $installDir)) {
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
    }

    $sourceExe = Join-Path $PSScriptRoot "CompanySecretsHost.exe"
    if (-not (Test-Path $sourceExe)) {
        throw "CompanySecretsHost.exe not found next to install.ps1"
    }
    Copy-Item -Path $sourceExe -Destination $hostExePath -Force
    Copy-Item -Path $RulesPath -Destination $installedRulesPath -Force

    $signatureSource = "$RulesPath.sig"
    if (Test-Path $signatureSource) {
        Copy-Item -Path $signatureSource -Destination "$installedRulesPath.sig" -Force
    } else {
        Write-Warning "No signature file found at $signatureSource. Signed builds reject these rules."
    }

    Install-TrustedKeys -SourceDir $TrustedKeysPath -TargetDir $installedTrustRoot `
        -ServiceAccountSid $rulesServiceAccountSid

    # A RulesPath that is itself a signed pack is also staged in the layout
    # the host prefers: the flat copy stays as the legacy fallback and
    # packs\active.json points at the pack. Legacy bundles are unchanged.
    $rulesMeta = $null
    try { $rulesMeta = Get-Content -Path $RulesPath -Raw | ConvertFrom-Json } catch { }
    if ($rulesMeta -and $rulesMeta.packId -and $rulesMeta.keyId -and (Test-Path "$RulesPath.sig")) {
        $packInstaller = Join-Path $PSScriptRoot "install-pack.ps1"
        if (Test-Path $packInstaller) {
            & $packInstaller -PackPath $RulesPath -InstallDir $installDir
        } else {
            Write-Warning "RulesPath is a signed pack but install-pack.ps1 is missing; only the legacy flat file was installed."
        }
    }

    $allowedOrigins = @("chrome-extension://$ExtensionId/")
    if ($EdgeExtensionId -and $EdgeExtensionId -ne $ExtensionId) {
        $allowedOrigins += "chrome-extension://$EdgeExtensionId/"
    }

    $manifest = [ordered]@{
        name            = $hostName
        description     = "Privacy Guardrail Company Secrets Provider"
        path            = $hostExePath
        type            = "stdio"
        allowed_origins = $allowedOrigins
    }
    $manifestJson = $manifest | ConvertTo-Json -Depth 4
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($manifestPath, $manifestJson, $utf8NoBom)

    Set-InstallDirectoryAcl -Path $installDir -RulesPath $installedRulesPath `
        -SignaturePath "$installedRulesPath.sig" -ServiceAccountSid $rulesServiceAccountSid

    foreach ($key in $registryKeys) {
        $existed = Test-Path $key
        New-Item -Path $key -Force | Out-Null
        Set-Item -Path $key -Value $manifestPath
        if (-not $existed) { $createdKeys += $key }
    }

    $detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
    $detectExisted = Test-Path $detectPath
    New-Item -Path $detectPath -Force | Out-Null
    if (-not $detectExisted) { $createdKeys += $detectPath }

    Set-ItemProperty -Path $detectPath -Name "CompanySecretsVersion" -Value $hostVersion -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsPath" -Value $installedRulesPath -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "NativeMessagingHostPath" -Value $hostExePath -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "ExtensionId" -Value $ExtensionId -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "RulesServiceAccount" -Value $RulesServiceAccount -Type String -Force

    if (Test-Path $backupDir) { Remove-Item -Path $backupDir -Recurse -Force }

    Write-Host "Installed $hostName $hostVersion for chrome-extension://$ExtensionId/"
    exit 0
}
catch {
    foreach ($key in $createdKeys) {
        Remove-Item -Path $key -Recurse -Force -ErrorAction SilentlyContinue
    }
    if ($installDirExisted -and (Test-Path $backupDir)) {
        Remove-Item -Path $installDir -Recurse -Force -ErrorAction SilentlyContinue
        Move-Item -Path $backupDir -Destination $installDir -Force
    } elseif (-not $installDirExisted) {
        Remove-Item -Path $installDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Error "Installation failed: $_"
    exit 1
}
