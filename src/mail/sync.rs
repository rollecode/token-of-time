use std::io::Write;
use std::process::{Command, Stdio};
use std::time::Duration;

use serde_json::Value;

use crate::config::MailConfig;
use crate::db::{self, Db, Receipt};

use super::parse::{match_subscription, parse_receipt};

const TIMEOUT: Duration = Duration::from_secs(20);
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const GMAIL_API: &str = "https://gmail.googleapis.com/gmail/v1/users/me";
const SEARCH_QUERY: &str = "(from:stripe.com Anthropic) OR from:receipts@openrouter.ai OR (from:service@intl.paypal.com Google) OR (from:payments-noreply@google.com invoice)";

pub fn authorize_url(cfg: &MailConfig, state: &str) -> String {
    let enc = url_encode;
    format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=offline&prompt=consent&state={}",
        enc(&cfg.client_id),
        enc(&cfg.redirect_url),
        enc("https://www.googleapis.com/auth/gmail.readonly"),
        enc(state),
    )
}

pub fn exchange_code(cfg: &MailConfig, code: &str) -> Result<(String, String), String> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    let v: Value = agent
        .post(TOKEN_URL)
        .send_form([
            ("code", code),
            ("client_id", cfg.client_id.as_str()),
            ("client_secret", cfg.client_secret.as_str()),
            ("redirect_uri", cfg.redirect_url.as_str()),
            ("grant_type", "authorization_code"),
        ])
        .map_err(|e| format!("Token exchange failed: {e}"))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad token response: {e}"))?;
    let access = v["access_token"].as_str().ok_or("Missing access_token")?.to_string();
    let refresh = v["refresh_token"].as_str().ok_or("Missing refresh_token (try re-approving consent)")?.to_string();
    let email = fetch_profile_email(&agent, &access)?;
    Ok((email, refresh))
}

fn fetch_profile_email(agent: &ureq::Agent, access: &str) -> Result<String, String> {
    let v: Value = agent
        .get(&format!("{GMAIL_API}/profile"))
        .header("Authorization", &format!("Bearer {access}"))
        .call()
        .map_err(|e| format!("Cannot read Gmail profile: {e}"))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad profile response: {e}"))?;
    v["emailAddress"].as_str().map(str::to_string).ok_or_else(|| "Missing emailAddress".into())
}

fn refresh_access(agent: &ureq::Agent, cfg: &MailConfig, refresh_token: &str) -> Result<String, String> {
    let v: Value = agent
        .post(TOKEN_URL)
        .send_form([
            ("refresh_token", refresh_token),
            ("client_id", cfg.client_id.as_str()),
            ("client_secret", cfg.client_secret.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .map_err(|e| format!("Token refresh failed: {e}"))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad refresh response: {e}"))?;
    v["access_token"].as_str().map(str::to_string).ok_or_else(|| "Missing access_token on refresh".into())
}

pub fn sync_all(db: &Db, cfg: &MailConfig) -> Result<usize, String> {
    let boxes = db.with(|c| db::list_mailbox_tokens(c)).map_err(|e| e.to_string())?;
    let mut added = 0;
    for b in boxes {
        let now = chrono::Utc::now().timestamp_millis();
        match sync_one(db, cfg, &b) {
            Ok(n) => {
                added += n;
                let _ = db.with(|c| db::set_mailbox_status(c, &b.email, now, ""));
            }
            Err(e) => {
                tracing::warn!("Mail sync failed for {}: {e}", b.email);
                let _ = db.with(|c| db::set_mailbox_status(c, &b.email, b.last_sync, &e));
            }
        }
    }
    let _ = db.with(|c| db::sync_receipt_bills(c));
    Ok(added)
}

fn sync_one(db: &Db, cfg: &MailConfig, box_row: &db::MailboxToken) -> Result<usize, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
    let access = refresh_access(&agent, cfg, &box_row.refresh_token)?;
    let subs = db.with(|c| db::list_subscriptions(c)).map_err(|e| e.to_string())?;

    let q = if box_row.last_sync > 0 { format!("({SEARCH_QUERY}) newer_than:14d") } else { format!("({SEARCH_QUERY}) after:2026/01/01") };
    let list: Value = agent
        .get(&format!("{GMAIL_API}/messages?maxResults=100&q={}", url_encode(&q)))
        .header("Authorization", &format!("Bearer {access}"))
        .call()
        .map_err(|e| format!("Gmail list failed: {e}"))?
        .body_mut()
        .read_json()
        .map_err(|e| format!("Bad list response: {e}"))?;

    let mut added = 0;
    for item in list["messages"].as_array().into_iter().flatten() {
        let Some(id) = item["id"].as_str() else {
            continue;
        };
        let msg: Value = match agent
            .get(&format!("{GMAIL_API}/messages/{id}?format=full"))
            .header("Authorization", &format!("Bearer {access}"))
            .call()
            .and_then(|mut r| r.body_mut().read_json())
        {
            Ok(v) => v,
            Err(_) => continue,
        };
        let from = header_of(&msg, "From").unwrap_or_default();
        let subject = header_of(&msg, "Subject").unwrap_or_default();
        let at_ms = msg["internalDate"].as_str().and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
        let body = extract_text_body(&msg["payload"]);
        let pdf_text = extract_pdf_text(&agent, &access, id, &msg["payload"]);
        let Some(parsed) = parse_receipt(&from, &subject, &body, pdf_text.as_deref(), at_ms) else {
            continue;
        };
        let sub_id = match_subscription(&parsed, &subs);
        let rec = Receipt {
            id: 0,
            mailbox: box_row.email.clone(),
            message_id: id.to_string(),
            at: at_ms,
            sender: from,
            vendor: parsed.vendor,
            label: parsed.label,
            amount: parsed.amount,
            currency: parsed.currency,
            subscription_id: sub_id,
            month: parsed.month,
        };
        if db.with(|c| db::save_receipt(c, &rec)).unwrap_or(false) {
            added += 1;
        }
    }
    Ok(added)
}

fn header_of(msg: &Value, name: &str) -> Option<String> {
    msg["payload"]["headers"]
        .as_array()?
        .iter()
        .find(|h| h["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name)))
        .and_then(|h| h["value"].as_str())
        .map(str::to_string)
}

fn extract_text_body(part: &Value) -> String {
    if let Some(data) = part["body"]["data"].as_str() {
        let mime = part["mimeType"].as_str().unwrap_or("");
        if (mime.starts_with("text/plain") || mime.starts_with("text/html") || mime.is_empty())
            && let Some(bytes) = decode_base64url(data)
        {
            return String::from_utf8_lossy(&bytes).into_owned();
        }
    }
    let mut out = String::new();
    for sub in part["parts"].as_array().into_iter().flatten() {
        let text = extract_text_body(sub);
        if !text.is_empty() {
            if !out.is_empty() {
                out.push('\n');
            }
            out.push_str(&text);
        }
    }
    out
}

fn extract_pdf_text(agent: &ureq::Agent, access: &str, msg_id: &str, part: &Value) -> Option<String> {
    let fname = part["filename"].as_str().unwrap_or("").to_lowercase();
    if fname.ends_with(".pdf")
        && let Some(att_id) = part["body"]["attachmentId"].as_str()
    {
        let v: Value = agent
            .get(&format!("{GMAIL_API}/messages/{msg_id}/attachments/{att_id}"))
            .header("Authorization", &format!("Bearer {access}"))
            .call()
            .ok()?
            .body_mut()
            .read_json()
            .ok()?;
        let bytes = decode_base64url(v["data"].as_str()?)?;
        return pdftotext(&bytes);
    }
    for sub in part["parts"].as_array().into_iter().flatten() {
        if let Some(t) = extract_pdf_text(agent, access, msg_id, sub) {
            return Some(t);
        }
    }
    None
}

fn pdftotext(bytes: &[u8]) -> Option<String> {
    let mut child =
        Command::new("pdftotext").args(["-", "-"]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    child.stdin.as_mut()?.write_all(bytes).ok()?;
    let out = child.wait_with_output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

fn decode_base64url(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' | b'\n' | b'\r' | b' ' => continue,
            _ => return None,
        };
        buf = (buf << 6) | u32::from(val);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Some(out)
}

fn url_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}
