mod common;
use astrok_semantic::{Query, StoryError, walk};
use common::{edition, view};
use serde_json::{Value, json};

fn query(v: Value) -> Query {
    serde_json::from_value(v).unwrap()
}

fn ferry() -> Value {
    let mut data = edition();
    data["claims"][1]["gaps"] = json!([{"id":"gap","question":"What happened?","state":"open","observations":[],"explanations":[]}]);
    data["claims"].as_array_mut().unwrap().push(json!({
        "id":"manifest","subject":"ferry","value":"no","sourceId":"report","order":3,"support":[]
    }));
    data["links"].as_array_mut().unwrap().push(json!({
        "from":"manifest","to":"desertion","predicate":"scene:challenges"
    }));
    data
}

#[test]
fn trace_preserves_conflict_and_stop_reason() {
    let v = view(&ferry()).unwrap();
    let mut q = query(
        json!({"layer":"claims","start":"desertion","direction":"in","predicate":"scene:challenges"}),
    );
    let trace = walk(&v, &q).unwrap();
    assert_eq!(trace.nodes, ["desertion", "baker", "manifest"]);
    assert_eq!(trace.steps[0].source_ids, ["denial"]);
    assert_eq!(trace.steps[1].source_ids, ["report"]);
    assert_eq!(trace.gaps.len(), 1);
    assert_eq!(trace.stop_reason, "exhausted");
    assert!(!trace.truncated);
    q.max_depth = Some(0);
    let limited = walk(&v, &q).unwrap();
    assert_eq!(limited.stop_reason, "depth_limit");
    assert!(limited.truncated);
    assert_eq!(limited.gaps.len(), 1);
    q.max_depth = Some(1);
    q.max_nodes = Some(2);
    assert_eq!(walk(&v, &q).unwrap().stop_reason, "node_limit");
    q.max_nodes = Some(3);
    q.max_edges = Some(1);
    assert_eq!(walk(&v, &q).unwrap().stop_reason, "edge_limit");
    q.max_edges = Some(2);
    assert_eq!(walk(&v, &q).unwrap().stop_reason, "exhausted");
}

#[test]
fn shortest_path_breaks_ties_by_public_order_and_label() {
    let mut input = ferry();
    input["links"] = json!([
        {"from":"manifest","to":"baker","predicate":"x:a"},
        {"from":"manifest","to":"porter","predicate":"x:b"},
        {"from":"manifest","to":"porter","predicate":"x:a"},
        {"from":"baker","to":"desertion","predicate":"x:a"},
        {"from":"porter","to":"desertion","predicate":"x:a"}
    ]);
    let v = view(&input).unwrap();
    let mut q = query(json!({"layer":"claims","start":"manifest"}));
    let full = walk(&v, &q).unwrap();
    assert_eq!(full.steps.len(), 5);
    assert!(!full.cycles);
    q.target = Some("desertion".to_string());
    let path = walk(&v, &q).unwrap();
    assert_eq!(path.nodes, ["manifest", "porter", "desertion"]);
    assert_eq!(path.steps.len(), 2);
    assert_eq!(path.steps[0].label, "x:a");
    assert_eq!(path.stop_reason, "found");
    q.target = Some("manifest".into());
    let start = walk(&v, &q).unwrap();
    assert!(start.steps.is_empty());
    assert_eq!(start.nodes, ["manifest"]);
}

#[test]
fn counts_work_before_pruning_and_never_invents_gaps() {
    let mut input = ferry();
    input["links"] = json!([
        {"from":"porter","to":"porter","predicate":"x:self"},
        {"from":"porter","to":"baker","predicate":"x:a"},
        {"from":"baker","to":"porter","predicate":"x:b"},
        {"from":"baker","to":"manifest","predicate":"x:exit"}
    ]);
    let v = view(&input).unwrap();
    let mut q = query(json!({"layer":"claims","start":"porter","target":"manifest"}));
    let trace = walk(&v, &q).unwrap();
    assert_eq!(trace.nodes, ["porter", "baker", "manifest"]);
    assert!(trace.cycles);
    assert_eq!(trace.stop_reason, "found");
    assert!(trace.gaps.is_empty());
    q.max_edges = Some(3);
    let limited = walk(&v, &q).unwrap();
    assert_eq!(limited.stop_reason, "edge_limit");
    assert!(limited.cycles);
    assert!(limited.gaps.is_empty());
}

#[test]
fn mixed_filters_and_invalid_limits_fail() {
    let v = view(&edition()).unwrap();
    for q in [
        json!({"layer":"claims","start":"baker","context":"x"}),
        json!({"layer":"gamma","start":"crossing","predicate":"x:a"}),
        json!({"layer":"claims","start":"baker","maxEdges":2001}),
        json!({"layer":"claims","start":"baker","maxNodes":501}),
        json!({"layer":"claims","start":"baker","maxDepth":9}),
        json!({"layer":"claims","start":"baker","maxEdges":0}),
        json!({"layer":"claims","start":"baker","maxNodes":0}),
    ] {
        assert!(matches!(walk(&v, &query(q)), Err(StoryError::InvalidQuery)));
    }
    let unknown = query(json!({"layer":"claims","start":"baker","target":"unknown"}));
    assert!(matches!(
        walk(&v, &unknown),
        Err(StoryError::UnavailableTarget)
    ));
}

#[test]
fn cycles_use_the_declared_direction_when_walking_both_ways() {
    let mut data = edition();
    data["links"] = json!([
        {"from":"porter","to":"baker","predicate":"x:a"},
        {"from":"baker","to":"desertion","predicate":"x:b"},
        {"from":"desertion","to":"porter","predicate":"x:c"}
    ]);
    let v = view(&data).unwrap();
    let q = query(json!({"layer":"claims","start":"porter","direction":"both"}));
    let trace = walk(&v, &q).unwrap();
    assert!(trace.cycles);
    assert_eq!(trace.steps.len(), 3);
}
