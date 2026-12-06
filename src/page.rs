use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

/// The page's entry script tag, as index.html writes it.
const ENTRY: &str = r#"<script type="module" src="js/main.js"></script>"#;
const JS_DIR: &str = "js";

pub fn index(web: &Path) -> std::io::Result<String> {
    let html = fs::read_to_string(web.join("index.html"))?;
    Ok(versioned(&html, web))
}

/// Points every script at a URL that changes with the file, so no cache can mix old and new modules after a deploy.
fn versioned(html: &str, web: &Path) -> String {
    let mut files = Vec::new();
    scripts(&web.join(JS_DIR), web, &mut files);
    files.sort();

    let main = files.iter().find(|(url, _)| url == "/js/main.js").map(|(_, v)| v.clone()).unwrap_or_default();
    let preloads: String = files.iter().map(|(url, v)| format!("<link rel=\"modulepreload\" href=\"{url}?v={v}\">\n")).collect();
    let imports: serde_json::Map<String, serde_json::Value> =
        files.into_iter().map(|(url, v)| (url.clone(), format!("{url}?v={v}").into())).collect();
    let map = serde_json::json!({ "imports": imports });
    let entry =
        format!("<script type=\"importmap\">{map}</script>\n{preloads}<script type=\"module\" src=\"js/main.js?v={main}\"></script>");
    html.replacen(ENTRY, &entry, 1)
}

fn scripts(dir: &Path, web: &Path, out: &mut Vec<(String, String)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scripts(&path, web, out);
            continue;
        }
        if path.extension().is_none_or(|e| e != "js") {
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
        assert!(html.contains(r#"src="js/main.js?v="#));
        let map: serde_json::Value =
            serde_json::from_str(html.split("<script type=\"importmap\">").nth(1).unwrap().split("</script>").next().unwrap()).unwrap();
        let fire = map["imports"]["/js/fire.js"].as_str().unwrap();
        assert!(fire.starts_with("/js/fire.js?v="));
        assert!(map["imports"]["/js/views/week.js"].as_str().unwrap().starts_with("/js/views/week.js?v="));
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
