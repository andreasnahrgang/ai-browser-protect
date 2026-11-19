use regex::Regex;
use std::sync::{LazyLock, Mutex};

use crate::types::{DetectionSource, EntityType, PiiSpan};

/// A compiled regex recognizer for a specific PII type.
struct Recognizer {
    pattern: &'static LazyLock<Regex>,
    entity_type: EntityType,
    base_score: f64,
}

/// Company secret rule provided at runtime via WASM bridge.
///
/// The TypeScript wire type additionally carries `replacement` and `source`
/// fields; serde ignores unknown fields, so only what the pipeline uses is
/// declared here.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct WasmCompanyRule {
    pub pattern: String,
    pub entity_type: String,
    pub priority: i32,
}

struct CompiledCompanyRule {
    regex: Regex,
    entity_type: EntityType,
    priority: i32,
}

/// A rule that was rejected during an update, with the reason it was dropped.
#[derive(Debug, Clone, serde::Serialize)]
pub struct RejectedCompanyRule {
    /// Zero-based index of the rule in the submitted array.
    pub index: usize,
    /// The submitted pattern (for diagnostics in the extension's audit log).
    pub pattern: String,
    /// Why the rule was rejected ("unsupported entity type" | "invalid regex").
    pub reason: String,
}

/// Result of a company-rules update: how many rules the pipeline now uses and
/// which submissions were dropped (and why) so the extension can surface them.
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct CompanyRulesUpdateReport {
    pub accepted: usize,
    pub rejected: Vec<RejectedCompanyRule>,
    /// Set only when the submitted payload itself could not be processed
    /// (e.g. unparseable JSON); `rejected` carries per-rule rejections.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Thread-safe storage for dynamically loaded company secret rules.
static COMPANY_RULES: Mutex<Vec<CompiledCompanyRule>> = Mutex::new(Vec::new());

/// Update company secret rules from WASM bridge (called from JS).
/// Replaces all existing rules and reports which rules were accepted or
/// rejected so invalid Intune patterns are visible instead of silently lost.
pub fn update_company_rules(rules: Vec<WasmCompanyRule>) -> CompanyRulesUpdateReport {
    let mut compiled = Vec::new();
    let mut rejected = Vec::new();
    for (index, rule) in rules.into_iter().enumerate() {
        let entity_type = match parse_company_entity_type(&rule.entity_type) {
            Ok(entity_type) => entity_type,
            Err(_) => {
                rejected.push(RejectedCompanyRule {
                    index,
                    pattern: rule.pattern.clone(),
                    reason: "unsupported entity type".to_string(),
                });
                continue;
            }
        };
        let regex = match Regex::new(&rule.pattern) {
            Ok(regex) => regex,
            Err(_) => {
                rejected.push(RejectedCompanyRule {
                    index,
                    pattern: rule.pattern.clone(),
                    reason: "invalid regex".to_string(),
                });
                continue;
            }
        };
        compiled.push(CompiledCompanyRule {
            regex,
            entity_type,
            priority: rule.priority,
        });
    }
    // Sort by priority desc, then pattern length desc
    compiled.sort_by(|a, b| {
        b.priority
            .cmp(&a.priority)
            .then(b.regex.as_str().len().cmp(&a.regex.as_str().len()))
    });
    let accepted = compiled.len();
    *COMPANY_RULES.lock().unwrap() = compiled;
    CompanyRulesUpdateReport {
        accepted,
        rejected,
        error: None,
    }
}

/// Run company secret recognizers against the input text.
pub fn detect_company_secrets(text: &str) -> Vec<PiiSpan> {
    let rules = COMPANY_RULES.lock().unwrap();
    let mut spans = Vec::new();
    for rule in rules.iter() {
        for mat in rule.regex.find_iter(text) {
            spans.push(PiiSpan::new(
                mat.start(),
                mat.end(),
                rule.entity_type,
                0.99, // Company secrets = high confidence (exact regex)
                mat.as_str().to_string(),
                DetectionSource::Regex,
            ));
        }
    }
    spans
}

fn parse_company_entity_type(s: &str) -> Result<EntityType, ()> {
    match s {
        "PROJECT_CODE" => Ok(EntityType::ProjectCode),
        "TICKET_ID" => Ok(EntityType::TicketId),
        "INTERNAL_REF" => Ok(EntityType::InternalRef),
        "CUSTOM_SECRET" => Ok(EntityType::CustomSecret),
        _ => Err(()),
    }
}

// --- Compiled regex patterns (compiled once, reused across calls) ---

static EMAIL_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b").unwrap());

static PHONE_RE: LazyLock<Regex> = LazyLock::new(|| {
    // Phones need structural cues so bare digit runs (years, IDs) don't match.
    Regex::new(concat!(
        r"(?:",
        // International with leading +: +49 30 12345678, +1-212-555-1234, +442012345678
        r"\+\d{1,3}[\s\-.]?\(?\d{1,4}\)?[\s\-.]?\d{1,4}[\s\-.]?\d{1,9}",
        // Parenthesized area code: (212) 555-1234, (030) 1234567
        r"|\(\d{2,5}\)[\s\-.]?\d{2,4}[\s\-.]?\d{2,9}",
        // Three groups separated by space/dash/dot: 212-555-1234
        r"|\b\d{2,4}[\s\-.]\d{2,4}[\s\-.]\d{2,9}\b",
        // Two groups, second one long: 030 12345678
        r"|\b\d{2,5}[\s\-.]\d{6,12}\b",
        r")"
    ))
    .unwrap()
});

static SSN_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b\d{3}-\d{2}-\d{4}\b").unwrap());

static CREDIT_CARD_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b(?:\d{4}[\s\-]?){3}\d{4}\b").unwrap());

static IP_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b")
        .unwrap()
});

static IBAN_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\b[A-Z]{2}\d{2}[\s]?[\dA-Z]{4}[\s]?(?:[\dA-Z]{4}[\s]?){1,7}[\dA-Z]{1,4}\b")
        .unwrap()
});

static DATE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?:",
        // DD/MM/YYYY or MM/DD/YYYY or YYYY-MM-DD
        r"\b\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b",
        r"|\b\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}\b",
        // Month DD, YYYY
        r"|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}\b",
        r")"
    ))
    .unwrap()
});

const RECOGNIZERS: &[Recognizer] = &[
    Recognizer {
        pattern: &EMAIL_RE,
        entity_type: EntityType::Email,
        base_score: 0.95,
    },
    Recognizer {
        pattern: &PHONE_RE,
        entity_type: EntityType::Phone,
        base_score: 0.70,
    },
    Recognizer {
        pattern: &SSN_RE,
        entity_type: EntityType::Ssn,
        base_score: 0.80,
    },
    Recognizer {
        pattern: &CREDIT_CARD_RE,
        entity_type: EntityType::CreditCard,
        base_score: 0.75,
    },
    Recognizer {
        pattern: &IP_RE,
        entity_type: EntityType::IpAddress,
        base_score: 0.85,
    },
    Recognizer {
        pattern: &IBAN_RE,
        entity_type: EntityType::Iban,
        base_score: 0.80,
    },
    Recognizer {
        pattern: &DATE_RE,
        entity_type: EntityType::Date,
        base_score: 0.60,
    },
];

fn is_full_match(pattern: &Regex, text: &str) -> bool {
    pattern
        .find(text)
        .is_some_and(|mat| mat.start() == 0 && mat.end() == text.len())
}

/// Run all regex recognizers against the input text.
/// Returns candidate PII spans with their type and base confidence score.
pub fn detect_regex(text: &str) -> Vec<PiiSpan> {
    let mut spans = Vec::new();

    for recognizer in RECOGNIZERS {
        for mat in recognizer.pattern.find_iter(text) {
            if recognizer.entity_type == EntityType::Phone && is_full_match(&DATE_RE, mat.as_str())
            {
                continue;
            }

            spans.push(PiiSpan::new(
                mat.start(),
                mat.end(),
                recognizer.entity_type,
                recognizer.base_score,
                mat.as_str().to_string(),
                DetectionSource::Regex,
            ));
        }
    }

    spans
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The company-rule tests share one global rule set, so they must not
    /// interleave: an update from one test would otherwise be visible to a
    /// detection in another. Tests that touch `COMPANY_RULES` take this lock.
    static COMPANY_TEST_LOCK: Mutex<()> = Mutex::new(());

    #[test]
    fn test_email_detection() {
        let spans = detect_regex("Contact me at john.doe@example.com please");
        assert_eq!(spans.len(), 1);
        assert_eq!(spans[0].entity_type, EntityType::Email);
        assert_eq!(spans[0].text, "john.doe@example.com");
    }

    #[test]
    fn test_multiple_emails() {
        let spans = detect_regex("Send to a@b.com and c@d.org");
        let emails: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Email)
            .collect();
        assert_eq!(emails.len(), 2);
    }

    #[test]
    fn test_phone_us_format() {
        let spans = detect_regex("Call 212-555-1234");
        let phones: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Phone)
            .collect();
        assert!(!phones.is_empty());
        assert!(phones[0].text.contains("212"));
    }

    #[test]
    fn test_phone_international() {
        let spans = detect_regex("Call +49 30 12345678");
        let phones: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Phone)
            .collect();
        assert!(!phones.is_empty());
    }

    #[test]
    fn test_german_numeric_date_is_not_phone() {
        let spans = detect_regex("Geburtsdatum 15.01.1990");
        let phones: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Phone)
            .collect();
        let dates: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Date)
            .collect();

        assert!(phones.is_empty());
        assert_eq!(dates.len(), 1);
        assert_eq!(dates[0].text, "15.01.1990");
    }

    #[test]
    fn test_year_numbers_are_not_phones() {
        let texts = [
            "Born in 1990",
            "Released in 2023",
            "between 2020 and 2024",
            "page 12345",
            "order 1234567",
        ];
        for text in texts {
            let phones: Vec<_> = detect_regex(text)
                .into_iter()
                .filter(|s| s.entity_type == EntityType::Phone)
                .collect();
            assert!(phones.is_empty(), "expected no phones in {text:?}, got {phones:?}");
        }
    }

    #[test]
    fn test_ssn() {
        let spans = detect_regex("SSN: 123-45-6789");
        let ssns: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Ssn)
            .collect();
        assert_eq!(ssns.len(), 1);
        assert_eq!(ssns[0].text, "123-45-6789");
    }

    #[test]
    fn test_credit_card() {
        let spans = detect_regex("Card: 4111-1111-1111-1111");
        let ccs: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::CreditCard)
            .collect();
        assert_eq!(ccs.len(), 1);
    }

    #[test]
    fn test_credit_card_spaces() {
        let spans = detect_regex("Card: 4111 1111 1111 1111");
        let ccs: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::CreditCard)
            .collect();
        assert_eq!(ccs.len(), 1);
    }

    #[test]
    fn test_ip_address() {
        let spans = detect_regex("Server at 192.168.1.1 is down");
        let ips: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::IpAddress)
            .collect();
        assert_eq!(ips.len(), 1);
        assert_eq!(ips[0].text, "192.168.1.1");
    }

    #[test]
    fn test_ip_address_invalid_octets() {
        // 999.999.999.999 should not match the IP pattern
        let spans = detect_regex("Address 999.999.999.999");
        let ips: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::IpAddress)
            .collect();
        assert_eq!(ips.len(), 0);
    }

    #[test]
    fn test_iban() {
        let spans = detect_regex("IBAN: DE89370400440532013000");
        let ibans: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Iban)
            .collect();
        assert_eq!(ibans.len(), 1);
    }

    #[test]
    fn test_date_iso() {
        let spans = detect_regex("Born on 1990-01-15");
        let dates: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Date)
            .collect();
        assert!(!dates.is_empty());
    }

    #[test]
    fn test_date_written() {
        let spans = detect_regex("Born on January 15, 2024");
        let dates: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Date)
            .collect();
        assert!(!dates.is_empty());
    }

    #[test]
    fn test_no_pii() {
        let spans = detect_regex("What is the weather today?");
        assert!(spans.is_empty());
    }

    #[test]
    fn test_empty_input() {
        let spans = detect_regex("");
        assert!(spans.is_empty());
    }

    #[test]
    fn test_mixed_pii() {
        let text = "Hi, my name is David and my email is david@corp.com. Call me at 212-555-1234.";
        let spans = detect_regex(text);
        let types: Vec<_> = spans.iter().map(|s| s.entity_type).collect();
        assert!(types.contains(&EntityType::Email));
        assert!(types.contains(&EntityType::Phone));
    }

    #[test]
    fn test_partial_email_no_match() {
        let spans = detect_regex("not-an-email@");
        let emails: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Email)
            .collect();
        assert_eq!(emails.len(), 0);
    }

    #[test]
    fn update_company_rules_reports_accepted_and_rejected() {
        let _guard = COMPANY_TEST_LOCK.lock().unwrap();
        let report = update_company_rules(vec![
            WasmCompanyRule {
                pattern: "PRJ-[A-Z]{3}-\\d{4}".to_string(),
                entity_type: "PROJECT_CODE".to_string(),
                priority: 150,
            },
            WasmCompanyRule {
                pattern: "(bad[".to_string(),
                entity_type: "TICKET_ID".to_string(),
                priority: 150,
            },
            WasmCompanyRule {
                pattern: "SECRET-[0-9]+".to_string(),
                entity_type: "NOT_A_TYPE".to_string(),
                priority: 150,
            },
        ]);

        assert_eq!(report.accepted, 1);
        assert_eq!(report.rejected.len(), 2);
        assert_eq!(report.rejected[0].index, 1);
        assert_eq!(report.rejected[0].reason, "invalid regex");
        assert_eq!(report.rejected[1].index, 2);
        assert_eq!(report.rejected[1].reason, "unsupported entity type");
        assert_eq!(report.error, None);

        // The accepted rule must be active for detection.
        let spans = detect_company_secrets("see PRJ-ABC-1234 today");
        assert_eq!(spans.len(), 1);
        assert_eq!(spans[0].entity_type, EntityType::ProjectCode);

        // Restore an empty rule set for other tests.
        update_company_rules(Vec::new());
    }

    #[test]
    fn update_company_rules_replaces_previous_set() {
        let _guard = COMPANY_TEST_LOCK.lock().unwrap();
        update_company_rules(vec![WasmCompanyRule {
            pattern: "ALPHA-\\d+".to_string(),
            entity_type: "PROJECT_CODE".to_string(),
            priority: 150,
        }]);
        assert_eq!(detect_company_secrets("ALPHA-12").len(), 1);

        let report = update_company_rules(Vec::new());
        assert_eq!(report.accepted, 0);
        assert!(report.rejected.is_empty());
        assert_eq!(detect_company_secrets("ALPHA-12").len(), 0);
    }

    /// The starter pack is the reference contract: every pattern must compile
    /// under the authoritative Rust engine, and every shipped example must
    /// produce the documented outcome. A rule that fails here cannot ship.
    #[test]
    fn starter_pack_compiles_and_matches_its_examples() {
        let _guard = COMPANY_TEST_LOCK.lock().unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../packs/starter/company-secrets.json");
        let raw = std::fs::read_to_string(&path)
            .unwrap_or_else(|err| panic!("starter pack missing at {}: {err}", path.display()));
        let pack: serde_json::Value =
            serde_json::from_str(&raw).expect("starter pack must be valid JSON");
        let rules = pack["rules"].as_array().expect("starter pack needs a rules array");
        assert_eq!(rules.len(), 10, "the starter pack is the documented 10 rules");

        let wire: Vec<WasmCompanyRule> = rules
            .iter()
            .map(|rule| WasmCompanyRule {
                pattern: rule["pattern"].as_str().expect("pattern").to_string(),
                entity_type: rule["entityType"].as_str().expect("entityType").to_string(),
                priority: rule["priority"].as_i64().expect("priority") as i32,
            })
            .collect();
        let report = update_company_rules(wire);
        assert_eq!(report.accepted, 10, "rejected rules: {:?}", report.rejected);
        assert!(report.rejected.is_empty());

        for rule in rules {
            let entity = match rule["entityType"].as_str().expect("entityType") {
                "PROJECT_CODE" => EntityType::ProjectCode,
                "TICKET_ID" => EntityType::TicketId,
                "INTERNAL_REF" => EntityType::InternalRef,
                "CUSTOM_SECRET" => EntityType::CustomSecret,
                other => panic!("unexpected starter entity type {other}"),
            };
            for positive in rule["examples"]["positive"].as_array().expect("positive examples") {
                let text = positive.as_str().expect("positive text");
                let spans = detect_company_secrets(text);
                assert!(
                    spans.iter().any(|span| span.entity_type == entity),
                    "positive example {text:?} did not match {entity:?}"
                );
            }
            for negative in rule["examples"]["negative"].as_array().expect("negative examples") {
                let text = negative.as_str().expect("negative text");
                let spans = detect_company_secrets(text);
                assert!(
                    !spans.iter().any(|span| span.entity_type == entity),
                    "negative example {text:?} unexpectedly matched {entity:?}"
                );
            }
        }

        update_company_rules(Vec::new());
    }
}
