mod table;

pub use table::{FAST_MULTIPLIER, Price, find};

/// Token counts of one Claude request, as its transcript reports them.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Usage {
    pub input: i64,
    pub output: i64,
    pub cache_read: i64,
    pub write_5m: i64,
    pub write_1h: i64,
    pub fast: bool,
}

const PER_MILLION: f64 = 1_000_000.0;
const WRITE_5M: f64 = 1.25;
const WRITE_1H: f64 = 2.0;

/// What the request would cost at API list prices, in dollars. Unknown models cost 0.
pub fn cost(model: &str, u: &Usage) -> f64 {
    let Some(p) = find(model) else {
        return 0.0;
    };
    let mut usd = u.input as f64 * p.input + u.output as f64 * p.output + u.cache_read as f64 * p.cache_read;
    usd += u.write_5m as f64 * p.input * WRITE_5M + u.write_1h as f64 * p.input * WRITE_1H;
    usd /= PER_MILLION;
    if u.fast {
        usd *= FAST_MULTIPLIER;
    }
    usd
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prices_deepseek_v4_pro() {
        let u = Usage { input: 1_000_000, output: 1_000_000, cache_read: 1_000_000, ..Default::default() };
        let got = cost("deepseek-v4-pro", &u);
        assert!((got - 2.662).abs() < 1e-9);
    }

    #[test]
    fn prices_gemini_4_and_skips_free_tier() {
        let u = Usage { input: 1_000_000, output: 1_000_000, cache_read: 1_000_000, ..Default::default() };
        assert!((cost("gemini-4-neon-medium", &u) - 18.15).abs() < 1e-9);
        assert!((cost("gemini-4-hydrogen-high", &u) - 9.075).abs() < 1e-9);
        assert!((cost("gemini-4-carbon", &u) - 24.20).abs() < 1e-9);
        assert_eq!(cost("meta-llama/llama-4-maverick:free", &u), 0.0);
    }
}
