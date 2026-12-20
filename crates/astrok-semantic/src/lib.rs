//! Read a single host-approved edition, or compare a jointly approved pair.
//! Matching scope and context strings never confer authorization.
mod compare;
mod gamma;
mod request;
mod validate;
mod walk;
#[cfg(all(feature = "browser", target_arch = "wasm32"))]
mod wasm;
mod wire;

pub use compare::{Change, Delta, compare};
pub use gamma::allowed;
pub use request::{refusal, run};
pub use validate::{View, validate};
pub use walk::{Direction, Layer, Query, Step, Trace, walk};
pub use wire::*;

pub const FORMAT: &str = "astrok-story/1";
pub const MAX_EDITION: usize = 1024 * 1024;
pub const MAX_REQUEST: usize = 3 * MAX_EDITION;
pub const MAX_RESPONSE: usize = 2 * MAX_EDITION;

#[derive(Debug)]
pub enum StoryError {
    Json(serde_json::Error),
    InvalidInput,
    LimitExceeded,
    UnavailableTarget,
    InvalidGamma,
    ScopeMismatch,
    EditionConflict,
    PositionMismatch,
    InvalidQuery,
}

impl StoryError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::Json(_) | Self::InvalidInput => "InvalidInput",
            Self::LimitExceeded => "LimitExceeded",
            Self::UnavailableTarget => "UnavailableTarget",
            Self::InvalidGamma => "InvalidGamma",
            Self::ScopeMismatch => "ScopeMismatch",
            Self::EditionConflict => "EditionConflict",
            Self::PositionMismatch => "PositionMismatch",
            Self::InvalidQuery => "InvalidQuery",
        }
    }
}

impl std::fmt::Display for StoryError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.code())
    }
}

impl std::error::Error for StoryError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        if let Self::Json(error) = self {
            Some(error)
        } else {
            None
        }
    }
}

pub fn decode(bytes: &[u8]) -> Result<Edition, StoryError> {
    if bytes.len() > MAX_EDITION {
        return Err(StoryError::LimitExceeded);
    }
    serde_json::from_slice::<Object<Edition>>(bytes)
        .map(|v| v.0)
        .map_err(StoryError::Json)
}
