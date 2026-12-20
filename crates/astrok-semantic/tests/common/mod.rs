use serde_json::{Value, json};

pub fn edition() -> Value {
    json!({
        "format":"astrok-story/1","profile":"gamma34-eq21/1",
        "scope":{"space":"sample","audience":"all","policy":"v1","caseId":"ferry"},
        "editionId":"first", "position":{"kind":"revision","branch":"main","revision":1},
        "sources":(["report","witness","denial"].map(|id| json!({
            "id":id,"documentId":"crossing","fragment":id,"excerpt":id,"digest":"a".repeat(64)
        }))),
        "anchors":[], "claims":[
            {"id":"baker","order":2,"subject":"ferry","value":"no","sourceId":"denial","support":[]},
            {"id":"desertion","order":0,"subject":"ferry","value":"claim","sourceId":"report","support":[]},
            {"id":"porter","order":1,"subject":"ferry","value":"yes","sourceId":"witness","support":[]}
        ],
        "links":[
            {"from":"porter","predicate":"scene:supports","to":"desertion"},
            {"from":"baker","predicate":"scene:challenges","to":"desertion"}
        ],"priorPredicates":["scene:supports","scene:challenges"],"gamma":[]
    })
}

pub fn view(data: &Value) -> Result<astrok_semantic::View, astrok_semantic::StoryError> {
    astrok_semantic::validate(astrok_semantic::decode(data.to_string().as_bytes())?)
}
