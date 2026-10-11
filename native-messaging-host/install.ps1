<#
.SYNOPSIS
Installs Privacy Guardrail Company Secrets Native Messaging Host
#>

$ErrorActionPreference = "Stop"

$companyName = "PrivacyGuardrail"
$installDir = "$env:ProgramData\$companyName"
$hostName = "com.privacyguardrail.secrets"

try {
    # 1. Create install directory
    if (-not (Test-Path $installDir)) {
        New-Item -ItemType Directory -Path $installDir -Force | Out-Null
    }

    # 2. Copy files
    $files = @("CompanySecretsHost.exe", "com.privacyguardrail.secrets.json", "company-secrets.json")
    foreach ($file in $files) {
        $source = Join-Path $PSScriptRoot $file
        $dest = Join-Path $installDir $file
        Copy-Item -Path $source -Destination $dest -Force
        Write-Host "Copied $file to $dest"
    }

    # 3. Fix manifest path (expand %ProgramData%)
    $manifestPath = Join-Path $installDir "com.privacyguardrail.secrets.json"
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    $manifest.path = [Environment]::ExpandEnvironmentVariables($manifest.path)
    $manifest | ConvertTo-Json -Depth 5 | Set-Content $manifestPath -Encoding UTF8

    # 4. Register Native Messaging Host (HKLM - all users)
    $chromeRegPath = "HKLM:\SOFTWARE\Google\Chrome\NativeMessagingHosts\$hostName"
    $edgeRegPath   = "HKLM:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$hostName"
    
    foreach ($regPath in $chromeRegPath, $edgeRegPath) {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name "(Default)" -Value $manifestPath -Type String -Force
        Write-Host "Registered Native Messaging Host at $regPath"
    }

    # 5. Write detection registry (for Intune detection rule)
    $detectPath = "HKLM:\SOFTWARE\Policies\PrivacyGuardrail"
    if (-not (Test-Path $detectPath)) { New-Item -Path $detectPath -Force | Out-Null }
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsVersion" -Value "1.0.0" -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "CompanySecretsPath" -Value (Join-Path $installDir "company-secrets.json") -Type String -Force
    Set-ItemProperty -Path $detectPath -Name "NativeMessagingHostPath" -Value (Join-Path $installDir "CompanySecretsHost.exe") -Type String -Force

    Write-Host "Installation completed successfully"
    exit 0

} catch {
    Write-Error "Installation failed: $_"
    exit 1
}