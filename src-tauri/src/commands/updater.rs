use serde::{Deserialize, Serialize};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub release_url: String,
    pub release_notes: String,
    pub has_update: bool,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
}

/// Parses a semver-like string such as "v1.2.0" or "1.2.0" into (major, minor, patch).
pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let core = clean.split('-').next().unwrap_or(clean);
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

/// Returns true if `latest` is strictly newer than `current`.
pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

/// Parses a GitHub Releases API JSON payload against `current_version`.
pub fn parse_release_payload(json_str: &str, current_version: &str) -> Result<UpdateInfo, String> {
    let release: GitHubRelease =
        serde_json::from_str(json_str).map_err(|e| format!("Invalid release JSON: {e}"))?;
    let latest = release.tag_name.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(current_version, &latest);
    Ok(UpdateInfo {
        current_version: current_version.to_string(),
        latest_version: latest,
        release_url: release.html_url,
        release_notes: release.body.unwrap_or_default(),
        has_update,
    })
}

/// Checks GitHub Releases for a newer version of Pagery.
#[tauri::command]
pub fn check_for_updates(app: tauri::AppHandle) -> Result<UpdateInfo, String> {
    let current_version = app.package_info().version.to_string();
    let output = Command::new("curl")
        .args([
            "-sSL",
            "-m",
            "8",
            "-w",
            "\n%{http_code}",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            "User-Agent: Pagery-Updater",
            "https://api.github.com/repos/DttHiper/Pagery/releases/latest",
        ])
        .output()
        .map_err(|e| format!("Failed to invoke curl: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Network error: {}", stderr.trim()));
    }

    let full = String::from_utf8(output.stdout)
        .map_err(|e| format!("Invalid UTF-8 response from GitHub: {e}"))?;
    let (body, status_line) = full.rsplit_once('\n').unwrap_or((full.as_str(), "000"));
    let status_code: u16 = status_line.trim().parse().unwrap_or(0);

    if status_code == 404 {
        return Ok(UpdateInfo {
            current_version: current_version.clone(),
            latest_version: current_version,
            release_url: "https://github.com/DttHiper/Pagery/releases".to_string(),
            release_notes: String::new(),
            has_update: false,
        });
    }

    if status_code != 200 {
        return Err(format!("GitHub API returned HTTP {status_code}"));
    }

    parse_release_payload(body, &current_version)
}

/// Opens a validated https://github.com/ URL in the system default browser.
#[tauri::command]
pub fn open_release_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/DttHiper/Pagery/") {
        return Err("Refused to open untrusted URL".to_string());
    }
    #[cfg(target_os = "macos")]
    let status = Command::new("open")
        .arg(&url)
        .status()
        .map_err(|e| format!("Failed to open browser: {e}"))?;

    #[cfg(target_os = "windows")]
    let status = Command::new("cmd")
        .args(["/C", "start", "", &url])
        .status()
        .map_err(|e| format!("Failed to open browser: {e}"))?;

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let status = Command::new("xdg-open")
        .arg(&url)
        .status()
        .map_err(|e| format!("Failed to open browser: {e}"))?;

    if !status.success() {
        return Err("System browser command returned non-zero status".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_v_prefix_and_ordering() {
        assert!(is_newer_version("1.0.0", "v1.1.0"));
        assert!(is_newer_version("1.1.0", "1.1.1"));
        assert!(is_newer_version("1.1.0", "2.0.0"));
        assert!(!is_newer_version("1.1.0", "1.1.0"));
        assert!(!is_newer_version("1.1.0", "v1.0.0"));
        assert!(!is_newer_version("1.1.0", "invalid"));
    }

    #[test]
    fn parse_release_payload_detects_update() {
        let json = r#"{
            "tag_name": "v1.2.0",
            "html_url": "https://github.com/DttHiper/Pagery/releases/tag/v1.2.0",
            "body": "Bug fixes and improvements."
        }"#;
        let info = parse_release_payload(json, "1.1.0").expect("should parse");
        assert!(info.has_update);
        assert_eq!(info.current_version, "1.1.0");
        assert_eq!(info.latest_version, "1.2.0");
        assert_eq!(
            info.release_url,
            "https://github.com/DttHiper/Pagery/releases/tag/v1.2.0"
        );
    }

    #[test]
    fn parse_release_payload_detects_up_to_date() {
        let json = r#"{
            "tag_name": "v1.1.0",
            "html_url": "https://github.com/DttHiper/Pagery/releases/tag/v1.1.0",
            "body": ""
        }"#;
        let info = parse_release_payload(json, "1.1.0").expect("should parse");
        assert!(!info.has_update);
    }
}
