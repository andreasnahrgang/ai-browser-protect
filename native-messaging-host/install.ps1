<#
.SYNOPSIS
Installs the Privacy Guardrail Company Secrets Native Messaging Host.

.PARAMETER ExtensionId
The Chrome extension ID (32 characters, a-p). Required.

.PARAMETER EdgeExtensionId
Optional Edge extension ID when it differs from the Chrome ID.

.PARAMETER RulesPath
Path to company-secrets.json. Defaults to the file next to this script.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId,

    [string]$EdgeExtensionId = "",

    [string]$RulesPath = (Join-Path $PSScriptRoot "company-secrets.json")
)

$ErrorActionPreference = "Stop"

$hostName = "com.privacyguardrail.secrets"
$companyName = "PrivacyGuardrail"
$hostVersion = "1.1.0"
$installDir = Join-Path $env:ProgramData $companyName
$backupDir = "$installDir.bak"
$manifestPath = Join-Path $installDir "$hostName.json"
$hostExePath = Join-Path $installDir "CompanySecretsHost.exe"
$installedRulesPath = Join-Path $installDir "company-secrets.json"

function Assert-Administrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw "This installer must run elevated (Run as administrator)."
    }
}

function Stop-RunningHost {
    Get-Process -Name "CompanySecretsHost" -ErrorAction SilentlyContinue |
        Stop-Process -Force -ErrorAction SilentlyContinue
}

function Set-InstallDirectoryAcl {
    param([string]$Path)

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

    Set-InstallDirectoryAcl -Path $installDir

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
