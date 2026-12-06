use std::convert::Infallible;
use std::time::Duration;

use axum::extract::State;
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use tokio::sync::broadcast::Receiver;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::{Stream, StreamExt};

use super::AppState;

const KEEP_ALIVE: Duration = Duration::from_secs(15);

#[derive(Debug, PartialEq)]
enum Update<T> {
    Request(T),
    /// The reader fell behind and some requests were dropped.
    Resync,
}

fn updates<T: Clone + Send + 'static>(rx: Receiver<T>) -> impl Stream<Item = Update<T>> {
    BroadcastStream::new(rx).map(|item| match item {
        Ok(e) => Update::Request(e),
        Err(_) => Update::Resync,
    })
}

/// New requests as server-sent events, one JSON event each. A reader that fell behind gets `resync` instead of what it missed.
/// The stream opens with `build`, so a page that reconnects after a deploy learns it runs old code.
pub async fn stream(State(state): State<AppState>) -> Sse<impl Stream<Item = Result<SseEvent, Infallible>>> {
    let build = (!state.build.is_empty()).then(|| SseEvent::default().event("build").data(&*state.build));
    let events = tokio_stream::iter(build)
        .chain(updates(state.live.subscribe()).filter_map(|u| match u {
            Update::Request(e) => SseEvent::default().event("request").json_data(e).ok(),
            Update::Resync => Some(SseEvent::default().event("resync").data("")),
        }))
        .map(Ok);
    Sse::new(events).keep_alive(KeepAlive::new().interval(KEEP_ALIVE))
}

#[cfg(test)]
mod tests {
    use tokio::sync::broadcast;

    use super::*;

    #[tokio::test]
    async fn lagging_reader_gets_resync() {
        let (tx, rx) = broadcast::channel(2);
        for n in 0..5 {
            tx.send(n).unwrap();
        }
        drop(tx);

        let got: Vec<_> = updates(rx).collect().await;
        assert_eq!(got.first(), Some(&Update::Resync));
        assert_eq!(&got[1..], &[Update::Request(3), Update::Request(4)]);
    }
}
