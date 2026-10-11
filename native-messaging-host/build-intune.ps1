<#
.SYNOPSIS
Builds CompanySecretsSyncTool.intunewin for Intune deployment
#>

param(
    [string]$Version = "1.0.0",
    [string]$RulesPath = ".\company-secrets.json",
    [string]$OutputDir = ".\dist\intune"
)

$ErrorActionPreference = "Stop"

# 1. Build Native Messaging Host (Go)
Write-Host "Building Native Messaging Host..."
Set-Location $PSScriptRoot
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o CompanySecretsHost.exe

if (-not (Test-Path "CompanySecretsHost.exe")) {
    Write-Error "Failed to build CompanySecretsHost.exe"
    exit 1
}

# 2. Prepare package directory
$packageDir = "$OutputDir\CompanySecretsSyncTool_$Version"
if (Test-Path $packageDir) { Remove-Item $packageDir -Recurse -Force }
New-Item -ItemType Directory -Path $packageDir | Out-Null

# 3. Copy files
Copy-Item "CompanySecretsHost.exe" $packageDir
Copy-Item "com.privacyguardrail.secrets.json" $packageDir
Copy-Item $RulesPath "$packageDir\company-secrets.json"
Copy-Item "install.ps1" $packageDir
Copy-Item "uninstall.ps1" $packageDir
Copy-Item "detection.ps1" $packageDir

# 4. Download IntuneWinAppUtil if not present
$utilPath = "$env:USERPROFILE\.intune\IntuneWinAppUtil.exe"
if (-not (Test-Path $utilPath)) {
    Write-Host "Downloading IntuneWinAppUtil..."
    $url = "https://github.com/Microsoft/Microsoft-Win32-Content-Prep-Tool/releases/latest/download/IntuneWinAppUtil.exe"
    New-Item -ItemType Directory -Path (Split-Path $utilPath) -Force | Out-Null
    Invoke-WebRequest -Uri $url -OutFile $utilPath
}

# 5. Create .intunewin
Write-Host "Creating .intunewin package..."
& $utilPath -c $packageDir -s install.ps1 -o $OutputDir -q

$outputFile = "$OutputDir\CompanySecretsSyncTool_$Version.intunewin"
Write-Host "Package created: $outputFile"
Write-Host "Upload to Intune: Apps > Windows > Add > Windows app (Win32)"