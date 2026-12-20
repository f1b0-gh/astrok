use crate::{
    Family, Gamma, Kind, Origin, StoryError,
    validate::{SAFE, distinct, opaque, text},
};
use std::collections::{BTreeMap, BTreeSet};

pub fn allowed(source: Kind, family: Family, target: Kind) -> bool {
    use Kind::*;
    match family {
        Family::Near => source == target,
        Family::LeadsTo => source == Event && target == Event,
        Family::Contains => matches!((source, target), (Event, Event | Thing) | (Thing, Thing)),
        Family::Expresses => target == Concept || (source == Event && target == Event),
    }
}

impl Family {
    pub fn code(self) -> i8 {
        match self {
            Self::Near => 0,
            Self::LeadsTo => 1,
            Self::Contains => 2,
            Self::Expresses => 3,
        }
    }
}

pub(crate) fn validate(graph: &[Gamma]) -> Result<(), StoryError> {
    let mut edges = BTreeSet::new();
    let mut citations = BTreeSet::new();
    let mut kinds = BTreeMap::new();
    let mut definitions = BTreeMap::new();
    for g in graph {
        let name = g
            .relation_id
            .strip_prefix("semantic:")
            .ok_or(StoryError::InvalidGamma)?;
        let definition = (g.family, &g.inverse);
        if !allowed(g.source_kind, g.family, g.target_kind)
            || !text(name)
            || !text(&g.inverse)
            || !opaque(&g.relation_id)
            || !opaque(&g.edge_id)
            || !edges.insert(&g.edge_id)
            || definitions
                .insert(&g.relation_id, definition)
                .is_some_and(|d| d != definition)
            || (g.family == Family::Near && g.inverse != name)
            || !distinct(&g.contexts)
            || g.contexts.iter().any(|c| !text(c))
            || !g.weight.is_finite()
            || g.weight < 0.0
            || g.confidence.is_some_and(|c| !(0.0..=1.0).contains(&c))
            || (g.origin == Origin::Inferred && g.confidence.is_none())
            || g.evidence.is_empty()
        {
            return Err(StoryError::InvalidGamma);
        }
        for (doc, kind) in [(&g.source, g.source_kind), (&g.target, g.target_kind)] {
            if !opaque(doc) || kinds.insert(doc, kind).is_some_and(|k| k != kind) {
                return Err(StoryError::InvalidGamma);
            }
        }
        for e in &g.evidence {
            if !opaque(&e.id)
                || !citations.insert(&e.id)
                || e.edge_id != g.edge_id
                || e.kind != "graph_relation"
                || !text(&e.source_path)
                || [e.source_line, e.source_column]
                    .into_iter()
                    .flatten()
                    .any(|n| !(1..=SAFE).contains(&n))
                || (g.origin == Origin::Inferred && !e.detail.as_deref().is_some_and(text))
            {
                return Err(StoryError::InvalidGamma);
            }
        }
    }
    Ok(())
}
