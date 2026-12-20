use serde::{
    Deserialize, Deserializer, Serialize,
    de::{
        Error, IgnoredAny, IntoDeserializer, MapAccess, SeqAccess, Visitor,
        value::MapAccessDeserializer,
    },
};
use std::{fmt, marker::PhantomData};

// Serde permits structs to arrive as positional tuples, and unit
// variants as one-entry maps. The exchange only permits named JSON
// objects and string tags. Enforce those shapes before forwarding.
pub(crate) struct Object<T>(pub T);
impl<'de, T: Deserialize<'de>> Deserialize<'de> for Object<T> {
    fn deserialize<D: Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        object(de).map(Self)
    }
}

fn object<'de, D: Deserializer<'de>, T: Deserialize<'de>>(de: D) -> Result<T, D::Error> {
    struct Record<T>(PhantomData<T>);
    impl<'de, T: Deserialize<'de>> Visitor<'de> for Record<T> {
        type Value = T;
        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.write_str("object")
        }
        fn visit_map<A: MapAccess<'de>>(self, map: A) -> Result<T, A::Error> {
            T::deserialize(MapAccessDeserializer::new(map))
        }
    }
    de.deserialize_map(Record(PhantomData))
}

fn records<'de, D: Deserializer<'de>, T: Deserialize<'de>, const N: usize>(
    de: D,
) -> Result<Vec<T>, D::Error> {
    let list = bounded::<D, Object<T>, N>(de)?;
    Ok(list.into_iter().map(|record| record.0).collect())
}

pub(crate) fn tag<'de, D: Deserializer<'de>, T: Deserialize<'de>>(de: D) -> Result<T, D::Error> {
    T::deserialize(String::deserialize(de)?.into_deserializer())
}

pub(crate) fn optional_tag<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    de: D,
) -> Result<Option<T>, D::Error> {
    tag(de).map(Some)
}

// Check each list while decoding. Deserializing a generic JSON tree first
// would both lose duplicate keys and allocate for every rejected child.
fn bounded<'de, D: Deserializer<'de>, T: Deserialize<'de>, const N: usize>(
    de: D,
) -> Result<Vec<T>, D::Error> {
    struct Items<T, const N: usize>(PhantomData<T>);
    impl<'de, T: Deserialize<'de>, const N: usize> Visitor<'de> for Items<T, N> {
        type Value = Vec<T>;
        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            write!(f, "at most {N} items")
        }
        fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Vec<T>, A::Error> {
            let mut list = Vec::new();
            while list.len() < N {
                match seq.next_element()? {
                    Some(item) => list.push(item),
                    None => return Ok(list),
                }
            }
            if seq.next_element::<IgnoredAny>()?.is_some() {
                return Err(A::Error::invalid_length(N + 1, &self));
            }
            Ok(list)
        }
    }
    de.deserialize_seq(Items::<T, N>(PhantomData))
}

// An omitted optional field is distinct from an explicit null.
pub(crate) fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    de: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(de).map(Some)
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Edition {
    pub format: String,
    pub profile: String,
    #[serde(deserialize_with = "object")]
    pub scope: Scope,
    pub edition_id: String,
    #[serde(deserialize_with = "object")]
    pub position: Position,
    #[serde(deserialize_with = "records::<_,_,1000>")]
    pub sources: Vec<Source>,
    #[serde(deserialize_with = "records::<_,_,500>")]
    pub anchors: Vec<Anchor>,
    #[serde(deserialize_with = "records::<_,_,500>")]
    pub claims: Vec<Claim>,
    #[serde(deserialize_with = "records::<_,_,2000>")]
    pub links: Vec<Link>,
    pub prior_predicates: Vec<String>,
    #[serde(deserialize_with = "records::<_,_,2000>")]
    pub gamma: Vec<Gamma>,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Scope {
    pub space: String,
    pub audience: String,
    pub policy: String,
    pub case_id: String,
}

// Avoid buffering arbitrary values while looking for an internal tag.
// Position fields are always scalar, including when kind comes last.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct PositionFields {
    kind: String,
    branch: String,
    #[serde(default, deserialize_with = "present")]
    revision: Option<u64>,
    #[serde(default, deserialize_with = "present")]
    effective_at: Option<String>,
    #[serde(default, deserialize_with = "present")]
    known_at: Option<String>,
}

impl TryFrom<PositionFields> for Position {
    type Error = &'static str;
    fn try_from(input: PositionFields) -> Result<Self, Self::Error> {
        let branch = input.branch;
        match (
            input.kind.as_str(),
            input.revision,
            input.effective_at,
            input.known_at,
        ) {
            ("revision", Some(revision), None, None) => Ok(Self::Revision { branch, revision }),
            ("time", None, Some(effective_at), Some(known_at)) => Ok(Self::Time {
                branch,
                effective_at,
                known_at,
            }),
            _ => Err("invalid position"),
        }
    }
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(
    try_from = "PositionFields",
    tag = "kind",
    deny_unknown_fields,
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Position {
    Revision {
        branch: String,
        revision: u64,
    },
    Time {
        branch: String,
        effective_at: String,
        known_at: String,
    },
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Source {
    pub id: String,
    pub document_id: String,
    pub fragment: String,
    pub excerpt: String,
    pub digest: String,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Anchor {
    pub id: String,
    pub source_id: String,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Claim {
    pub id: String,
    pub subject: String,
    pub value: String,
    pub order: u64,
    pub source_id: String,
    #[serde(deserialize_with = "bounded::<_,_,1000>")]
    pub support: Vec<String>,
    #[serde(default, deserialize_with = "records::<_,_,8>")]
    pub gaps: Vec<Gap>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub replaces: Option<String>,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Gap {
    pub id: String,
    pub question: String,
    #[serde(deserialize_with = "tag")]
    pub state: State,
    #[serde(deserialize_with = "records::<_,_,8>")]
    pub explanations: Vec<Explanation>,
    #[serde(deserialize_with = "records::<_,_,8>")]
    pub observations: Vec<Observation>,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Open,
    Resolved,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Explanation {
    pub id: String,
    pub text: String,
    #[serde(deserialize_with = "bounded::<_,_,1000>")]
    pub support: Vec<String>,
    #[serde(deserialize_with = "bounded::<_,_,1000>")]
    pub challenge: Vec<String>,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Observation {
    pub id: String,
    pub label: String,
    pub if_observed: String,
    #[serde(deserialize_with = "bounded::<_,_,8>")]
    pub would_support: Vec<String>,
    #[serde(deserialize_with = "bounded::<_,_,8>")]
    pub would_challenge: Vec<String>,
}

#[derive(Debug, PartialEq, Ord, PartialOrd, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Link {
    pub from: String,
    pub predicate: String,
    pub to: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Event,
    Thing,
    Concept,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Family {
    Near,
    LeadsTo,
    Contains,
    Expresses,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    Explicit,
    Inferred,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Gamma {
    pub edge_id: String,
    pub source: String,
    pub target: String,
    #[serde(deserialize_with = "tag")]
    pub source_kind: Kind,
    #[serde(deserialize_with = "tag")]
    pub target_kind: Kind,
    #[serde(deserialize_with = "tag")]
    pub family: Family,
    pub relation_id: String,
    pub inverse: String,
    pub contexts: Vec<String>,
    #[serde(deserialize_with = "tag")]
    pub origin: Origin,
    pub weight: f64,
    #[serde(deserialize_with = "Option::deserialize")]
    pub confidence: Option<f64>,
    #[serde(deserialize_with = "records::<_,_,{crate::MAX_EDITION}>")]
    pub evidence: Vec<Evidence>,
}

#[derive(Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Evidence {
    pub id: String,
    pub edge_id: String,
    pub source_path: String,
    #[serde(deserialize_with = "Option::deserialize")]
    pub source_fragment: Option<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub source_line: Option<u64>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub source_column: Option<u64>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub target_fragment: Option<String>,
    pub kind: String,
    #[serde(deserialize_with = "Option::deserialize")]
    pub detail: Option<String>,
}
