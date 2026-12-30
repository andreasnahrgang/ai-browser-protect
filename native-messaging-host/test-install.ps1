<#
.SYNOPSIS
Windows integration test for install.ps1 / uninstall.ps1.
Run on a disposable Windows machine or CI runner as administrator.
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",

    [string]$CwsExtensionId = ""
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
        -CwsExtensionId $CwsExtensionId `
        -RulesServiceAccount "NT AUTHORITY\LOCAL SERVICE"
    if ($LASTEXITCODE -ne 0) { throw "install.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (Test-Path $hostExePath) "host executable missing"
    Assert-Condition (Test-Path $manifestPath) "manifest missing"

    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    Assert-Condition ($manifest.name -eq $hostName) "manifest name mismatch"
    Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$ExtensionId/") "allowed origin missing"
    if ($CwsExtensionId) {
        Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$CwsExtensionId/") "CWS allowed origin missing"
    }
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

    # Custody (ADR 0021 §2, E1/E2): pki and the host-local SIEM config are
    # closed to Users, and the config starts as an empty template.
    $pkiDir = Join-Path $installDir "pki"
    Assert-Condition (Test-Path $pkiDir) "pki directory missing"
    $pkiUsersEntry = Get-AclEntries -Path $pkiDir | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -eq $pkiUsersEntry) "Users must not have access to the pki directory"

    $siemConfigPath = Join-Path $installDir "siem-host.json"
    Assert-Condition (Test-Path $siemConfigPath) "siem-host.json missing"
    $siemConfigUsersEntry = Get-AclEntries -Path $siemConfigPath | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -eq $siemConfigUsersEntry) "Users must not have access to siem-host.json"
    $siemTemplate = Get-Content -Path $siemConfigPath -Raw | ConvertFrom-Json
    Assert-Condition ($siemTemplate.endpoint -eq "") "siem-host.json template must not name an endpoint"

    # Spool (ADR 0021 §6/E6, T45): per-user under %LOCALAPPDATA%, not under
    # the Users:RX install directory, and closed to group Users so audit
    # metadata is not readable by other local users.
    $spoolDir = Join-Path $env:LOCALAPPDATA "PrivacyGuardrail\siem"
    Assert-Condition (Test-Path $spoolDir) "per-user spool directory missing"
    Assert-Condition (-not $spoolDir.StartsWith($installDir, [StringComparison]::OrdinalIgnoreCase)) "spool directory must not live under the install directory"
    $spoolUsersEntry = Get-AclEntries -Path $spoolDir | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -eq $spoolUsersEntry) "Users must not have access to the spool directory"

    # An operator's config survives a reinstall: no secret is overwritten.
    $operatorConfig = '{"endpoint":"https://siem.example/ingest","authToken":"keep-me"}'
    [System.IO.File]::WriteAllText($siemConfigPath, $operatorConfig)

    # Reinstall is idempotent with the same account.
    & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId `
        -CwsExtensionId $CwsExtensionId `
        -RulesServiceAccount "NT AUTHORITY\LOCAL SERVICE"
    if ($LASTEXITCODE -ne 0) { throw "second install.ps1 exited with $LASTEXITCODE" }

    $keptSiemConfig = Get-Content -Path $siemConfigPath -Raw | ConvertFrom-Json
    Assert-Condition ($keptSiemConfig.authToken -eq "keep-me") "reinstall overwrote the operator's SIEM config"

    # Broad principals are rejected before any file is touched.
    $rejected = $false
    try {
        & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId `
            -CwsExtensionId $CwsExtensionId `
            -RulesServiceAccount "Users"
    } catch {
        $rejected = $true
    }
    Assert-Condition $rejected "broad RulesServiceAccount was not rejected"

    # Trust root: present with the same ACL model, regardless of key count.
    $trustDir = Join-Path $installDir "trusted-keys"
    Assert-Condition (Test-Path $trustDir) "trusted-keys directory missing"
    $trustEntries = Get-AclEntries -Path $trustDir
    $trustUsersEntry = $trustEntries | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $trustUsersEntry) "Users ACE missing from the trusted keys directory"
    Assert-Condition (-not (Test-HasWriteRights $trustUsersEntry)) "Users can write to the trusted keys directory"

    # Pack staging: install-pack.ps1 stages a signed pack and the pointer.
    $packsDir = Join-Path $installDir "packs"
    $starterPack = Join-Path (Split-Path $PSScriptRoot -Parent) "packs\starter\company-secrets.json"
    Assert-Condition (Test-Path $starterPack) "starter pack missing from the repository checkout"
    Assert-Condition (Test-Path "$starterPack.sig") "starter pack signature missing from the repository checkout"
    & (Join-Path $PSScriptRoot "install-pack.ps1") -PackPath $starterPack -PackName "starter-pack.json"
    Assert-Condition (Test-Path (Join-Path $packsDir "starter-pack.json")) "pack was not staged"
    Assert-Condition (Test-Path (Join-Path $packsDir "starter-pack.json.sig")) "pack signature was not staged"
    $pointer = Get-Content -Path (Join-Path $packsDir "active.json") -Raw | ConvertFrom-Json
    Assert-Condition ($pointer.pack -eq "starter-pack.json") "active.json does not point at the staged pack"
    $packsEntries = Get-AclEntries -Path $packsDir
    $packsUsersEntry = $packsEntries | Where-Object {
        (Get-EntrySid $_) -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $packsUsersEntry) "Users ACE missing from the packs directory"
    Assert-Condition (-not (Test-HasWriteRights $packsUsersEntry)) "Users can write to the packs directory"

    # Idempotent: a second run with the same pack succeeds.
    & (Join-Path $PSScriptRoot "install-pack.ps1") -PackPath $starterPack -PackName "starter-pack.json"

    # Rotation and rollback: the pointer swap is the endpoint-side rollback
    # and must stay far below the one-hour budget; the timer records it.
    & (Join-Path $PSScriptRoot "install-pack.ps1") -PackPath $starterPack -PackName "ring-two-pack.json"
    Assert-Condition (Test-Path (Join-Path $packsDir "ring-two-pack.json")) "rotated pack was not staged"
    $rotated = Get-Content -Path (Join-Path $packsDir "active.json") -Raw | ConvertFrom-Json
    Assert-Condition ($rotated.pack -eq "ring-two-pack.json") "rotation did not move the pointer"

    $rollback = Measure-Command {
        & (Join-Path $PSScriptRoot "install-pack.ps1") -PackPath $starterPack -PackName "starter-pack.json"
    }
    $rolled = Get-Content -Path (Join-Path $packsDir "active.json") -Raw | ConvertFrom-Json
    Assert-Condition ($rolled.pack -eq "starter-pack.json") "rollback did not restore the pointer"
    Assert-Condition (Test-Path (Join-Path $packsDir "starter-pack.json.sig")) "rollback lost the previous pack signature"
    Assert-Condition ($rollback.TotalMinutes -lt 60) "endpoint rollback exceeded the one-hour budget"
    Write-Host ("Rollback pointer swap: {0:N1} seconds" -f $rollback.TotalSeconds)

    # A status file in the current profile must be removed by uninstall.
    $statusDir = Join-Path $env:APPDATA "PrivacyGuardrail"
    New-Item -ItemType Directory -Path $statusDir -Force | Out-Null
    Set-Content -Path (Join-Path $statusDir "status.json") -Value "{}" -Encoding UTF8

    & (Join-Path $PSScriptRoot "uninstall.ps1")
    if ($LASTEXITCODE -ne 0) { throw "uninstall.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (-not (Test-Path $installDir)) "install directory still present after uninstall"
    Assert-Condition (-not (Test-Path $statusDir)) "fleet status directory still present after uninstall"
    Assert-Condition (-not (Test-Path $spoolDir)) "SIEM spool directory still present after uninstall"
    Assert-Condition ($null -eq [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)) "registry key still present"

    Write-Host "Windows integration test passed"
    exit 0
}
catch {
    Write-Error "Windows integration test failed: $_"
    exit 1
}
