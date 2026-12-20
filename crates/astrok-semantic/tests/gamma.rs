mod common;
use astrok_semantic::{Family, Kind, allowed, compare, walk};
use common::{edition, view};
use serde_json::{Value, json};

#[test]
fn all_36_forward_cases() {
    use Family::*;
    use Kind::*;
    let signs: [[_; 3]; 3] = [
        [&[-3, -2, -1, 0, 1, 2, 3][..], &[2], &[3]],
        [&[-2], &[-2, 0, 2], &[3]],
        [&[-3], &[-3], &[-3, 0, 3]],
    ];
    let mut passed = 0;
    for (i, a) in [Event, Thing, Concept].into_iter().enumerate() {
        for (j, b) in [Event, Thing, Concept].into_iter().enumerate() {
            for (family, code) in [(Near, 0), (LeadsTo, 1), (Contains, 2), (Expresses, 3)] {
                assert_eq!(family.code(), code);
                assert_eq!(allowed(a, family, b), signs[j][i].contains(&-code));
                passed += usize::from(allowed(a, family, b));
            }
        }
    }
    assert_eq!(passed, 11);
    assert!(allowed(Event, Expresses, Concept));
    assert!(allowed(Event, Expresses, Event));
    assert!(!allowed(Concept, Expresses, Event));
}

fn edge(id: &str) -> Value {
    json!({
        "edgeId":id,"source":"app/sdk","target":"app/store","sourceKind":"event","targetKind":"thing",
        "family":"contains","relationId":"semantic:contains","inverse":"part_of","contexts":["sample"],
        "origin":"inferred","weight":1.0,"confidence":0.5,
        "evidence":[{"id":format!("proof-{id}"),"edgeId":id,"sourcePath":"app/sdk.md","sourceFragment":null,
        "sourceLine":null,"sourceColumn":null,"targetFragment":null,"kind":"graph_relation","detail":"Review"}]
    })
}

#[test]
fn inverse_preserves_edge_identity() {
    let mut data = edition();
    data["gamma"] = json!([edge("b"), edge("a")]);
    let v = view(&data).unwrap();
    let query=serde_json::from_value(json!({"layer":"gamma","start":"app/store","direction":"in","relationId":"semantic:contains","context":"sample"})).unwrap();
    let trace = walk(&v, &query).unwrap();
    assert_eq!(trace.nodes, ["app/store", "app/sdk"]);
    assert_eq!(trace.steps.len(), 2);
    assert!(!trace.cycles);
    let first = &trace.steps[0];
    assert_eq!(first.label, "part_of");
    assert_eq!(first.st_type, Some(-2));
    assert_eq!(first.edge_id, Some("a"));
    assert_eq!(first.source_ids, ["proof-a"]);
    data["editionId"] = json!("second");
    data["gamma"][1]["evidence"][0]["detail"] = json!("Other evidence");
    let later = view(&data).unwrap();
    assert_eq!(compare(&v, &later).unwrap().gamma_changes, ["a"]);
}

#[test]
fn inference_requires_evidence_and_consistent_definitions() {
    let mut input = edition();
    input["gamma"] = json!([edge("a"), edge("b")]);
    for (key, value) in [
        ("relationId", json!("structural:contains")),
        ("sourceKind", json!("thing")),
        ("edgeId", json!("b")),
        ("confidence", json!(-0.2)),
        ("confidence", json!(null)),
        ("origin", json!("structural")),
        ("weight", json!(-1)),
        ("evidence", json!([])),
        ("inverse", json!("other")),
        ("targetKind", json!("concept")),
    ] {
        let mut bad = input.clone();
        bad["gamma"][0][key] = value;
        assert!(view(&bad).is_err(), "{key}");
    }
    for (key, value) in [
        ("detail", json!(null)),
        ("edgeId", json!("b")),
        ("id", json!("proof-b")),
        ("kind", json!("directory_membership")),
    ] {
        let mut bad = input.clone();
        bad["gamma"][0]["evidence"][0][key] = value;
        assert!(view(&bad).is_err(), "{key}");
    }
}

#[test]
fn near_is_symmetric_without_duplicating_testimony() {
    let mut data = edition();
    let mut g = edge("a");
    g["sourceKind"] = json!("thing");
    g["family"] = json!("near");
    g["relationId"] = json!("semantic:similar");
    g["inverse"] = json!("similar");
    data["gamma"] = json!([g]);
    let v = view(&data).unwrap();
    for direction in ["out", "in", "both"] {
        let q = serde_json::from_value(
            json!({"layer":"gamma","start":"app/store","direction":direction}),
        )
        .unwrap();
        let trace = walk(&v, &q).unwrap();
        assert_eq!(trace.nodes, ["app/store", "app/sdk"]);
        assert_eq!(trace.steps.len(), 1);
        assert_eq!(trace.steps[0].st_type, Some(0));
        assert!(!trace.cycles);
    }
}
