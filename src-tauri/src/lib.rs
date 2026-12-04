/// Shared entry point for every target: the desktop binary in `main.rs` and the
/// Android/iOS shells both call this.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Tosh3");
}
