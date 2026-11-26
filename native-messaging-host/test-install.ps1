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
$chromeKey = "SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"

function Assert-Condition {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}

try {
    & (Join-Path $PSScriptRoot "install.ps1") -ExtensionId $ExtensionId
    if ($LASTEXITCODE -ne 0) { throw "install.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (Test-Path (Join-Path $installDir "CompanySecretsHost.exe")) "host executable missing"
    Assert-Condition (Test-Path $manifestPath) "manifest missing"

    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    Assert-Condition ($manifest.name -eq $hostName) "manifest name mismatch"
    Assert-Condition ($manifest.allowed_origins -contains "chrome-extension://$ExtensionId/") "allowed origin missing"
    Assert-Condition ($manifest.path -eq (Join-Path $installDir "CompanySecretsHost.exe")) "manifest host path mismatch"

    $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)
    Assert-Condition ($null -ne $key) "Chrome registry key missing"
    Assert-Condition ($key.GetValue("") -eq $manifestPath) "registry default value mismatch"
    $key.Close()

    $acl = (& icacls.exe $installDir) -join "`n"
    Assert-Condition ($acl -match "\(RX\)") "read/execute ACE missing"
    Assert-Condition ($acl -notmatch "Users.*\(W\)") "Users can write to the install directory"

    & (Join-Path $PSScriptRoot "uninstall.ps1")
    if ($LASTEXITCODE -ne 0) { throw "uninstall.ps1 exited with $LASTEXITCODE" }
    Assert-Condition (-not (Test-Path $installDir)) "install directory still present after uninstall"
    Assert-Condition ($null -eq [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($chromeKey)) "registry key still present"

    Write-Host "Windows integration test passed"
    exit 0
}
catch {
    Write-Error "Windows integration test failed: $_"
    exit 1
}
