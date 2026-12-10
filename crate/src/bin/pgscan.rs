//! `pgscan` — metadata-only CLI over the same engine as the WASM pipeline.
//!
//! Contract: schemas/engine.contract.md. Output never contains the matched
//! original text; only allowlisted metadata fields are projected from the
//! engine's `PiiSpan` JSON.

use std::env;
use std::fs;
use std::io::{self, Read};
use std::process::exit;
use std::time::Instant;

use serde_json::{json, Map, Value};

const HELP: &str = "\
pgscan erkennt personenbezogene Daten und Firmen-Geheimnisse in Text und
dokumentiert sie als Metadaten (Typ, Byte-Offsets, Score, Quelle, Schweregrad),
nie als Originalwert.

Aufruf:
  pgscan --stdin [--min-confidence <f32>]
  pgscan <datei...> [--min-confidence <f32>]

--min-confidence ueberschreibt die Engine-Schwelle (Default 0.5). NER bleibt
aus (Regex-Stufe). Exit: 0 keine Findings, 2 Findings, 1 Fehler.";

fn exit_code_for(total_count: usize) -> i32 {
    if total_count == 0 {
        0
    } else {
        2
    }
}

fn severity_rank(severity: &str) -> u8 {
    match severity {
        "critical" => 4,
        "high" => 3,
        "medium" => 2,
        "low" => 1,
        _ => 0,
    }
}

/// Scans one text and returns metadata-only findings plus the highest severity.
fn scan_text(text: &str, config_json: &str) -> (Vec<Value>, Option<String>) {
    let raw = privacy_guardrail_wasm::detect_pii(text, config_json);
    let spans: Vec<Value> = serde_json::from_str(&raw).unwrap_or_default();

    let mut findings = Vec::with_capacity(spans.len());
    let mut max: Option<(u8, String)> = None;

    for span in &spans {
        // Allowlist projection: `text` is deliberately not copied.
        let mut finding = Map::new();
        if let Some(entity_type) = span.get("entity_type") {
            finding.insert("type".to_string(), entity_type.clone());
        }
        for key in [
            "start",
            "end",
            "score",
            "source",
            "rule_id",
            "custom_entity_type",
            "severity",
        ] {
            if let Some(value) = span.get(key) {
                if !value.is_null() {
                    finding.insert(key.to_string(), value.clone());
                }
            }
        }
        if let Some(severity) = span.get("severity").and_then(Value::as_str) {
            let rank = severity_rank(severity);
            if rank > max.as_ref().map_or(0, |(r, _)| *r) {
                max = Some((rank, severity.to_string()));
            }
        }
        findings.push(Value::Object(finding));
    }

    (findings, max.map(|(_, severity)| severity))
}

fn scan_file(path: &str, config_json: &str) -> Result<Value, String> {
    let text = fs::read_to_string(path).map_err(|err| format!("{path}: {err}"))?;
    let started = Instant::now();
    let (findings, max_severity) = scan_text(&text, config_json);
    let count = findings.len();
    let elapsed_ms = started.elapsed().as_millis() as u64;

    Ok(json!({
        "path": path,
        "count": count,
        "findings": findings,
        "max_severity": max_severity,
        "ms": elapsed_ms,
    }))
}

fn fail(message: &str) -> ! {
    eprintln!("pgscan: {message}");
    exit(1)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut stdin_mode = false;
    let mut min_confidence: Option<f32> = None;
    let mut paths: Vec<String> = Vec::new();

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--help" | "-h" => {
                println!("{HELP}");
                return;
            }
            "--stdin" => stdin_mode = true,
            "--min-confidence" => {
                i += 1;
                match args.get(i).and_then(|value| value.parse::<f32>().ok()) {
                    Some(value) => min_confidence = Some(value),
                    None => fail("--min-confidence requires a number"),
                }
            }
            flag if flag.starts_with('-') => fail(&format!("unknown option: {flag}")),
            path => paths.push(path.to_string()),
        }
        i += 1;
    }

    let config_json = match min_confidence {
        Some(value) => json!({ "min_confidence": value }).to_string(),
        None => String::new(),
    };

    if !stdin_mode && paths.is_empty() {
        fail("no input given (use --stdin or file paths)");
    }

    let mut files = Vec::new();
    let mut had_error = false;

    if stdin_mode {
        let mut text = String::new();
        if let Err(err) = io::stdin().read_to_string(&mut text) {
            fail(&format!("cannot read stdin: {err}"));
        }
        let (findings, max_severity) = scan_text(&text, &config_json);
        files.push(json!({
            "path": "<stdin>",
            "count": findings.len(),
            "findings": findings,
            "max_severity": max_severity,
            "ms": 0,
        }));
    }

    for path in &paths {
        match scan_file(path, &config_json) {
            Ok(file) => files.push(file),
            Err(err) => {
                eprintln!("pgscan: {err}");
                had_error = true;
            }
        }
    }

    let total_count: usize = files
        .iter()
        .filter_map(|file| file.get("count").and_then(Value::as_u64))
        .sum::<u64>() as usize;

    let output = json!({
        "files": files,
        "total_count": total_count,
        "exit_hint": if total_count == 0 { "clean" } else { "findings" },
    });
    println!("{output}");

    if had_error {
        exit(1);
    }
    exit(exit_code_for(total_count));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exit_codes_follow_contract() {
        assert_eq!(exit_code_for(0), 0);
        assert_eq!(exit_code_for(1), 2);
        assert_eq!(exit_code_for(7), 2);
    }

    #[test]
    fn email_span_is_metadata_only() {
        let (findings, max_severity) =
            scan_text("mail: max.mustermann@example.com", "");
        assert_eq!(findings.len(), 1);
        let finding = &findings[0];
        assert_eq!(finding["type"], "EMAIL");
        assert_eq!(finding["start"], 6);
        assert_eq!(finding["end"], 32);
        assert_eq!(finding["source"], "regex");
        assert!(finding.get("text").is_none());
        assert!(!finding.to_string().contains("max.mustermann@example.com"));
        assert!(max_severity.is_none());
    }

    #[test]
    fn max_severity_picks_highest_rank() {
        assert_eq!(severity_rank("critical"), 4);
        assert_eq!(severity_rank("low"), 1);
        assert_eq!(severity_rank("bogus"), 0);
    }
}
