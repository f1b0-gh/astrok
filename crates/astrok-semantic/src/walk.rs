use crate::{
    Family, Gamma, Gap, StoryError, View,
    validate::{id, opaque, predicate, text},
    wire::present,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Debug, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Layer {
    Claims,
    Gamma,
}
#[derive(Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    In,
    #[default]
    Out,
    Both,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Query {
    #[serde(deserialize_with = "crate::wire::tag")]
    pub layer: Layer,
    pub start: String,
    #[serde(default, deserialize_with = "present")]
    pub target: Option<String>,
    #[serde(default, deserialize_with = "crate::wire::tag")]
    pub direction: Direction,
    #[serde(default, deserialize_with = "present")]
    pub predicate: Option<String>,
    #[serde(default, deserialize_with = "present")]
    pub relation_id: Option<String>,
    #[serde(default, deserialize_with = "crate::wire::optional_tag")]
    pub family: Option<Family>,
    #[serde(default, deserialize_with = "present")]
    pub context: Option<String>,
    #[serde(default, deserialize_with = "present")]
    pub max_depth: Option<usize>,
    #[serde(default, deserialize_with = "present")]
    pub max_nodes: Option<usize>,
    #[serde(default, deserialize_with = "present")]
    pub max_edges: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Step<'a> {
    pub from: &'a str,
    pub to: &'a str,
    pub label: &'a str,
    pub edge_id: Option<&'a str>,
    pub st_type: Option<i8>,
    pub source_ids: Vec<&'a str>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trace<'a> {
    pub nodes: Vec<&'a str>,
    pub steps: Vec<Step<'a>>,
    pub truncated: bool,
    pub cycles: bool,
    pub stop_reason: &'static str,
    pub gaps: Vec<&'a Gap>,
}

fn check(view: &View, q: &Query) -> Result<(), StoryError> {
    if q.max_depth.unwrap_or(3) > 8
        || !(1..=500).contains(&q.max_nodes.unwrap_or(100))
        || !(1..=2000).contains(&q.max_edges.unwrap_or(500))
    {
        return Err(StoryError::InvalidQuery);
    }
    let ed = view.edition();
    match q.layer {
        Layer::Claims
            if q.relation_id.is_some()
                || q.family.is_some()
                || q.context.is_some()
                || q.predicate.as_deref().is_some_and(|s| !predicate(s)) =>
        {
            return Err(StoryError::InvalidQuery);
        }
        Layer::Gamma
            if q.predicate.is_some()
                || q.relation_id.as_deref().is_some_and(|r| !opaque(r))
                || q.context.as_deref().is_some_and(|c| !text(c)) =>
        {
            return Err(StoryError::InvalidQuery);
        }
        _ => (),
    }
    for key in std::iter::once(&q.start).chain(&q.target) {
        let exists = match q.layer {
            Layer::Claims => {
                id(key) && (view.claim(key).is_some() || ed.anchors.iter().any(|a| &a.id == key))
            }
            Layer::Gamma => {
                ed.gamma
                    .iter()
                    .any(|g| &g.source == key || &g.target == key)
                    || ed.sources.iter().any(|s| &s.document_id == key)
            }
        };
        if !exists {
            return Err(StoryError::UnavailableTarget);
        }
    }
    Ok(())
}

type Adjacent<'a> = BTreeMap<&'a str, Vec<(usize, Step<'a>)>>;

fn gamma_step(g: &Gamma, reverse: bool) -> Step<'_> {
    let (from, to, label, sign) = if reverse {
        (&g.target, &g.source, g.inverse.as_str(), -g.family.code())
    } else {
        (
            &g.source,
            &g.target,
            g.relation_id
                .strip_prefix("semantic:")
                .unwrap_or(&g.relation_id),
            g.family.code(),
        )
    };
    Step {
        from,
        to,
        label,
        edge_id: Some(&g.edge_id),
        st_type: Some(sign),
        source_ids: g.evidence.iter().map(|e| e.id.as_str()).collect(),
    }
}

fn adjacent<'a>(view: &'a View, q: &Query) -> Result<Adjacent<'a>, StoryError> {
    let mut index = Adjacent::new();
    let mut add = |id, step: Step<'a>| index.entry(step.from).or_default().push((id, step));
    match q.layer {
        Layer::Claims => {
            for (i, l) in view.edition().links.iter().enumerate() {
                if q.predicate.as_ref().is_some_and(|p| p != &l.predicate) {
                    continue;
                }
                let claim = view.claim(&l.from).ok_or(StoryError::UnavailableTarget)?;
                let step = |from, to| Step {
                    from,
                    to,
                    label: &l.predicate,
                    edge_id: None,
                    st_type: None,
                    source_ids: vec![claim.source_id.as_str()],
                };
                if q.direction != Direction::In {
                    add(i, step(&l.from, &l.to))
                }
                if q.direction != Direction::Out && (l.from != l.to || q.direction == Direction::In)
                {
                    add(i, step(&l.to, &l.from))
                }
            }
        }
        Layer::Gamma => {
            for (i, g) in view.edition().gamma.iter().enumerate() {
                if q.relation_id.as_ref().is_some_and(|r| r != &g.relation_id)
                    || q.family.is_some_and(|f| f != g.family)
                    || q.context.as_ref().is_some_and(|c| !g.contexts.contains(c))
                {
                    continue;
                }
                let symmetric = g.family == Family::Near;
                let forward = q.direction != Direction::In || symmetric;
                if forward {
                    add(i, gamma_step(g, false))
                }
                if (!forward || g.source != g.target)
                    && (q.direction != Direction::Out || symmetric)
                {
                    add(i, gamma_step(g, true))
                }
            }
        }
    }
    let key = |s: &Step<'a>| {
        let order = match q.layer {
            Layer::Claims => view.claim(s.to).map(|c| c.order),
            Layer::Gamma => None,
        };
        (order, s.to, s.label, s.edge_id)
    };
    for list in index.values_mut() {
        list.sort_by_key(|(_, step)| key(step));
    }
    Ok(index)
}

// A second route to an already seen node can be a diamond. Only a
// directed cycle survives removing all zero-indegree vertices.
fn cycles(steps: &[(&str, &str)]) -> bool {
    let mut degree = BTreeMap::new();
    let mut children = BTreeMap::new();
    for &(from, to) in steps {
        degree.entry(from).or_insert(0usize);
        *degree.entry(to).or_insert(0) += 1;
        children.entry(from).or_insert_with(Vec::new).push(to);
    }
    let mut ready: Vec<_> = degree
        .iter()
        .filter_map(|(&k, &n)| (n == 0).then_some(k))
        .collect();
    let mut count = 0;
    while let Some(node) = ready.pop() {
        count += 1;
        for to in children.get(node).into_iter().flatten() {
            if let Some(n) = degree.get_mut(to) {
                *n -= 1;
                if *n == 0 {
                    ready.push(*to)
                }
            }
        }
    }
    count != degree.len()
}

pub fn walk<'a>(view: &'a View, query: &'a Query) -> Result<Trace<'a>, StoryError> {
    check(view, query)?;
    let start = query.start.as_str();
    let mut nodes = vec![start];
    let mut steps = Vec::new();
    let mut queue = VecDeque::from([(start, 0)]);
    let mut seen = BTreeSet::from([start]);
    let mut examined = 0;
    let mut emitted = BTreeSet::new();
    let mut assertions = Vec::new();
    let mut previous = BTreeMap::new();
    let mut index = adjacent(view, query)?;
    let mut reason = "exhausted";
    'bfs: while let Some((node, depth)) = queue.pop_front() {
        if query.target.as_deref() == Some(node) {
            reason = "found";
            break;
        }
        let Some(edges) = index.remove(node) else {
            continue;
        };
        if depth >= query.max_depth.unwrap_or(3) {
            if edges.iter().any(|(i, _)| !emitted.contains(i)) {
                reason = "depth_limit"
            }
            continue;
        }
        for (i, s) in edges {
            if examined >= query.max_edges.unwrap_or(500) {
                reason = "edge_limit";
                break 'bfs;
            }
            examined += 1;
            if !emitted.insert(i) {
                continue;
            }
            if !seen.contains(s.to) {
                if nodes.len() >= query.max_nodes.unwrap_or(100) {
                    reason = "node_limit";
                    break 'bfs;
                }
                seen.insert(s.to);
                previous.insert(s.to, (s.from, steps.len()));
                nodes.push(s.to);
                queue.push_back((s.to, depth + 1));
            }
            // A bidirectional read may reach the end of a cycle first.
            // Test the actual assertions independently of display direction.
            let endpoints = match query.layer {
                Layer::Claims => view
                    .edition()
                    .links
                    .get(i)
                    .map(|l| (l.from.as_str(), l.to.as_str())),
                Layer::Gamma => view
                    .edition()
                    .gamma
                    .get(i)
                    .map(|g| (g.source.as_str(), g.target.as_str())),
            };
            assertions.push(endpoints.ok_or(StoryError::UnavailableTarget)?);
            let found = query.target.as_deref() == Some(s.to);
            steps.push(s);
            if found {
                reason = "found";
                break 'bfs;
            }
        }
    }
    let cycles = cycles(&assertions);
    if let Some(mut target) = query.target.as_deref().filter(|_| reason == "found") {
        // BFS records the first, shortest route to each node. A targeted
        // answer only returns that route, never unrelated explored branches.
        nodes = vec![target];
        let mut path = BTreeSet::new();
        while let Some(&(parent, i)) = previous.get(target) {
            path.insert(i);
            nodes.push(parent);
            target = parent;
        }
        nodes.reverse();
        steps = steps
            .into_iter()
            .enumerate()
            .filter_map(|(i, s)| path.contains(&i).then_some(s))
            .collect();
    }
    let gaps = match query.layer {
        Layer::Claims => nodes
            .iter()
            .filter_map(|id| view.claim(id))
            .flat_map(|c| &c.gaps)
            .collect(),
        Layer::Gamma => Vec::new(),
    };
    Ok(Trace {
        nodes,
        steps,
        truncated: !matches!(reason, "found" | "exhausted"),
        cycles,
        stop_reason: reason,
        gaps,
    })
}
