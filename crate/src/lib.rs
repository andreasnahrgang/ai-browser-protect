mod checksum;
mod context;
mod merger;
mod ner;
mod pipeline;
mod regex_recognizers;
mod tokenizer;
pub mod types;

use regex_recognizers::WasmCompanyRule;
use types::PipelineConfig;
use wasm_bindgen::prelude::*;

/// Initialize the WASM module. Called once on load.
#[wasm_bindgen]
pub fn init() {
    // Future: set up panic hook for better error messages in browser console
    // when console_error_panic_hook feature is added.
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
    serde_json::to_string(&spans).unwrap_or_else(|_| "[]".to_string())
}

/// Run the PII detection pipeline with externally produced NER candidate spans.
///
/// The external spans are JSON-serialized PiiSpan objects. Rust validates byte
/// offsets and source metadata, then owns context scoring, merging, and final
/// filtering with regex detections.
#[wasm_bindgen]
pub fn detect_pii_with_external_spans(
    text: &str,
    config_json: &str,
    external_spans_json: &str,
) -> String {
    let config = PipelineConfig::from_json_or_default(config_json);
    let external_spans = if external_spans_json.is_empty() {
        Vec::new()
    } else {
        serde_json::from_str(external_spans_json).unwrap_or_default()
    };

    let spans = pipeline::detect_with_external_spans(text, &config, external_spans);
    serde_json::to_string(&spans).unwrap_or_else(|_| "[]".to_string())
}

/// Update company secret rules from the extension (via Intune/Native Messaging).
///
/// # Arguments
/// * `rules_json` - JSON array of WasmCompanyRule objects.
#[wasm_bindgen]
pub fn update_company_rules(rules_json: &str) -> String {
    if rules_json.is_empty() {
        return match regex_recognizers::update_company_rules(Vec::new()) {
            Ok(applied) => format!(r#"{{"success":true,"applied":{applied}}}"#),
            Err(errors) => serde_json::json!({ "success": false, "errors": errors }).to_string(),
        };
    }
    let rules: Vec<WasmCompanyRule> = match serde_json::from_str(rules_json) {
        Ok(rules) => rules,
        Err(_) => {
            return serde_json::json!({
                "success": false,
                "errors": ["rules payload is not valid JSON"],
            })
            .to_string();
        }
    };
    match regex_recognizers::update_company_rules(rules) {
        Ok(applied) => serde_json::json!({ "success": true, "applied": applied }).to_string(),
        Err(errors) => serde_json::json!({ "success": false, "errors": errors }).to_string(),
    }
}

/// Scan pasted table cells with the built-in regexes and company rules under
/// one global time budget across all cells.
///
/// # Arguments
/// * `cells_json` - JSON array of `{ "index": <usize>, "text": <string> }`.
/// * `rules_json` - JSON array of WasmCompanyRule, or empty to use the rules
///   applied by `update_company_rules`.
///
/// Returns a JSON `TableScanResult`: per-cell spans plus status
/// (`complete` | `partial` | `skipped`) and a table-level `complete` flag.
/// Invalid input is an `Err` (a thrown JS exception), never a panic or an
/// empty result that would read as clean.
#[wasm_bindgen]
pub fn detect_company_cells(cells_json: &str, rules_json: &str) -> Result<String, JsValue> {
    regex_recognizers::detect_company_cells(cells_json, rules_json)
        .map_err(|err| JsValue::from_str(&err))
}

/// Check if the NER model is loaded and ready.
#[wasm_bindgen]
pub fn is_ner_ready() -> bool {
    ner::is_model_loaded()
}

/// Get the default pipeline configuration as JSON.
#[wasm_bindgen]
pub fn default_config() -> String {
    serde_json::to_string(&PipelineConfig::default()).unwrap_or_else(|_| "{}".to_string())
}
