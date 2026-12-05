use serde::Deserialize;

use crate::model::Scope;

const DAY_MS: i64 = 86_400_000;
const HOUR_MS: i64 = 3_600_000;
const DEFAULT_LIMIT: i64 = 50;
const MAX_LIMIT: i64 = 500;

#[derive(Debug, Deserialize)]
pub struct Params {
    pub from: Option<i64>,
    pub to: Option<i64>,
    pub scope: Option<String>,
    pub bucket: Option<i64>,
    pub limit: Option<i64>,
    pub name: Option<String>,
    pub kind: Option<String>,
    pub value: Option<String>,
}

impl Params {
    /// Defaults to the last 7 days.
    pub fn range(&self) -> (i64, i64) {
        let to = self.to.unwrap_or_else(|| chrono::Utc::now().timestamp_millis() + 1);
        (self.from.unwrap_or(to - 7 * DAY_MS), to)
    }

    pub fn scope(&self) -> Scope {
        Scope::parse(self.scope.as_deref())
    }

    pub fn bucket(&self) -> i64 {
        self.bucket.unwrap_or(HOUR_MS).clamp(60_000, DAY_MS)
    }

    pub fn limit(&self) -> i64 {
        self.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT)
    }
}
