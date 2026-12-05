use std::convert::Infallible;
use std::time::Duration;

use axum::extract::State;
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::{Stream, StreamExt};

use super::AppState;

const KEEP_ALIVE: Duration = Duration::from_secs(15);

/// New requests as server-sent events, one JSON event each. A slow reader skips what it missed.
pub async fn stream(State(state): State<AppState>) -> Sse<impl Stream<Item = Result<SseEvent, Infallible>>> {
    let events = BroadcastStream::new(state.live.subscribe())
        .filter_map(|item| item.ok())
        .filter_map(|e| SseEvent::default().event("request").json_data(e).ok())
        .map(Ok);
    Sse::new(events).keep_alive(KeepAlive::new().interval(KEEP_ALIVE))
}
