# Microsoft / KRITIS rollout findings

Date: 2026-12-30

Title requested by the owner: **Microsoft / KRITIS rollout findings**.

Research note and implementation checklist for deploying the ai browser protect
Enterprise build (Chrome/Edge extension plus optional Windows native-messaging
host) in Microsoft-managed and German KRITIS/NIS2 environments. This is
practical research, not legal advice.

Companion deliverables: the German evidence and rollout package in
[`kritis-package/README.md`](kritis-package/README.md), the per-item
[`kritis-package/CHECKLIST.md`](kritis-package/CHECKLIST.md), and the tracked,
regularly refreshed [`sbom.md`](sbom.md).

## Bottom line

- The Chrome/Edge extension itself does not require a Microsoft certificate.
- Every shipped Windows executable, helper, MSI/bootstrap and production
  PowerShell script should be **Authenticode-signed and timestamped**. Use
  **Azure Artifact Signing (formerly Trusted Signing)** or an **OV certificate**.
  EV is not required for SmartScreen and no longer provides a SmartScreen
  bypass.
- **Intune Win32 LOB** does not require Partner Center, a Microsoft Store
  listing, or an Authenticode certificate from Intune itself. Customer
  AppLocker, WDAC/App Control for Business, Defender and SmartScreen can still
  block unsigned software.
- KRITIS/NIS2 obligations apply to the **regulated operator**, not
  automatically to the software vendor. No mandatory vendor certificate exists.
  Expect supplier questionnaires, secure-development/SBOM evidence and
  contractual security requirements.
- No Windows Hardware Dev Center/HLK, C5 (cloud-only), or M365 App Compliance
  certification applies to this local-only extension plus user-mode host.
- The CRA (EU 2024/2847) is relevant to the product itself: vulnerability and
  incident reporting from 2026-09-11 and main conformity obligations from
  2027-12-11; confirm classification (including whether security software is an
  important Class I product) with counsel.

## Requirement matrix

| Area | What is required for this product | Not required / not applicable |
| --- | --- | --- |
| Chrome Web Store | Google developer account, one-time US$5 fee (paid 2026-12-30; Publisher-ID `c7f4a47e-9a1b-4e97-93b4-8c5ba2960692`), 2FA, MV3, review, private/enterprise publishing if offered by Google Workspace admin | Microsoft certificate, Edge Add-ons account |
| Edge Add-ons | Free Partner Center registration with MSA Primary Owner, company verification, separate Edge extension ID, review | Microsoft Authenticode certificate for the extension package |
| Windows host/MSI/scripts | Authenticode signing with a publicly trusted certificate and RFC 3161 timestamp; sign every shipped binary/script and verify before release | EV certificate for SmartScreen, Windows Hardware Dev Center/HLK (not a driver) |
| Intune Win32 LOB | Latest IntuneWinAppUtil, silent install/uninstall, detection rule, System context, HKLM native-messaging registration, signed PowerShell scripts | Partner Center, Store listing, `.intunewin` Authenticode signature |
| Customer endpoints | Test against WDAC/App Control, AppLocker, Defender and SmartScreen; document firewall/proxy behavior; non-admin install per customer policy | Disabling customer endpoint protection |
| KRITIS/NIS2 | Operator registers/monitors under BSIG 2025; supplier evidence: secure development, SBOM, vulnerability handling, incident process, updates, support period, architecture/data flow | Mandatory vendor NIS2 certificate, ISO 27001 as legal substitute, C5 for a local product |
| CRA | Technical documentation, vulnerability handling/reporting, machine-readable SBOM, secure update/support process; legal classification review | CE marking or notified-body path unless classified as important product |

## Windows signing and SmartScreen

- Preferred low-friction option: **Azure Artifact Signing** (formerly Trusted
  Signing), approximately US$9.99/month. Requires a Microsoft Entra tenant and a
  paid Azure subscription; free/trial/sponsored subscriptions are not eligible.
  Identity validation typically takes 1–30 business days.
- Alternative: **OV code-signing certificate** (roughly US$150–300/year plus
  HSM/hardware-token handling). Since June 2023 private keys must be held in
  FIPS 140-2/3 hardware; cloud HSM options exist.
- EV certificates cost more and are not needed for SmartScreen; EV no longer
  bypasses SmartScreen reputation. EV is only needed for Windows Hardware
  Dev Center driver signing, which does not apply here.
- Sign at release time with SHA-256 and an RFC 3161 timestamp, for example:

```powershell
signtool sign /fd SHA256 /tr <timestamp-url> /td SHA256 /a <artifact>
signtool verify /pa /v <artifact>
```

- Never modify signed artifacts afterward. Reputation builds over time; a new
  certificate/product can still show SmartScreen warnings initially.
- Enterprise-managed devices often disable Smart App Control and enforce App
  Control for Business/WDAC or AppLocker instead. Test the signed host,
  installer, model bundle and updater under current Defender definitions and
  the customer's policy before pilot.
- If Defender flags a file, submit a software-developer false-positive report
  with Microsoft Security Intelligence; do not advise customers to disable
  protection.

## Intune / Windows deployment

- Package the per-machine MSI with the latest **Microsoft Win32 Content Prep
  Tool** into `.intunewin`; Intune does not Authenticode-sign that container.
- Use silent install/uninstall commands, for example:
  - Install: `msiexec /i "CompanySecretsHost.msi" /qn /norestart`
  - Uninstall: `msiexec /x "{PRODUCT-CODE}" /qn /norestart` (Intune does not
    expand environment variables in uninstall commands).
- Prefer per-machine MSI, System context, HKLM registration and product
  code/version/registry/file detection. The host installer registers the
  native-messaging host under
  `HKLM\SOFTWARE\Google\Chrome\NativeMessagingHosts\<name>` and the Edge
  equivalent. Edge reads
  `HKLM\SOFTWARE\Microsoft\Edge\NativeMessagingHosts` (and HKCU) before its
  Chromium/Chrome fallback; if both browsers are used, the same manifest must
  allow both extension IDs.
- Intune PowerShell scripts run with the default **Enforce script signature
  check = Yes**; sign every `.ps1` with a trusted cert and timestamp rather
  than relying on `-ExecutionPolicy Bypass`. Win32 requirement/detection scripts
  default to no signature check. Limits: 50 KB for Win32 scripts, 200 KB for
  platform scripts. Intune PowerShell is 32-bit; call
  `%SystemRoot%\Sysnative\WindowsPowerShell\v1.0\powershell.exe` when 64-bit is
  required.
- Microsoft Store for Business is retired; use Intune/Company Portal. A Store
  MSIX would be re-signed by Microsoft, but a Store MSI/EXE must be
  publisher-signed. winget is not a private Intune replacement.
- Windows 10 is past mainstream support (ESU through 2026–2028 depending on
  contract); test Windows 11 plus Windows 10 ESU only where contractually
  required.

## Edge Add-ons and Chrome enterprise distribution

- Edge Add-ons requires a separate free Partner Center registration with an MSA
  Primary Owner (work/school accounts are not supported for registration). No
  code-signing certificate is required; company verification usually takes
  3–5 business days and can take longer; extension certification can take up
  to 7 business days. Edge assigns a different extension ID than Chrome, so the
  native-messaging manifest's `allowed_origins` must include both IDs.
- Edge recommends omitting `update_url` and avoiding “Chrome” in the name and
  description for certification. API compatibility is mostly shared, but
  Edge-specific verification is still required.
- Enterprise deployment can use Edge policies
  (`ExtensionInstallForcelist`/`ExtensionSettings`) or self-hosted CRX/update
  manifests. On Windows devices that are not AD-joined, Edge policy force
  install may be limited to listed Edge Add-ons extensions; test Entra-only
  devices. No documented Edge external-store private publishing equivalent to
  Chrome's was found; expect policy/self-hosting or public/hidden listing.
- Chrome Web Store may support private enterprise publishing through Google
  Workspace/customer allowlisting; review still applies and the publisher must
  complete account, 2FA, DSA and listing requirements.

## KRITIS / NIS2 / BSI / EU CRA

- In Germany, BSIG 2025 implements NIS2 and has been in force since 2025-12-06;
  KRITISDachG entered into force 2026-03-17. The regulated entity is the
  operator, not every software supplier.
- Covered operators must register with BSI within three months and implement
  risk-management measures including supply-chain security, secure
  procurement, vulnerability handling, cryptography, MFA and training;
  incident reporting deadlines are early warning within 24 hours, report
  within 72 hours and final report within one month. KRITIS operators have
  additional detection/proof obligations.
- Expect customers to require/assess suppliers contractually. No single
  mandatory “NIS2 vendor certificate” exists. ISO/IEC 27001:2022 is useful
  evidence but not NIS2 conformity by itself; BSI IT-Grundschutz is not
  mandatory. C5 is cloud-specific and does not apply to a local-only product.
- Prepare a customer security pack: architecture and data-flow diagram, SBOM,
  secure-development summary, vulnerability disclosure/incident contacts,
  update and signing process, support period, model/license provenance,
  permission justifications, and known limitations (including local AI fallback
  and no DLP/legal de-identification claim).
- CRA reporting obligations started 2026-09-11 (vulnerability/incident
  reporting) and main obligations apply from 2027-12-11, including technical
  documentation, CE conformity where applicable, and a machine-readable SBOM
  of top-level dependencies. Start SBOM/vulnerability handling now and obtain
  counsel on classification (including security software potentially falling
  into the important Class I category).
- GDPR/works-council review remains customer-specific for employee monitoring
  and local processing; lock-screen/device privacy and DPIA questions should be
  addressed in the security pack.

## Practical rollout sequence

1. **Before pilot**
   - Acquire Azure Artifact Signing or OV certificate + HSM; never sign in
     release builds with a self-signed certificate.
   - Add CI signing and timestamp verification for every Windows binary,
     helper, MSI/bootstrap and release PowerShell script.
   - Build and test the signed Intune `.intunewin` and MSI in a clean Windows
     test tenant (System context, HKLM detection, uninstall/reinstall).
   - Test under Defender, AppLocker/WDAC/App Control, non-admin install,
     proxy/firewall and Entra-only versus AD-joined devices.
   - Keep the signed rules/policy Ed25519 trust chain separate from Windows
     Authenticode signing; rotate neither identity accidentally.
   - Register/verify Edge Add-ons if Edge distribution is required; otherwise
     use tested Edge policy/self-hosting.
2. **Before broad KRITIS rollout**
   - Put signing keys/certs in an audited CI secret store with RBAC, backup and
     renewal; add signed-build provenance/SBOM artifacts.
   - Publish the supplier security pack and vulnerability disclosure process.
   - Decide ISO 27001/SOC 2/TISAX/pen-test investment based on customer
     contracts; do not buy C5 for a local-only product.
   - Start CRA technical documentation/SBOM work with counsel.
3. **Before public Store submission**
   - Complete Chrome Web Store account/fee/2FA/DSA and final 1:1 listing pack.
   - Finish operator-approved real-site screenshots and private-browser/Search
     Console verification.
   - Build the Enterprise ZIP from a clean committed tree and verify manifest,
     signature scan, checksums and release notes.

## Cost and lead-time notes

| Item | Indicative cost | Lead time / note |
| --- | --- | --- |
| Azure Artifact Signing | ~US$9.99/month | Entra tenant + paid Azure subscription; identity validation 1–30 business days |
| OV code-signing certificate | ~US$150–300/year | HSM/token or cloud HSM handling; validation can take days |
| EV certificate | ~US$400+/year | Not needed for SmartScreen; only driver/Store scenarios may require it |
| Edge Add-ons | Free registration | MSA account; company verification days–weeks; certification up to 7 business days |
| Chrome Web Store | US$5 one-time (reported paid 2026-12-30) | Google account with Publisher-ID, 2FA, review; private enterprise options depend on Workspace setup |
| ISO 27001 / SOC 2 / TISAX / pen test | Quote-based | Months; only pursue where customer demand justifies it |

## Open questions for the owner

- Which customer segment is the first pilot: public CWS, private enterprise
  CWS, Edge Add-ons, or Edge/Chrome policy self-hosting?
- Does the owner want Azure Artifact Signing (recommended for op-ex and CI) or
  an OV certificate purchased through a CA/HSM provider?
- Which Windows 10/11, Entra/AD and WDAC/AppLocker baseline must be supported
  contractually?
- Should Edge Add-ons be registered now, or deferred until after Chrome CWS
  approval?
- Is the CRA classification review delegated to counsel before first public
  release?

## Sources to verify at purchase/deployment time

- Microsoft Learn: Trusted Signing / Azure Artifact Signing, Windows code-signing
  and SmartScreen documentation, Intune Win32 app deployment, PowerShell script
  signing and Edge Add-ons publishing documentation.
- BSI: BSIG 2025 / NIS2 registration and KRITIS obligations.
- European Commission: Cyber Resilience Act (EU) 2024/2847 implementation
  timeline.
- Google Chrome Web Store developer documentation for fees, 2FA, DSA and
  enterprise publishing.
