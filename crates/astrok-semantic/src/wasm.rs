use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn run_json(input: &[u8]) -> Result<Vec<u8>, JsValue> {
    crate::run(input)
        .or_else(|error| crate::refusal(input, &error))
        .map_err(|error| JsValue::from_str(error.code()))
}
