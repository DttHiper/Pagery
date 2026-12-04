use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct FileMetadata {
    pub name: String,
    pub path: String,
    pub size: u64,
}

/// Validates that a byte slice looks like a non-empty PDF document by checking
/// for the `%PDF-` signature within the first 1024 bytes.
pub fn validate_pdf_bytes(bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("ERR_EMPTY_FILE: PDF file is empty".to_string());
    }
    let inspect_len = bytes.len().min(1024);
    let header_slice = &bytes[..inspect_len];
    let has_pdf_magic = header_slice.windows(5).any(|w| w == b"%PDF-");
    if !has_pdf_magic {
        return Err("ERR_INVALID_PDF: Missing %PDF- header".to_string());
    }
    Ok(())
}

/// Atomically writes `data` to `path` via a unique sibling temporary file
/// followed by `fs::rename`, cleaning up the temp file if writing fails.
pub fn atomic_write_bytes(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {e}"))?;
        }
    }

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("output.pdf");
    let tmp_name = format!(".{file_name}.{pid}.{nanos}.tmp");
    let tmp_path: PathBuf = match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(tmp_name),
        _ => PathBuf::from(tmp_name),
    };

    let write_result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp_path)?;
        file.write_all(data)?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to write temporary PDF file: {err}"));
    }

    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to finalize PDF file: {err}"));
    }

    Ok(())
}

/// Reads and validates a local PDF file.
#[tauri::command]
pub fn read_pdf_file(path: String) -> Result<Vec<u8>, String> {
    let bytes = fs::read(&path).map_err(|e| format!("ERR_READ_FAILED: {e}"))?;
    validate_pdf_bytes(&bytes)?;
    Ok(bytes)
}

/// Writes PDF bytes to disk atomically.
#[tauri::command]
pub fn write_pdf_file(path: String, data: Vec<u8>) -> Result<(), String> {
    validate_pdf_bytes(&data)?;
    atomic_write_bytes(Path::new(&path), &data)
}

/// Returns basic file metadata for a local path.
#[tauri::command]
pub fn get_file_metadata(path: String) -> Result<FileMetadata, String> {
    let p = Path::new(&path);
    let meta = fs::metadata(p).map_err(|e| format!("ERR_STAT_FAILED: {e}"))?;
    let name = p
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();
    Ok(FileMetadata {
        name,
        path,
        size: meta.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file_path(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("pagery_test_{label}_{nanos}.pdf"))
    }

    #[test]
    fn validate_pdf_bytes_accepts_valid_header() {
        assert!(validate_pdf_bytes(b"%PDF-1.7\n1 0 obj\n").is_ok());
        assert!(validate_pdf_bytes(b"\xef\xbb\xbf%PDF-1.4\n").is_ok());
    }

    #[test]
    fn validate_pdf_bytes_rejects_empty_and_non_pdf() {
        let empty = validate_pdf_bytes(b"");
        assert!(empty.is_err());
        assert!(empty.unwrap_err().contains("ERR_EMPTY_FILE"));

        let invalid = validate_pdf_bytes(b"<html>not a pdf</html>");
        assert!(invalid.is_err());
        assert!(invalid.unwrap_err().contains("ERR_INVALID_PDF"));
    }

    #[test]
    fn atomic_write_and_read_roundtrip() {
        let path = temp_file_path("roundtrip");
        let payload = b"%PDF-1.7\n%%EOF\n".to_vec();

        atomic_write_bytes(&path, &payload).expect("atomic write should succeed");
        let read_back = read_pdf_file(path.to_string_lossy().to_string())
            .expect("read_pdf_file should succeed");
        assert_eq!(read_back, payload);

        let meta = get_file_metadata(path.to_string_lossy().to_string())
            .expect("get_file_metadata should succeed");
        assert_eq!(meta.size, payload.len() as u64);

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn write_pdf_file_rejects_invalid_bytes() {
        let path = temp_file_path("invalid_write");
        let res = write_pdf_file(path.to_string_lossy().to_string(), b"not-a-pdf".to_vec());
        assert!(res.is_err());
        assert!(!path.exists());
    }
}
