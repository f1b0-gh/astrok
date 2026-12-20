use crate::{Claim, Edition, FORMAT, Gap, Position, Source, StoryError, StoryError::*, gamma};
use std::collections::{BTreeMap, BTreeSet};

pub(crate) const SAFE: u64 = (1 << 53) - 1;

pub struct View {
    edition: Edition,
    claims: BTreeMap<String, usize>,
    sources: BTreeMap<String, usize>,
}

impl View {
    pub fn edition(&self) -> &Edition {
        &self.edition
    }
    pub fn claims(&self) -> &[Claim] {
        &self.edition.claims
    }
    pub fn claim(&self, id: &str) -> Option<&Claim> {
        self.edition.claims.get(*self.claims.get(id)?)
    }
    pub fn source(&self, id: &str) -> Option<&Source> {
        self.edition.sources.get(*self.sources.get(id)?)
    }
}

pub(crate) fn text(value: &str) -> bool {
    // Match String.trim() in the portable decoder for BOM and NEL.
    value
        .chars()
        .any(|c| c == '\u{85}' || (!c.is_whitespace() && c != '\u{feff}'))
}
pub(crate) fn opaque(value: &str) -> bool {
    value.len() <= 128 && text(value)
}
pub(crate) fn id(value: &str) -> bool {
    value.len() <= 128
        && value
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}
pub(crate) fn predicate(value: &str) -> bool {
    value.len() <= 128
        && value
            .split_once(':')
            .is_some_and(|(ns, name)| id(ns) && id(name))
}
pub(crate) fn distinct(values: &[String]) -> bool {
    let mut keys = BTreeSet::new();
    values.iter().all(|v| keys.insert(v))
}

fn utc(value: &str) -> bool {
    if value.len() != 20
        || !value.bytes().zip(b"0000-00-00T00:00:00Z").all(|(b, p)| {
            if *p == b'0' {
                b.is_ascii_digit()
            } else {
                b == *p
            }
        })
    {
        return false;
    }
    // The exact ASCII template above rules out offsets and subsecond rounding.
    let number = |range| {
        value
            .get(range)
            .and_then(|n: &str| n.parse::<u32>().ok())
            .unwrap_or_default()
    };
    let year = number(0..4);
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let days = match number(5..7) {
        2 => 28 + u32::from(leap),
        4 | 6 | 9 | 11 => 30,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => return false,
    };
    (1..=days).contains(&number(8..10))
        && number(11..13) < 24
        && number(14..16) < 60
        && number(17..19) < 60
}

fn citations(list: &[String], sources: &BTreeMap<String, usize>) -> Result<(), StoryError> {
    if !distinct(list) {
        return Err(InvalidInput);
    }
    if list.iter().any(|key| !sources.contains_key(key)) {
        return Err(UnavailableTarget);
    }
    Ok(())
}

fn validate_gap(gap: &Gap, sources: &BTreeMap<String, usize>) -> Result<(), StoryError> {
    if !id(&gap.id) || !text(&gap.question) {
        return Err(InvalidInput);
    }
    if gap.explanations.len() > 8 || gap.observations.len() > 8 {
        return Err(LimitExceeded);
    }
    let mut explanations = BTreeSet::new();
    for e in &gap.explanations {
        if !id(&e.id) || !text(&e.text) || !explanations.insert(&e.id) {
            return Err(InvalidInput);
        }
        citations(&e.support, sources)?;
        citations(&e.challenge, sources)?;
    }
    let mut observations = BTreeSet::new();
    for o in &gap.observations {
        if !id(&o.id) || !observations.insert(&o.id) || !text(&o.label) || !text(&o.if_observed) {
            return Err(InvalidInput);
        }
        let mut outcomes = BTreeSet::new();
        for outcome in o.would_support.iter().chain(&o.would_challenge) {
            if !outcomes.insert(outcome) {
                return Err(InvalidInput);
            }
            if !explanations.contains(outcome) {
                return Err(UnavailableTarget);
            }
        }
    }
    Ok(())
}

pub fn validate(mut edition: Edition) -> Result<View, StoryError> {
    let s = &edition.scope;
    if edition.format != FORMAT
        || edition.profile != "gamma34-eq21/1"
        || [
            &s.space,
            &s.audience,
            &s.policy,
            &s.case_id,
            &edition.edition_id,
        ]
        .iter()
        .any(|key| !id(key))
    {
        return Err(InvalidInput);
    }
    let valid = match &edition.position {
        Position::Revision { branch, revision } => id(branch) && *revision <= SAFE,
        Position::Time {
            branch,
            effective_at,
            known_at,
        } => id(branch) && utc(effective_at) && utc(known_at),
    };
    if !valid
        || !distinct(&edition.prior_predicates)
        || edition.prior_predicates.iter().any(|p| !predicate(p))
    {
        return Err(InvalidInput);
    }
    if edition.claims.len() + edition.anchors.len() > 500
        || edition.sources.len() > 1000
        || edition.links.len() + edition.gamma.len() > 2000
    {
        return Err(LimitExceeded);
    }
    let mut sources = BTreeMap::new();
    for (index, s) in edition.sources.iter().enumerate() {
        if s.excerpt.len() > 8192 {
            return Err(LimitExceeded);
        }
        if !id(&s.id)
            || !opaque(&s.document_id)
            || !text(&s.fragment)
            || !text(&s.excerpt)
            || s.digest.len() != 64
            || !s
                .digest
                .bytes()
                .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
            || sources.insert(s.id.clone(), index).is_some()
        {
            return Err(InvalidInput);
        }
    }
    let mut anchors = BTreeSet::new();
    for a in &edition.anchors {
        if !id(&a.id) || !anchors.insert(&a.id) {
            return Err(InvalidInput);
        }
        if !sources.contains_key(&a.source_id) {
            return Err(UnavailableTarget);
        }
    }
    edition.claims.sort_by_key(|c| c.order);
    let mut claims = BTreeMap::new();
    let mut gaps = BTreeSet::new();
    let mut last = None;
    for (index, c) in edition.claims.iter().enumerate() {
        if !id(&c.id)
            || !text(&c.subject)
            || !text(&c.value)
            || c.order > SAFE
            || last == Some(c.order)
            || claims.contains_key(&c.id)
            || anchors.contains(&c.id)
        {
            return Err(InvalidInput);
        }
        last = Some(c.order);
        if !sources.contains_key(&c.source_id)
            || c.replaces
                .as_ref()
                .is_some_and(|key| !claims.contains_key(key))
        {
            return Err(UnavailableTarget);
        }
        citations(&c.support, &sources)?;
        if c.gaps.len() > 8 {
            return Err(LimitExceeded);
        }
        for gap in &c.gaps {
            if !gaps.insert(&gap.id) {
                return Err(InvalidInput);
            }
            validate_gap(gap, &sources)?;
        }
        claims.insert(c.id.clone(), index);
    }
    let prior: BTreeSet<_> = edition.prior_predicates.iter().collect();
    let mut links = BTreeSet::new();
    for link in &edition.links {
        if !predicate(&link.predicate) || !links.insert(link) {
            return Err(InvalidInput);
        }
        let from = claims.get(&link.from).ok_or(UnavailableTarget)?;
        if anchors.contains(&link.to) {
            continue;
        }
        let to = claims.get(&link.to).ok_or(UnavailableTarget)?;
        if prior.contains(&link.predicate) && to >= from {
            return Err(UnavailableTarget);
        }
    }
    gamma::validate(&edition.gamma)?;
    crate::request::encode(std::io::sink(), crate::MAX_EDITION, &edition)?;
    Ok(View {
        edition,
        claims,
        sources,
    })
}
