#[test]
fn readme_badge_shows_the_crate_version() {
    let readme = include_str!("../README.md");
    let version = env!("CARGO_PKG_VERSION");
    assert!(readme.contains(&format!("badge/version-{version}-")), "README badge is not {version}");
    assert!(readme.contains(&format!("alt=\"Version {version}\"")), "README badge alt is not {version}");
}
