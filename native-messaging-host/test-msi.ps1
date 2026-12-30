<#
.SYNOPSIS
Windows integration test for build-msi.ps1: silent install, silent
same-version reinstall (upgrade path), and silent uninstall via msiexec.

.DESCRIPTION
Run on a disposable Windows machine or CI runner as administrator, after
build-msi.ps1 produced PrivacyGuardrailHost_<version>.msi. Asserts the
installed layout, the manifest content, the registry keys, the detection
values, and the least-privilege ACL model; then removes everything again.
#>
[CmdletBinding()]
param(
    [string]$MsiPath = "",

    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",

    [string]$CwsExtensionId = ""
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$hostName = "com.privacyguardrail.secrets"
$installDir = Join-Path $env:ProgramData "PrivacyGuardrail"
$manifestPath = Join-Path $installDir "$hostName.json"
$hostExePath = Join-Path $installDir "CompanySecretsHost.exe"
$rulesPath = Join-Path $installDir "company-secrets.json"
$chromeKey = "SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
$packsDir = Join-Path $installDir "packs"
$trustDir = Join-Path $installDir "trusted-keys"

if (-not $MsiPath) {
    $candidate = Get-ChildItem -Path (Join-Path $PSScriptRoot "dist\msi") -Filter "PrivacyGuardrailHost_*.msi" |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $candidate) { throw "No PrivacyGuardrailHost_*.msi found; run build-msi.ps1 first." }
    $MsiPath = $candidate.FullName
}

function Assert-Condition {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}

function Test-HasWriteRights {
    param($Entry)
    $writeMask = [System.Security.AccessControl.FileSystemRights]::WriteData `
        -bor [System.Security.AccessControl.FileSystemRights]::AppendData `
        -bor [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes `
        -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles `
        -bor [System.Security.AccessControl.FileSystemRights]::Delete `
        -bor [System.Security.AccessControl.FileSystemRights]::ChangePermissions `
        -bor [System.Security.AccessControl.FileSystemRights]::TakeOwnership
    ($Entry.FileSystemRights -band $writeMask) -ne 0
}

function Invoke-Msiexec {
    param([string]$DisplayName, [string[]]$Arguments)
    $log = Join-Path $env:TEMP "pg-msi-$DisplayName.log"
    $all = $Arguments + @("/l*v", $log)
    $proc = Start-Process msiexec.exe -ArgumentList $all -Wait -PassThru
    if ($proc.ExitCode -notin 0, 3010) {
        throw "msiexec $DisplayName failed with exit code $($proc.ExitCode); see $log"
    }
    return $proc.ExitCode
}

# On any failure, the msiexec verbose log travels with the test output so a
# CI log alone is enough to diagnose the run.
function Dump-MsiexecLogs {
    Get-ChildItem -Path $env:TEMP -Filter "pg-msi-*.log" -ErrorAction SilentlyContinue |
        ForEach-Object {
            Write-Host "--- $($_.Name) (last 60 lines) ---"
            Get-Content -Path $_.FullName -Tail 60 | ForEach-Object { Write-Host $_ }
        }
}

try {
    # Precondition: no leftover from an install.ps1 run collides with the MSI.
    & (Join-Path $PSScriptRoot "uninstall.ps1")

    Invoke-Msiexec -DisplayName "install" -Arguments @("/i", "`"$MsiPath`"", "/qn", "/norestart")

    Assert-Condition (Test-Path $hostExePath) "host executable missing after silent install"
    Assert-Condition (Test-Path $rulesPath) "rules file missing after silent install"
    Assert-Condition (Test-Path "$rulesPath.sig") "rules signature missing after silent install"

    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    Assert-Condition ($manifest.name -eq $hostName) "manifest name mismatch"
    Assert-Condition ($manifest.path -eq $hostExePath) "manifest host path mismatch"
    Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$ExtensionId/") "allowed origin missing"
    if ($CwsExtensionId) {
        Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$CwsExtensionId/") "CWS allowed origin missing"
    }

    $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)
    Assert-Condition ($null -ne $key) "Chrome registry key missing"
    Assert-Condition ($key.GetValue("") -eq $manifestPath) "registry default value mismatch"
    $key.Close()

    $detect = Get-ItemProperty -Path "HKLM:\SOFTWARE\Policies\PrivacyGuardrail" -ErrorAction SilentlyContinue
    Assert-Condition ($null -ne $detect) "detection values missing"
    Assert-Condition (Test-Path $detect.CompanySecretsPath) "detection rules path does not resolve"
    Assert-Condition (Test-Path $detect.NativeMessagingHostPath) "detection host path does not resolve"

    Assert-Condition (Test-Path (Join-Path $packsDir "company-secrets.json")) "pack was not staged"
    $pointer = Get-Content -Path (Join-Path $packsDir "active.json") -Raw | ConvertFrom-Json
    Assert-Condition ($pointer.pack -eq "company-secrets.json") "active.json does not point at the staged pack"

    Assert-Condition (Test-Path $trustDir) "trusted-keys directory missing"
    Assert-Condition ((Get-ChildItem -Path $trustDir -Filter "*.pub").Count -ge 1) "no trusted key staged"

    # ACL model: Users may read and execute, never write.
    $dirEntries = (Get-Acl -Path $installDir).Access
    $usersEntry = $dirEntries | Where-Object {
        $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $usersEntry) "Users ACE missing from install directory"
    Assert-Condition (-not (Test-HasWriteRights $usersEntry)) "Users can write to the install directory"

    $hostEntries = (Get-Acl -Path $hostExePath).Access
    $usersHostEntry = $hostEntries | Where-Object {
        $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq "S-1-5-32-545"
    } | Select-Object -First 1
    Assert-Condition ($null -ne $usersHostEntry) "Users ACE missing from host executable"
    Assert-Condition (-not (Test-HasWriteRights $usersHostEntry)) "Users can write to the host executable"

    # Upgrade path: a same-version reinstall must stay silent and green.
    Invoke-Msiexec -DisplayName "reinstall" -Arguments @("/i", "`"$MsiPath`"", "/qn", "/norestart")
    Assert-Condition (Test-Path $hostExePath) "host executable missing after reinstall"

    Invoke-Msiexec -DisplayName "uninstall" -Arguments @("/x", "`"$MsiPath`"", "/qn", "/norestart")
    Assert-Condition (-not (Test-Path $installDir)) "install directory still present after uninstall"
    Assert-Condition ($null -eq [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)) "registry key still present"

    Write-Host "MSI silent install/reinstall/uninstall test passed"
    exit 0
}
catch {
    Dump-MsiexecLogs
    Write-Error "MSI integration test failed: $_"
    exit 1
}
