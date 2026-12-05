use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

const ECB_DAILY: &str = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const TIMEOUT: Duration = Duration::from_secs(20);
/// The ECB publishes once a working day, around 16:00 CET.
pub const REFRESH: Duration = Duration::from_secs(6 * 3600);

/// A dollar-to-euro rate shared between the fetcher and the handlers.
#[derive(Clone, Default)]
pub struct Rate(Arc<AtomicU64>);

impl Rate {
    pub fn of(value: Option<f64>) -> Rate {
        let rate = Rate::default();
        if let Some(v) = value {
            rate.set(v);
        }
        rate
    }

    pub fn get(&self) -> Option<f64> {
        let v = f64::from_bits(self.0.load(Ordering::Relaxed));
        (v > 0.0).then_some(v)
    }

    pub fn set(&self, value: f64) {
        self.0.store(value.to_bits(), Ordering::Relaxed);
    }
}

/// Dollars a euro buys, from the ECB's daily reference rates.
pub fn usd_per_eur(xml: &str) -> Option<f64> {
    let rest = &xml[xml.find("currency='USD'")?..];
    let start = rest.find("rate='")? + "rate='".len();
    let end = start + rest[start..].find('\'')?;
    rest[start..end].parse().ok().filter(|v: &f64| *v > 0.0)
}

pub fn fetch_usd_to_eur() -> Result<f64, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    let xml = agent
        .get(ECB_DAILY)
        .call()
        .map_err(|e| format!("Cannot read ECB rates: {e}"))?
        .body_mut()
        .read_to_string()
        .map_err(|e| format!("Bad ECB answer: {e}"))?;
    usd_per_eur(&xml).map(|usd| 1.0 / usd).ok_or_else(|| "No USD rate in the ECB answer".into())
}
