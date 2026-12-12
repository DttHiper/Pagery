use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use std::ffi::CStr;
#[cfg(target_os = "macos")]
use std::os::raw::c_char;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OcrTextBox {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const JPEG_MAGIC: &[u8; 3] = &[0xFF, 0xD8, 0xFF];

fn detect_image_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= PNG_MAGIC.len() && &bytes[..PNG_MAGIC.len()] == PNG_MAGIC {
        return Some("png");
    }
    if bytes.len() >= JPEG_MAGIC.len() && &bytes[..JPEG_MAGIC.len()] == JPEG_MAGIC {
        return Some("jpg");
    }
    None
}

/// Parses OCR JSON output and normalizes/clamps boxes into valid `[0, 1]` bounds.
pub fn parse_ocr_json(raw: &str) -> Result<Vec<OcrTextBox>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let items: Vec<OcrTextBox> =
        serde_json::from_str(trimmed).map_err(|e| format!("Failed to parse OCR JSON: {e}"))?;

    let mut out = Vec::with_capacity(items.len());
    for item in items {
        let text = item.text.trim().to_string();
        if text.is_empty() {
            continue;
        }
        if !item.x.is_finite()
            || !item.y.is_finite()
            || !item.width.is_finite()
            || !item.height.is_finite()
            || item.width <= 0.0
            || item.height <= 0.0
        {
            continue;
        }
        let x = item.x.clamp(0.0, 1.0);
        let y = item.y.clamp(0.0, 1.0);
        let width = item.width.min(1.0 - x);
        let height = item.height.min(1.0 - y);
        if width <= 0.0 || height <= 0.0 {
            continue;
        }
        out.push(OcrTextBox {
            text,
            x,
            y,
            width,
            height,
        });
    }
    Ok(out)
}

#[cfg(target_os = "macos")]
extern "C" {
    fn pagery_ocr_macos_png(png_bytes: *const u8, len: usize) -> *mut c_char;
    fn pagery_ocr_free_string(ptr: *mut c_char);
}

#[cfg(target_os = "windows")]
const WINDOWS_OCR_PS_SCRIPT: &str = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$imgPath = $env:PAGERY_OCR_IMG
if (-not $imgPath -or -not (Test-Path -LiteralPath $imgPath)) {
  Write-Output '[]'
  exit 0
}
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($op, $resultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}

$file = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imgPath)) ([Windows.Storage.StorageFile])
$stream = Await-WinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$stream.Dispose()

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) {
  $enLang = [Windows.Globalization.Language]::new('en')
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($enLang)
}
if ($null -eq $engine) {
  Write-Output '[]'
  exit 0
}

$ocrResult = Await-WinRT ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$pw = [double]$bitmap.PixelWidth
$ph = [double]$bitmap.PixelHeight
$bitmap.Dispose()
if ($pw -le 0 -or $ph -le 0) {
  Write-Output '[]'
  exit 0
}

$items = @()
foreach ($line in $ocrResult.Lines) {
  $txt = $line.Text.Trim()
  if (-not $txt) { continue }
  $minX = [double]::PositiveInfinity
  $minY = [double]::PositiveInfinity
  $maxX = [double]::NegativeInfinity
  $maxY = [double]::NegativeInfinity
  foreach ($w in $line.Words) {
    $r = $w.BoundingRect
    if ($r.X -lt $minX) { $minX = $r.X }
    if ($r.Y -lt $minY) { $minY = $r.Y }
    if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
    if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
  }
  if ($maxX -gt $minX -and $maxY -gt $minY) {
    $items += [PSCustomObject]@{
      text = $txt
      x = $minX / $pw
      y = $minY / $ph
      width = ($maxX - $minX) / $pw
      height = ($maxY - $minY) / $ph
    }
  }
}

if ($items.Count -eq 0) {
  Write-Output '[]'
} elseif ($items.Count -eq 1) {
  Write-Output ('[' + ($items[0] | ConvertTo-Json -Compress) + ']')
} else {
  Write-Output ($items | ConvertTo-Json -Compress)
}
"#;

/// Executes 100% local, offline OS-native OCR on a PNG or JPEG image buffer.
pub fn run_os_ocr_on_png(image_bytes: &[u8]) -> Result<Vec<OcrTextBox>, String> {
    let ext = detect_image_ext(image_bytes)
        .ok_or_else(|| "ERR_INVALID_IMAGE: Expected PNG or JPEG image bytes for OCR".to_string())?;
    let _ = ext;

    #[cfg(target_os = "macos")]
    {
        let raw_ptr = unsafe { pagery_ocr_macos_png(image_bytes.as_ptr(), image_bytes.len()) };
        if raw_ptr.is_null() {
            return Err("macOS Vision OCR failed to process image".to_string());
        }
        let json_str = unsafe {
            let s = CStr::from_ptr(raw_ptr).to_string_lossy().into_owned();
            pagery_ocr_free_string(raw_ptr);
            s
        };
        parse_ocr_json(&json_str)
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        use std::time::{SystemTime, UNIX_EPOCH};

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let pid = std::process::id();
        let tmp_path = std::env::temp_dir().join(format!("pagery_ocr_{pid}_{nanos}.{ext}"));
        std::fs::write(&tmp_path, image_bytes)
            .map_err(|e| format!("Failed to stage image for Windows OCR: {e}"))?;

        let output_res = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                WINDOWS_OCR_PS_SCRIPT,
            ])
            .env("PAGERY_OCR_IMG", &tmp_path)
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        let _ = std::fs::remove_file(&tmp_path);

        let output = output_res.map_err(|e| format!("Failed to invoke Windows OCR: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Windows OCR failed: {}", stderr.trim()));
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        parse_ocr_json(&stdout)
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Ok(Vec::new())
    }
}

/// Tauri command to run local offline OS OCR on a rendered PDF page image.
/// Accepts raw binary IPC payloads (`Uint8Array`) for zero-copy speed, with
/// JSON fallback for backwards compatibility.
#[tauri::command]
pub async fn ocr_page_image(request: tauri::ipc::Request<'_>) -> Result<Vec<OcrTextBox>, String> {
    let image_bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(val) => {
            let arr = val
                .get("imageBytes")
                .or_else(|| val.get("pngBytes"))
                .and_then(|v| v.as_array())
                .ok_or_else(|| "ERR_INVALID_IMAGE: Missing image payload".to_string())?;
            arr.iter()
                .filter_map(|n| n.as_u64().map(|b| b as u8))
                .collect()
        }
    };

    tauri::async_runtime::spawn_blocking(move || run_os_ocr_on_png(&image_bytes))
        .await
        .map_err(|e| format!("OCR task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_ocr_json_filters_invalid_and_clamps_bounds() {
        let raw = r#"[
            {"text": "  Hello World  ", "x": 0.1, "y": 0.2, "width": 0.3, "height": 0.05},
            {"text": "   ", "x": 0.1, "y": 0.2, "width": 0.3, "height": 0.05},
            {"text": "ZeroBox", "x": 0.1, "y": 0.2, "width": 0.0, "height": 0.05},
            {"text": "Clamped", "x": -0.05, "y": 0.95, "width": 0.5, "height": 0.2}
        ]"#;

        let parsed = parse_ocr_json(raw).expect("valid JSON should parse");
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].text, "Hello World");
        assert!((parsed[0].x - 0.1).abs() < 1e-9);
        assert_eq!(parsed[1].text, "Clamped");
        assert!((parsed[1].x - 0.0).abs() < 1e-9);
        assert!((parsed[1].y - 0.95).abs() < 1e-9);
        assert!((parsed[1].height - 0.05).abs() < 1e-9);
    }

    #[test]
    fn rejects_non_image_bytes_and_detects_png_and_jpeg() {
        let err = run_os_ocr_on_png(b"not-an-image").unwrap_err();
        assert!(err.contains("ERR_INVALID_IMAGE"));
        assert_eq!(detect_image_ext(b"\x89PNG\r\n\x1a\n1234"), Some("png"));
        assert_eq!(detect_image_ext(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
        assert_eq!(detect_image_ext(b"GIF89a"), None);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_vision_handles_valid_blank_png() {
        // Minimal valid 1x1 white PNG (tests tiny-image guard)
        const WHITE_1X1_PNG: &[u8] = &[
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00,
            0x00, 0x90, 0x77, 0x53, 0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41, 0x54, 0x08,
            0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00, 0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xDD, 0x8D,
            0xB0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
        ];
        let boxes = run_os_ocr_on_png(WHITE_1X1_PNG).expect("Vision OCR should handle tiny PNG");
        assert!(boxes.is_empty());

        // Valid 64x64 solid white PNG (exercises real VNRecognizeTextRequest pipeline)
        const WHITE_64X64_PNG: &[u8] = &[
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x40, 0x00, 0x00, 0x00, 0x40, 0x08, 0x02, 0x00, 0x00,
            0x00, 0x25, 0x0B, 0xE6, 0x89, 0x00, 0x00, 0x00, 0x27, 0x49, 0x44, 0x41, 0x54, 0x78,
            0x9C, 0xED, 0xC1, 0x01, 0x0D, 0x00, 0x00, 0x00, 0xC2, 0xA0, 0xF7, 0x4F, 0x6D, 0x0E,
            0x37, 0xA0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0xBE, 0x0D, 0x21, 0x00, 0x00, 0x01, 0x9A, 0x60, 0xE1, 0xD5, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
        ];
        let boxes64 =
            run_os_ocr_on_png(WHITE_64X64_PNG).expect("Vision OCR should succeed on 64x64 PNG");
        assert!(boxes64.is_empty());
    }
}
