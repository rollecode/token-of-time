use serde::{Deserialize, Serialize};

const KINDS: &[&str] = &["plan", "api", "prepaid"];
const CARDS: &[&str] = &["company", "personal"];
const CURRENCIES: &[&str] = &["EUR", "USD"];
/// `usage` means the price varies and each month's bill is entered on its own.
const PERIODS: &[&str] = &["month", "year", "usage"];

/// A plan, seat, API key or prepaid credit, and the card that pays for it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Subscription {
    #[serde(default)]
    pub id: i64,
    pub name: String,
    pub vendor: String,
    #[serde(default)]
    pub account: String,
    pub kind: String,
    pub card: String,
    #[serde(default)]
    pub price: f64,
    pub currency: String,
    pub period: String,
    /// First month paid, YYYY-MM.
    pub started: String,
    /// Last month paid, YYYY-MM, or none while it runs.
    #[serde(default)]
    pub ended: Option<String>,
    #[serde(default)]
    pub notes: String,
}

/// One month's charge of a usage-billed subscription.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Bill {
    #[serde(default)]
    pub id: i64,
    pub subscription_id: i64,
    /// YYYY-MM
    pub month: String,
    pub amount: f64,
}

pub fn is_month(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7
        && b[4] == b'-'
        && b[..4].iter().chain(&b[5..]).all(u8::is_ascii_digit)
        && (1..=12).contains(&s[5..].parse::<u8>().unwrap_or(0))
}

impl Subscription {
    /// The first problem found, as a sentence for the person filling the form.
    pub fn problem(&self) -> Option<&'static str> {
        if self.name.trim().is_empty() {
            return Some("Give it a name");
        }
        if !KINDS.contains(&self.kind.as_str()) {
            return Some("Kind must be plan, api or prepaid");
        }
        if !CARDS.contains(&self.card.as_str()) {
            return Some("Card must be company or personal");
        }
        if !CURRENCIES.contains(&self.currency.as_str()) {
            return Some("Currency must be EUR or USD");
        }
        if !PERIODS.contains(&self.period.as_str()) {
            return Some("Period must be month, year or usage");
        }
        if self.price < 0.0 {
            return Some("Price cannot be negative");
        }
        if !is_month(&self.started) || self.ended.as_deref().is_some_and(|e| !is_month(e) || e < self.started.as_str()) {
            return Some("Months are YYYY-MM, and the end comes after the start");
        }
        None
    }
}

impl Bill {
    pub fn problem(&self) -> Option<&'static str> {
        if !is_month(&self.month) {
            return Some("Month is YYYY-MM");
        }
        if self.amount < 0.0 {
            return Some("Amount cannot be negative");
        }
        None
    }
}
