<#
.SYNOPSIS
Windows integration test for install.ps1 / uninstall.ps1.
Run on a disposable Windows machine or CI runner as administrator.
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
)

$ErrorActionPreference = "Stop"
$hostName = "com.privacyguardrail.secrets"
$installDir = Join-Path $env:ProgramData "PrivacyGuardrail"
$manifestPath = Join-Path $installDir "$hostName.json"
$hostExePath = Join-Path $installDir "CompanySecretsHost.exe"
$rulesPath = Join-Path $installDir "company-secrets.json"
$chromeKey = "SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
$localServiceSid = "S-1-5-19"

function Assert-Condition {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}

function Get-AclEntries {
    param([string]$Path)
    (Get-Acl -Path $Path).Access
}

function Get-EntrySid {
    param($Entry)
    $Entry.IdentityReference.Translate(
        [System.Security.Principal.SecurityIdentifier]
    ).Value
}

function Test-HasWriteRights {
    param($Entry)
    # Composite values such as Write/Modify include read bits, so test the
    # individual write bits instead of intersecting with Modify.
    $writeMask = [System.Security.AccessControl.FileSystemRights]::WriteData `
        -bor [System.Security.AccessControl.FileSystemRights]::AppendData `
        -bor [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes `
        -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles `
        -bor [System.Security.AccessControl.FileSystemRights]::Delete `
        -bor [System.Security.AccessControl.FileSystemRights]::ChangePermissions `
        -bor [System.Security.AccessControl.FileSystemRights]::TakeOwnership
    ($Entry.FileSystemRights -band $writeMask) -ne 0
}

try {
    & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId `
        -RulesServiceAccount "NT AUTHORITY\LOCAL SERVICE"
    if ($LASTEXITCODE -ne 0) { throw "install.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (Test-Path $hostExePath) "host executable missing"
    Assert-Condition (Test-Path $manifestPath) "manifest missing"

    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    Assert-Condition ($manifest.name -eq $hostName) "manifest name mismatch"
    Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$ExtensionId/") "allowed origin missing"
    Assert-Condition ($manifest.path -eq $hostExePath) "manifest host path mismatch"

    $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)
    Assert-Condition ($null -ne $key) "Chrome registry key missing"
    Assert-Condition ($key.GetValue("") -eq $manifestPath) "registry default value mismatch"
    $key.Close()

    # Base ACL: Users may read/execute but never write.
    $dirEntries = Get-AclEntries -Path $installDir
    $usersEntry = $dirEntries | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $usersEntry) "Users ACE missing from install directory"
    Assert-Condition (-not (Test-HasWriteRights $usersEntry)) "Users can write to the install directory"

    $hostEntries = Get-AclEntries -Path $hostExePath
    $usersHostEntry = $hostEntries | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $usersHostEntry) "Users ACE missing from host executable"
    Assert-Condition (-not (Test-HasWriteRights $usersHostEntry)) "Users can write to the host executable"

    # Service account: read/execute on the directory and executable, modify
    # only on the rules file.
    $serviceDirEntry = $dirEntries | Where-Object {
        (Get-EntrySid $_) -eq $localServiceSid
    } | Select-Object -First 1
    Assert-Condition ($null -ne $serviceDirEntry) "service-account ACE missing from install directory"
    Assert-Condition (-not (Test-HasWriteRights $serviceDirEntry)) "service account can create or replace files in the install directory"

    $hostServiceEntry = $hostEntries | Where-Object {
        (Get-EntrySid $_) -eq $localServiceSid
    } | Select-Object -First 1
    if ($null -ne $hostServiceEntry) {
        Assert-Condition (-not (Test-HasWriteRights $hostServiceEntry)) "service account can write to the host executable"
    }

    $rulesEntries = Get-AclEntries -Path $rulesPath
    $serviceRulesEntry = $rulesEntries | Where-Object {
        (Get-EntrySid $_) -eq $localServiceSid
    } | Select-Object -First 1
    Assert-Condition ($null -ne $serviceRulesEntry) "service-account ACE missing from rules file"
    Assert-Condition (Test-HasWriteRights $serviceRulesEntry) "service account cannot update the rules file"

    # Reinstall is idempotent with the same account.
    & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId `
        -RulesServiceAccount "NT AUTHORITY\LOCAL SERVICE"
    if ($LASTEXITCODE -ne 0) { throw "second install.ps1 exited with $LASTEXITCODE" }

    # Broad principals are rejected before any file is touched.
    $rejected = $false
    try {
        & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId `
            -RulesServiceAccount "Users"
    } catch {
        $rejected = $true
    }
    Assert-Condition $rejected "broad RulesServiceAccount was not rejected"

    # A status file in the current profile must be removed by uninstall.
    $statusDir = Join-Path $env:APPDATA "PrivacyGuardrail"
    New-Item -ItemType Directory -Path $statusDir -Force | Out-Null
    Set-Content -Path (Join-Path $statusDir "status.json") -Value "{}" -Encoding UTF8

    & (Join-Path $PSScriptRoot "uninstall.ps1")
    if ($LASTEXITCODE -ne 0) { throw "uninstall.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (-not (Test-Path $installDir)) "install directory still present after uninstall"
    Assert-Condition (-not (Test-Path $statusDir)) "fleet status directory still present after uninstall"
    Assert-Condition ($null -eq [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)) "registry key still present"

    Write-Host "Windows integration test passed"
    exit 0
}
catch {
    Write-Error "Windows integration test failed: $_"
    exit 1
}
