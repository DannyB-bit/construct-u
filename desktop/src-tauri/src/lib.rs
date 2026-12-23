// Construct U — Native Tauri v2 App Entry (macOS, Windows, Linux, Android, iOS)
// Copyright 2026 TheAiCollective.art — Apache-2.0 License

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Construct U");
}
