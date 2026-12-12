mod commands;

use commands::files::{get_file_metadata, read_pdf_file, write_pdf_file};
use commands::ocr::ocr_page_image;
use commands::pdf_edit::strip_pdf_text_regions;
use commands::signatures::{delete_signature, list_signatures, save_signature};
use commands::updater::{check_for_updates, download_and_install_update, open_release_url};
use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::Emitter;

const MENU_CHECK_UPDATES_ID: &str = "check_for_updates";

#[derive(serde::Deserialize)]
struct MenuLabels {
    file: String,
    edit: String,
    window: String,
    updates: String,
    close: String,
    quit: String,
    undo: String,
    redo: String,
    cut: String,
    copy: String,
    paste: String,
    select_all: String,
    minimize: String,
    maximize: String,
    #[cfg(target_os = "macos")]
    about: String,
    #[cfg(target_os = "macos")]
    services: String,
    #[cfg(target_os = "macos")]
    hide: String,
    #[cfg(target_os = "macos")]
    hide_others: String,
    #[cfg(target_os = "macos")]
    show_all: String,
}

#[tauri::command]
fn set_menu_language(app: tauri::AppHandle, labels: MenuLabels) -> Result<(), String> {
    install_menu(&app, labels).map_err(|err| err.to_string())
}

fn install_menu(app: &tauri::AppHandle, labels: MenuLabels) -> tauri::Result<()> {
    let check_updates_item =
        MenuItemBuilder::with_id(MENU_CHECK_UPDATES_ID, labels.updates).build(app)?;

    #[cfg(target_os = "macos")]
    let app_menu = SubmenuBuilder::new(app, "Pagery")
        .about_with_text(labels.about, None)
        .separator()
        .item(&check_updates_item)
        .separator()
        .services_with_text(labels.services)
        .separator()
        .hide_with_text(labels.hide)
        .hide_others_with_text(labels.hide_others)
        .show_all_with_text(labels.show_all)
        .separator()
        .quit_with_text(labels.quit)
        .build()?;

    #[cfg(target_os = "macos")]
    let file_menu = SubmenuBuilder::new(app, labels.file)
        .close_window_with_text(&labels.close)
        .build()?;

    #[cfg(not(target_os = "macos"))]
    let file_menu = SubmenuBuilder::new(app, labels.file)
        .item(&check_updates_item)
        .separator()
        .quit_with_text(labels.quit)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, labels.edit)
        .undo_with_text(labels.undo)
        .redo_with_text(labels.redo)
        .separator()
        .cut_with_text(labels.cut)
        .copy_with_text(labels.copy)
        .paste_with_text(labels.paste)
        .select_all_with_text(labels.select_all)
        .build()?;

    let window_menu = SubmenuBuilder::new(app, labels.window)
        .minimize_with_text(labels.minimize)
        .maximize_with_text(labels.maximize)
        .separator()
        .close_window_with_text(labels.close)
        .build()?;

    #[cfg(target_os = "macos")]
    let menu = MenuBuilder::new(app)
        .items(&[&app_menu, &file_menu, &edit_menu, &window_menu])
        .build()?;

    #[cfg(not(target_os = "macos"))]
    let menu = MenuBuilder::new(app)
        .items(&[&file_menu, &edit_menu, &window_menu])
        .build()?;

    app.set_menu(menu)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .on_menu_event(|app, event| {
            if event.id() == MENU_CHECK_UPDATES_ID {
                let _ = app.emit("menu-check-updates", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_menu_language,
            read_pdf_file,
            write_pdf_file,
            get_file_metadata,
            list_signatures,
            save_signature,
            delete_signature,
            check_for_updates,
            download_and_install_update,
            open_release_url,
            strip_pdf_text_regions,
            ocr_page_image
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pagery");
}

#[cfg(test)]
mod tests {
    use super::MenuLabels;

    #[test]
    fn both_locales_supply_native_menu_labels() {
        for json in [
            include_str!("../../src/i18n/en.json"),
            include_str!("../../src/i18n/tr.json"),
        ] {
            let locale: serde_json::Value = serde_json::from_str(json).unwrap();
            let labels: MenuLabels = serde_json::from_value(locale["nativeMenu"].clone()).unwrap();
            assert!(!labels.updates.is_empty());
        }
    }
}
