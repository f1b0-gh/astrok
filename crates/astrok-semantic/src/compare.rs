use crate::{Claim, Link, Position, StoryError, View};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Delta<'a> {
    pub axes: Vec<&'static str>,
    pub added: Vec<&'a str>,
    pub removed: Vec<&'a str>,
    pub changed: Vec<Change<'a>>,
    pub gamma_changes: Vec<&'a str>,
}

#[derive(Debug, Serialize)]
pub struct Change<'a> {
    pub id: &'a str,
    pub fields: Vec<&'static str>,
    pub before: &'a str,
    pub after: &'a str,
}

fn axes(before: &Position, after: &Position) -> Result<Vec<&'static str>, StoryError> {
    let mut result = Vec::new();
    match (before, after) {
        (
            Position::Revision {
                branch: a,
                revision: x,
            },
            Position::Revision {
                branch: b,
                revision: y,
            },
        ) => {
            if a != b {
                result.push("branch")
            }
            if x != y {
                result.push("revision")
            }
        }
        (
            Position::Time {
                branch: a,
                effective_at: t,
                known_at: k,
            },
            Position::Time {
                branch: b,
                effective_at: t2,
                known_at: k2,
            },
        ) => {
            if a != b {
                result.push("branch")
            }
            if t != t2 {
                result.push("effectiveAt")
            }
            if k != k2 {
                result.push("knownAt")
            }
        }
        _ => return Err(StoryError::PositionMismatch),
    }
    Ok(result)
}

fn citations_changed(a: &View, b: &View, old: &[String], new: &[String]) -> bool {
    old != new || old.iter().any(|id| a.source(id) != b.source(id))
}

fn outgoing<'a>(view: &'a View, claim: &Claim) -> BTreeSet<&'a Link> {
    view.edition()
        .links
        .iter()
        .filter(|l| l.from == claim.id)
        .collect()
}

fn fields(a: &View, b: &View, old: &Claim, new: &Claim) -> Vec<&'static str> {
    let mut changes = Vec::new();
    if old.subject != new.subject {
        changes.push("subject")
    }
    if old.value != new.value {
        changes.push("value")
    }
    if old.order != new.order {
        changes.push("order")
    }
    if a.source(&old.source_id) != b.source(&new.source_id) {
        changes.push("source")
    }
    if citations_changed(a, b, &old.support, &new.support) {
        changes.push("support")
    }
    if old.replaces != new.replaces {
        changes.push("replaces")
    }
    if outgoing(a, old) != outgoing(b, new) {
        changes.push("links")
    }
    // Separate disappearance of a gap from an explicit change to its state.
    if !old
        .gaps
        .iter()
        .map(|g| &g.id)
        .eq(new.gaps.iter().map(|g| &g.id))
    {
        changes.push("gaps")
    }
    let mut details = BTreeSet::new();
    for g in &old.gaps {
        let Some(h) = new.gaps.iter().find(|h| h.id == g.id) else {
            continue;
        };
        if g.state != h.state {
            details.insert("gapState");
        }
        if g.question != h.question {
            details.insert("gapQuestion");
        }
        if g.observations != h.observations {
            details.insert("observations");
        }
        if !g
            .explanations
            .iter()
            .map(|e| (&e.id, &e.text))
            .eq(h.explanations.iter().map(|e| (&e.id, &e.text)))
        {
            details.insert("explanations");
        }
        for e in &g.explanations {
            let Some(f) = h.explanations.iter().find(|f| f.id == e.id) else {
                continue;
            };
            if citations_changed(a, b, &e.support, &f.support) {
                details.insert("gapSupport");
            }
            if citations_changed(a, b, &e.challenge, &f.challenge) {
                details.insert("gapChallenge");
            }
        }
    }
    changes.extend(details);
    changes
}

fn gamma(view: &View) -> BTreeMap<&str, &crate::Gamma> {
    view.edition()
        .gamma
        .iter()
        .map(|g| (g.edge_id.as_str(), g))
        .collect()
}

pub fn compare<'a>(before: &'a View, after: &'a View) -> Result<Delta<'a>, StoryError> {
    let a = before.edition();
    let b = after.edition();
    if a.scope != b.scope {
        return Err(StoryError::ScopeMismatch);
    }
    if a.edition_id == b.edition_id && a != b {
        return Err(StoryError::EditionConflict);
    }
    let mut axes = axes(&a.position, &b.position)?;
    if axes.is_empty() && a.edition_id != b.edition_id {
        axes.push("editionId")
    }
    let mut added = Vec::new();
    let mut changed = Vec::new();
    for new in after.claims() {
        let Some(old) = before.claim(&new.id) else {
            added.push(new.id.as_str());
            continue;
        };
        let fields = fields(before, after, old, new);
        if !fields.is_empty() {
            changed.push(Change {
                id: &new.id,
                fields,
                before: &old.source_id,
                after: &new.source_id,
            })
        }
    }
    let removed = before
        .claims()
        .iter()
        .filter(|c| after.claim(&c.id).is_none())
        .map(|c| c.id.as_str())
        .collect();
    let left = gamma(before);
    let right = gamma(after);
    let gamma_changes = left
        .keys()
        .chain(right.keys())
        .copied()
        .filter(|id| left.get(id) != right.get(id))
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    Ok(Delta {
        axes,
        added,
        removed,
        changed,
        gamma_changes,
    })
}
