use serde::{Deserialize, Serialize};

/// A reading that changes over time, such as plan usage or a prepaid balance.
/// `data` is free-form so new kinds need no migration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Snapshot {
    pub at: i64,
    pub kind: String,
    pub name: String,
    pub team: String,
    pub data: serde_json::Value,
}
