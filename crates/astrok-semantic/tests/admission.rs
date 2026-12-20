mod common;
use astrok_semantic::{StoryError, decode};
use common::{edition, view};
use serde_json::json;

#[test]
fn prior_means_earlier_in_public_order() {
    let mut input = edition();
    let first = view(&input).unwrap();
    assert_eq!(first.claims().len(), 3);
    assert_eq!(first.claims()[0].id, "desertion");
    input["claims"][1]["order"] = json!(3);
    assert!(matches!(view(&input), Err(StoryError::UnavailableTarget)));
    input["priorPredicates"] = json!([]);
    view(&input).unwrap();
    input["claims"][0]["replaces"] = json!("desertion");
    assert!(matches!(view(&input), Err(StoryError::UnavailableTarget)));
}

#[test]
fn rejects_duplicate_keys_unknown_fields_and_versions() {
    let encoded = edition().to_string();
    for field in [
        "\"format\":\"astrok-story/1\"",
        "\"order\":0",
        "\"branch\":\"main\"",
    ] {
        let repeated = encoded.replacen(field, &format!("{field},{field}"), 1);
        assert!(decode(repeated.as_bytes()).is_err());
    }
    let mut input = edition();
    input["format"] = json!("future");
    assert!(view(&input).is_err());
    input = edition();
    input["position"]["knownAt"] = json!("2026-01-01T00:00:00Z");
    assert!(view(&input).is_err());
}

#[test]
fn hypothesis_is_not_a_witness() {
    let mut input = edition();
    let gap = json!({
        "id":"result","question":"Did it happen?","state":"open",
        "explanations":[{"id":"yes","text":"Happened","support":[],"challenge":[]}],
        "observations":[{"id":"future","label":"A possible observation","ifObserved":"Condition",
                         "wouldSupport":["yes"],"wouldChallenge":[]}]
    });
    input["claims"][0]["gaps"] = json!([gap]);
    view(&input).unwrap();
    for field in ["support", "challenge"] {
        let mut bad = input.clone();
        bad["claims"][0]["gaps"][0]["explanations"][0][field] = json!(["future"]);
        assert!(matches!(view(&bad), Err(StoryError::UnavailableTarget)));
    }
    let mut bad = input.clone();
    bad["claims"][0]["gaps"][0]["observations"][0]["wouldChallenge"] = json!(["yes"]);
    assert!(view(&bad).is_err());
    bad["claims"][0]["gaps"][0]["observations"][0]["wouldChallenge"] = json!(["otherGap"]);
    assert!(matches!(view(&bad), Err(StoryError::UnavailableTarget)));
    for field in ["explanations", "observations"] {
        let mut bad = input.clone();
        bad["claims"][0]["gaps"][0][field] = json!([gap[field][0], gap[field][0]]);
        assert!(view(&bad).is_err());
    }
    input["claims"][0]["gaps"][0]["observations"] = json!([]);
    input["claims"][0]["gaps"][0]["explanations"] = json!([]);
    view(&input).unwrap();
    input["claims"][1]["gaps"] = json!([gap]);
    assert!(view(&input).is_err());
}

#[test]
fn counts_each_gap_array_separately() {
    let gap =
        json!({"id":"gap","question":"How?","state":"open","observations":[],"explanations":[]});
    let mut data = edition();
    let mut gaps = Vec::new();
    for i in 0..8 {
        let mut g = gap.clone();
        g["id"] = json!(format!("gap{i}"));
        g["observations"]=json!((0..8).map(|j|json!({
           "id":format!("o{j}"), "label":"test","ifObserved":"true","wouldSupport":[],"wouldChallenge":[]
        })).collect::<Vec<_>>());
        g["explanations"] = json!(
            (0..8)
                .map(|j| json!({
                   "id":format!("x{j}"), "text":"test","support":[],"challenge":[]
                }))
                .collect::<Vec<_>>()
        );
        gaps.push(g);
    }
    data["claims"][0]["gaps"] = json!(gaps);
    view(&data).unwrap();
    for field in ["explanations", "observations"] {
        let mut bad = data.clone();
        let mut extra = gaps[0][field][0].clone();
        extra["id"] = json!("extra");
        bad["claims"][0]["gaps"][0][field]
            .as_array_mut()
            .unwrap()
            .push(extra);
        assert!(decode(bad.to_string().as_bytes()).is_err());
    }
    data["claims"][0]["gaps"].as_array_mut().unwrap().push(gap);
    assert!(decode(data.to_string().as_bytes()).is_err());
}

#[test]
fn size_limits_include_anchors_and_count_utf8_bytes() {
    let mut data = edition();
    data["editionId"] = json!("a".repeat(128));
    data["sources"][0]["excerpt"] = json!("é".repeat(4096));
    data["anchors"] = json!(
        (0..497)
            .map(|i| json!({"id":format!("a{i}"),"sourceId":"report"}))
            .collect::<Vec<_>>()
    );
    view(&data).unwrap();
    let mut bad = data.clone();
    bad["anchors"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id":"too-many","sourceId":"report"}));
    assert!(view(&bad).is_err());
    bad = data.clone();
    bad["sources"][0]["excerpt"] = json!(format!("{}x", "é".repeat(4096)));
    assert!(view(&bad).is_err());
    data["editionId"] = json!("a".repeat(129));
    assert!(view(&data).is_err());
}

#[test]
fn accept_exactly_one_mib_and_reject_one_more_byte() {
    let mut encoded = edition().to_string().into_bytes();
    encoded.resize(astrok_semantic::MAX_EDITION, b' ');
    decode(&encoded).unwrap();
    encoded.push(b' ');
    assert!(matches!(decode(&encoded), Err(StoryError::LimitExceeded)));
}

#[test]
fn cap_sources_and_links() {
    let mut data = edition();
    for i in 3..1000 {
        let mut source = data["sources"][0].clone();
        source["id"] = json!(format!("source{i}"));
        data["sources"].as_array_mut().unwrap().push(source);
    }
    data["links"] = json!(
        (0..2000)
            .map(|i| json!({"from":"porter","to":"baker","predicate":format!("a:p{i}")}))
            .collect::<Vec<_>>()
    );
    view(&data).unwrap();
    for field in ["sources", "links"] {
        let mut bad = data.clone();
        let extra = bad[field][0].clone();
        bad[field].as_array_mut().unwrap().push(extra);
        assert!(decode(bad.to_string().as_bytes()).is_err());
    }
}

#[test]
fn positions_are_exact() {
    let mut data = edition();
    data["position"]["revision"] = json!(9007199254740991u64);
    view(&data).unwrap();
    data["position"]["revision"] = json!(9007199254740992u64);
    assert!(view(&data).is_err());
    data["position"] = json!({"kind":"time","branch":"main","effectiveAt":"2024-02-29T23:59:59Z","knownAt":"2024-03-01T00:00:00Z"});
    view(&data).unwrap();
    for bad in [
        "2023-02-29T23:59:59Z",
        "2100-02-29T23:59:59Z",
        "2024-01-00T00:00:00Z",
        "2024-03-01T00:00:60Z",
        "2024-03-01T00:00:00.001Z",
        "2024-03-01T00:00:00+00:00",
    ] {
        data["position"]["knownAt"] = json!(bad);
        assert!(view(&data).is_err());
    }
}

#[test]
fn shared_wire_examples_are_valid() {
    for input in [
        include_bytes!("../../../examples/story/fixtures/wire/r1.json").as_slice(),
        include_bytes!("../../../examples/story/fixtures/wire/initial.json").as_slice(),
    ] {
        let v = astrok_semantic::validate(decode(input).unwrap()).unwrap();
        assert_eq!(v.claims().len(), 3);
    }
}
