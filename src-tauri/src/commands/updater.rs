use serde::{Deserialize, Serialize};
#[cfg(any(target_os = "macos", target_os = "windows", test))]
use std::path::Path;
#[cfg(any(target_os = "macos", test))]
use std::path::PathBuf;
use std::process::Command;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::io::Read;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::process::Stdio;
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::sync::{
    atomic::{AtomicU8, Ordering},
    Arc,
};
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::time::Duration;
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
    pub asset_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub stage_percent: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct GitHubAsset {
    pub name: String,
    pub browser_download_url: String,
    #[serde(default)]
    pub size: Option<u64>,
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
        asset_size: asset.and_then(|a| a.size),
    })
}

/// Maps a stage ("downloading", "installing", "restarting") and its 0..=100
/// stage-local percentage to an overall 0..=100 update percentage.
pub fn compute_overall_percent(stage: &str, stage_percent: u8) -> u8 {
    let clamped = stage_percent.min(100) as u32;
    match stage {
        "downloading" => ((clamped * 70) / 100) as u8,
        "installing" => (70 + (clamped * 25) / 100) as u8,
        "restarting" => 100,
        _ => 0,
    }
}

/// Computes a clamped 0..=100 percentage from `current / total`.
pub fn compute_ratio_percent(current: u64, total: u64) -> u8 {
    if total == 0 {
        return 0;
    }
    let ratio = (current.min(total) as f64 / total as f64) * 100.0;
    ratio.round().clamp(0.0, 100.0) as u8
}

/// Extracts the latest percentage (e.g. `45.2%`) from `curl -#` stderr output.
pub fn parse_curl_percent(chunk: &str) -> Option<u8> {
    let mut last: Option<u8> = None;
    for token in chunk.split(|c: char| c.is_whitespace() || c == '\r' || c == '#') {
        if let Some(num_str) = token.strip_suffix('%') {
            if let Ok(val) = num_str.parse::<f64>() {
                if val.is_finite() {
                    last = Some(val.round().clamp(0.0, 100.0) as u8);
                }
            }
        }
    }
    last
}

#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn dir_size_bytes(path: &Path) -> u64 {
    let mut total = 0u64;
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            total = total.saturating_add(meta.len());
        } else if meta.is_dir() {
            total = total.saturating_add(dir_size_bytes(&entry.path()));
        }
    }
    total
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
fn emit_progress(
    app: &tauri::AppHandle,
    stage: &str,
    stage_percent: u8,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
) {
    let stage_clamped = stage_percent.min(100);
    let payload = UpdateProgressPayload {
        stage: stage.to_string(),
        percent: compute_overall_percent(stage, stage_clamped),
        stage_percent: stage_clamped,
        downloaded_bytes,
        total_bytes,
    };
    let _ = app.emit("update-progress", payload);
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
fn download_with_progress(
    app: &tauri::AppHandle,
    download_url: &str,
    dest_path: &Path,
    expected_size: Option<u64>,
) -> Result<u64, String> {
    emit_progress(app, "downloading", 0, 0, expected_size);

    let mut child = Command::new("curl")
        .args([
            "-fL",
            "-#",
            "-m",
            "300",
            "-o",
            dest_path.to_str().unwrap_or(""),
            download_url,
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to download update: {e}"))?;

    let curl_pct = Arc::new(AtomicU8::new(0));
    let stderr_handle = child.stderr.take().map(|mut stderr| {
        let pct_ref = Arc::clone(&curl_pct);
        std::thread::spawn(move || {
            let mut buf = [0u8; 512];
            while let Ok(n) = stderr.read(&mut buf) {
                if n == 0 {
                    break;
                }
                let text = String::from_utf8_lossy(&buf[..n]);
                if let Some(p) = parse_curl_percent(&text) {
                    pct_ref.store(p, Ordering::Relaxed);
                }
            }
        })
    });

    let mut last_stage_pct: u8 = 0;
    let mut last_bytes: u64 = 0;

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                let downloaded = std::fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
                let stage_pct = match expected_size {
                    Some(total) if total > 0 => compute_ratio_percent(downloaded, total),
                    _ => curl_pct.load(Ordering::Relaxed),
                };
                if stage_pct != last_stage_pct || downloaded != last_bytes {
                    last_stage_pct = stage_pct;
                    last_bytes = downloaded;
                    emit_progress(app, "downloading", stage_pct, downloaded, expected_size);
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = std::fs::remove_file(dest_path);
                return Err(format!("Failed while downloading update: {e}"));
            }
        }
    };

    if let Some(handle) = stderr_handle {
        let _ = handle.join();
    }

    if !status.success() {
        let _ = std::fs::remove_file(dest_path);
        return Err("Failed to download update package".to_string());
    }

    let final_size = std::fs::metadata(dest_path)
        .map(|m| m.len())
        .unwrap_or_else(|_| expected_size.unwrap_or(0));
    emit_progress(app, "downloading", 100, final_size, Some(final_size));
    Ok(final_size)
}

/// Extracts the release tag (e.g. "v1.3.5") from a redirected GitHub release URL.
pub fn parse_tag_from_release_url(effective_url: &str) -> Option<String> {
    let prefix = "https://github.com/DttHiper/Pagery/releases/tag/";
    let rest = effective_url.trim().strip_prefix(prefix)?;
    let tag = rest
        .split(['?', '#', '/'])
        .next()
        .unwrap_or("")
        .trim();
    if tag.is_empty() {
        return None;
    }
    Some(tag.to_string())
}

/// Parses the last `Content-Length` header value from a `curl -sSLI` response
/// (handling redirect chains where the final response carries the asset size).
pub fn parse_content_length(headers: &str) -> Option<u64> {
    let mut last: Option<u64> = None;
    for line in headers.lines() {
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                if let Ok(n) = value.trim().parse::<u64>() {
                    if n > 0 {
                        last = Some(n);
                    }
                }
            }
        }
    }
    last
}

/// Constructs an `UpdateInfo` from a release tag when falling back to the
/// non-rate-limited `github.com/.../releases/latest` web redirect.
pub fn build_fallback_update_info(
    tag_name: &str,
    current_version: &str,
    target_os: &str,
    asset_size: Option<u64>,
) -> UpdateInfo {
    let clean_tag = tag_name.trim();
    let latest = clean_tag.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(current_version, &latest);
    let release_url = format!("https://github.com/DttHiper/Pagery/releases/tag/{clean_tag}");
    let asset_name = match target_os {
        "macos" => Some("Pagery.dmg".to_string()),
        "windows" => Some("Pagery-Windows-x64.zip".to_string()),
        _ => None,
    };
    let download_url = asset_name.as_ref().map(|name| {
        format!("https://github.com/DttHiper/Pagery/releases/download/{clean_tag}/{name}")
    });
    UpdateInfo {
        current_version: current_version.to_string(),
        latest_version: latest,
        release_url,
        release_notes: String::new(),
        has_update,
        download_url,
        asset_name,
        asset_size,
    }
}

fn current_target_os() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "macos"
    }
    #[cfg(target_os = "windows")]
    {
        "windows"
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        "other"
    }
}

fn release_notes_from_html(html: &str) -> String {
    let document = dom_query::Document::from(html);
    document
        .select("[data-test-selector='body-content'].markdown-body")
        .get(0)
        .map(|body| body.md(None).trim().to_owned())
        .unwrap_or_default()
}

fn fetch_latest_via_web_redirect(current_version: &str) -> Result<UpdateInfo, String> {
    let output = Command::new("curl")
        .args([
            "-sSL",
            "-m",
            "8",
            "-w",
            "\n%{http_code}\n%{url_effective}",
            "-H",
            "User-Agent: Pagery-Updater",
            "https://github.com/DttHiper/Pagery/releases/latest",
        ])
        .output()
        .map_err(|e| format!("Failed to invoke curl: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Network error: {}", stderr.trim()));
    }

    let text = String::from_utf8_lossy(&output.stdout);
    let mut parts = text.rsplitn(3, '\n');
    let effective_url = parts.next().unwrap_or_default().trim();
    let status_code = parts
        .next()
        .unwrap_or_default()
        .trim()
        .parse::<u16>()
        .unwrap_or(0);
    let html = parts.next().unwrap_or_default();

    if status_code == 404 {
        return Ok(UpdateInfo {
            current_version: current_version.to_string(),
            latest_version: current_version.to_string(),
            release_url: "https://github.com/DttHiper/Pagery/releases".to_string(),
            release_notes: String::new(),
            has_update: false,
            download_url: None,
            asset_name: None,
            asset_size: None,
        });
    }

    if status_code != 200 {
        return Err(format!("GitHub returned HTTP {status_code}"));
    }

    let Some(tag_name) = parse_tag_from_release_url(effective_url) else {
        return Ok(UpdateInfo {
            current_version: current_version.to_string(),
            latest_version: current_version.to_string(),
            release_url: "https://github.com/DttHiper/Pagery/releases".to_string(),
            release_notes: String::new(),
            has_update: false,
            download_url: None,
            asset_name: None,
            asset_size: None,
        });
    };

    let mut info =
        build_fallback_update_info(&tag_name, current_version, current_target_os(), None);

    if info.has_update {
        info.release_notes = release_notes_from_html(html);
        if let Some(url) = info.download_url.as_deref() {
            if let Ok(head_out) = Command::new("curl")
                .args(["-sSLI", "-m", "6", "-H", "User-Agent: Pagery-Updater", url])
                .output()
            {
                if head_out.status.success() {
                    let headers = String::from_utf8_lossy(&head_out.stdout);
                    info.asset_size = parse_content_length(&headers);
                }
            }
        }
    }

    Ok(info)
}

/// Checks GitHub Releases for a newer version of Pagery.
/// Uses the GitHub REST API first for rich release notes and asset metadata,
/// and automatically falls back to the non-rate-limited web redirect URL
/// (`github.com/.../releases/latest`) on HTTP 403/429 or API errors.
#[tauri::command]
pub fn check_for_updates(app: tauri::AppHandle) -> Result<UpdateInfo, String> {
    let current_version = app.package_info().version.to_string();
    let api_result = Command::new("curl")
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
        .output();

    if let Ok(output) = api_result {
        if output.status.success() {
            if let Ok(full) = String::from_utf8(output.stdout) {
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
                        asset_size: None,
                    });
                }

                if status_code == 200 {
                    if let Ok(parsed) = parse_release_payload(body, &current_version) {
                        return Ok(parsed);
                    }
                }
            }
        }
    }

    // Fallback to web redirect (exempt from GitHub REST API 60 req/hr IP rate limit)
    fetch_latest_via_web_redirect(&current_version)
}

/// Downloads the release asset, installs it over the current app bundle, and relaunches.
#[tauri::command]
pub async fn download_and_install_update(
    app: tauri::AppHandle,
    download_url: String,
    expected_size: Option<u64>,
) -> Result<(), String> {
    validate_download_url(&download_url)?;
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        install_update_blocking(&app_handle, &download_url, expected_size)
    })
    .await
    .map_err(|e| format!("Update task failed: {e}"))?
}

fn install_update_blocking(
    app: &tauri::AppHandle,
    download_url: &str,
    expected_size: Option<u64>,
) -> Result<(), String> {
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

        let pid = std::process::id();
        let dmg_path = std::env::temp_dir().join(format!("pagery_update_{pid}.dmg"));
        let mount_dir = std::env::temp_dir().join(format!("pagery_mount_{pid}"));

        let downloaded_size = download_with_progress(app, download_url, &dmg_path, expected_size)?;
        let total_opt = Some(downloaded_size);

        emit_progress(app, "installing", 5, downloaded_size, total_opt);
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

        emit_progress(app, "installing", 15, downloaded_size, total_opt);
        let source_app = mount_dir.join("Pagery.app");
        let staged_app = parent_dir.join(format!(".Pagery-update-{pid}.app"));
        let _ = std::fs::remove_dir_all(&staged_app);
        let source_bytes = dir_size_bytes(&source_app);

        let mut ditto_child = Command::new("ditto")
            .arg(&source_app)
            .arg(&staged_app)
            .spawn()
            .map_err(|e| format!("Failed to copy new app bundle: {e}"))?;

        let mut last_install_pct: u8 = 15;
        let ditto_status = loop {
            match ditto_child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) => {
                    let copied = dir_size_bytes(&staged_app);
                    let copy_ratio = compute_ratio_percent(copied, source_bytes);
                    let stage_pct = 15u8.saturating_add(((copy_ratio as u32 * 75) / 100) as u8);
                    if stage_pct != last_install_pct {
                        last_install_pct = stage_pct;
                        emit_progress(app, "installing", stage_pct, downloaded_size, total_opt);
                    }
                    std::thread::sleep(Duration::from_millis(120));
                }
                Err(e) => {
                    let _ = ditto_child.kill();
                    let _ = Command::new("hdiutil")
                        .args(["detach", mount_dir.to_str().unwrap_or(""), "-force"])
                        .status();
                    let _ = std::fs::remove_file(&dmg_path);
                    let _ = std::fs::remove_dir_all(&mount_dir);
                    let _ = std::fs::remove_dir_all(&staged_app);
                    return Err(format!("Failed while copying new app bundle: {e}"));
                }
            }
        };

        emit_progress(app, "installing", 92, downloaded_size, total_opt);
        let _ = Command::new("hdiutil")
            .args(["detach", mount_dir.to_str().unwrap_or(""), "-force"])
            .status();
        let _ = std::fs::remove_file(&dmg_path);
        let _ = std::fs::remove_dir_all(&mount_dir);

        if !ditto_status.success() || !staged_app.exists() {
            let _ = std::fs::remove_dir_all(&staged_app);
            return Err("Failed to stage new Pagery.app bundle".to_string());
        }

        emit_progress(app, "installing", 100, downloaded_size, total_opt);
        emit_progress(app, "restarting", 100, downloaded_size, total_opt);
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

        std::thread::sleep(Duration::from_millis(250));
        app.exit(0);
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe().map_err(|e| format!("Cannot locate executable: {e}"))?;
        let install_dir = exe
            .parent()
            .ok_or_else(|| "Invalid installation directory".to_string())?;

        let pid = std::process::id();
        let zip_path = std::env::temp_dir().join(format!("pagery_update_{pid}.zip"));
        let extract_dir = std::env::temp_dir().join(format!("pagery_extract_{pid}"));

        let downloaded_size = download_with_progress(app, download_url, &zip_path, expected_size)?;
        let total_opt = Some(downloaded_size);

        emit_progress(app, "installing", 10, downloaded_size, total_opt);
        let _ = std::fs::remove_dir_all(&extract_dir);
        let ps_cmd = format!(
            "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
            zip_path.display(),
            extract_dir.display()
        );
        let mut extract_child = Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps_cmd])
            .spawn()
            .map_err(|e| format!("Failed to extract update: {e}"))?;

        let estimated_unpacked = downloaded_size.max(1).saturating_mul(2);
        let mut last_install_pct: u8 = 10;
        let extract_status = loop {
            match extract_child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) => {
                    let extracted = dir_size_bytes(&extract_dir);
                    let ratio = compute_ratio_percent(extracted, estimated_unpacked);
                    let stage_pct = 10u8
                        .saturating_add(((ratio as u32 * 78) / 100) as u8)
                        .min(88);
                    if stage_pct > last_install_pct {
                        last_install_pct = stage_pct;
                        emit_progress(app, "installing", stage_pct, downloaded_size, total_opt);
                    }
                    std::thread::sleep(Duration::from_millis(150));
                }
                Err(e) => {
                    let _ = extract_child.kill();
                    let _ = std::fs::remove_file(&zip_path);
                    let _ = std::fs::remove_dir_all(&extract_dir);
                    return Err(format!("Failed while extracting update: {e}"));
                }
            }
        };
        let _ = std::fs::remove_file(&zip_path);

        if !extract_status.success() || !extract_dir.join("Pagery.exe").exists() {
            let _ = std::fs::remove_dir_all(&extract_dir);
            return Err("Failed to extract Pagery.exe from update archive".to_string());
        }

        emit_progress(app, "installing", 95, downloaded_size, total_opt);
        let bat_path = std::env::temp_dir().join(format!("pagery_updater_{pid}.cmd"));
        let bat_content = format!(
            "@echo off\r\n:wait\r\ntasklist /FI \"PID eq {pid}\" 2>NUL | find /I \"{pid}\" >NUL\r\nif not errorlevel 1 (\r\n  timeout /t 1 /nobreak >NUL\r\n  goto wait\r\n)\r\nxcopy /E /Y /I \"{src}\\*\" \"{dst}\\\" >NUL\r\nstart \"\" \"{dst}\\Pagery.exe\"\r\nrmdir /S /Q \"{src}\"\r\ndel \"%~f0\"\r\n",
            pid = pid,
            src = extract_dir.display(),
            dst = install_dir.display()
        );
        std::fs::write(&bat_path, bat_content)
            .map_err(|e| format!("Failed to write updater script: {e}"))?;

        emit_progress(app, "installing", 100, downloaded_size, total_opt);
        emit_progress(app, "restarting", 100, downloaded_size, total_opt);
        Command::new("cmd")
            .args(["/C", "start", "", "/MIN", bat_path.to_str().unwrap_or("")])
            .spawn()
            .map_err(|e| format!("Failed to launch updater script: {e}"))?;

        std::thread::sleep(Duration::from_millis(250));
        app.exit(0);
        Ok(())
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        let _ = (app, download_url, expected_size);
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
    fn web_fallback_preserves_release_notes_without_page_chrome() {
        let html = r#"<nav>Menu</nav>
            <div data-test-selector="body-content" class="markdown-body tmp-my-3">
              <h3>Fixes</h3><ul><li><strong>Ölçek</strong> &amp; PDF</li></ul>
            </div><footer>Assets</footer>"#;
        let notes = release_notes_from_html(html);
        assert!(notes.contains("### Fixes"));
        assert!(notes.contains("**Ölçek** & PDF"));
        assert!(!notes.contains("Menu") && !notes.contains("Assets"));
        assert!(release_notes_from_html("<nav>Menu</nav>").is_empty());
    }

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
                    "browser_download_url": "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery.dmg",
                    "size": 15728640
                },
                {
                    "name": "Pagery-Windows-x64.zip",
                    "browser_download_url": "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery-Windows-x64.zip",
                    "size": 12582912
                }
            ]
        }"#;
        let info = parse_release_payload(json, "1.2.0").expect("should parse");
        assert!(info.has_update);
        assert_eq!(info.current_version, "1.2.0");
        assert_eq!(info.latest_version, "1.3.0");
        assert_eq!(info.release_notes, "Bug fixes and improvements.");
        assert!(info.download_url.is_some());
        assert!(info.asset_size.is_some());
    }

    #[test]
    fn select_platform_asset_matches_os() {
        let assets = vec![
            GitHubAsset {
                name: "Pagery.dmg".into(),
                browser_download_url: "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery.dmg".into(),
                size: Some(15_000_000),
            },
            GitHubAsset {
                name: "Pagery-Windows-x64.zip".into(),
                browser_download_url: "https://github.com/DttHiper/Pagery/releases/download/v1.3.0/Pagery-Windows-x64.zip".into(),
                size: Some(12_000_000),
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

    #[test]
    fn progress_helpers_compute_accurate_percentages() {
        assert_eq!(compute_overall_percent("downloading", 0), 0);
        assert_eq!(compute_overall_percent("downloading", 50), 35);
        assert_eq!(compute_overall_percent("downloading", 100), 70);
        assert_eq!(compute_overall_percent("installing", 0), 70);
        assert_eq!(compute_overall_percent("installing", 100), 95);
        assert_eq!(compute_overall_percent("restarting", 0), 100);

        assert_eq!(compute_ratio_percent(0, 0), 0);
        assert_eq!(compute_ratio_percent(500, 1000), 50);
        assert_eq!(compute_ratio_percent(1500, 1000), 100);

        assert_eq!(parse_curl_percent("#### 12.4%\r######## 45.6%"), Some(46));
        assert_eq!(parse_curl_percent("100.0%"), Some(100));
        assert_eq!(parse_curl_percent("no percent here"), None);
    }

    #[test]
    fn fallback_web_redirect_helpers_parse_tag_headers_and_assets() {
        assert_eq!(
            parse_tag_from_release_url("https://github.com/DttHiper/Pagery/releases/tag/v1.3.5"),
            Some("v1.3.5".to_string())
        );
        assert_eq!(
            parse_tag_from_release_url(
                "https://github.com/DttHiper/Pagery/releases/tag/v1.3.5?foo=bar"
            ),
            Some("v1.3.5".to_string())
        );
        assert_eq!(
            parse_tag_from_release_url("https://github.com/DttHiper/Pagery/releases"),
            None
        );

        let headers = "HTTP/2 302 \r\ncontent-length: 0\r\n\r\nHTTP/2 200 \r\nContent-Length: 7456789\r\n";
        assert_eq!(parse_content_length(headers), Some(7_456_789));

        let mac_info = build_fallback_update_info("v1.3.5", "1.3.4", "macos", Some(7_456_789));
        assert!(mac_info.has_update);
        assert_eq!(mac_info.latest_version, "1.3.5");
        assert_eq!(mac_info.asset_name.as_deref(), Some("Pagery.dmg"));
        assert_eq!(
            mac_info.download_url.as_deref(),
            Some("https://github.com/DttHiper/Pagery/releases/download/v1.3.5/Pagery.dmg")
        );
        assert_eq!(mac_info.asset_size, Some(7_456_789));

        let win_info = build_fallback_update_info("v1.3.5", "1.3.4", "windows", None);
        assert_eq!(win_info.asset_name.as_deref(), Some("Pagery-Windows-x64.zip"));
        assert_eq!(
            win_info.download_url.as_deref(),
            Some(
                "https://github.com/DttHiper/Pagery/releases/download/v1.3.5/Pagery-Windows-x64.zip"
            )
        );
    }
}
