# Construct U Native App Wrapper (Tauri v2 — Desktop & Mobile)

Builds tiny, zero-Electron-bloat native installers (`~10 MB`, `~30 MB` RAM) directly from the Construct U studio UI for **macOS (`.dmg`), Windows (`.msi`/`.exe`), Linux (`.AppImage`/`.deb`), Android (`.apk`/`.aab`), and iOS/iPadOS (`.ipa`)**.

## Prerequisites
- Rust (`rustup`) + Tauri CLI (`cargo install tauri-cli --version "^2"`)
- For Android: Android SDK + NDK (`cargo tauri android init`)
- For iOS/iPadOS: Xcode on macOS (`cargo tauri ios init`)

## Build Commands (run from `desktop/`)

```bash
# Desktop (macOS .dmg / Windows .msi / Linux .AppImage)
cargo tauri build

# Android Phone & Tablet (.apk / .aab)
cargo tauri android init
cargo tauri android build

# iOS & iPadOS (.ipa)
cargo tauri ios init
cargo tauri ios build
```

> **Note:** On mobile/tablet devices, Construct U also installs instantly with **zero build tools** as an offline-capable **PWA** (open in Safari/Chrome → *Add to Home Screen* / *Install App*).
