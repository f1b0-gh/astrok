mod common;
use astrok_semantic::compare;
use common::{edition, view};
use serde_json::json;

#[test]
fn same_answer_new_evidence() {
    let mut data = edition();
    data["claims"][0]["support"] = json!(["report"]);
    let a = view(&data).unwrap();
    data["editionId"] = json!("second");
    data["sources"][0]["excerpt"] = json!("correction");
    let b = view(&data).unwrap();
    let delta = compare(&a, &b).unwrap();
    assert_eq!(delta.axes, ["editionId"]);
    assert_eq!(delta.changed[0].fields, ["source"]);
    assert_eq!(delta.changed[1].fields, ["support"]);
}

#[test]
fn clock_axes_are_independent() {
    let mut data = edition();
    data["position"] = json!({"kind":"time","branch":"main","effectiveAt":"2026-12-18T09:04:00Z","knownAt":"2026-12-18T09:04:05Z"});
    data["links"] = json!([]);
    for (i, key, status) in [
        (0, "publication_due", "pending"),
        (1, "no_commit_route", "violated"),
        (2, "no_committed_write", "unknown"),
    ] {
        data["claims"][i]["id"] = json!(key);
        data["claims"][i]["value"] = json!(status);
    }
    let initial = view(&data).unwrap();
    data["editionId"] = json!("confirmed");
    data["position"]["knownAt"] = json!("2026-12-18T09:12:00Z");
    data["claims"][2]["value"] = json!("violated");
    let confirmed = view(&data).unwrap();
    data["editionId"] = json!("deadline");
    data["position"]["effectiveAt"] = json!("2026-12-18T09:06:01Z");
    data["claims"][0]["value"] = json!("satisfied");
    let deadline = view(&data).unwrap();
    let late = compare(&initial, &confirmed).unwrap();
    let due = compare(&confirmed, &deadline).unwrap();
    assert_eq!(late.axes, ["knownAt"]);
    assert_eq!(due.axes, ["effectiveAt"]);
    assert_eq!(late.changed.len(), 1);
    assert_eq!(due.changed.len(), 1);
    assert_eq!(late.changed[0].id, "no_committed_write");
    assert_eq!(due.changed[0].id, "publication_due");
}

#[test]
fn gap_changes_without_verdict_change() {
    let mut data = edition();
    data["claims"][1]["gaps"] = json!([{
        "id":"result","question":"Did it happen?","state":"open",
        "explanations":[{"id":"yes","text":"Happened","support":[],"challenge":[]},
                        {"id":"no","text":"Did not happen","support":[],"challenge":[]}],
        "observations":[{"id":"future","label":"A possible observation","ifObserved":"Condition",
                         "wouldSupport":["yes"],"wouldChallenge":["no"]}]
    }]);
    let first = view(&data).unwrap();
    data["editionId"] = json!("second");
    let second = |data: &serde_json::Value| {
        let v = view(data).unwrap();
        let delta = compare(&first, &v).unwrap();
        assert_eq!(delta.changed.len(), 1);
        delta.changed[0].fields.clone()
    };
    let mut changed = data.clone();
    changed["claims"][1]["gaps"][0]["explanations"][0]["support"] = json!(["report"]);
    assert_eq!(second(&changed), ["gapSupport"]);
    changed["claims"][1]["gaps"][0]["explanations"][1]["challenge"] = json!(["report"]);
    assert_eq!(second(&changed), ["gapChallenge", "gapSupport"]);
    changed = data.clone();
    changed["claims"][1]["gaps"][0]["observations"][0]["label"] = json!("Updated prompt");
    assert_eq!(second(&changed), ["observations"]);
    changed = data.clone();
    changed["claims"][1]["gaps"][0]["state"] = json!("resolved");
    assert_eq!(second(&changed), ["gapState"]);
    changed["claims"][1]["gaps"] = json!([]);
    assert_eq!(second(&changed), ["gaps"]);
}

#[test]
fn incoming_testimony_does_not_rewrite_the_allegation() {
    let mut data = edition();
    let first = view(&data).unwrap();
    let same = compare(&first, &first).unwrap();
    assert!(
        same.axes.is_empty()
            && same.changed.is_empty()
            && same.added.is_empty()
            && same.removed.is_empty()
    );
    data["editionId"] = json!("r3");
    data["position"]["revision"] = json!(3);
    data["claims"].as_array_mut().unwrap().push(json!({
        "id":"manifest","subject":"ferry","value":"no","sourceId":"report","order":3,"support":[]
    }));
    data["links"]
        .as_array_mut()
        .unwrap()
        .push(json!({"from":"manifest","to":"desertion","predicate":"scene:challenges"}));
    let later = view(&data).unwrap();
    let change = compare(&first, &later).unwrap();
    assert_eq!(change.axes, ["revision"]);
    assert_eq!(change.added, ["manifest"]);
    assert!(change.changed.is_empty());
    assert_eq!(compare(&later, &first).unwrap().removed, ["manifest"]);
    data["editionId"] = json!("r6");
    data["position"]["revision"] = json!(6);
    data["claims"].as_array_mut().unwrap().push(json!({
        "id":"return","subject":"ferry","value":"disclosure","sourceId":"report","order":4,"support":[]
    }));
    data["links"][1]["to"] = json!("porter");
    let last = view(&data).unwrap();
    let change = compare(&later, &last).unwrap();
    assert_eq!(change.added, ["return"]);
    assert_eq!(change.changed.len(), 1);
    assert_eq!(change.changed[0].id, "baker");
    assert_eq!(change.changed[0].fields, ["links"]);
}

#[test]
fn incompatible_comparisons_are_rejected() {
    use astrok_semantic::StoryError;
    let mut data = edition();
    let first = view(&data).unwrap();
    data["claims"][0]["value"] = json!("corrected");
    assert!(matches!(
        compare(&first, &view(&data).unwrap()),
        Err(StoryError::EditionConflict)
    ));
    data["editionId"] = json!("second");
    data["position"]["branch"] = json!("other");
    assert_eq!(
        compare(&first, &view(&data).unwrap()).unwrap().axes,
        ["branch"]
    );
    data["position"] = json!({"kind":"time","branch":"main","effectiveAt":"2026-12-18T09:04:00Z","knownAt":"2026-12-18T09:04:05Z"});
    assert!(matches!(
        compare(&first, &view(&data).unwrap()),
        Err(StoryError::PositionMismatch)
    ));
    data["scope"]["policy"] = json!("other");
    assert!(matches!(
        compare(&first, &view(&data).unwrap()),
        Err(StoryError::ScopeMismatch)
    ));
}
