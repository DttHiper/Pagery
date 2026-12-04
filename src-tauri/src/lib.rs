mod commands;

use commands::files::{get_file_metadata, read_pdf_file, write_pdf_file};
use commands::signatures::{delete_signature, list_signatures, save_signature};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            read_pdf_file,
            write_pdf_file,
            get_file_metadata,
            list_signatures,
            save_signature,
            delete_signature
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pagery");
}
