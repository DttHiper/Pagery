mod commands;

use commands::files::{get_file_metadata, read_pdf_file, write_pdf_file};
use commands::ocr::ocr_page_image;
use commands::pdf_edit::strip_pdf_text_regions;
use commands::signatures::{delete_signature, list_signatures, save_signature};
use commands::updater::{check_for_updates, download_and_install_update, open_release_url};
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::Emitter;

const MENU_CHECK_UPDATES_ID: &str = "check_for_updates";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let check_updates_item =
                MenuItemBuilder::with_id(MENU_CHECK_UPDATES_ID, "Check for Updates...")
                    .build(app)?;

            #[cfg(target_os = "macos")]
            let app_menu = SubmenuBuilder::new(app, "Pagery")
                .about(None)
                .separator()
                .item(&check_updates_item)
                .separator()
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .quit()
                .build()?;

            #[cfg(target_os = "macos")]
            let file_menu = SubmenuBuilder::new(app, "File")
                .item(&PredefinedMenuItem::close_window(app, None)?)
                .build()?;

            #[cfg(not(target_os = "macos"))]
            let file_menu = SubmenuBuilder::new(app, "File")
                .item(&check_updates_item)
                .separator()
                .item(&PredefinedMenuItem::quit(app, None)?)
                .build()?;

            let edit_menu = SubmenuBuilder::new(app, "Edit")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()?;

            let window_menu = SubmenuBuilder::new(app, "Window")
                .minimize()
                .item(&PredefinedMenuItem::maximize(app, None)?)
                .separator()
                .close_window()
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
        })
        .on_menu_event(|app, event| {
            if event.id() == MENU_CHECK_UPDATES_ID {
                let _ = app.emit("menu-check-updates", ());
            }
        })
        .invoke_handler(tauri::generate_handler![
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
