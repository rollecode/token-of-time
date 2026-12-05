use std::collections::HashMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

/// How far each file has been sent, in bytes.
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Cursor {
    offsets: HashMap<String, u64>,
}

impl Cursor {
    pub fn load(path: &Path) -> Cursor {
        std::fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
    }

    /// Writes a temporary file and renames it, so a crash never leaves half a cursor.
    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("tmp");
        std::fs::write(&tmp, serde_json::to_vec(self)?)?;
        std::fs::rename(tmp, path)
    }

    pub fn get(&self, file: &Path) -> u64 {
        self.offsets.get(&file.to_string_lossy().into_owned()).copied().unwrap_or(0)
    }

    pub fn set(&mut self, file: &Path, offset: u64) {
        self.offsets.insert(file.to_string_lossy().into_owned(), offset);
    }
}
