use crate::{
    FORMAT, MAX_REQUEST, MAX_RESPONSE, Query, StoryError, View, compare, decode, validate, walk,
    wire::present,
};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use std::io::{self, Write};

#[derive(Deserialize, Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
enum Op {
    Inspect,
    Compare,
    Walk,
}

// Borrow complete edition slices to enforce their individual byte limits
// before decoding any of their fields, regardless of envelope key order.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request<'a> {
    #[serde(deserialize_with = "crate::wire::tag")]
    op: Op,
    #[serde(default, borrow, deserialize_with = "present")]
    edition: Option<&'a RawValue>,
    #[serde(default, borrow, deserialize_with = "present")]
    before: Option<&'a RawValue>,
    #[serde(default, borrow, deserialize_with = "present")]
    after: Option<&'a RawValue>,
    #[serde(default, borrow, deserialize_with = "present")]
    query: Option<&'a RawValue>,
}
#[derive(Serialize)]
struct Response<T> {
    format: &'static str,
    op: Op,
    result: T,
}
#[derive(Serialize)]
struct Refusal {
    format: &'static str,
    op: Option<Op>,
    error: &'static str,
}

struct Bounded<W> {
    inner: W,
    remaining: usize,
}

impl<W: Write> Write for Bounded<W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        if buf.len() > self.remaining {
            return Err(io::ErrorKind::FileTooLarge.into());
        }
        let n = self.inner.write(buf)?;
        self.remaining -= n;
        Ok(n)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

// The normalized edition has the same size in both implementations. In
// particular an integral f64 such as a unit edge weight serializes as 1.
struct ExchangeFormat;
impl serde_json::ser::Formatter for ExchangeFormat {
    fn write_f64<W: ?Sized + Write>(&mut self, writer: &mut W, value: f64) -> io::Result<()> {
        writer.write_all(ryu_js::Buffer::new().format_finite(value).as_bytes())
    }
}

pub(crate) fn encode<W: Write>(
    inner: W,
    remaining: usize,
    value: &impl Serialize,
) -> Result<W, StoryError> {
    let mut buffer = Bounded { inner, remaining };
    value
        .serialize(&mut serde_json::Serializer::with_formatter(
            &mut buffer,
            ExchangeFormat,
        ))
        .map_err(|e| {
            if e.io_error_kind() == Some(io::ErrorKind::FileTooLarge) {
                StoryError::LimitExceeded
            } else {
                StoryError::Json(e)
            }
        })?;
    Ok(buffer.inner)
}

fn answer(op: Op, result: impl Serialize) -> Result<Vec<u8>, StoryError> {
    encode(
        Vec::new(),
        MAX_RESPONSE,
        &Response {
            format: FORMAT,
            op,
            result,
        },
    )
}

fn parse(input: &[u8]) -> Result<Request<'_>, StoryError> {
    if input.len() > MAX_REQUEST {
        return Err(StoryError::LimitExceeded);
    }
    serde_json::from_slice::<crate::Object<Request>>(input)
        .map(|v| v.0)
        .map_err(StoryError::Json)
}

fn view(raw: &RawValue) -> Result<View, StoryError> {
    validate(decode(raw.get().as_bytes())?)
}

pub fn run(input: &[u8]) -> Result<Vec<u8>, StoryError> {
    let Request {
        op,
        edition,
        before,
        after,
        query,
    } = parse(input)?;
    match (op, edition, before, after, query) {
        (Op::Inspect, Some(edition), None, None, None) => answer(op, view(edition)?.edition()),
        (Op::Compare, None, Some(before), Some(after), None) => {
            answer(op, compare(&view(before)?, &view(after)?)?)
        }
        (Op::Walk, Some(edition), None, None, Some(raw)) => {
            let query: Query = serde_json::from_str::<crate::Object<Query>>(raw.get())
                .map_err(StoryError::Json)?
                .0;
            answer(op, walk(&view(edition)?, &query)?)
        }
        _ => Err(StoryError::InvalidInput),
    }
}

/// Only the enumerated operation and error code may leave the reader.
pub fn refusal(input: &[u8], error: &StoryError) -> Result<Vec<u8>, StoryError> {
    encode(
        Vec::new(),
        MAX_RESPONSE,
        &Refusal {
            format: FORMAT,
            op: parse(input).ok().map(|r| r.op),
            error: error.code(),
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn response_byte_ceiling() {
        let exact = "x".repeat(MAX_RESPONSE - 2);
        assert_eq!(
            encode(Vec::new(), MAX_RESPONSE, &exact).unwrap().len(),
            MAX_RESPONSE
        );
        assert!(matches!(
            encode(Vec::new(), MAX_RESPONSE, &format!("{exact}x")),
            Err(StoryError::LimitExceeded)
        ));
    }
}
