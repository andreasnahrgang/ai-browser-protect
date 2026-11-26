# Privacy Guardrail — B2B Edition with Company Secrets

> **Enterprise-grade PII protection for LLM chats** — Local-first, WebGPU-accelerated, Intune-deployable, KRITIS/BSI-compliant.

[![Build Status](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/actions/workflows/ci.yml/badge.svg)](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome_MV3-ready-green.svg)](https://developer.chrome.com/docs/extensions/mv3/)
[![Rust](https://img.shields.io/badge/Rust-1.75+-orange.svg)](https://www.rust-lang.org/)

---

## 🎯 Overview

Privacy Guardrail B2B Edition protects sensitive data before it reaches LLM chat interfaces (ChatGPT, Claude, Gemini, etc.). It runs **entirely locally** in the browser using WebGPU-accelerated ONNX models, with **zero data leaving the device**.

### Key Features

| Feature | Description |
|---------|-------------|
| **100% Local Inference** | BardsAI EU multilingual model (distilbert-base) runs via Transformers.js + WebGPU — no server calls |
| **Sub-100ms Latency** | WebGPU acceleration delivers 20–70 ms per query on modern hardware |
| **DE/AT Specialized** | Fine-tuned for German/Austrian PII: Steuer-ID, SV-Nummer, UID, Firmenbuch, 7 Steuernummer formats |
| **🆕 Company Secrets** | Tenant-specific regex rules (project codes, ticket IDs, internal refs) synced via Intune |
| **Seamless Pseudonymization** | Typed placeholders (`[PERSON_1]`) + Identity Vault for cross-session consistency |
| **De-anonymization** | LLM responses restored locally via banner/toast — original values never leave browser |
| **Offline-First** | Model cached in extension; works in air-gapped environments |
| **Intune Deployment** | Win32 App + Native Messaging Host for managed, policy-driven rollout |

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        PRIVACY GUARDRAIL EXTENSION                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌──────────────┐   ┌──────────────────┐   ┌────────────────────────────┐  │
│  │ Content      │   │ Background       │   │ Offscreen Document         │  │
│  │ Script       │◄──▶│ Service Worker   │◄──▶│ (WASM + Transformers.js)  │  │
│  │              │   │                  │   │                            │  │
│  │ • Paste      │   │ • Policy mgmt    │   │ • RegexRecognizers (Rust)  │  │
│  │   intercept  │   │ • CompanySecrets │   │ • NER (Transformers.js)    │  │
│  │ • Response   │   │   Sync (60 min)  │   │ • Merger + Context Boost   │  │
│  │   observer   │   │ • Audit logging  │   │ • Identity Vault ops       │  │
│  │ • De-anon    │   │ • Intune config  │   │                            │  │
│  │   banner     │   │                  │   │                            │  │
│  └──────────────┘   └────────┬─────────┘   └──────────────┬─────────────┘  │
│                              │                              │               │
│                              ▼                              ▼               │
│                     ┌─────────────────┐            ┌──────────────────┐   │
│                     │ chrome.storage  │            │ Native Messaging │   │
│                     │ • managed (Intune)           │ Host (Go)        │   │
│                     │ • local (cache)              │                  │   │
│                     │ • session (vault)            │ • Reads          │   │
│                     └─────────────────┘            │   company-       │   │
│                                                    │   secrets.json   │   │
│                                                    └────────┬─────────┘   │
│                                                             │             │
│                                                             ▼             │
│                                                ┌──────────────────────┐   │
│                                                │ Win32 App (Intune)   │   │
│                                                │ • CompanySecretsHost │   │
│                                                │ • company-secrets.json│   │
│                                                └──────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js 20+** (LTS)
- **pnpm 9+**
- **Rust 1.75+** with `wasm32-unknown-unknown` target
- **Chrome 113+** or **Edge 113+** (WebGPU required)
- **Git LFS** (for ONNX model assets)

### Development Setup

```bash
# Clone with LFS
git clone https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.git
cd privacy-guardrail-b2b-plus-company-secrets

# Install Git LFS hooks
git lfs install
git lfs pull

# Install dependencies
pnpm install

# Build WASM module
cd crate && cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../src/wasm --out-name privacy_guardrail_wasm \
  target/wasm32-unknown-unknown/release/privacy_guardrail_wasm.wasm
cd ..

# Development server with HMR
pnpm run dev          # http://localhost:5173

# Load unpacked extension in Chrome
# 1. Open chrome://extensions
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select `dist/`
```

### Building for Production

```bash
# Full build (WASM + extension)
pnpm run build

# Chrome extension only
pnpm run build:ext

# Enterprise Edge (signed CRX)
pnpm run delivery:edge
```

---

## 🏢 Enterprise Deployment (Intune)

### 1. Build Win32 App Package

```bash
# Build Native Messaging Host
cd native-messaging-host
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o CompanySecretsHost.exe

# Create .intunewin package
.\build-intune.ps1 -Version "1.0.0" -RulesPath ".\company-secrets.json"
# Output: dist\intune\CompanySecretsSyncTool_1.0.0.intunewin
```

### 2. Configure Intune

| Setting | Value |
|---------|-------|
| **App type** | Windows app (Win32) |
| **Install command** | `powershell.exe -ExecutionPolicy Bypass -File install.ps1` |
| **Uninstall command** | `powershell.exe -ExecutionPolicy Bypass -File uninstall.ps1` |
| **Detection** | Custom script: `detection.ps1` |
| **Assignment** | Required → Dynamic Group: `KRITIS-Workstations` |

### 3. Managed Policy (OMA-URI)

```
./Device/Vendor/MSFT/Policy/Config/Chrome~Policy~googlechrome~Extensions/{EXTENSION_ID}/companySecrets
```

**Policy JSON** (push via Intune device configuration):

```json
{
  "enabled": true,
  "syncIntervalMinutes": 60,
  "fallbackToCache": true,
  "maxCacheAgeHours": 168
}
```

### 4. Company Secrets Rules Format

Create `company-secrets.json` (deployed via Win32 App to `%ProgramData%\PrivacyGuardrail\`):

```json
{
  "rules": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "pattern": "PRJ-[A-Z]{3}-\\d{4}",
      "entityType": "PROJECT_CODE",
      "replacementTemplate": "ANON_PROJECT_CODE_$1",
      "priority": 150,
      "enabled": true,
      "source": "intune",
      "lastSynced": 1728600000000,
      "version": 1
    },
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "pattern": "INC\\d{7}|RQ\\d{6}|CHG\\d{5}",
      "entityType": "TICKET_ID",
      "replacementTemplate": "ANON_TICKET_ID_$1",
      "priority": 150,
      "enabled": true,
      "source": "intune",
      "lastSynced": 1728600000000,
      "version": 1
    },
    {
      "id": "550e8400-e29b-41d4-a716-446655440002",
      "pattern": "CUST-\\d{8}|CNT-\\d{10}",
      "entityType": "INTERNAL_REF",
      "replacementTemplate": "ANON_INTERNAL_REF_$1",
      "priority": 150,
      "enabled": true,
      "source": "intune",
      "lastSynced": 1728600000000,
      "version": 1
    }
  ]
}
```

---

## 🔧 Configuration

### Managed Policy Schema (`schemas/managed-policy.json`)

All settings are **locked** (user cannot override) when deployed via Intune:

```json
{
  "enabled": true,                    // Master toggle
  "nerProvider": "transformers",      // Local inference only
  "nerModel": "bardsai",              // BardsAI EU multilingual
  "nerWebGpuDtype": "q4f16",          // WebGPU quantization
  "identityVaultEnabled": true,       // Cross-session vault
  "defaultReplacementMode": "placeholder",
  "minConfidence": 0.5,
  "companySecrets": {
    "enabled": true,
    "syncIntervalMinutes": 60,
    "fallbackToCache": true,
    "maxCacheAgeHours": 168
  }
}
```

### Supported Sites (Curated URLs)

- `https://chat.openai.com`
- `https://chatgpt.com`
- `https://claude.ai`
- `https://gemini.google.com`

---

## 🧪 Testing

### Run All Tests

```bash
# Unit + integration tests
pnpm test

# Rust tests
cd crate && cargo test

# E2E tests (requires Chrome)
pnpm run test:e2e
```

### Test Results (Latest)

| Suite | Tests | Passed | Failed |
|-------|-------|--------|--------|
| Unit/Integration | 911 | 911 | 0 |
| Rust (cargo test) | 47 | 47 | 0 |
| System Compatibility | 25 | 25 | 0 |
| **Total** | **983** | **983** | **0** |

### Key Test Scenarios

- ✅ Round-trip: pseudonymize → LLM → de-pseudonymize = original text
- ✅ DE/AT Patterns: All 7 Steuernummer formats, Austrian SSN/UID/Firmenbuch
- ✅ Company Secrets: Dynamic tenant rules apply, precedence works
- ✅ Company Secrets precedence > NER/generic regex
- ✅ Offline: Model loads from cache, detection works without network
- ✅ Performance: <100ms detection, <50MB RAM
- ✅ Intune policy mock: chrome.alarms, chrome.storage.managed

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [Architecture](docs/ARCHITECTURE.md) | System design, data flows, threat model |
| [Engine API](docs/ENGINE_API.md) | LocalPiiEngine interface, types, extension points |
| [Training Guide](docs/TRAINING_GUIDE.md) | Unsloth QLoRA: env → data → train → export → validate |
| [Deployment](docs/DEPLOYMENT.md) | Build, test, sign, ship, enterprise delivery |
| [SBOM](docs/SBOM.md) | CycloneDX components, licenses, hashes |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | WebGPU, model load, fallback debugging |

---

## 🛡 Security & Compliance

### EU AI Act (High-Risk AI System)

| Requirement | Implementation |
|-------------|----------------|
| **Risk Management** | `docs/ai-act/risk-management.md` |
| **Data Governance** | Local-only processing, no telemetry |
| **Technical Documentation** | Annex IV compliant |
| **Record Keeping** | Local hash-chained audit log with HMAC checkpoint (tamper-evident; no external anchoring) |
| **Transparency** | Model card in popup/options |
| **Human Oversight** | Mandatory review overlay (non-bypassable) |
| **Accuracy Monitoring** | Drift detection + confidence thresholds |
| **Cybersecurity** | WASM sandbox, strict CSP, no eval |

### NIS 2 Directive

| Article | Implementation |
|---------|----------------|
| **Art. 21** Risk Management | Threat model in `docs/security/threat-model.md` |
| **Art. 21(2)(d)** Supply Chain | Signed WASM, SBOM, reproducible builds |
| **Art. 23** Incident Reporting | Not implemented: no automatic incident reporting or SIEM forwarding |
| **Art. 24** Supervision | Local audit JSON export with offline `audit:verify` |

### KRITIS / BSI-KritisV

| Section | Implementation |
|---------|----------------|
| **§4** Angriffserkennung | NER + regex = anomaly detection |
| **§5** Meldung an BSI | Not implemented: no SIEM forwarder |
| **§7** Verschlüsselung | Optional AES-256-GCM vault encryption; no network egress |

### Data Sovereignty

- **No US dependencies** — All assets bundled, no remote model fetch
- **EU-only processing** — Model runs in-browser, no server fallback
- **Sovereign cloud ready** — Compatible with Open Telekom Cloud, Stackit, IONOS

---

## 🧩 Extending Company Secrets

### Entity Types

| Type | Use Case | Example Pattern |
|------|----------|-----------------|
| `PROJECT_CODE` | Internal projects | `PRJ-[A-Z]{3}-\d{4}` |
| `TICKET_ID` | ITSM/Jira/ServiceNow | `INC\d{7}\|RQ\d{6}\|CHG\d{5}` |
| `INTERNAL_REF` | Customer/contract IDs | `CUST-\d{8}\|CNT-\d{10}` |
| `CUSTOM_SECRET` | Catch-all | `SECRET_<subtype>_<hash>` |

### Precedence Hierarchy

```
4: Manual (user-approved)
3: Structured Regex (CreditCard, IBAN, SSN, Email, Phone, IP, Date)
2: Company Secrets (PROJECT_CODE, TICKET_ID, INTERNAL_REF, CUSTOM_SECRET)  ← NEW
1: Blocklist / Generic Regex / NER
```

---

## 📦 SBOM (Software Bill of Materials)

Generated via `pnpm run sbom` → CycloneDX 1.6

| Component | Version | License | Purpose |
|-----------|---------|---------|---------|
| `@huggingface/transformers` | 3.x | Apache-2.0 | ONNX inference |
| `onnxruntime-web` | 1.19 | MIT | WebGPU/WASM backend |
| `regex` (Rust) | 1.10 | MIT/Apache-2.0 | Pattern matching |
| `wasm-bindgen` | 0.2.129 | MIT/Apache-2.0 | WASM ↔ JS bridge |
| `serde` | 1.0 | MIT/Apache-2.0 | Serialization |

---

## 🤝 Contributing

```bash
# 1. Fork & branch
git checkout -b feat/your-feature

# 2. Develop with tests
pnpm test
cd crate && cargo test

# 3. Format & lint
pnpm run fmt && pnpm run lint

# 4. PR with description + screenshots (for UI changes)
```

### Code Style

- **Prettier**: 2-space, single quotes, no semicolons, 100-char width
- **TypeScript**: Strict mode, no `any`, explicit returns
- **Rust**: `cargo fmt` + `cargo clippy`
- **Commits**: Conventional (`feat:`, `fix:`, `chore:`, `test:`)

---

## 📄 License

**MIT License** — see [LICENSE](LICENSE) for details.

Third-party dependencies retain their original licenses (MIT, Apache-2.0, CC-BY-4.0).

---

## 🔗 Related Repositories

| Repo | Purpose |
|------|---------|
| [ai-protect-chrome-engine-only](https://github.com/andreasnahrgang/ai-protect-chrome-engine-only-) | Original local-first engine (MiniLM) |
| [ext-anon-server](https://github.com/AI-Protect/ext-anon-server) | Backend PII API (Presidio + spaCy) |

---

## 🆘 Support

- **Issues**: [GitHub Issues](https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets/issues)
- **Security**: security@privacy-guardrail.example.com
- **Enterprise**: enterprise@privacy-guardrail.example.com

---

**Built with ❤️ for enterprise privacy** — Keeping your data private, locally, compliantly.