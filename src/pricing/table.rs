/// Dollars per million tokens. Cache writes are priced from `input` in `cost`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Price {
    pub input: f64,
    pub output: f64,
    pub cache_read: f64,
}

pub const FAST_MULTIPLIER: f64 = 2.0;

/// Matched by substring, first hit wins, so specific names come before families.
/// Anthropic API list prices on 5.12.2026.
const PRICES: &[(&str, Price)] = &[
    ("fable-5-2", Price { input: 8.0, output: 40.0, cache_read: 0.20 }),
    ("mythos-5-2", Price { input: 8.0, output: 40.0, cache_read: 0.20 }),
    ("fable-5-1", Price { input: 10.0, output: 50.0, cache_read: 0.25 }),
    ("fable-5", Price { input: 10.0, output: 50.0, cache_read: 1.0 }),
    ("opus-5-5", Price { input: 4.0, output: 20.0, cache_read: 0.20 }),
    ("opus-5", Price { input: 5.0, output: 25.0, cache_read: 0.5 }),
    ("opus-4", Price { input: 5.0, output: 25.0, cache_read: 0.5 }),
    ("sonnet-5-5", Price { input: 2.0, output: 10.0, cache_read: 0.10 }),
    ("sonnet-5", Price { input: 2.0, output: 10.0, cache_read: 0.2 }),
    ("sonnet-4", Price { input: 3.0, output: 15.0, cache_read: 0.3 }),
    ("3.7-sonnet", Price { input: 3.0, output: 15.0, cache_read: 0.3 }),
    ("haiku-5-5", Price { input: 0.1, output: 0.5, cache_read: 0.01 }),
    ("haiku-4", Price { input: 1.0, output: 5.0, cache_read: 0.1 }),
    // DeepSeek API list prices (off-peak standard rates).
    ("deepseek-flash", Price { input: 0.15, output: 0.60, cache_read: 0.003 }),
    ("deepseek-v4-pro", Price { input: 0.66, output: 1.98, cache_read: 0.022 }),
    ("deepseek", Price { input: 0.66, output: 1.98, cache_read: 0.022 }),
    // Google Gemini API list prices.
    ("gemini-4-carbon", Price { input: 4.0, output: 20.0, cache_read: 0.20 }),
    ("gemini-4-neon", Price { input: 3.0, output: 15.0, cache_read: 0.15 }),
    ("gemini-4-hydrogen", Price { input: 1.5, output: 7.5, cache_read: 0.075 }),
    ("gemini-3.8-flash", Price { input: 0.50, output: 3.0, cache_read: 0.05 }),
    ("gemini-3.7-flash", Price { input: 0.30, output: 2.5, cache_read: 0.03 }),
    ("gemini-3.5-flash-lite", Price { input: 0.10, output: 0.40, cache_read: 0.01 }),
    // OpenAI and xAI list prices.
    ("gpt-4.1-mini", Price { input: 0.40, output: 1.60, cache_read: 0.10 }),
    ("gpt-4o-mini", Price { input: 0.15, output: 0.60, cache_read: 0.075 }),
    ("chatgpt-4o", Price { input: 5.0, output: 15.0, cache_read: 2.50 }),
    ("gpt-5", Price { input: 1.25, output: 10.0, cache_read: 0.125 }),
    ("gpt-3.5-turbo", Price { input: 0.50, output: 1.50, cache_read: 0.50 }),
    ("grok-4", Price { input: 3.0, output: 15.0, cache_read: 0.75 }),
];

pub fn find(model: &str) -> Option<Price> {
    if model.ends_with(":free") {
        return None;
    }
    PRICES.iter().find(|(key, _)| model.contains(key)).map(|(_, p)| *p)
}
