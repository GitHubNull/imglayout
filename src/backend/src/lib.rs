pub mod commands;
pub mod layout;
pub mod model;
pub mod model_stitch;
pub mod presets;
pub mod render;
pub mod units;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            commands::assets::import_assets,
            commands::export::export_layout_cmd,
            commands::presets::list_presets,
            commands::project::save_project,
            commands::project::load_project,
            commands::package::save_project_package,
            commands::package::load_project_package,
            commands::stitch_project::save_stitch_project,
            commands::stitch_project::load_stitch_project,
            commands::stitch_export::stitch_export_image_cmd,
            commands::stitch_export::stitch_export_pdf_cmd,
            commands::stitch_export::stitch_copy_image_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
