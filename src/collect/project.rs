use std::cell::RefCell;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// What a session worked on: the repository name, or the folder when there is no repository.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Project {
    pub name: String,
    /// `owner/name` on GitHub, empty when unknown.
    pub repo: String,
}

/// Folder names that are never a project of their own; the session belongs to their parent.
const SCRATCH: &[&str] = &["/.cache/claude-tmp/", "/scratchpad", "/tool-results"];
const WORKTREES: &str = "/.claude/worktrees/";
const HOME_ROOTS: &[&str] = &["/home/", "/Users/"];
/// Folders that hold projects rather than being one.
const CONTAINERS: &[&str] = &[
    "Projects",
    "projects",
    "Documents",
    "src",
    "code",
    "repos",
    "dev",
    "work",
    ".local",
    "share",
    ".config",
    "mnt",
    "mount",
    "ssd",
    "fast",
    "srv",
    "opt",
    "var",
    "www",
    "data",
    "home",
    "Users",
    "root",
];
/// Shown for sessions started in a home folder rather than in a project.
pub const HOME: &str = "~";

/// Resolves working folders to projects, once per folder.
#[derive(Default)]
pub struct Projects {
    known: RefCell<HashMap<String, Project>>,
}

impl Projects {
    pub fn of(&self, cwd: &str) -> Project {
        if let Some(p) = self.known.borrow().get(cwd) {
            return p.clone();
        }
        let p = resolve(cwd);
        self.known.borrow_mut().insert(cwd.to_string(), p.clone());
        p
    }
}

/// A local git checkout says it best; a folder only seen through a mirror falls back to its path.
pub fn resolve(cwd: &str) -> Project {
    let cwd = cwd.trim_end_matches('/');
    if cwd.is_empty() || SCRATCH.iter().any(|s| cwd.contains(s)) {
        return Project::default();
    }
    let cwd = cwd.split(WORKTREES).next().unwrap_or(cwd);
    if let Some(p) = from_git(Path::new(cwd)) {
        return p;
    }
    Project { name: name_from_path(cwd), repo: String::new() }
}

fn from_git(cwd: &Path) -> Option<Project> {
    let top = cwd.ancestors().find(|d| d.join(".git").exists())?;
    let folder = top.file_name()?.to_string_lossy().to_string();
    let repo = git_config(&top.join(".git")).and_then(|c| origin_url(&c)).and_then(|u| github_repo(&u)).unwrap_or_default();
    let name = repo.rsplit('/').next().filter(|n| !n.is_empty()).unwrap_or(&folder).to_string();
    Some(Project { name, repo })
}

/// `.git` is a folder in a checkout and a file pointing elsewhere in a worktree.
fn git_config(dot_git: &Path) -> Option<String> {
    if dot_git.is_dir() {
        return std::fs::read_to_string(dot_git.join("config")).ok();
    }
    let text = std::fs::read_to_string(dot_git).ok()?;
    let gitdir = PathBuf::from(text.trim().strip_prefix("gitdir:")?.trim());
    let common = std::fs::read_to_string(gitdir.join("commondir")).map(|c| gitdir.join(c.trim())).unwrap_or(gitdir);
    std::fs::read_to_string(common.join("config")).ok()
}

fn origin_url(config: &str) -> Option<String> {
    let mut in_origin = false;
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            in_origin = line == "[remote \"origin\"]";
            continue;
        }
        if !in_origin {
            continue;
        }
        if let Some(url) = line.strip_prefix("url").map(|r| r.trim_start()).and_then(|r| r.strip_prefix('=')) {
            return Some(url.trim().to_string());
        }
    }
    None
}

/// `owner/name` from any GitHub remote form: ssh, https or an ssh host alias with github in its name.
pub fn github_repo(url: &str) -> Option<String> {
    let rest = url.split_once("github")?.1;
    let path = &rest[rest.find([':', '/'])? + 1..];
    let mut parts = path.trim_end_matches('/').trim_end_matches(".git").split('/');
    let (owner, name) = (parts.next()?, parts.next()?);
    if owner.is_empty() || name.is_empty() {
        return None;
    }
    Some(format!("{owner}/{name}"))
}

/// The first folder that is not a home or a container: `~/acme-docs/documents/x` is acme-docs.
fn name_from_path(cwd: &str) -> String {
    let below_home = HOME_ROOTS.iter().find_map(|r| cwd.strip_prefix(r)).map(|rest| rest.split_once('/').map_or("", |(_, r)| r));
    let rest = below_home.or_else(|| cwd.strip_prefix("/root").map(|r| r.trim_start_matches('/'))).unwrap_or(cwd);
    if rest.split('/').next().is_some_and(|s| s.starts_with(".claude")) {
        return HOME.into();
    }
    let rest = rest.rsplit_once("Projects/").map_or(rest, |(_, after)| after);
    rest.split('/').find(|s| !s.is_empty() && !CONTAINERS.contains(s)).map_or_else(|| HOME.into(), str::to_string)
}
