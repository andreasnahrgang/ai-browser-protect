use std::io::Write;
use std::process::{Command, Stdio};

fn run_stdin(input: &str) -> (i32, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_pgscan"))
        .arg("--stdin")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn pgscan");
    child
        .stdin
        .as_mut()
        .unwrap()
        .write_all(input.as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    (
        output.status.code().unwrap(),
        String::from_utf8(output.stdout).unwrap(),
    )
}

#[test]
fn email_file_scan_is_metadata_only_and_exits_2() {
    let (code, stdout) = run_stdin("mail: max.mustermann@example.com");
    assert_eq!(code, 2);
    assert!(
        !stdout.contains("max.mustermann@example.com"),
        "stdout leaked the original value: {stdout}"
    );

    let json: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(json["total_count"], 1);
    assert_eq!(json["exit_hint"], "findings");
    let finding = &json["files"][0]["findings"][0];
    assert_eq!(finding["type"], "EMAIL");
    assert_eq!(finding["start"], 6);
    assert_eq!(finding["end"], 32);
    assert_eq!(finding["source"], "regex");
    assert!(finding.get("text").is_none());
}

#[test]
fn empty_stdin_exits_0() {
    let (code, stdout) = run_stdin("");
    assert_eq!(code, 0);
    let json: serde_json::Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(json["total_count"], 0);
    assert_eq!(json["exit_hint"], "clean");
}

#[test]
fn unreadable_file_exits_1() {
    let output = Command::new(env!("CARGO_BIN_EXE_pgscan"))
        .arg("/definitely/not/a/file.txt")
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(1));
    assert!(!output.stderr.is_empty());
}

#[test]
fn company_rules_apply_reject_and_clear() {
    let valid = r#"[{"id":"ref-1","pattern":"Wobble-Niner-[0-9]+","entity_type":"INTERNAL_REF","replacement":"<INTERNAL_REF>","priority":150,"source":"company-secret","custom_entity_type":"INTERNAL_REF","severity":"high"}]"#;
    let applied = privacy_guardrail_wasm::update_company_rules(valid);
    assert!(applied.contains("\"success\":true"), "{applied}");

    let hits = privacy_guardrail_wasm::detect_pii("code Wobble-Niner-42 here", "");
    let spans: serde_json::Value = serde_json::from_str(&hits).unwrap();
    let hits = spans.as_array().unwrap();
    assert!(hits.iter().any(|span| span["rule_id"] == "ref-1"), "{hits:?}");

    let invalid = r#"[{"id":"ref-2","pattern":"(","entity_type":"INTERNAL_REF","replacement":"x","priority":150,"source":"company-secret"}]"#;
    let rejected = privacy_guardrail_wasm::update_company_rules(invalid);
    assert!(rejected.contains("\"success\":false"), "{rejected}");

    let cleared = privacy_guardrail_wasm::update_company_rules("[]");
    assert!(cleared.contains("\"success\":true"), "{cleared}");
    let after = privacy_guardrail_wasm::detect_pii("code Wobble-Niner-42 here", "");
    assert_eq!(after, "[]");
}
