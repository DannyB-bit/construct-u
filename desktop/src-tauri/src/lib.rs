// Construct U — Native Tauri v2 App Entry with Embedded FEQ v4.6 C11 Engine
// (macOS, Windows, Linux, Android ARM64, iOS)
// Copyright 2026 TheAiCollective.art — Apache-2.0 License

mod downloader;
mod engine;
mod loop_guard;
mod server;
mod tokenizer;

use downloader::DownloaderState;
use engine::EmbeddedEngine;
use server::AppState;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::Manager;

#[tauri::command]
fn setup_default_feq() -> Result<String, String> {
    Ok("embedded".to_string())
}

#[tauri::command]
fn feq_embedded_status(state: tauri::State<'_, AppState>) -> Result<serde_json::Value, String> {
    Ok(state.status_json())
}

#[tauri::command]
fn feq_start_download(
    model: String,
    tier: Option<String>,
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    state.start_download(&model, tier.as_deref().unwrap_or("nvq2f68"))
}

#[tauri::command]
fn feq_cancel_download(state: tauri::State<'_, AppState>) -> Result<serde_json::Value, String> {
    state.downloader.cancel_active();
    Ok(serde_json::json!({ "ok": true, "cancelled": true }))
}

#[tauri::command]
fn feq_load_model(
    model: String,
    tier: Option<String>,
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    state.load_installed(&model, tier.as_deref().unwrap_or("nvq2f68"))
}

#[tauri::command]
fn feq_delete_model(
    model: String,
    state: tauri::State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    state.delete_model(&model)
}

fn resolve_models_root(app: &tauri::App) -> PathBuf {
    #[cfg(target_os = "android")]
    {
        if let Ok(dir) = app.path().app_data_dir() {
            let p = dir.join("models");
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    #[cfg(not(target_os = "android"))]
    {
        if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
            let p = PathBuf::from(home).join(".cache").join("feq").join("weights");
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    let fallback = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("models");
    let _ = std::fs::create_dir_all(&fallback);
    fallback
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let models_root = resolve_models_root(app);
            let state = AppState {
                engine: EmbeddedEngine::new(),
                downloader: Arc::new(DownloaderState::new()),
                models_root,
            };
            app.manage(state.clone());
            server::spawn_embedded_server(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            setup_default_feq,
            feq_embedded_status,
            feq_start_download,
            feq_cancel_download,
            feq_load_model,
            feq_delete_model
        ])
        .run(tauri::generate_context!())
        .expect("error while running Construct U");
}
