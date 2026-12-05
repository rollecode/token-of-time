pub mod parse;
pub mod sync;

use std::time::Duration;

pub const SYNC_INTERVAL: Duration = Duration::from_secs(60 * 60);
