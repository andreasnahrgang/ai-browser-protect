<!-- doc-face: evidence -->
# Native host least privilege

The native messaging host reads company rules and optionally wraps the vault
key with the OS keystore. It is not a Windows service: Chrome, Edge, or
Chromium starts it per browser profile, under the signed-in user's token and at
medium integrity. The host never asks for elevation and has no network access.

This page covers what the installer does to keep it that way, and what is
explicitly out of scope.

## Install directory ACL

`install.ps1` requires elevation only for the install step. It removes ACL
inheritance on `%ProgramData%\PrivacyGuardrail` and sets explicit,
language-independent SIDs:

| Principal | Access on the directory |
|---|---|
| `Administrators` (`S-1-5-32-544`) | Full control |
| `SYSTEM` (`S-1-5-18`) | Full control |
| `Users` (`S-1-5-32-545`) | Read and execute, inherited to files |

The result: any user can start the host, but only administrators or SYSTEM can
replace the executable, the manifest, or the rules. A local user cannot drop a
tampered binary or rule file into the directory.

The manifest is generated with the real extension ID, so a different extension
cannot connect even if it guesses the host name. The executable path is
absolute and quoted in the manifest; there is no unquoted path to hijack.

## Optional rules service account

Some deployments publish rules from automation rather than from Intune. For
those, `-RulesServiceAccount` grants one dedicated identity the minimum needed
to publish:

```powershell
./install.ps1 -ExtensionId <id> `
  -RulesServiceAccount "CONTOSO\svc-pg-rules"
```

- Read and execute on the install directory (traverse and read the manifest and
  executable).
- Modify on `company-secrets.json` and `company-secrets.json.sig` only.
- No write access to the executable, the manifest, or the directory itself, so
  the account cannot plant a new binary or replace the manifest.

The account is resolved to a SID before any file is touched. Broad principals
are rejected: `Everyone`, `Interactive`, `Authenticated Users`, `Users`,
`Guests`, `Administrators`, and `SYSTEM`. An unknown account also fails the
install. `LOCAL SERVICE` and `NETWORK SERVICE` are accepted because they exist
on every Windows installation and are useful for integration tests.

Without `-RulesServiceAccount`, only administrators and SYSTEM can write rules,
which is the right default for Intune-managed deployments (Intune runs as
SYSTEM). The installer records the chosen account in
`HKLM:\SOFTWARE\Policies\PrivacyGuardrail\RulesServiceAccount` for auditing.

## What the account cannot do

A rules publisher can change detection results for the tenant. That is the
point of the role, and it is why the rules are signed: a production build with
an embedded Ed25519 public key rejects unsigned or tampered rule files even if
the file write succeeds. The ACL and the signature are independent controls.

## Verification

`test-install.ps1` runs on `windows-latest` in the Company Secrets workflow as
administrator. It installs with `NT AUTHORITY\LOCAL SERVICE`, then checks with
`Get-Acl` that:

- Users have no write access to the install directory or the executable.
- The service account has read/execute on the directory and no write rights
  there.
- The service account has modify rights on the rules file.
- A second install with the same account is idempotent.
- `-RulesServiceAccount "Users"` is rejected.
- Uninstall removes the directory and registry entries.

## Out of scope

- A compromised browser profile runs the host with the user's rights. The host
  does not try to defend against its own caller.
- The host does not run as a service, so there is no service account for the
  host process itself. Creating one would add privilege, not remove it.
- ProgramData is machine-wide. Per-user rule files are not supported.
