Difference from the DFKI Privacy Guardrail extension

ai browser protect is a separate Chrome Web Store listing that builds on the open-source Privacy Guardrail project by DFKI (upstream commit 45fc25af4e12bb38cb2707049e5fadb743b470f3). The existing DFKI public extension is listed separately in the Chrome Web Store under item ID mcfmihbghefbeeaapopamagaalkbanmp (v0.5.2): https://chromewebstore.google.com/detail/mcfmihbghefbeeaapopamagaalkbanmp

Shared foundation:
• Local, in-browser detection and review of personal data before pasting into supported chat sites (ChatGPT, Claude, Gemini).
• Local WASM pattern recognizers and a packaged ONNX Runtime Web NER model; no remote inference.
• Local review overlay, placeholder replacement, local vault, restoration, and content-free local audit log.
• Apache-2.0 license. The upstream NOTICE file and supplementary Terms of Use (TERMS.md) contain attribution and additional terms; the DFKI name, DFKI logo, Privacy Guardrail name, and project logos are not licensed under Apache-2.0 except as required for reasonable and customary use in describing the origin of the work and reproducing the NOTICE file. Third-party components remain under their own licenses.

What ai browser protect adds:
• Enterprise manifest surface: nativeMessaging, scripting, optional_host_permissions https://*/*, and storage.managed_schema. It still has no activeTab, no clipboardRead/clipboardWrite, and no required <all_urls> host permission.
• Managed policy through Chrome managed storage using schemas/managed-policy.json, including protection, sensitivity, enforcement, fail-closed paste handling, kill switch, custom chat hosts, company-secrets settings, audit retention, and SIEM opt-in.
• Optional customer-installed native messaging host com.privacyguardrail.secrets, allowlisted to the Enterprise extension origin(s) the store-assigned Chrome Web Store item origin chrome-extension://<CWS_ITEM_ID>/ for CWS installs (existing draft `ebpchenpepepljlgohbjljiiaddmhkbm` if that draft is used) and, for legacy keyed local/development installs only, chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/, for signed company rule bundles, signed policy bundles, OS-keystore vault key wrapping, local audit anchoring, fleet-status metadata, and metadata-only SIEM export.
• Up to 20 managed-policy custom chat hosts, each requiring an exact-origin user grant in the Options page before the extension registers its bundled content scripts.
• Optional SIEM forwarding: off by default, metadata-only, customer-configured HTTPS endpoint, bearer or host-side mTLS, sent by the host, never to the provider.
• Enterprise manifest is keyless (no manifest key); a store install receives the store-assigned item ID, and an unpacked keyless build gets a browser path-derived ID. The legacy keyed local/development extension ID was kbjpjdaankeccmhcpkcleimcmhlahhlk. The upstream public extension uses ID gpjhocajjbfabmaamiabdnnmckfapbkl; keeping the listings and IDs separate keeps the public consumer permission surface small and lets enterprise administrators review the added permissions as a distinct item.

Why a separate listing has distinct value:
• The public build remains browser-only with no native messaging, no scripting permission, no optional host permissions, and no managed-policy schema.
• Enterprise administrators can deploy managed policy, signed rules, audit metadata, and optional host-backed features without broadening the public listing's permissions or implying that host-backed features are part of the consumer extension.
• Core paste review in Enterprise still works without the native host; host-backed features are optional and customer-installed.

Attribution and legal notice:
ai browser protect credits DFKI as the upstream project author under Apache-2.0. DFKI is not claimed as publisher, sponsor, or endorser of this Enterprise listing. DFKI marks and logos are attributed only as upstream attribution and are not used to imply endorsement. Legal publisher / provider for the Enterprise listing: Andreas Nahrgang, Delugstraße 9/4/4, 1190 Wien, Austria; contact: andreas.nahrgang@gmail.com. Enterprise source / release location: https://github.com/andreasnahrgang/ai-browser-protect.
