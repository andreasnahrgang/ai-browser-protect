mod checksum;
mod context;
mod merger;
mod pipeline;
mod regex_recognizers;
pub mod types;

use regex_recognizers::{CompanyRulesUpdateReport, WasmCompanyRule};
use types::{PiiSpan, PipelineConfig};
use wasm_bindgen::prelude::*;

/// The failure shape of the span boundary.
///
/// The TypeScript bridge rejects any payload that is not a span array, so a
/// failed run must never look like a successful empty one: returning `[]` would
/// silently downgrade a corrupt pipeline result to "no PII found". The bridge
/// recognises this object and raises the message as a malformed-output error.
fn span_error_json(message: &str) -> String {
    serde_json::json!({ "error": message }).to_string()
}

/// Run the full PII detection pipeline on the input text.
///
/// Returns a JSON-serialized array of PiiSpan objects.
///
/// # Arguments
/// * `text` - The input text to scan for PII
/// * `config_json` - Optional JSON string with PipelineConfig overrides.
///   If empty or invalid, defaults are used.
#[wasm_bindgen]
pub fn detect_pii(text: &str, config_json: &str) -> String {
    let config = PipelineConfig::from_json_or_default(config_json);

    let spans = pipeline::detect(text, &config);
    serde_json::to_string(&spans)
        .unwrap_or_else(|err| span_error_json(&format!("failed to serialize spans: {err}")))
}

/// Run the PII detection pipeline with externally produced NER candidate spans.
///
/// The external spans are JSON-serialized PiiSpan objects. Rust validates byte
/// offsets and source metadata, then owns context scoring, merging, and final
/// filtering with regex detections. A malformed payload fails the run instead
/// of degrading to pattern-only detection.
#[wasm_bindgen]
pub fn detect_pii_with_external_spans(
    text: &str,
    config_json: &str,
    external_spans_json: &str,
) -> String {
    let config = PipelineConfig::from_json_or_default(config_json);
    let external_spans: Vec<PiiSpan> = if external_spans_json.is_empty() {
        Vec::new()
    } else {
        match serde_json::from_str(external_spans_json) {
            Ok(spans) => spans,
            Err(err) => {
                return span_error_json(&format!("invalid external spans JSON: {err}"));
            }
        }
    };

    let spans = pipeline::detect_with_external_spans(text, &config, external_spans);
    serde_json::to_string(&spans)
        .unwrap_or_else(|err| span_error_json(&format!("failed to serialize spans: {err}")))
}

/// Update company secret rules from the extension (via Intune/Native Messaging).
///
/// Replaces the active rule set and returns a JSON report of the update:
/// `{"accepted": n, "rejected": [{"index", "pattern", "reason"}], "error"?}`.
/// Rules whose entity type is unsupported or whose pattern fails to compile in
/// the Rust `regex` engine are rejected individually; the caller can surface
/// them to the enterprise audit trail.
///
/// # Arguments
/// * `rules_json` - JSON array of WasmCompanyRule objects.
#[wasm_bindgen]
pub fn update_company_rules(rules_json: &str) -> String {
    if rules_json.trim().is_empty() {
        let report = regex_recognizers::update_company_rules(Vec::new());
        return serde_json::to_string(&report).unwrap_or_else(|_| "{}".to_string());
    }
    let rules: Vec<WasmCompanyRule> = match serde_json::from_str(rules_json) {
        Ok(rules) => rules,
        Err(err) => {
            let report = CompanyRulesUpdateReport {
                accepted: 0,
                rejected: Vec::new(),
                error: Some(format!("invalid rules JSON: {err}")),
            };
            return serde_json::to_string(&report).unwrap_or_else(|_| {
                "{\"accepted\":0,\"rejected\":[],\"error\":\"invalid rules JSON\"}".to_string()
            });
        }
    };
    let report = regex_recognizers::update_company_rules(rules);
    serde_json::to_string(&report).unwrap_or_else(|_| "{}".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn malformed_external_spans_fails_the_run() {
        let payload = detect_pii_with_external_spans("hello", "", "{not json");
        let parsed: serde_json::Value = serde_json::from_str(&payload).unwrap();
        let error = parsed["error"].as_str().expect("failure payload carries an error");
        assert!(error.contains("invalid external spans JSON"));
    }

    #[test]
    fn empty_external_spans_still_returns_a_span_array() {
        let payload = detect_pii_with_external_spans("hello", "", "");
        let parsed: serde_json::Value = serde_json::from_str(&payload).unwrap();
        assert!(parsed.is_array());
    }
}
