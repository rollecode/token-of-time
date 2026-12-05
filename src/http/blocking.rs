use super::AppState;
use super::error::ApiError;

/// Runs database work off the async workers.
pub async fn blocking<T: Send + 'static>(
    state: &AppState,
    f: impl FnOnce(&mut rusqlite::Connection) -> rusqlite::Result<T> + Send + 'static,
) -> Result<T, ApiError> {
    let db = state.db.clone();
    Ok(tokio::task::spawn_blocking(move || db.with(f)).await??)
}
