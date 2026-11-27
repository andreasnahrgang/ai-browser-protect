<#
.SYNOPSIS
Reads the redacted fleet-status files written by the Privacy Guardrail native
messaging host.

.DESCRIPTION
The native host writes one status file per user profile:
  %APPDATA%\PrivacyGuardrail\status.json

The file contains version, policy, rule-sync, and signature metadata only. This
script reads all profiles by default or a specific file/directory with -Path.
It never reads prompts, responses, vault data, or rule patterns.

.PARAMETER Path
A status.json file or a directory containing status.json files. Defaults to all
user profiles plus the current user.

.PARAMETER MaxAgeHours
Age after which a snapshot is marked stale. Default 168 hours (7 days).

.PARAMETER FailOnStale
Exit 1 when no snapshot is found, a snapshot cannot be parsed, a snapshot is
stale, or a required signature is missing/invalid.

.PARAMETER Json
Emit a JSON array instead of a table.
#>
[CmdletBinding()]
param(
    [string[]]$Path,
    [int]$MaxAgeHours = 168,
    [switch]$FailOnStale,
    [switch]$Json
)

$ErrorActionPreference = "Stop"

function Get-StatusFiles {
    if ($Path) {
        foreach ($entry in $Path) {
            if (Test-Path -LiteralPath $entry -PathType Container) {
                Get-ChildItem -LiteralPath $entry -Filter "status.json" -File -ErrorAction SilentlyContinue
            }
            elseif (Test-Path -LiteralPath $entry -PathType Leaf) {
                Get-Item -LiteralPath $entry
            }
        }
        return
    }

    $candidates = New-Object System.Collections.Generic.List[string]
    $usersRoot = Join-Path $env:SystemDrive "Users"
    if (Test-Path -LiteralPath $usersRoot -PathType Container) {
        Get-ChildItem -LiteralPath $usersRoot -Directory -ErrorAction SilentlyContinue |
            ForEach-Object {
                $candidates.Add((Join-Path $_.FullName "AppData\Roaming\PrivacyGuardrail\status.json"))
            }
    }
    $current = Join-Path ([Environment]::GetFolderPath("ApplicationData")) "PrivacyGuardrail\status.json"
    $candidates.Add($current)

    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            Get-Item -LiteralPath $candidate
        }
    }
}

function Get-ProfileName {
    param([string]$FilePath)
    $parts = $FilePath -split '[\\/]'
    $index = [Array]::IndexOf($parts, "Users")
    if ($index -ge 0 -and $index + 1 -lt $parts.Length) {
        return $parts[$index + 1]
    }
    return $env:USERNAME
}

function Read-StatusFile {
    param([System.IO.FileInfo]$File)

    $record = [ordered]@{
        Profile                 = Get-ProfileName -FilePath $File.FullName
        Path                    = $File.FullName
        GeneratedAt             = $null
        AgeHours                = $null
        Stale                   = $true
        ExtensionVersion        = $null
        HostVersion             = $null
        PolicySource            = $null
        PolicyHash              = $null
        PolicyLockedFields      = $null
        PolicyErrors            = $null
        CompanyRulesEnabled     = $null
        RulesSchemaVersion      = $null
        RulesCount              = $null
        RulesSkipped            = $null
        RulesKeyId              = $null
        SignatureValid          = $false
        SignatureRequired       = $false
        LastRulesSyncAt         = $null
        LastRulesSyncSuccess    = $null
        LastRulesSyncSource     = $null
        LastSuccessfulRulesSyncAt = $null
        ProtectionEnabled       = $null
        FailClosed              = $null
        Error                   = $null
    }

    try {
        $status = Get-Content -LiteralPath $File.FullName -Raw | ConvertFrom-Json
        if ($status.schemaVersion -ne 1) {
            throw "unsupported schemaVersion $($status.schemaVersion)"
        }
        foreach ($field in @(
            "generatedAt", "extensionVersion", "policySource", "policyHash",
            "rulesCount", "signatureValid", "signatureRequired",
            "lastRulesSyncSource", "protectionEnabled", "failClosed",
            "companyRulesEnabled"
        )) {
            if ($null -eq $status.$field) {
                throw "missing field $field"
            }
        }

        $generated = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$status.generatedAt)
        $ageHours = [math]::Round(((Get-Date).ToUniversalTime() - $generated.UtcDateTime).TotalHours, 1)
        if ($ageHours -lt -24) {
            throw "generatedAt is more than 24 hours in the future"
        }

        $record.GeneratedAt = $generated.ToUniversalTime().ToString("o")
        $record.AgeHours = $ageHours
        $record.Stale = $ageHours -gt $MaxAgeHours
        $record.ExtensionVersion = [string]$status.extensionVersion
        $record.HostVersion = [string]$status.hostVersion
        $record.PolicySource = [string]$status.policySource
        $record.PolicyHash = [string]$status.policyHash
        $record.PolicyLockedFields = $status.policyLockedFields
        $record.PolicyErrors = $status.policyErrors
        $record.CompanyRulesEnabled = [bool]$status.companyRulesEnabled
        $record.RulesSchemaVersion = $status.rulesSchemaVersion
        $record.RulesCount = $status.rulesCount
        $record.RulesSkipped = $status.rulesSkipped
        $record.RulesKeyId = [string]$status.rulesKeyId
        $record.SignatureValid = [bool]$status.signatureValid
        $record.SignatureRequired = [bool]$status.signatureRequired
        $record.LastRulesSyncSource = [string]$status.lastRulesSyncSource
        $record.LastRulesSyncSuccess = $status.lastRulesSyncSuccess
        if ($null -ne $status.lastRulesSyncAt) {
            $record.LastRulesSyncAt = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$status.lastRulesSyncAt).ToUniversalTime().ToString("o")
        }
        if ($null -ne $status.lastSuccessfulRulesSyncAt) {
            $record.LastSuccessfulRulesSyncAt = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$status.lastSuccessfulRulesSyncAt).ToUniversalTime().ToString("o")
        }
        $record.ProtectionEnabled = [bool]$status.protectionEnabled
        $record.FailClosed = [bool]$status.failClosed
    }
    catch {
        $record.Error = $_.Exception.Message
    }

    return [pscustomobject]$record
}

$files = @(Get-StatusFiles)
$records = @()
foreach ($file in $files) {
    $records += Read-StatusFile -File $file
}

if ($Json) {
    ConvertTo-Json -InputObject @($records) -Depth 4
}
else {
    $records | Format-Table -AutoSize -Property Profile, GeneratedAt, AgeHours, Stale, ExtensionVersion, HostVersion, PolicySource, RulesCount, SignatureValid, LastRulesSyncSource, Error
}

if ($FailOnStale) {
    if ($records.Count -eq 0) { exit 1 }
    foreach ($record in $records) {
        if ($record.Error) { exit 1 }
        if ($record.Stale) { exit 1 }
        if ($record.SignatureRequired -and -not $record.SignatureValid) { exit 1 }
    }
}

exit 0
