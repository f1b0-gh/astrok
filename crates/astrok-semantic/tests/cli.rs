mod common;
use astrok_semantic::{MAX_REQUEST, StoryError, run};
use common::{edition, view};
use serde_json::{Value, json};
use std::io::Write;
use std::process::{Command, Stdio};

fn cli(input: &[u8], expected: i32) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_astrok-semantic"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(input).unwrap();
    let output = child.wait_with_output().unwrap();
    assert_eq!(output.status.code(), Some(expected));
    assert!(output.stderr.is_empty());
    let response: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(response["format"], "astrok-story/1");
    response
}

#[test]
fn cli_reads_exactly_one_and_never_echoes_a_rejected_record() {
    let request = json!({"op":"inspect","edition":edition()}).to_string();
    let answer = cli(request.as_bytes(), 0);
    assert_eq!(answer["result"]["claims"][0]["id"], "desertion");
    assert_eq!(answer["result"]["claims"][0]["gaps"], json!([]));
    let bad = request.replace("report", "private text");
    assert_eq!(
        cli(bad.as_bytes(), 2),
        json!({"format":"astrok-story/1","op":"inspect","error":"InvalidInput"})
    );
    for raw in [
        format!("{request}{request}"),
        "{".into(),
        request.replace("\"op\":", "\"op\":\"walk\",\"op\":"),
    ] {
        assert_eq!(
            cli(raw.as_bytes(), 2),
            json!({"format":"astrok-story/1","op":null,"error":"InvalidInput"})
        );
    }
}

#[test]
fn reads_and_writes_one_bounded_envelope() {
    let mut data = json!({"op":"compare","before":edition(),"after":edition()})
        .to_string()
        .into_bytes();
    data.resize(MAX_REQUEST, b' ');
    let result = cli(&data, 0);
    assert_eq!(result["result"]["changed"], json!([]));
    data.push(b' ');
    assert_eq!(cli(&data, 2)["error"], "LimitExceeded");
    for invalid in [
        json!({"op":"inspect","edition":edition(),"query":null}),
        json!({"op":"inspect","edition":edition(),"before":edition()}),
        json!({"op":"walk","edition":edition()}),
        json!({"op":"compare","before":edition()}),
        json!({"op":"unknown","edition":edition()}),
    ] {
        assert!(run(invalid.to_string().as_bytes()).is_err());
    }
}

#[test]
fn limits_each_embedded_edition_independently() {
    let mut input = edition();
    input["claims"][0]["subject"] = json!("x".repeat(astrok_semantic::MAX_EDITION));
    let oversized = json!({"op":"compare","before":edition(),"after":input}).to_string();
    assert!(matches!(
        run(oversized.as_bytes()),
        Err(StoryError::LimitExceeded)
    ));
    assert!(view(&input).is_err());
}

#[test]
fn positional_records_and_object_tags_are_not_wire_types() {
    let mut data = edition();
    data["anchors"] = json!([["case", "report"]]);
    assert!(view(&data).is_err());
    data = edition();
    data["scope"] = json!(["sample", "all", "v1", "ferry"]);
    assert!(view(&data).is_err());
    let request = json!({"op":{"inspect":null},"edition":edition()});
    assert!(run(request.to_string().as_bytes()).is_err());
}
