//! What the hook prints back to Claude Code. Nothing that allows anything is printed without an answer a person gave.

use serde_json::{Map, Value, json};

const DENIED: &str = "Denied from minitokens";

/// The line for `event`, given the answer from the widget (`None`: nobody answered).
pub fn stdout(event: &Value, decision: Option<&Value>) -> Option<String> {
    let decision = decision?;
    match event.get("hook_event_name").and_then(Value::as_str)? {
        "PermissionRequest" => {
            let behavior = match decision.as_str()? {
                "allow" => json!({ "behavior": "allow" }),
                "deny" => json!({ "behavior": "deny", "message": DENIED }),
                _ => return None,
            };
            Some(json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": behavior } }).to_string())
        }
        "PreToolUse" => {
            let question = event.get("tool_input")?;
            let mut input = question.as_object()?.clone();
            input.insert("answers".into(), Value::Object(answers_for(question, decision.get("answers")?.as_object()?)?));
            Some(
                json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "allow", "updatedInput": input } })
                    .to_string(),
            )
        }
        _ => None,
    }
}

/// Claude Code's `answers` when the widget answered exactly the questions asked: one label each, or for a
/// multi-select a non-empty list of distinct labels, joined with commas.
fn answers_for(question: &Value, answers: &Map<String, Value>) -> Option<Map<String, Value>> {
    let items = question.get("questions")?.as_array()?;
    if items.is_empty() || items.len() != answers.len() {
        return None;
    }
    let mut out = Map::new();
    for item in items {
        let text = item.get("question")?.as_str()?;
        let labels: Vec<&str> = item.get("options")?.as_array()?.iter().filter_map(|o| o.get("label")?.as_str()).collect();
        let multi = item.get("multiSelect").and_then(Value::as_bool).unwrap_or(false);
        let picked: Vec<&str> = match (answers.get(text)?, multi) {
            (Value::String(one), false) => vec![one.as_str()],
            (Value::Array(many), true) => many.iter().map(Value::as_str).collect::<Option<_>>()?,
            _ => return None,
        };
        let mut distinct = picked.clone();
        distinct.sort_unstable();
        distinct.dedup();
        if picked.is_empty() || distinct.len() != picked.len() || !picked.iter().all(|p| labels.contains(p)) {
            return None;
        }
        out.insert(text.to_string(), Value::String(picked.join(", ")));
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask() -> Value {
        json!({ "hook_event_name": "PreToolUse", "tool_name": "AskUserQuestion", "tool_input": { "questions": [
            { "question": "Which?", "options": [{ "label": "A" }, { "label": "B" }] },
            { "question": "Extras?", "multiSelect": true, "options": [{ "label": "Tests" }, { "label": "Docs" }] } ] } })
    }

    #[test]
    fn nothing_is_allowed_without_an_answer() {
        for name in ["PermissionRequest", "PreToolUse", "Stop", "Notification"] {
            assert_eq!(stdout(&json!({ "hook_event_name": name }), None), None);
        }
        let permission = json!({ "hook_event_name": "PermissionRequest" });
        for junk in [json!("maybe"), json!(""), json!({ "behavior": "allow" }), json!(true)] {
            assert_eq!(stdout(&permission, Some(&junk)), None, "{junk}");
        }
        assert_eq!(stdout(&json!({ "hook_event_name": "Stop" }), Some(&json!("allow"))), None);
    }

    #[test]
    fn permission_answers_use_the_documented_shape() {
        let permission = json!({ "hook_event_name": "PermissionRequest" });
        assert_eq!(
            stdout(&permission, Some(&json!("allow"))).unwrap(),
            r#"{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}"#
        );
        assert!(stdout(&permission, Some(&json!("deny"))).unwrap().contains(r#""behavior":"deny""#));
    }

    #[test]
    fn answers_must_fit_the_questions_asked() {
        let ok = |a: Value| stdout(&ask(), Some(&json!({ "answers": a })));
        let out: Value = serde_json::from_str(&ok(json!({ "Which?": "B", "Extras?": ["Tests", "Docs"] })).unwrap()).unwrap();
        let input = &out["hookSpecificOutput"]["updatedInput"];
        assert_eq!(input["answers"], json!({ "Which?": "B", "Extras?": "Tests, Docs" }));
        assert_eq!(input["questions"], ask()["tool_input"]["questions"]);
        for bad in [
            json!({ "Which?": "C", "Extras?": ["Tests"] }),
            json!({ "Which?": "A" }),
            json!({ "Which?": ["A"], "Extras?": ["Tests"] }),
            json!({ "Which?": "A", "Extras?": "Tests" }),
            json!({ "Which?": "A", "Extras?": [] }),
            json!({ "Which?": "A", "Extras?": ["Tests", "Tests"] }),
            json!({ "Which?": "A", "Extras?": ["Tests"], "Other?": "x" }),
        ] {
            assert_eq!(ok(bad.clone()), None, "{bad}");
        }
    }
}
