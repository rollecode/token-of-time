use serde::{Deserialize, Serialize};

const MAX_NAME: usize = 80;
const MAX_TEXT_ICON: usize = 8;
/// About a 64 px image as a data URL, with room to spare.
const MAX_IMAGE_ICON: usize = 100_000;
const IMAGE_PREFIXES: &[&str] = &["data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"];

/// How a project is shown: its own name, color and icon. Empty fields mean the default.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Look {
    pub project: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub color: String,
    /// A short text such as an emoji, or a small image as a data URL.
    #[serde(default)]
    pub icon: String,
    /// `owner/name` on GitHub, used instead of the one the collector found.
    #[serde(default)]
    pub repo: String,
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// GitHub's own limits: owner and name of letters, digits, `-`, `_` and `.`.
fn is_repo(s: &str) -> bool {
    let ok = |part: &str| !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    s.split_once('/').is_some_and(|(owner, name)| ok(owner) && ok(name))
}

fn is_icon(s: &str) -> bool {
    if s.chars().count() <= MAX_TEXT_ICON && !s.contains(':') {
        return true;
    }
    s.len() <= MAX_IMAGE_ICON && IMAGE_PREFIXES.iter().any(|p| s.starts_with(p))
}

impl Look {
    pub fn is_empty(&self) -> bool {
        self.name.is_empty() && self.color.is_empty() && self.icon.is_empty() && self.repo.is_empty()
    }

    pub fn problem(&self) -> Option<&'static str> {
        if self.name.chars().count() > MAX_NAME {
            return Some("Name is at most 80 characters");
        }
        if !self.color.is_empty() && !is_hex_color(&self.color) {
            return Some("Color is #rrggbb");
        }
        if !is_icon(&self.icon) {
            return Some("Icon is a short text or a PNG, JPEG or WebP image under 100 kB");
        }
        if !self.repo.is_empty() && !is_repo(&self.repo) {
            return Some("Repository is owner/name");
        }
        None
    }
}
