#!/usr/bin/env python3
"""Cross-platform Desktop App Icon installer for Construct U + FEQ v4.7.5.

Uses the official Construct U Signature crest logo on all desktop OSes:
  - macOS:   ~/Applications/Construct U.app + ~/Desktop/Construct U.app (Retina .icns)
  - Windows: Desktop & Start Menu Construct U.lnk (embedded 256x256 PNG .ico)
  - Linux / FreeBSD / SteamOS / Pi: ~/.local/share/applications/construct-u.desktop
                                    + ~/Desktop/Construct U.desktop + hicolor PNG icons

Zero external dependencies (pure Python stdlib).
"""
from __future__ import annotations

import argparse
import os
import platform
import plistlib
import shlex
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

APP_NAME = "Construct U"
BUNDLE_ID = "art.theaicollective.construct-u"
STUDIO_DIR = Path(__file__).resolve().parent.parent


def _pick_logo(studio_dir: Path, size: int) -> Path:
    candidates = [
        studio_dir / f"construct-u-collective-signature-{size}.png",
        studio_dir / f"construct-u-favicon-{size}.png",
        studio_dir / "construct-u-collective-signature-1024.png",
        studio_dir / "construct-u-favicon-1024.png",
        studio_dir / "construct-u-icon-512.png",
    ]
    for path in candidates:
        if path.is_file():
            return path
    raise FileNotFoundError(f"Could not find Construct U logo PNG in {studio_dir}")


def build_ico_from_png(png_path: Path, out_ico_path: Path) -> Path:
    """Wrap a PNG image in a standards-compliant Windows .ico container (Vista+)."""
    png_bytes = png_path.read_bytes()
    if len(png_bytes) < 24 or png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Input is not a valid PNG file: {png_path}")
    width, height = struct.unpack(">II", png_bytes[16:24])
    ico_w = 0 if width >= 256 else width
    ico_h = 0 if height >= 256 else height
    header = struct.pack("<HHH", 0, 1, 1)  # reserved=0, type=1 (icon), count=1
    entry = struct.pack(
        "<BBBBHHII",
        ico_w,
        ico_h,
        0,  # color count
        0,  # reserved
        1,  # planes
        32,  # bpp
        len(png_bytes),
        6 + 16,  # byte offset of PNG payload
    )
    out_ico_path.parent.mkdir(parents=True, exist_ok=True)
    out_ico_path.write_bytes(header + entry + png_bytes)
    return out_ico_path


def build_icns_from_png(png_1024_path: Path, out_icns_path: Path) -> Path:
    """Generate a full Retina multi-resolution macOS .icns using built-in sips + iconutil."""
    sips = shutil.which("sips")
    iconutil = shutil.which("iconutil")
    if not sips or not iconutil:
        raise RuntimeError("macOS sips and iconutil are required to build .icns")

    with tempfile.TemporaryDirectory(prefix="cu_iconset_") as tmp:
        iconset = Path(tmp) / "ConstructU.iconset"
        iconset.mkdir()
        sizes = [
            ("icon_16x16.png", 16),
            ("icon_16x16@2x.png", 32),
            ("icon_32x32.png", 32),
            ("icon_32x32@2x.png", 64),
            ("icon_128x128.png", 128),
            ("icon_128x128@2x.png", 256),
            ("icon_256x256.png", 256),
            ("icon_256x256@2x.png", 512),
            ("icon_512x512.png", 512),
            ("icon_512x512@2x.png", 1024),
        ]
        for filename, px in sizes:
            dest = iconset / filename
            subprocess.run(
                [sips, "-z", str(px), str(px), str(png_1024_path), "--out", str(dest)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        out_icns_path.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [iconutil, "-c", "icns", str(iconset), "-o", str(out_icns_path)],
            check=True,
        )
    return out_icns_path


def _install_macos(mode: str, weights_dir: str | None, create_desktop: bool) -> list[Path]:
    home = Path.home()
    logo_1024 = _pick_logo(STUDIO_DIR, 1024)
    apps_dir = home / "Applications"
    apps_dir.mkdir(parents=True, exist_ok=True)
    app_bundle = apps_dir / f"{APP_NAME}.app"
    if app_bundle.exists():
        shutil.rmtree(app_bundle)

    macos_dir = app_bundle / "Contents" / "MacOS"
    res_dir = app_bundle / "Contents" / "Resources"
    macos_dir.mkdir(parents=True, exist_ok=True)
    res_dir.mkdir(parents=True, exist_ok=True)

    # Info.plist
    info = {
        "CFBundleName": APP_NAME,
        "CFBundleDisplayName": APP_NAME,
        "CFBundleIdentifier": BUNDLE_ID,
        "CFBundleVersion": "1.36.0",
        "CFBundleShortVersionString": "1.36.0",
        "CFBundleExecutable": APP_NAME,
        "CFBundleIconFile": APP_NAME,
        "CFBundlePackageType": "APPL",
        "NSHighResolutionCapable": True,
        "LSMinimumSystemVersion": "11.0",
    }
    with (app_bundle / "Contents" / "Info.plist").open("wb") as fp:
        plistlib.dump(info, fp)

    # Retina .icns from official logo
    icns_path = res_dir / f"{APP_NAME}.icns"
    build_icns_from_png(logo_1024, icns_path)

    # Executable wrapper launching the idempotent daemon script
    launcher_sh = STUDIO_DIR / "scripts" / "start-feq-studio.sh"
    args = [str(launcher_sh), "--daemon", "--mode", mode]
    if weights_dir:
        args += ["--weights-dir", str(Path(weights_dir).expanduser().resolve())]
    cmd_str = " ".join(shlex.quote(a) for a in args)

    wrapper = macos_dir / APP_NAME
    wrapper.write_text(
        "#!/usr/bin/env bash\n"
        "export PATH=\"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH}\"\n"
        "LOG_DIR=\"${HOME}/Library/Logs/ConstructU\"\n"
        "mkdir -p \"${LOG_DIR}\"\n"
        f"exec /usr/bin/env bash {cmd_str} >>\"${{LOG_DIR}}/launcher.log\" 2>&1\n",
        encoding="utf-8",
    )
    wrapper.chmod(wrapper.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    installed = [app_bundle]
    if create_desktop:
        desktop_dir = home / "Desktop"
        desktop_dir.mkdir(parents=True, exist_ok=True)
        desk_app = desktop_dir / f"{APP_NAME}.app"
        if desk_app.exists():
            shutil.rmtree(desk_app)
        shutil.copytree(app_bundle, desk_app)
        installed.append(desk_app)

    # Refresh Finder / LaunchServices icon cache
    lsregister = Path(
        "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
    )
    for target in installed:
        subprocess.run(["touch", str(target)], check=False)
        if lsregister.is_file():
            subprocess.run([str(lsregister), "-f", str(target)], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return installed


def _ps_quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _install_windows(mode: str, weights_dir: str | None, create_desktop: bool) -> list[Path]:
    local_app_data = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / "AppData" / "Local")))
    app_data = Path(os.environ.get("APPDATA", str(Path.home() / "AppData" / "Roaming")))
    user_profile = Path(os.environ.get("USERPROFILE", str(Path.home())))

    logo_256 = _pick_logo(STUDIO_DIR, 256)
    ico_path = build_ico_from_png(logo_256, local_app_data / "ConstructU" / "construct-u.ico")

    ps_script = STUDIO_DIR / "scripts" / "start-feq-studio.ps1"
    ps_args = f'-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{ps_script}" -Detached -Mode {mode}'
    if weights_dir:
        ps_args += f' -WeightsDir "{Path(weights_dir).expanduser().resolve()}"'

    targets: list[Path] = []
    start_menu = app_data / "Microsoft" / "Windows" / "Start Menu" / "Programs"
    start_menu.mkdir(parents=True, exist_ok=True)
    targets.append(start_menu / f"{APP_NAME}.lnk")
    if create_desktop:
        desktop = user_profile / "Desktop"
        desktop.mkdir(parents=True, exist_ok=True)
        targets.append(desktop / f"{APP_NAME}.lnk")

    ps_lines = ["$ws = New-Object -ComObject WScript.Shell"]
    for lnk in targets:
        ps_lines.append(f"$s = $ws.CreateShortcut({_ps_quote(str(lnk))})")
        ps_lines.append("$s.TargetPath = 'powershell.exe'")
        ps_lines.append(f"$s.Arguments = {_ps_quote(ps_args)}")
        ps_lines.append(f"$s.WorkingDirectory = {_ps_quote(str(STUDIO_DIR))}")
        ps_lines.append(f"$s.IconLocation = {_ps_quote(str(ico_path) + ',0')}")
        ps_lines.append("$s.Description = 'Construct U — FEQ v4.7.5 AI Operating Room Studio'")
        ps_lines.append("$s.Save()")

    subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "\n".join(ps_lines)],
        check=True,
    )
    return targets + [ico_path]


def _install_linux(mode: str, weights_dir: str | None, create_desktop: bool) -> list[Path]:
    home = Path.home()
    logo_256 = _pick_logo(STUDIO_DIR, 256)
    logo_1024 = _pick_logo(STUDIO_DIR, 1024)

    icon_256 = home / ".local" / "share" / "icons" / "hicolor" / "256x256" / "apps" / "construct-u.png"
    icon_512 = home / ".local" / "share" / "icons" / "hicolor" / "512x512" / "apps" / "construct-u.png"
    icon_256.parent.mkdir(parents=True, exist_ok=True)
    icon_512.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(logo_256, icon_256)
    shutil.copy2(logo_1024, icon_512)

    launcher_sh = STUDIO_DIR / "scripts" / "start-feq-studio.sh"
    args = ["bash", str(launcher_sh), "--daemon", "--mode", mode]
    if weights_dir:
        args += ["--weights-dir", str(Path(weights_dir).expanduser().resolve())]
    exec_line = " ".join(shlex.quote(a) for a in args)

    desktop_entry = (
        "[Desktop Entry]\n"
        "Version=1.0\n"
        "Type=Application\n"
        f"Name={APP_NAME}\n"
        "Comment=Construct U — FEQ v4.7.5 AI Operating Room Studio (Qwen4-35B + 27L Vision)\n"
        f"Exec={exec_line}\n"
        f"Path={STUDIO_DIR}\n"
        f"Icon={icon_256}\n"
        "Terminal=false\n"
        "Categories=Development;IDE;Utility;\n"
        f"StartupWMClass={APP_NAME}\n"
    )

    apps_dir = home / ".local" / "share" / "applications"
    apps_dir.mkdir(parents=True, exist_ok=True)
    app_desktop = apps_dir / "construct-u.desktop"
    app_desktop.write_text(desktop_entry, encoding="utf-8")
    app_desktop.chmod(app_desktop.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    installed = [app_desktop, icon_256, icon_512]

    if create_desktop:
        desktop_dir = home / "Desktop"
        desktop_dir.mkdir(parents=True, exist_ok=True)
        desk_file = desktop_dir / f"{APP_NAME}.desktop"
        desk_file.write_text(desktop_entry, encoding="utf-8")
        desk_file.chmod(desk_file.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
        if shutil.which("gio"):
            subprocess.run(["gio", "set", str(desk_file), "metadata::trusted", "true"], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        installed.append(desk_file)

    if shutil.which("update-desktop-database"):
        subprocess.run(["update-desktop-database", str(apps_dir)], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return installed


def _uninstall() -> list[Path]:
    system = platform.system()
    home = Path.home()
    removed: list[Path] = []
    if system == "Darwin":
        candidates = [home / "Desktop" / f"{APP_NAME}.app", home / "Applications" / f"{APP_NAME}.app"]
    elif system == "Windows":
        app_data = Path(os.environ.get("APPDATA", str(home / "AppData" / "Roaming")))
        local_app_data = Path(os.environ.get("LOCALAPPDATA", str(home / "AppData" / "Local")))
        user_profile = Path(os.environ.get("USERPROFILE", str(home)))
        candidates = [
            user_profile / "Desktop" / f"{APP_NAME}.lnk",
            app_data / "Microsoft" / "Windows" / "Start Menu" / "Programs" / f"{APP_NAME}.lnk",
            local_app_data / "ConstructU" / "construct-u.ico",
        ]
    else:
        candidates = [
            home / "Desktop" / f"{APP_NAME}.desktop",
            home / ".local" / "share" / "applications" / "construct-u.desktop",
            home / ".local" / "share" / "icons" / "hicolor" / "256x256" / "apps" / "construct-u.png",
            home / ".local" / "share" / "icons" / "hicolor" / "512x512" / "apps" / "construct-u.png",
        ]
    for path in candidates:
        if path.is_dir():
            shutil.rmtree(path)
            removed.append(path)
        elif path.exists():
            path.unlink()
            removed.append(path)
    return removed


def _self_test() -> None:
    logo_256 = _pick_logo(STUDIO_DIR, 256)
    logo_1024 = _pick_logo(STUDIO_DIR, 1024)
    with tempfile.TemporaryDirectory(prefix="cu_icon_test_") as tmp:
        ico_path = build_ico_from_png(logo_256, Path(tmp) / "test.ico")
        data = ico_path.read_bytes()
        assert data[:4] == b"\x00\x00\x01\x00", "Invalid ICO header"
        assert data[22:30] == b"\x89PNG\r\n\x1a\n", "Missing PNG payload inside ICO"
        print(f"ICO_SELF_TEST: PASS ({len(data)} bytes from {logo_256.name})")
        if platform.system() == "Darwin" and shutil.which("iconutil"):
            icns_path = build_icns_from_png(logo_1024, Path(tmp) / "test.icns")
            icns_data = icns_path.read_bytes()
            assert icns_data[:4] == b"icns", "Invalid ICNS header"
            print(f"ICNS_SELF_TEST: PASS ({len(icns_data)} bytes from {logo_1024.name})")
    print("DESKTOP_INSTALLER_SELF_TEST: PASS")


def main() -> int:
    parser = argparse.ArgumentParser(description="Install the Construct U desktop app icon (macOS / Windows / Linux).")
    parser.add_argument("--mode", choices=("auto", "exact", "turbo", "canp"), default="auto")
    parser.add_argument("--weights-dir", default=None, help="Optional path to local Qwen4-35B-A3B weights.")
    parser.add_argument("--no-desktop", action="store_true", help="Only install in Applications/Start Menu, skip Desktop.")
    parser.add_argument("--uninstall", action="store_true", help="Remove installed Construct U desktop icons.")
    parser.add_argument("--self-test", action="store_true", help="Verify icon builders in a temp directory.")
    args = parser.parse_args()

    if args.self_test:
        _self_test()
        return 0

    if args.uninstall:
        removed = _uninstall()
        print("Removed:" if removed else "Nothing to remove.")
        for p in removed:
            print(f"  - {p}")
        return 0

    system = platform.system()
    if system == "Darwin":
        installed = _install_macos(args.mode, args.weights_dir, not args.no_desktop)
    elif system == "Windows":
        installed = _install_windows(args.mode, args.weights_dir, not args.no_desktop)
    else:
        installed = _install_linux(args.mode, args.weights_dir, not args.no_desktop)

    print(f"Installed Construct U desktop app icon for {system} (using Signature crest logo):")
    for p in installed:
        print(f"  - {p}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
