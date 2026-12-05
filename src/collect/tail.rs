use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

/// One complete line and the file offset just after it.
pub struct Line {
    pub text: String,
    pub end: u64,
}

/// Complete lines after `offset`, reading at most `max_bytes`. A half-written last line waits for the next read.
/// A file shorter than `offset` was replaced, so it is read from the start.
pub fn read_new(path: &Path, offset: u64, max_bytes: u64) -> std::io::Result<Vec<Line>> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let start = if size < offset { 0 } else { offset };
    if size == start {
        return Ok(Vec::new());
    }

    file.seek(SeekFrom::Start(start))?;
    let mut buf = Vec::new();
    file.take(max_bytes).read_to_end(&mut buf)?;

    let mut lines = Vec::new();
    let mut line_start = 0;
    for (i, b) in buf.iter().enumerate() {
        if *b != b'\n' {
            continue;
        }
        let text = String::from_utf8_lossy(&buf[line_start..i]).into_owned();
        lines.push(Line { text, end: start + i as u64 + 1 });
        line_start = i + 1;
    }
    Ok(lines)
}
