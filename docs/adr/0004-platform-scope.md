# Platform scope: Windows and macOS first, Linux best-effort, Chrome and Edge first

- **Status:** Accepted — 2026-11-26
- **Accepted with:** Chrome and Edge, Windows and macOS are GA; Linux is best-effort; Firefox is later.
- **Date:** 2026-11-26
- **Feature:** D6, D7, F1, F2
- **Supersedes:** none

## Context

The current enterprise path is Windows-only: PowerShell installer, Intune Win32 app, and a Windows
native messaging host. Enterprise demand is broader, but every additional platform multiplies
installer, signing, MDM, and support work.

## Decision (proposed)

| Dimension | GA scope | Later / best-effort |
|---|---|---|
| Browser | Chrome, Edge (Chromium) | Firefox ESR |
| OS | Windows 10/11, macOS 13+ | Linux (DEB/RPM) |
| Install | MSI/MSIX, PKG | DEB/RPM, tarball |
| MDM | Intune, GPO/ADMX, Jamf | Workspace ONE |
| NMH | Windows service/executable, macOS LaunchAgent | Linux systemd unit |

- Windows and macOS are release-blocking for GA.
- Linux is supported best-effort until a customer funds the packaging and support work.
- Firefox is a separate build and is not part of the first enterprise release.

## Considered options

**Windows-only.** Rejected: excludes a large share of enterprise fleets and blocks macOS-heavy
customers.

**All platforms at once.** Rejected: too much surface for the first enterprise release; signing,
notarization, and MDM templates each need real testing.

**Browser-only, no NMH.** Rejected as the only path: managed storage cannot carry signed rule
bundles and some customers require local file delivery.

## Consequences

- Code signing and notarization become release-blocking on two platforms.
- The native messaging host needs a cross-platform protocol and per-OS installation.
- Support must document a compatibility matrix and known limitations per platform.
- The extension manifest and permission audit must be identical across Chrome and Edge.
