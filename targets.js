/* Construct U — Universal OS, Linux Distro & Browser Target Registry (window.ConstructUTargets) */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'cu-studio-os-targets';

  const BUILTIN_TARGETS = [
    // Universal default
    { id: 'universal', name: 'Universal (All OS)', group: 'Core', arch: 'x86_64 / arm64 / wasm32', kernel: 'Multi-OS', pkg: 'Standard toolchains', rustTarget: 'wasm32-unknown-unknown', notes: 'Write portable Rust/C++/React/Node.js targeting Desktop, Mobile, Linux, and Web.' },
    // Major Desktop & Mobile (from 6Bjj1i6oMow)
    { id: 'windows',   name: 'Windows',            group: 'Desktop', arch: 'x86_64 / arm64', kernel: 'Windows NT', pkg: 'winget', rustTarget: 'x86_64-pc-windows-msvc', cppCmd: 'cl /O2 /std:c++20 {file}', notes: 'Win32/WinUI, PowerShell, NTFS, MSVC ABI.' },
    { id: 'macos',     name: 'macOS',              group: 'Desktop', arch: 'arm64 / x86_64', kernel: 'XNU (Darwin)', pkg: 'brew', rustTarget: 'aarch64-apple-darwin', cppCmd: 'clang++ -O3 -std=c++20 {file} -o app', notes: 'Apple Silicon default, POSIX + Cocoa/Metal, notarized .app/.dmg.' },
    { id: 'linux',     name: 'Linux (Generic)',    group: 'Desktop', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt/dnf/pacman', rustTarget: 'x86_64-unknown-linux-gnu', cppCmd: 'g++ -O3 -std=c++20 -pthread {file} -o app', notes: 'POSIX, ELF binaries, systemd/Wayland/X11.' },
    { id: 'android',   name: 'Android',            group: 'Mobile',  arch: 'arm64-v8a / x86_64', kernel: 'Linux (Android)', pkg: 'gradle / sdkmanager', rustTarget: 'aarch64-linux-android', cppCmd: 'aarch64-linux-android26-clang++ -O3 -std=c++20 -fPIC -shared {file} -o libapp.so', reactCmd: 'npx expo run:android --variant release', notes: 'NDK + JNI/Rust FFI, Kotlin/Jetpack Compose, APK/AAB.' },
    { id: 'ios',       name: 'iOS / iPadOS',       group: 'Mobile',  arch: 'arm64', kernel: 'XNU (Darwin)', pkg: 'xcodebuild / spm', rustTarget: 'aarch64-apple-ios', cppCmd: 'xcrun --sdk iphoneos clang++ -O3 -std=c++20 -c {file}', reactCmd: 'npx expo run:ios --configuration Release', notes: 'Requires macOS/Xcode for signing; Swift/UIKit/SwiftUI + static XCFramework.' },
    { id: 'harmonyos', name: 'HarmonyOS',          group: 'Mobile',  arch: 'arm64', kernel: 'Harmony/OpenHarmony', pkg: 'ohpm', rustTarget: 'aarch64-unknown-linux-ohos', notes: 'ArkTS + C++/Rust NAPI native addons via DevEco Studio.' },
    { id: 'kaios',     name: 'KaiOS',              group: 'Mobile',  arch: 'armv7 / arm64', kernel: 'Boot2Gecko (Linux)', pkg: 'web-pkg', rustTarget: 'wasm32-unknown-unknown', notes: 'Gecko-based feature phone OS; HTML/CSS/JS/WASM apps, low RAM.' },
    { id: 'chromeos',  name: 'ChromeOS',           group: 'Desktop', arch: 'x86_64 / arm64', kernel: 'Linux (Crostini)', pkg: 'apt (Crostini)', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'PWA/Web/WASM first-class + Debian Crostini Linux container & Android runtime.' },
    { id: 'steamos',   name: 'SteamOS',            group: 'Desktop', arch: 'x86_64', kernel: 'Linux (Arch immutable)', pkg: 'flatpak / pacman', rustTarget: 'x86_64-unknown-linux-gnu', cppCmd: 'g++ -O3 -std=c++20 {file} -o app', notes: 'Arch-based immutable OS, Gamescope/Wayland, Vulkan/Proton.' },
    { id: 'freebsd',   name: 'FreeBSD',            group: 'Desktop', arch: 'x86_64 / arm64', kernel: 'FreeBSD', pkg: 'pkg', rustTarget: 'x86_64-unknown-freebsd', cppCmd: 'clang++ -O3 -std=c++20 {file} -o app', notes: 'BSD userland, ZFS, jails, kqueue, permissive networking stack.' },
    // Linux Distros (from DB5mk6bQt9A)
    { id: 'ubuntu',    name: 'Ubuntu',             group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt / snap', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Debian-based mainstream LTS, wide cloud/desktop support.' },
    { id: 'debian',    name: 'Debian / Pi OS',     group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt', rustTarget: 'aarch64-unknown-linux-gnu', notes: 'Ultra-stable upstream base; covers Raspberry Pi OS (arm64).' },
    { id: 'mint',      name: 'Linux Mint',         group: 'Linux Distro', arch: 'x86_64', kernel: 'Linux', pkg: 'apt / flatpak', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Ubuntu/Debian-based desktop-first distribution.' },
    { id: 'fedora',    name: 'Fedora',             group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'dnf / flatpak', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Upstream RHEL family, SELinux enforcing, modern toolchains.' },
    { id: 'arch',      name: 'Arch Linux',         group: 'Linux Distro', arch: 'x86_64', kernel: 'Linux (rolling)', pkg: 'pacman / aur', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Rolling release, minimal base, latest Rust/C++/kernel.' },
    { id: 'kali',      name: 'Kali Linux',         group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Debian-based defensive auditing & security testing distro.' },
    { id: 'opensuse',  name: 'openSUSE',           group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'zypper', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Leap (stable) / Tumbleweed (rolling), Btrfs snapshots, YaST.' },
    { id: 'popos',     name: 'Pop!_OS',            group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt / flatpak', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Developer/GPU workstation distro by System76 (COSMIC/Rust).' },
    { id: 'manjaro',   name: 'Manjaro',            group: 'Linux Distro', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'pacman / pamac', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Arch-based user-friendly rolling distro.' },
    { id: 'mxlinux',   name: 'MX Linux',           group: 'Linux Distro', arch: 'x86_64 / x86', kernel: 'Linux', pkg: 'apt', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'Lightweight Debian-stable distro (SysVinit/systemd optional).' },
    // Privacy, Alt & Historical OS (from AMshw6DIIms)
    { id: 'tails',     name: 'Tails OS',           group: 'Privacy / Alt', arch: 'x86_64', kernel: 'Linux (Debian amnesic)', pkg: 'apt (live)', rustTarget: 'x86_64-unknown-linux-musl', notes: 'Amnesic live OS routing all traffic via Tor; build static musl binaries.' },
    { id: 'reactos',   name: 'ReactOS',            group: 'Privacy / Alt', arch: 'x86 / x86_64', kernel: 'NT-compatible', pkg: 'rapps', rustTarget: 'i686-pc-windows-gnu', notes: 'Open-source Windows NT ABI compatible OS; avoid modern-only Win11 APIs.' },
    { id: 'kylin',     name: 'Kylin OS',           group: 'Privacy / Alt', arch: 'x86_64 / arm64', kernel: 'Linux', pkg: 'apt', rustTarget: 'aarch64-unknown-linux-gnu', notes: 'Ubuntu/Debian-derived Linux OS (Kylin/openKylin).' },
    { id: 'pearos',    name: 'Pear OS',            group: 'Privacy / Alt', arch: 'x86_64', kernel: 'Linux (Debian/Ubuntu)', pkg: 'apt', rustTarget: 'x86_64-unknown-linux-gnu', notes: 'macOS-styled Linux desktop; standard POSIX Linux builds.' },
    { id: 'netware',   name: 'NetWare (Legacy)',   group: 'Legacy', arch: 'x86', kernel: 'NetWare', pkg: 'legacy', rustTarget: 'none', notes: 'Historical Novell network OS (reference/archive only).' },
    // Web, Edge, Containers & Embedded
    { id: 'web-wasm',  name: 'Web / WASM',         group: 'Web / Edge', arch: 'wasm32', kernel: 'Browser Sandbox', pkg: 'npm / wasm-pack', rustTarget: 'wasm32-unknown-unknown', reactCmd: 'npm run build', notes: 'Runs across Blink, Gecko, and WebKit browsers.' },
    { id: 'docker',    name: 'Docker / Linux Musl', group: 'Web / Edge', arch: 'x86_64 / arm64', kernel: 'Linux container', pkg: 'apk / docker', rustTarget: 'x86_64-unknown-linux-musl', notes: 'Minimal static musl binary for Alpine/scratch OCI containers.' },
    { id: 'embedded',  name: 'Embedded / RTOS',    group: 'Web / Edge', arch: 'ARM Cortex-M / RISC-V', kernel: 'Bare-metal / FreeRTOS', pkg: 'cargo-embed / pio', rustTarget: 'thumbv7em-none-eabihf', notes: 'no_std Rust, C/C++, ESP32/STM32/RP2040.' }
  ];

  // All Web Browsers from thAB5EkEdW4 & zF-4OO5p_Yg
  const BROWSERS = [
    { name: 'Google Chrome',       engine: 'Blink / V8',       tier: 'Mainstream', notes: 'WebGPU, full WASM, Service Workers.' },
    { name: 'Microsoft Edge',      engine: 'Blink / V8',       tier: 'Mainstream', notes: 'Chromium parity + Windows integration.' },
    { name: 'Safari',              engine: 'WebKit / JSC',     tier: 'Mainstream', notes: 'iOS/macOS baseline; test viewport, audio & WebGPU quirks.' },
    { name: 'Mozilla Firefox',     engine: 'Gecko / SpiderMonkey', tier: 'Mainstream', notes: 'Test CSS backdrop, scrollbar & WASM threads.' },
    { name: 'Brave Browser',       engine: 'Blink / V8',       tier: 'Privacy',    notes: 'Shields block third-party trackers & fingerprinting APIs.' },
    { name: 'Tor Browser',         engine: 'Gecko (Hardened)', tier: 'Privacy',    notes: 'Strict letterboxing, JS modes, zero telemetry.' },
    { name: 'LibreWolf',           engine: 'Gecko (Hardened)', tier: 'Privacy',    notes: 'Privacy-hardened Firefox; ResistFingerprinting on.' },
    { name: 'DuckDuckGo Browser',  engine: 'OS WebView',       tier: 'Privacy',    notes: 'Uses WebKit on iOS/macOS, WebView2/Chromium on Win/Android.' },
    { name: 'Opera / Opera GX',    engine: 'Blink / V8',       tier: 'Mainstream', notes: 'Chromium-compatible + sidebar/gaming features.' },
    { name: 'Vivaldi',             engine: 'Blink / V8',       tier: 'Power User', notes: 'Chromium-compatible; custom tab tiling.' },
    { name: 'Arc Browser',         engine: 'Blink / V8',       tier: 'Power User', notes: 'Chromium-based vertical-tab browser.' },
    { name: 'Zen Browser',         engine: 'Gecko',            tier: 'Power User', notes: 'Firefox-based vertical tabs & workspaces.' },
    { name: 'Orion (Kagi)',        engine: 'WebKit',           tier: 'Privacy',    notes: 'macOS/iOS native WebKit with extension support.' },
    { name: 'Samsung Internet',    engine: 'Blink / V8',       tier: 'Mobile',     notes: 'Android Chromium engine; test forced dark mode.' },
    { name: 'Waterfox',            engine: 'Gecko',            tier: 'Privacy',    notes: 'Firefox fork removing telemetry.' },
    { name: 'Pale Moon',           engine: 'Goanna (Gecko fork)', tier: 'Legacy',  notes: 'Conservative ES support; avoid cutting-edge APIs.' },
    { name: 'Chromium',            engine: 'Blink / V8',       tier: 'Open Base',  notes: 'Upstream open-source base for Blink browsers.' },
    { name: 'Ecosia',              engine: 'Blink / V8',       tier: 'Eco',        notes: 'Chromium-based privacy/eco browser.' },
    { name: 'Helium',              engine: 'Blink / V8',       tier: 'Minimal',    notes: 'Lightweight Chromium-based browser.' },
    { name: 'Comodo Dragon',       engine: 'Blink / V8',       tier: 'Security',   notes: 'Security-focused Chromium build.' },
    { name: 'Yandex Browser',      engine: 'Blink / V8',       tier: 'Regional',   notes: 'Chromium-based regional browser.' },
    { name: 'UC Browser',          engine: 'Blink / U4',       tier: 'Mobile',     notes: 'Mobile compression proxy; test low-bandwidth.' },
    { name: 'Min',                 engine: 'Electron / Blink', tier: 'Minimal',    notes: 'Keyboard-driven Electron minimal browser.' },
    { name: 'Internet Explorer',   engine: 'Trident',          tier: 'Deprecated', notes: 'Historical only (no ES modules/CSS vars).' },
    { name: 'Netscape Navigator',  engine: 'Gecko (Historic)', tier: 'Deprecated', notes: 'Historical origin of JS & Firefox.' },
    { name: 'ChatGPT Atlas',       engine: 'Chromium-class',   tier: 'AI Browser', notes: 'Modern AI-assisted browser mention.' }
  ];

  const listeners = new Set();
  let customTargets = loadCustom();

  function loadCustom() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((t) => t && t.id && t.name) : [];
    } catch { return []; }
  }

  function saveCustom() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(customTargets)); }
    catch (err) { console.warn('ConstructUTargets save failed:', err); }
  }

  function emit() {
    listeners.forEach((fn) => {
      try { fn(list()); } catch (err) { console.error('ConstructUTargets listener error:', err); }
    });
  }

  function list() {
    const map = new Map();
    BUILTIN_TARGETS.forEach((t) => map.set(t.id, { ...t, custom: false }));
    customTargets.forEach((t) => map.set(t.id, { ...t, custom: true }));
    return Array.from(map.values());
  }

  function get(id) {
    return list().find((t) => t.id === String(id || '').toLowerCase()) || list()[0];
  }

  function register(input) {
    if (!input || typeof input !== 'object') throw new Error('OS target must be an object.');
    const id = String(input.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!id) throw new Error('Target id required (letters/digits/-/_).');
    const name = String(input.name || '').trim();
    if (!name) throw new Error('Target name required.');
    const target = {
      id,
      name,
      group: String(input.group || 'Custom').trim(),
      arch: String(input.arch || 'unknown').trim(),
      kernel: String(input.kernel || 'custom').trim(),
      pkg: String(input.pkg || 'custom').trim(),
      rustTarget: String(input.rustTarget || '').trim(),
      notes: String(input.notes || '').trim(),
      custom: true
    };
    customTargets = customTargets.filter((t) => t.id !== id);
    customTargets.push(target);
    saveCustom();
    emit();
    return target;
  }

  function remove(id) {
    const before = customTargets.length;
    customTargets = customTargets.filter((t) => t.id !== String(id || '').toLowerCase());
    if (customTargets.length === before) return false;
    saveCustom();
    emit();
    return true;
  }

  function buildHint(targetId, langId, filename) {
    const t = get(targetId);
    const f = filename || 'main';
    if (langId === 'rs') {
      if (t.id === 'android') return `cargo ndk -t arm64-v8a build --release`;
      if (t.id === 'web-wasm' || t.id === 'universal') return `cargo build --release --target wasm32-unknown-unknown`;
      if (t.rustTarget && t.rustTarget !== 'none') return `rustup target add ${t.rustTarget} && cargo build --release --target ${t.rustTarget}`;
      return `No native Rust target for ${t.name}`;
    }
    if (langId === 'cpp') return (t.cppCmd || `clang++ -O3 -std=c++20 {file} -o app`).replace('{file}', f);
    if (langId === 'c') return (t.cppCmd || `clang -O3 {file} -o app`).replace(/clang\+\+|g\+\+/g, 'clang').replace(/-std=c\+\+20\s*/g, '').replace('{file}', f);
    if (langId === 'react') return t.reactCmd || `npm run build  # Vite/Next/React Native for ${t.name}`;
    if (langId === 'js') return t.id === 'web-wasm' ? `Serve ESM bundle across Blink/Gecko/WebKit` : `node ${f}  # Node.js on ${t.name}`;
    if (langId === 'ts') return `npx tsc ${f} && node ${f.replace(/\.ts$/, '.js')}`;
    if (langId === 'go') {
      const goos = t.id === 'windows' ? 'windows' : t.id === 'macos' || t.id === 'ios' ? 'darwin' : t.id === 'freebsd' ? 'freebsd' : 'linux';
      const goarch = /arm64|aarch64/.test(t.arch) ? 'arm64' : 'amd64';
      return `GOOS=${goos} GOARCH=${goarch} go build -o app ${f}`;
    }
    if (langId === 'swift') return t.id === 'ios' ? `xcodebuild -scheme App -sdk iphoneos build` : `swiftc -O ${f} -o app`;
    if (langId === 'kt') return t.id === 'android' ? `./gradlew assembleRelease` : `kotlinc ${f} -include-runtime -d app.jar`;
    if (langId === 'html' || langId === 'css') return `Click Run for live sandboxed preview (${t.name})`;
    if (langId === 'py') return `python3 ${f}  # least-used fallback`;
    return `${t.pkg} — ${t.notes || t.name}`;
  }

  const api = {
    version: '1.0.0',
    builtinCount: BUILTIN_TARGETS.length,
    browserCount: BROWSERS.length,
    list, get, register, remove, buildHint,
    listBrowsers: () => BROWSERS.map((b) => ({ ...b })),
    resetCustom: () => { customTargets = []; saveCustom(); emit(); },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructUTargets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
