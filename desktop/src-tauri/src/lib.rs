// Construct U — Native Tauri v2 App Entry (macOS, Windows, Linux, Android, iOS)
// Copyright 2026 TheAiCollective.art — Apache-2.0 License

#[cfg(target_os = "macos")]
#[tauri::command]
fn setup_default_feq() -> Result<String, String> {
    let cmd = "curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash";
    let script = format!(
        "tell application \"Terminal\"\nactivate\ndo script \"{}\"\nend tell",
        cmd
    );
    std::process::Command::new("osascript")
        .arg("-e")
        .arg(script)
        .spawn()
        .map_err(|e| format!("Could not open Terminal: {}", e))?;
    Ok("desktop-macos".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
fn setup_default_feq() -> Result<String, String> {
    std::process::Command::new("cmd")
        .args([
            "/C",
            "start",
            "powershell",
            "-NoExit",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            "irm https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.ps1 | iex",
        ])
        .spawn()
        .map_err(|e| format!("Could not open PowerShell: {}", e))?;
    Ok("desktop-windows".to_string())
}

#[cfg(target_os = "linux")]
#[tauri::command]
fn setup_default_feq() -> Result<String, String> {
    let cmd = "curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash; echo ''; read -p 'Press Enter to close...'";
    let launched = std::process::Command::new("x-terminal-emulator")
        .args(["-e", "bash", "-lc", cmd])
        .spawn()
        .or_else(|_| {
            std::process::Command::new("gnome-terminal")
                .args(["--", "bash", "-lc", cmd])
                .spawn()
        })
        .or_else(|_| {
            std::process::Command::new("konsole")
                .args(["-e", "bash", "-lc", cmd])
                .spawn()
        })
        .or_else(|_| {
            std::process::Command::new("bash")
                .args([
                    "-lc",
                    "curl -fsSL https://raw.githubusercontent.com/DannyB-bit/construct-u/main/scripts/install.sh | bash",
                ])
                .spawn()
        });
    launched.map_err(|e| format!("Could not launch installer: {}", e))?;
    Ok("desktop-linux".to_string())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command]
fn setup_default_feq() -> Result<String, String> {
    Ok("mobile".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![setup_default_feq])
        .run(tauri::generate_context!())
        .expect("error while running Construct U");
}
