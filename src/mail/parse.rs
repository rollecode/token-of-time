use chrono::{DateTime, Datelike, TimeZone, Utc};

use crate::model::Subscription;

#[derive(Debug, Clone, PartialEq)]
pub struct ParsedReceipt {
    pub vendor: String,
    pub label: String,
    pub amount: f64,
    pub currency: String,
    pub month: String,
}

/// Parses a receipt email (and optional PDF text extracted via `pdftotext`) into structured billing data.
pub fn parse_receipt(from: &str, subject: &str, body: &str, pdf_text: Option<&str>, at_ms: i64) -> Option<ParsedReceipt> {
    let from_l = from.to_lowercase();
    let subj_l = subject.to_lowercase();
    let month = month_from_ms(at_ms);

    if from_l.contains("stripe.com") && (from_l.contains("anthropic") || subj_l.contains("anthropic")) {
        return parse_anthropic_stripe(body, &month);
    }
    if from_l.contains("receipts@openrouter.ai") {
        return parse_openrouter(body, &month);
    }
    if from_l.contains("paypal.com") && body.to_lowercase().contains("google ai pro") {
        return parse_paypal_google(body, &month);
    }
    if from_l.contains("payments-noreply@google.com") && subj_l.contains("google cloud") {
        let billing_id = extract_gcp_billing_id(subject).or_else(|| extract_gcp_billing_id(body))?;
        let text = pdf_text?;
        return parse_gcp_pdf(&billing_id, text, at_ms);
    }
    None
}

fn parse_anthropic_stripe(body: &str, month: &str) -> Option<ParsedReceipt> {
    let (amount, currency) = find_money_after(body, "Amount paid")
        .or_else(|| find_money_after(body, "Total"))
        .or_else(|| find_money_after(body, "Anthropic Ireland, Limited"))?;
    let lower = body.to_lowercase();
    let label = if lower.contains("extra usage") && lower.contains("individual") {
        "Claude extra usage, Individual plan"
    } else if lower.contains("extra usage") && lower.contains("team") {
        "Claude extra usage, Team plan"
    } else if lower.contains("team plan") {
        "Claude Team plan"
    } else if lower.contains("max") {
        "Claude Max"
    } else if lower.contains("pro") {
        "Claude Pro"
    } else {
        "Anthropic receipt"
    };
    Some(ParsedReceipt { vendor: "claude".into(), label: label.into(), amount, currency, month: month.into() })
}

fn parse_openrouter(body: &str, month: &str) -> Option<ParsedReceipt> {
    let (amount, currency) = find_money_after(body, "Amount paid").or_else(|| find_money_after(body, "OpenRouter Credits"))?;
    Some(ParsedReceipt { vendor: "openrouter".into(), label: "OpenRouter credits".into(), amount, currency, month: month.into() })
}

fn parse_paypal_google(body: &str, month: &str) -> Option<ParsedReceipt> {
    let (amount, currency) = find_money_after(body, "You paid")?;
    Some(ParsedReceipt { vendor: "gemini".into(), label: "Google AI Pro".into(), amount, currency, month: month.into() })
}

fn parse_gcp_pdf(billing_id: &str, pdf_text: &str, at_ms: i64) -> Option<ParsedReceipt> {
    let (amount, currency) = find_money_after(pdf_text, "Total amount due")
        .or_else(|| find_money_after(pdf_text, "Total in EUR"))
        .or_else(|| find_money_after(pdf_text, "Total in USD"))
        .or_else(|| find_money_after(pdf_text, "Amount due"))?;
    if amount <= 0.0 {
        return None;
    }
    // Monthly Google Cloud invoices arrive early in month N for usage in month N-1.
    let month = previous_month_from_ms(at_ms);
    Some(ParsedReceipt { vendor: "gemini".into(), label: format!("Google Cloud {billing_id}"), amount, currency, month })
}

/// Matches a parsed receipt to one of the user's configured subscriptions.
pub fn match_subscription(r: &ParsedReceipt, subs: &[Subscription]) -> Option<i64> {
    let label_l = r.label.to_lowercase();
    // 1. Google Cloud billing account prefix match (e.g. 0103EB, 012E01, 01A6AB) in name or notes.
    if let Some(id) = r.label.strip_prefix("Google Cloud ") {
        let prefix = id.split('-').next().unwrap_or(id).to_lowercase();
        if let Some(s) = subs.iter().find(|s| s.name.to_lowercase().contains(&prefix) || s.notes.to_lowercase().contains(&prefix)) {
            return Some(s.id);
        }
    }
    // 2. Exact case-insensitive name match.
    if let Some(s) = subs.iter().find(|s| s.name.to_lowercase() == label_l) {
        return Some(s.id);
    }
    // 3. Substring match on name within same vendor.
    subs.iter()
        .find(|s| s.vendor == r.vendor && (s.name.to_lowercase().contains(&label_l) || label_l.contains(&s.name.to_lowercase())))
        .map(|s| s.id)
}

fn extract_gcp_billing_id(text: &str) -> Option<String> {
    for tok in text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')) {
        let parts: Vec<&str> = tok.split('-').collect();
        if parts.len() == 3 && parts.iter().all(|p| p.len() == 6 && p.chars().all(|c| c.is_ascii_hexdigit())) {
            return Some(tok.to_uppercase());
        }
    }
    None
}

fn find_money_after(text: &str, marker: &str) -> Option<(f64, String)> {
    let idx = text.to_lowercase().find(&marker.to_lowercase())?;
    let slice = &text[idx + marker.len()..];
    let window = &slice[..slice.len().min(120)];
    parse_first_money(window)
}

fn parse_first_money(text: &str) -> Option<(f64, String)> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let rest = &text[i..];
        let currency = if rest.starts_with('€') {
            Some(("EUR", '€'.len_utf8()))
        } else if rest.starts_with('$') {
            Some(("USD", 1))
        } else {
            None
        };
        if let Some((cur, sym_len)) = currency {
            let after = rest[sym_len..].trim_start();
            if let Some(val) = parse_number_prefix(after) {
                return Some((val, cur.into()));
            }
        }
        i += rest.chars().next().map_or(1, char::len_utf8);
    }
    None
}

fn parse_number_prefix(s: &str) -> Option<f64> {
    let mut buf = String::new();
    for c in s.chars() {
        if c.is_ascii_digit() || c == '.' || c == ',' {
            buf.push(c);
        } else if !buf.is_empty() {
            break;
        } else {
            return None;
        }
    }
    if buf.is_empty() {
        return None;
    }
    // Handle European decimal comma (22,99 -> 22.99) and thousands comma (1,234.56 -> 1234.56).
    let normalized = match (buf.rfind(','), buf.rfind('.')) {
        (Some(c), Some(d)) if c < d => buf.replace(',', ""),
        (Some(c), Some(d)) if d < c => buf.replace('.', "").replace(',', "."),
        (Some(_), None) => buf.replace(',', "."),
        _ => buf,
    };
    normalized.parse::<f64>().ok().filter(|v| v.is_finite() && *v >= 0.0)
}

fn month_from_ms(ms: i64) -> String {
    let dt: DateTime<Utc> = Utc.timestamp_millis_opt(ms).single().unwrap_or_else(Utc::now);
    format!("{:04}-{:02}", dt.year(), dt.month())
}

fn previous_month_from_ms(ms: i64) -> String {
    let dt: DateTime<Utc> = Utc.timestamp_millis_opt(ms).single().unwrap_or_else(Utc::now);
    let (y, m) = if dt.month() == 1 { (dt.year() - 1, 12) } else { (dt.year(), dt.month() - 1) };
    format!("{y:04}-{m:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_anthropic_stripe_receipt() {
        let body = "Receipt from Anthropic Ireland, Limited €40.13 Paid on December 4, 2026 with - 3463\n\
                    Receipt #2854-8521-6237 Auto recharge extra usage, Individual plan Qty 1 €40.13 Total €40.13 Amount paid €40.13";
        let r = parse_receipt(
            "\"Anthropic Ireland, Limited\" <invoice+statements+acct_123@stripe.com>",
            "Your receipt from Anthropic Ireland, Limited #2854-8521-6237",
            body,
            None,
            1_796_450_598_000, // 2026-12-05
        )
        .unwrap();
        assert_eq!(r.vendor, "claude");
        assert_eq!(r.label, "Claude extra usage, Individual plan");
        assert_eq!(r.amount, 40.13);
        assert_eq!(r.currency, "EUR");
        assert_eq!(r.month, "2026-12");
    }

    #[test]
    fn parses_real_openrouter_receipt() {
        let body = "Receipt from OpenRouter, Inc Receipt #1845-7705\r\nAmount paid\r\n$26.48\r\nDate paid\r\nDecember 1, 2026";
        let r = parse_receipt(
            "\"OpenRouter, Inc\" <receipts@openrouter.ai>",
            "Your OpenRouter, Inc receipt [#1845-7705]",
            body,
            None,
            1_796_083_421_000,
        )
        .unwrap();
        assert_eq!(r.vendor, "openrouter");
        assert_eq!(r.amount, 26.48);
        assert_eq!(r.currency, "USD");
        assert_eq!(r.month, "2026-12");
    }

    #[test]
    fn parses_real_paypal_google_ai_pro_receipt() {
        let body = "Hello, Alex Example\nYou paid €22,99 EUR to Google Payment Ireland\nGoogle AI Pro (5 TB)";
        let r =
            parse_receipt("PayPal <service@intl.paypal.com>", "Receipt for Your Payment to Google Payment", body, None, 1_796_474_990_000)
                .unwrap();
        assert_eq!(r.vendor, "gemini");
        assert_eq!(r.label, "Google AI Pro");
        assert_eq!(r.amount, 22.99);
        assert_eq!(r.currency, "EUR");
    }

    #[test]
    fn parses_real_gcp_invoice_pdf_to_previous_month() {
        let pdf = "Google Cloud EMEA Limited\nBilling Account: 0103EB-5BA6D9-D44933\nTotal amount due €18.45";
        let r = parse_receipt(
            "Google Payments <payments-noreply@google.com>",
            "Google Cloud Platform & APIs: Your invoice is available for 0103EB-5BA6D9-D44933",
            "Domain 0103EB-5BA6D9-D44933",
            Some(pdf),
            1_796_215_111_000, // 2026-12-02 -> bills 2026-11
        )
        .unwrap();
        assert_eq!(r.label, "Google Cloud 0103EB-5BA6D9-D44933");
        assert_eq!(r.amount, 18.45);
        assert_eq!(r.currency, "EUR");
        assert_eq!(r.month, "2026-11");
    }
}
