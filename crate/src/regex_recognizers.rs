use regex::Regex;
use std::sync::{LazyLock, Mutex};

/// Company-rule limits. The same numbers are enforced in the extension and
/// the native host so a rule that reaches the matcher is bounded.
const MAX_COMPANY_RULES: usize = 5_000;
const MAX_COMPANY_PATTERN_LEN: usize = 2_048;
const MAX_MATCHES_PER_RULE: usize = 1_000;
const MAX_COMPANY_SPANS: usize = 10_000;
const MAX_COMPANY_SCAN_BYTES: usize = 1_000_000;
const COMPANY_RULE_TIME_BUDGET_MS: f64 = 50.0;

#[cfg(target_arch = "wasm32")]
fn now_ms() -> f64 {
    js_sys::Date::now()
}

#[cfg(not(target_arch = "wasm32"))]
fn now_ms() -> f64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

fn is_acceptable_company_pattern(pattern: &str) -> bool {
    !pattern.is_empty() && pattern.len() <= MAX_COMPANY_PATTERN_LEN
}

use crate::types::{DetectionSource, EntityType, PiiSpan};

/// A compiled regex recognizer for a specific PII type.
struct Recognizer {
    pattern: &'static LazyLock<Regex>,
    entity_type: EntityType,
    base_score: f64,
}

/// Company secret rule provided at runtime via WASM bridge.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct WasmCompanyRule {
    pub id: String,
    pub pattern: String,
    pub entity_type: String,
    pub replacement: String,
    pub priority: i32,
    pub source: String,
    #[serde(default)]
    pub custom_entity_type: Option<String>,
}

struct CompiledCompanyRule {
    id: String,
    regex: Regex,
    entity_type: EntityType,
    replacement: String,
    priority: i32,
    custom_entity_type: Option<String>,
}

/// Thread-safe storage for dynamically loaded company secret rules.
static COMPANY_RULES: Mutex<Vec<CompiledCompanyRule>> = Mutex::new(Vec::new());

/// Update company secret rules from WASM bridge (called from JS).
/// Replaces all existing rules.
pub fn update_company_rules(rules: Vec<WasmCompanyRule>) -> Result<usize, Vec<String>> {
    if rules.len() > MAX_COMPANY_RULES {
        return Err(vec![format!(
            "rule bundle contains {} rules, limit is {}",
            rules.len(),
            MAX_COMPANY_RULES
        )]);
    }

    let mut compiled = Vec::new();
    let mut errors = Vec::new();
    for (index, rule) in rules.into_iter().enumerate() {
        if !is_acceptable_company_pattern(&rule.pattern) {
            errors.push(format!("rule {index}: pattern is empty or oversized"));
            continue;
        }
        let entity_type = match parse_company_entity_type(&rule.entity_type) {
            Ok(entity_type) => entity_type,
            Err(_) => {
                errors.push(format!("rule {index}: unsupported entity type"));
                continue;
            }
        };
        match Regex::new(&rule.pattern) {
            Ok(regex) => compiled.push(CompiledCompanyRule {
                id: rule.id,
                regex,
                entity_type,
                replacement: rule.replacement,
                priority: rule.priority,
                custom_entity_type: rule.custom_entity_type,
            }),
            Err(_) => errors.push(format!("rule {index}: pattern is not RE2-compatible")),
        }
    }

    // Atomic: one bad rule rejects the whole bundle and leaves the previous
    // rules in place. Error strings never include the pattern.
    if !errors.is_empty() {
        return Err(errors);
    }

    // Sort by priority desc, then pattern length desc.
    compiled.sort_by(|a, b| {
        b.priority
            .cmp(&a.priority)
            .then(b.regex.as_str().len().cmp(&a.regex.as_str().len()))
    });
    let applied = compiled.len();
    *COMPANY_RULES.lock().unwrap() = compiled;
    Ok(applied)
}

/// Run company secret recognizers against the input text.
pub fn detect_company_secrets(text: &str) -> Vec<PiiSpan> {
    if text.len() > MAX_COMPANY_SCAN_BYTES {
        // Company rules are intentionally skipped on very large input. Built-in
        // regexes still run in the pipeline; the cap keeps thousands of rules
        // from multiplying the scan cost.
        return Vec::new();
    }

    let rules = COMPANY_RULES.lock().unwrap();
    let started = now_ms();
    let mut spans = Vec::new();

    'rules: for rule in rules.iter() {
        if spans.len() >= MAX_COMPANY_SPANS {
            break;
        }
        let mut matches = 0usize;
        for mat in rule.regex.find_iter(text) {
            matches += 1;
            if matches > MAX_MATCHES_PER_RULE || spans.len() >= MAX_COMPANY_SPANS {
                break;
            }
            if matches % 64 == 0 && now_ms() - started > COMPANY_RULE_TIME_BUDGET_MS {
                break 'rules;
            }
            let mut span = PiiSpan::new(
                mat.start(),
                mat.end(),
                rule.entity_type.clone(),
                0.99, // Company secrets = high confidence (exact regex)
                mat.as_str().to_string(),
                DetectionSource::Regex,
            );
            span.rule_id = Some(rule.id.clone());
            span.custom_entity_type = rule.custom_entity_type.clone();
            spans.push(span);
        }
        if now_ms() - started > COMPANY_RULE_TIME_BUDGET_MS {
            break;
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
                recognizer.entity_type.clone(),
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
    use std::sync::Mutex;

    static COMPANY_RULE_TEST_LOCK: Mutex<()> = Mutex::new(());
    use std::time::Instant;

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
        assert!(phones.len() >= 1);
        assert!(phones[0].text.contains("212"));
    }

    #[test]
    fn test_phone_international() {
        let spans = detect_regex("Call +49 30 12345678");
        let phones: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Phone)
            .collect();
        assert!(phones.len() >= 1);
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
        assert!(dates.len() >= 1);
    }

    #[test]
    fn test_date_written() {
        let spans = detect_regex("Born on January 15, 2024");
        let dates: Vec<_> = spans
            .iter()
            .filter(|s| s.entity_type == EntityType::Date)
            .collect();
        assert!(dates.len() >= 1);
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
        let types: Vec<_> = spans.iter().map(|s| s.entity_type.clone()).collect();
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
    fn redos_corpus_is_linear() {
        // Classic catastrophic-backtracking shapes. The Rust regex crate uses a
        // finite automaton, so these must complete in bounded time.
        let text = format!("{}!", "a".repeat(50_000));
        for pattern in ["(a+)+$", "(a|aa)+$", "(.*a){20}", "^(a+)+$"] {
            let regex = Regex::new(pattern).expect("pattern compiles");
            let started = Instant::now();
            let _ = regex.is_match(&text);
            assert!(
                started.elapsed().as_millis() < 500,
                "pattern {pattern} took too long"
            );
        }
    }

    #[test]
    fn company_pattern_limits_reject_oversized_rules() {
        assert!(is_acceptable_company_pattern("PRJ-[A-Z]{3}"));
        assert!(!is_acceptable_company_pattern(""));
        assert!(!is_acceptable_company_pattern(&"a".repeat(MAX_COMPANY_PATTERN_LEN + 1)));
    }

    #[test]
    fn company_span_carries_rule_id() {
        let _guard = COMPANY_RULE_TEST_LOCK.lock().unwrap();
        use crate::regex_recognizers::detect_company_secrets;
        use crate::regex_recognizers::update_company_rules;

        let rule = WasmCompanyRule {
            id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
            pattern: "PRJ-[A-Z]{3}".to_string(),
            entity_type: "PROJECT_CODE".to_string(),
            replacement: "ANON".to_string(),
            priority: 150,
            source: "company-secret".to_string(),
            custom_entity_type: Some("PROJECT_LABEL".to_string()),
        };
        assert!(update_company_rules(vec![rule]).is_ok());
        let spans = detect_company_secrets("PRJ-ABC");
        assert_eq!(
            spans[0].rule_id.as_deref(),
            Some("550e8400-e29b-41d4-a716-446655440000")
        );
        assert_eq!(spans[0].custom_entity_type.as_deref(), Some("PROJECT_LABEL"));
        let _ = update_company_rules(Vec::new());
    }

    #[test]
    fn invalid_bundle_does_not_replace_last_good_rules() {
        let _guard = COMPANY_RULE_TEST_LOCK.lock().unwrap();
        use crate::regex_recognizers::update_company_rules;
        use crate::regex_recognizers::detect_company_secrets;
        use crate::types::EntityType;

        let valid = WasmCompanyRule {
            id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
            pattern: "PRJ-[A-Z]{3}".to_string(),
            entity_type: "PROJECT_CODE".to_string(),
            replacement: "ANON".to_string(),
            priority: 150,
            source: "company-secret".to_string(),
            custom_entity_type: None,
        };
        assert!(update_company_rules(vec![valid.clone()]).is_ok());
        assert!(detect_company_secrets("PRJ-ABC").iter().any(|span| span.entity_type == EntityType::ProjectCode));

        let invalid = WasmCompanyRule {
            id: "550e8400-e29b-41d4-a716-446655440001".to_string(),
            pattern: "(?=a)".to_string(),
            entity_type: "PROJECT_CODE".to_string(),
            replacement: "ANON".to_string(),
            priority: 150,
            source: "company-secret".to_string(),
            custom_entity_type: None,
        };
        assert!(update_company_rules(vec![valid, invalid]).is_err());
        assert!(
            detect_company_secrets("PRJ-ABC").iter().any(|span| span.entity_type == EntityType::ProjectCode),
            "last known good rules must remain active"
        );
        let _ = update_company_rules(Vec::new());
    }

    #[test]
    fn company_rule_input_cap_skips_large_text() {
        let text = "a".repeat(MAX_COMPANY_SCAN_BYTES + 1);
        assert!(detect_company_secrets(&text).is_empty());
    }

    // Golden: the cross-language rule contract documented in
    // docs/security/regex-safety.md. TypeScript (src/shared/regex-safety.ts)
    // and Go (native-messaging-host/rules/validation.go) hold the same
    // values; change them together, or the contract drifts silently between
    // the authoring gates and the matcher.
    #[test]
    fn company_contract_golden_matches_documented_limits() {
        assert_eq!(MAX_COMPANY_RULES, 5_000);
        assert_eq!(MAX_COMPANY_PATTERN_LEN, 2_048);
        assert_eq!(MAX_MATCHES_PER_RULE, 1_000);
        assert_eq!(MAX_COMPANY_SPANS, 10_000);
        assert_eq!(MAX_COMPANY_SCAN_BYTES, 1_000_000);
        assert_eq!(COMPANY_RULE_TIME_BUDGET_MS, 50.0);
    }
}
