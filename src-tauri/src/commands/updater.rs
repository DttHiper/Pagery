use serde::{Deserialize, Serialize};
#[cfg(any(target_os = "macos", test))]
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Emitter;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub release_url: String,
    pub release_notes: String,
    pub has_update: bool,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct GitHubAsset {
    pub name: String,
    pub browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    assets: Option<Vec<GitHubAsset>>,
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

/// Selects the matching release asset for the given target OS ("macos" or "windows").
pub fn select_platform_asset<'a>(
    assets: &'a [GitHubAsset],
    target_os: &str,
) -> Option<&'a GitHubAsset> {
    if target_os == "macos" {
        return assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("Pagery.dmg"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".dmg"))
            });
    }
    if target_os == "windows" {
        return assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("Pagery-Windows-x64.zip"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with(".zip"))
            });
    }
    None
}

/// Validates that a release download URL belongs strictly to this repository's GitHub Releases.
pub fn validate_download_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://github.com/DttHiper/Pagery/releases/download/") {
        return Err("Refused untrusted update download URL".to_string());
    }
    if url.chars().any(|c| c.is_control() || c == '"' || c == '\'' || c == '`' || c == '$') {
        return Err("Invalid characters in download URL".to_string());
    }
    Ok(())
}

/// Walks up from `exe_path` to find the enclosing `.app` bundle on macOS.
#[cfg(any(target_os = "macos", test))]
pub fn find_macos_app_bundle(exe_path: &Path) -> Option<PathBuf> {
    let mut cur = Some(exe_path);
    while let Some(p) = cur {
        if p.extension().and_then(|e| e.to_str()) == Some("app") {
            return Some(p.to_path_buf());
        }
        cur = p.parent();
    }
    None
}

/// Parses a GitHub Releases API JSON payload against `current_version`.
pub fn parse_release_payload(json_str: &str, current_version: &str) -> Result<UpdateInfo, String> {
    let release: GitHubRelease =
        serde_json::from_str(json_str).map_err(|e| format!("Invalid release JSON: {e}"))?;
    let latest = release.tag_name.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(current_version, &latest);

    #[cfg(target_os = "macos")]
    let target_os = "macos";
    #[cfg(target_os = "windows")]
    let target_os = "windows";
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let target_os = "other";

    let asset = release
        .assets
        .as_deref()
        .and_then(|list| select_platform_asset(list, target_os));

    Ok(UpdateInfo {
        current_version: current_version.to_string(),
        latest_version: latest,
        release_url: release.html_url,
        release_notes: release.body.unwrap_or_default(),
        has_update,
        download_url: asset.map(|a| a.browser_download_url.clone()),
        asset_name: asset.map(|a| a.name.clone()),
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
            download_url: None,
            asset_name: None,
        });
    }

    if status_code != 200 {
        return Err(format!("GitHub API returned HTTP {status_code}"));
    }

    parse_release_payload(body, &current_version)
}

/// Downloads the release asset, installs it over the current app bundle, and relaunches.
#[tauri::command]
pub async fn download_and_install_update(
    app: tauri::AppHandle,
    download_url: String,
) -> Result<(), String> {
    validate_download_url(&download_url)?;
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        install_update_blocking(&app_handle, &download_url)
    })
    .await
    .map_err(|e| format!("Update task failed: {e}"))?
}

fn install_update_blocking(app: &tauri::AppHandle, download_url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let exe = std::env::current_exe().map_err(|e| format!("Cannot locate executable: {e}"))?;
        let target_app = find_macos_app_bundle(&exe).ok_or_else(|| {
            "ERR_DEV_MODE_UPDATE: Auto-install is only available when running from Pagery.app"
                .to_string()
        })?;
        let parent_dir = target_app
            .parent()
            .ok_or_else(|| "Invalid Pagery.app parent path".to_string())?;

        let _ = app.emit("update-progress", "downloading");
        let pid = std::process::id();
        let dmg_path = std::env::temp_dir().join(format!("pagery_update_{pid}.dmg"));
        let mount_dir = std::env::temp_dir().join(format!("pagery_mount_{pid}"));

        let dl_status = Command::new("curl")
            .args([
                "-fsSL",
                "-m",
                "300",
                "-L",
                "-o",
                dmg_path.to_str().unwrap_or(""),
                download_url,
            ])
            .status()
            .map_err(|e| format!("Failed to download update: {e}"))?;
        if !dl_status.success() {
            let _ = std::fs::remove_file(&dmg_path);
            return Err("Failed to download update package".to_string());
        }

        let _ = app.emit("update-progress", "installing");
        let _ = std::fs::create_dir_all(&mount_dir);
        let attach_status = Command::new("hdiutil")
            .args([
                "attach",
                "-nobrowse",
                "-readonly",
                "-mountpoint",
                mount_dir.to_str().unwrap_or(""),
                dmg_path.to_str().unwrap_or(""),
            ])
            .status()
            .map_err(|e| format!("Failed to mount DMG: {e}"))?;
        if !attach_status.success() {
            let _ = std::fs::remove_file(&dmg_path);
            let _ = std::fs::remove_dir_all(&mount_dir);
            return Err("Failed to mount downloaded DMG".to_string());
        }

        let source_app = mount_dir.join("Pagery.app");
        let staged_app = parent_dir.join(format!(".Pagery-update-{pid}.app"));
        let _ = std::fs::remove_dir_all(&staged_app);

        let ditto_status = Command::new("ditto")
            .arg(&source_app)
            .arg(&staged_app)
            .status()
            .map_err(|e| format!("Failed to copy new app bundle: {e}"))?;

        let _ = Command::new("hdiutil")
            .args(["detach", mount_dir.to_str().unwrap_or(""), "-force"])
            .status();
        let _ = std::fs::remove_file(&dmg_path);
        let _ = std::fs::remove_dir_all(&mount_dir);

        if !ditto_status.success() || !staged_app.exists() {
            let _ = std::fs::remove_dir_all(&staged_app);
            return Err("Failed to stage new Pagery.app bundle".to_string());
        }

        let _ = app.emit("update-progress", "restarting");
        let swap_script = r#"
pid="$1"
staged="$2"
target="$3"
backup="${target}.bak.${pid}"
while kill -0 "$pid" 2>/dev/null; do sleep 0.15; done
rm -rf "$backup"
if mv "$target" "$backup" && mv "$staged" "$target"; then
  rm -rf "$backup"
  xattr -dr com.apple.quarantine "$target" 2>/dev/null || true
  open -n "$target"
else
  [ ! -e "$target" ] && [ -e "$backup" ] && mv "$backup" "$target"
  rm -rf "$staged"
fi
"#;
        Command::new("/bin/sh")
            .arg("-c")
            .arg(swap_script)
            .arg("pagery-updater")
            .arg(pid.to_string())
            .arg(&staged_app)
            .arg(&target_app)
            .spawn()
            .map_err(|e| format!("Failed to launch updater helper: {e}"))?;

        app.exit(0);
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe().map_err(|e| format!("Cannot locate executable: {e}"))?;
        let install_dir = exe
            .parent()
            .ok_or_else(|| "Invalid installation directory".to_string())?;

        let _ = app.emit("update-progress", "downloading");
        let pid = std::process::id();
        let zip_path = std::env::temp_dir().join(format!("pagery_update_{pid}.zip"));
        let extract_dir = std::env::temp_dir().join(format!("pagery_extract_{pid}"));

        let dl_status = Command::new("curl")
            .args([
                "-fsSL",
                "-m",
                "300",
                "-L",
                "-o",
                zip_path.to_str().unwrap_or(""),
                download_url,
            ])
            .status()
            .map_err(|e| format!("Failed to download update: {e}"))?;
        if !dl_status.success() {
            let _ = std::fs::remove_file(&zip_path);
            return Err("Failed to download update package".to_string());
        }

        let _ = app.emit("update-progress", "installing");
        let _ = std::fs::remove_dir_all(&extract_dir);
        let ps_cmd = format!(
            "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
            zip_path.display(),
            extract_dir.display()
        );
        let extract_status = Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps_cmd])
            .status()
            .map_err(|e| format!("Failed to extract update: {e}"))?;
        let _ = std::fs::remove_file(&zip_path);

        if !extract_status.success() || !extract_dir.join("Pagery.exe").exists() {
            let _ = std::fs::remove_dir_all(&extract_dir);
            return Err("Failed to extract Pagery.exe from update archive".to_string());
        }

        let _ = app.emit("update-progress", "restarting");
        let bat_path = std::env::temp_dir().join(format!("pagery_updater_{pid}.cmd"));
        let bat_content = format!(
            "@echo off\r\n:wait\r\ntasklist /FI \"PID eq {pid}\" 2>NUL | find /I \"{pid}\" >NUL\r\nif not errorlevel 1 (\r\n  timeout /t 1 /nobreak >NUL\r\n  goto wait\r\n)\r\nxcopy /E /Y /I \"{src}\\*\" \"{dst}\\\" >NUL\r\nstart \"\" \"{dst}\\Pagery.exe\"\r\nrmdir /S /Q \"{src}\"\r\ndel \"%~f0\"\r\n",
            pid = pid,
            src = extract_dir.display(),
            dst = install_dir.display()
        );
        std::fs::write(&bat_path, bat_content)
            .map_err(|e| format!("Failed to write updater script: {e}"))?;

        Command::new("cmd")
            .args(["/C", "start", "", "/MIN", bat_path.to_str().unwrap_or("")])
            .spawn()
            .map_err(|e| format!("Failed to launch updater script: {e}"))?;

        app.exit(0);
        Ok(())
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        let _ = (app, download_url);
        Err("Auto-install is not supported on this platform".to_string())
    }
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
    fn parse_release_payload_detects_update_and_assets() {
        let json = r#"{
            "tag_name": "v1.3.0",
            "html_url": "https://github.com/DttHiper/Pagery/releases/tag/v1.3.0",
            "body": "Bug fixes and improvements.",
            "assets": [
                {
                    "name": "Pagery.dmg",
                    "browser_download_url": "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery.dmg"
                },
                {
                    "name": "Pagery-Windows-x64.zip",
                    "browser_download_url": "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery-Windows-x64.zip"
                }
            ]
        }"#;
        let info = parse_release_payload(json, "1.2.0").expect("should parse");
        assert!(info.has_update);
        assert_eq!(info.current_version, "1.2.0");
        assert_eq!(info.latest_version, "1.3.0");
        assert!(info.download_url.is_some());
    }

    #[test]
    fn select_platform_asset_matches_os() {
        let assets = vec![
            GitHubAsset {
                name: "Pagery.dmg".into(),
                browser_download_url: "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery.dmg".into(),
            },
            GitHubAsset {
                name: "Pagery-Windows-x64.zip".into(),
                browser_download_url: "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery-Windows-x64.zip".into(),
            },
        ];
        assert_eq!(
            select_platform_asset(&assets, "macos").unwrap().name,
            "Pagery.dmg"
        );
        assert_eq!(
            select_platform_asset(&assets, "windows").unwrap().name,
            "Pagery-Windows-x64.zip"
        );
    }

    #[test]
    fn validate_download_url_enforces_repo_prefix() {
        assert!(validate_download_url(
            "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery.dmg"
        )
        .is_ok());
        assert!(validate_download_url("https://evil.example.com/Pagery.dmg").is_err());
        assert!(validate_download_url(
            "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/$(whoami).dmg"
        )
        .is_err());
    }

    #[test]
    fn find_macos_app_bundle_resolves_enclosing_app() {
        let exe = Path::new("/Applications/Pagery.app/Contents/MacOS/pagery");
        assert_eq!(
            find_macos_app_bundle(exe),
            Some(PathBuf::from("/Applications/Pagery.app"))
        );
        assert_eq!(
            find_macos_app_bundle(Path::new("/Users/dev/target/debug/pagery")),
            None
        );
    }

    #[test]
    fn parse_release_payload_detects_up_to_date() {
        let json = r#"{
            "tag_name": "v1.3.0",
            "html_url": "https://github.com/DttHiper/Pagery/releases/tag/v1.3.0",
            "body": ""
        }"#;
        let info = parse_release_payload(json, "1.3.0").expect("should parse");
        assert!(!info.has_update);
    }
}
