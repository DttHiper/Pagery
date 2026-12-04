use crate::commands::files::atomic_write_bytes;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedSignature {
    pub id: String,
    pub name: String,
    pub data_url: String,
    pub created_at: u64,
}

fn signatures_store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    Ok(dir.join("signatures.json"))
}

pub fn load_signatures_from_path(path: &Path) -> Result<Vec<SavedSignature>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read signatures: {e}"))?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse signatures JSON: {e}"))
}

pub fn upsert_signature_at_path(
    path: &Path,
    sig: SavedSignature,
) -> Result<Vec<SavedSignature>, String> {
    let mut items = load_signatures_from_path(path)?;
    if let Some(existing) = items.iter_mut().find(|s| s.id == sig.id) {
        *existing = sig;
    } else {
        items.insert(0, sig);
    }
    let serialized =
        serde_json::to_vec_pretty(&items).map_err(|e| format!("Failed to serialize: {e}"))?;
    atomic_write_bytes(path, &serialized)?;
    Ok(items)
}

pub fn remove_signature_at_path(path: &Path, id: &str) -> Result<Vec<SavedSignature>, String> {
    let mut items = load_signatures_from_path(path)?;
    items.retain(|s| s.id != id);
    let serialized =
        serde_json::to_vec_pretty(&items).map_err(|e| format!("Failed to serialize: {e}"))?;
    atomic_write_bytes(path, &serialized)?;
    Ok(items)
}

/// Lists all locally persisted signatures.
#[tauri::command]
pub fn list_signatures(app: AppHandle) -> Result<Vec<SavedSignature>, String> {
    let path = signatures_store_path(&app)?;
    load_signatures_from_path(&path)
}

/// Saves or updates a signature in local app data storage.
#[tauri::command]
pub fn save_signature(
    app: AppHandle,
    signature: SavedSignature,
) -> Result<Vec<SavedSignature>, String> {
    let path = signatures_store_path(&app)?;
    upsert_signature_at_path(&path, signature)
}

/// Deletes a saved signature by id.
#[tauri::command]
pub fn delete_signature(app: AppHandle, id: String) -> Result<Vec<SavedSignature>, String> {
    let path = signatures_store_path(&app)?;
    remove_signature_at_path(&path, &id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_sig_path(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("pagery_sigs_{label}_{nanos}.json"))
    }

    #[test]
    fn signature_crud_lifecycle() {
        let path = temp_sig_path("crud");
        assert!(load_signatures_from_path(&path)
            .expect("empty load")
            .is_empty());

        let sig1 = SavedSignature {
            id: "sig-1".into(),
            name: "Primary".into(),
            data_url: "data:image/png;base64,AAA=".into(),
            created_at: 1000,
        };
        let sig2 = SavedSignature {
            id: "sig-2".into(),
            name: "Initials".into(),
            data_url: "data:image/png;base64,BBB=".into(),
            created_at: 2000,
        };

        let list = upsert_signature_at_path(&path, sig1.clone()).expect("insert sig1");
        assert_eq!(list.len(), 1);

        let list = upsert_signature_at_path(&path, sig2.clone()).expect("insert sig2");
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, "sig-2");

        let updated = SavedSignature {
            name: "Primary Updated".into(),
            ..sig1
        };
        let list = upsert_signature_at_path(&path, updated).expect("update sig1");
        assert_eq!(list.len(), 2);
        assert_eq!(
            list.iter().find(|s| s.id == "sig-1").unwrap().name,
            "Primary Updated"
        );

        let list = remove_signature_at_path(&path, "sig-1").expect("delete sig1");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "sig-2");

        let _ = fs::remove_file(&path);
    }
}
