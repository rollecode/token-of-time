use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use axum::Router;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;

/// The page's entry script tag, as index.html writes it.
const ENTRY: &str = r#"<script type="module" src="/js/main.js"></script>"#;
const JS_DIR: &str = "js";
const CSS_DIR: &str = "css";
/// Every address the page answers on: home and one path per view, with or without a trailing slash.
/// The share image as index.html writes it; the page fills in its own address.
const SHARE_IMAGE: &str = r#"content="/og-image.jpg""#;
const PATHS: [&str; 6] = ["/", "/index.html", "/costs", "/costs/", "/crons", "/crons/"];
/// Revalidate every page file, so a deploy shows up on the next load instead of after a cache expires.
pub const NO_CACHE: HeaderValue = HeaderValue::from_static("no-cache");

pub fn routes(web: PathBuf) -> Router {
    PATHS.iter().fold(Router::new(), |r, path| {
        let web = web.clone();
        r.route(path, get(move |headers: HeaderMap| respond(web.clone(), headers)))
    })
}

async fn respond(web: PathBuf, headers: HeaderMap) -> Response {
    match tokio::task::spawn_blocking(move || index(&web)).await {
        Ok(Ok(html)) => {
            let html = with_origin(&html, &headers);
            let policy = HeaderValue::from_str(&policy_for(&html)).unwrap_or(HeaderValue::from_static(POLICY));
            let headers = [
                (CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8")),
                (CACHE_CONTROL, NO_CACHE),
                (axum::http::header::CONTENT_SECURITY_POLICY, policy),
            ];
            (headers, html).into_response()
        }
        Ok(Err(e)) => (StatusCode::INTERNAL_SERVER_ERROR, format!("Cannot read index.html: {e}")).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

/// Share previews need an absolute image URL, so it is built from the address the page was asked for.
fn with_origin(html: &str, headers: &HeaderMap) -> String {
    let host = headers.get(axum::http::header::HOST).and_then(|v| v.to_str().ok());
    let Some(host) = host.filter(|h| h.bytes().all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b))) else {
        return html.to_string();
    };
    html.replace(SHARE_IMAGE, &format!(r#"content="https://{host}/og-image.jpg""#))
}

pub fn index(web: &Path) -> std::io::Result<String> {
    let html = fs::read_to_string(web.join("index.html"))?;
    Ok(versioned(&html, web))
}

/// Points every script and stylesheet at a URL that changes with the file, so no cache serves an old one after a deploy.
fn versioned(html: &str, web: &Path) -> String {
    let mut sheets = Vec::new();
    listed(&web.join(CSS_DIR), web, "css", &mut sheets);
    let html =
        sheets.iter().fold(html.to_string(), |html, (url, v)| html.replace(&format!("href=\"{url}\""), &format!("href=\"{url}?v={v}\"")));

    let mut files = Vec::new();
    listed(&web.join(JS_DIR), web, "js", &mut files);
    files.sort();

    let main = files.iter().find(|(url, _)| url == "/js/main.js").map(|(_, v)| v.clone()).unwrap_or_default();
    let preloads: String = files.iter().map(|(url, v)| format!("<link rel=\"modulepreload\" href=\"{url}?v={v}\">\n")).collect();
    let imports: serde_json::Map<String, serde_json::Value> =
        files.into_iter().map(|(url, v)| (url.clone(), format!("{url}?v={v}").into())).collect();
    let map = serde_json::json!({ "imports": imports });
    let entry =
        format!("<script type=\"importmap\">{map}</script>\n{preloads}<script type=\"module\" src=\"/js/main.js?v={main}\"></script>");
    html.replacen(ENTRY, &entry, 1)
}

fn listed(dir: &Path, web: &Path, ext: &str, out: &mut Vec<(String, String)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            listed(&path, web, ext, out);
            continue;
        }
        if path.extension().is_none_or(|e| e != ext) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let Ok(rel) = path.strip_prefix(web) else {
            continue;
        };
        let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
        let url = format!("/{}", rel.to_string_lossy().replace('\\', "/"));
        out.push((url, format!("{modified:x}{:x}", meta.len())));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("tot-page-{name}-{}", std::process::id()))
    }

    fn site() -> std::path::PathBuf {
        let dir = temp("site");
        fs::create_dir_all(dir.join("js/views")).unwrap();
        fs::write(dir.join("index.html"), format!("<body>\n{ENTRY}\n</body>")).unwrap();
        fs::write(dir.join("js/main.js"), "import './fire.js';").unwrap();
        fs::write(dir.join("js/fire.js"), "export function ignite() {}").unwrap();
        fs::write(dir.join("js/views/week.js"), "").unwrap();
        dir
    }

    #[test]
    fn scripts_get_versioned_urls() {
        let dir = site();
        let html = index(&dir).unwrap();
        fs::remove_dir_all(&dir).unwrap();

        assert!(!html.contains(ENTRY));
        assert!(html.contains(r#"src="/js/main.js?v="#));
        let map: serde_json::Value =
            serde_json::from_str(html.split("<script type=\"importmap\">").nth(1).unwrap().split("</script>").next().unwrap()).unwrap();
        let fire = map["imports"]["/js/fire.js"].as_str().unwrap();
        assert!(fire.starts_with("/js/fire.js?v="));
        assert!(map["imports"]["/js/views/week.js"].as_str().unwrap().starts_with("/js/views/week.js?v="));
    }

    #[test]
    fn stylesheets_get_versioned_urls() {
        let dir = temp("css");
        fs::create_dir_all(dir.join("css")).unwrap();
        fs::write(dir.join("index.html"), format!("<link rel=\"stylesheet\" href=\"/css/chart.css\">\n{ENTRY}")).unwrap();
        fs::write(dir.join("css/chart.css"), ".reset {}").unwrap();
        let html = index(&dir).unwrap();
        fs::remove_dir_all(&dir).unwrap();

        assert!(html.contains(r#"href="/css/chart.css?v="#), "{html}");
    }

    #[tokio::test]
    async fn view_paths_serve_the_page() {
        use axum::body::Body;
        use axum::http::Request;
        use http_body_util::BodyExt;
        use tower::ServiceExt;

        let dir = temp("routes");
        fs::create_dir_all(dir.join("js")).unwrap();
        fs::write(dir.join("index.html"), ENTRY).unwrap();
        fs::write(dir.join("js/main.js"), "").unwrap();
        for path in ["/", "/costs", "/costs/", "/crons", "/crons/"] {
            let res = routes(dir.clone()).oneshot(Request::get(path).body(Body::empty()).unwrap()).await.unwrap();
            assert_eq!(res.status(), 200, "{path}");
            let body = res.into_body().collect().await.unwrap().to_bytes();
            assert!(String::from_utf8_lossy(&body).contains(r#"src="/js/main.js?v="#), "{path}");
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn share_image_points_at_the_host_asked_for() {
        use axum::body::Body;
        use axum::http::Request;
        use http_body_util::BodyExt;
        use tower::ServiceExt;

        let dir = temp("share");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("index.html"), format!("<meta property=\"og:image\" {SHARE_IMAGE}>")).unwrap();
        let page = |host: &'static str| {
            let req = Request::get("/").header("host", host).body(Body::empty()).unwrap();
            let app = routes(dir.clone());
            async move { String::from_utf8_lossy(&app.oneshot(req).await.unwrap().into_body().collect().await.unwrap().to_bytes()).to_string() }
        };
        assert!(page("tokens.example.com").await.contains(r#"content="https://tokens.example.com/og-image.jpg""#));
        assert!(page("x\"><script>").await.contains(SHARE_IMAGE));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn version_changes_with_the_file() {
        let dir = temp("change");
        fs::create_dir_all(dir.join("js")).unwrap();
        fs::write(dir.join("index.html"), ENTRY).unwrap();
        fs::write(dir.join("js/main.js"), "a").unwrap();
        let before = index(&dir).unwrap();
        fs::write(dir.join("js/main.js"), "ab").unwrap();
        let after = index(&dir).unwrap();
        fs::remove_dir_all(&dir).unwrap();

        assert_ne!(before, after);
    }
}

/// Only the site's own files run and load; no framing, no referrer, no sniffing.
const POLICY: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; \
font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/// The page's own import map is the one inline script allowed to run, named by its hash.
fn policy_for(html: &str) -> String {
    use base64::Engine;
    use sha2::{Digest, Sha256};
    let Some(map) = html.split("<script type=\"importmap\">").nth(1).and_then(|rest| rest.split("</script>").next()) else {
        return POLICY.into();
    };
    let hash = base64::engine::general_purpose::STANDARD.encode(Sha256::digest(map.as_bytes()));
    POLICY.replacen("script-src 'self'", &format!("script-src 'self' 'sha256-{hash}'"), 1)
}

pub fn harden(app: Router) -> Router {
    use axum::http::header::{
        CONTENT_SECURITY_POLICY, REFERRER_POLICY, STRICT_TRANSPORT_SECURITY, X_CONTENT_TYPE_OPTIONS, X_FRAME_OPTIONS,
    };
    use tower_http::set_header::SetResponseHeaderLayer as Set;
    app.layer(Set::if_not_present(CONTENT_SECURITY_POLICY, HeaderValue::from_static(POLICY)))
        .layer(Set::if_not_present(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(Set::if_not_present(REFERRER_POLICY, HeaderValue::from_static("no-referrer")))
        .layer(Set::if_not_present(X_FRAME_OPTIONS, HeaderValue::from_static("DENY")))
        .layer(Set::if_not_present(STRICT_TRANSPORT_SECURITY, HeaderValue::from_static("max-age=31536000")))
        .layer(Set::if_not_present(
            axum::http::HeaderName::from_static("permissions-policy"),
            HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=()"),
        ))
}

#[cfg(test)]
mod header_tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use tower::ServiceExt;

    #[tokio::test]
    async fn every_answer_carries_the_security_headers() {
        let app = harden(Router::new().route("/x", get(|| async { "ok" })));
        let res = app.oneshot(Request::get("/x").body(Body::empty()).unwrap()).await.unwrap();
        let h = res.headers();
        assert!(h["content-security-policy"].to_str().unwrap().contains("frame-ancestors 'none'"));
        assert_eq!(h["x-content-type-options"], "nosniff");
        assert_eq!(h["referrer-policy"], "no-referrer");
    }
}
