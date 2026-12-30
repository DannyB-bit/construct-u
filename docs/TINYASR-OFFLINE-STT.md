# TinyASR Offline STT — Integration Guide

Fully offline speech-to-text for Construct U via [tinyasr](https://github.com/dkaraush/tinyasr)
(Telegram's INT4 Zipformer ASR engine). Replaces the cloud `NVIDIA_ASR_API_KEY` path with a
localhost daemon — **audio never leaves the device**.

## Architecture

```
┌────────────────────────── device ──────────────────────────┐
│  Browser / Tauri WebView                                   │
│    microphone (getUserMedia + MediaRecorder)               │
│      → decodeAudioData → resample 16 kHz mono → WAV        │
│      → tinyasr-client.js  (fail-closed, never fakes text)  │
│           │  POST http://127.0.0.1:8791/transcribe?lang=en │
│           ▼                                                │
│  voice/tinyasr-sttd (Rust daemon, std-only, 127.0.0.1)     │
│    strict WAV validation → tinyasr INT4 Zipformer          │
│    (ARM64 NEON/i8mm kernels, Silero VAD, tinylid)          │
│      → {text, words[{text,start,end}], rtf, ...}           │
└─────────────────────────────────────────────────────────────┘
```

## Components

| File | Role |
|---|---|
| `voice/tinyasr-sttd/` | Rust daemon: localhost HTTP server wrapping tinyasr (`/health`, `/transcribe`) |
| `tinyasr-client.js` | Browser/Node client (v0.2.0): capture → async `onstop` flush → live level meter + silence auto-stop → 16 kHz mono WAV → POST |
| `frontend-ui.js` | Settings card: daemon URL config, `res.ok`-gated probe, stoppable 3s mic test, **Offline Chat Mic** toggle |
| `chat-voice.js` | Routes main Chat Mic to offline TinyASR when toggled ON (fail-closed) or when browser lacks `SpeechRecognition` |
| `voice/tinyasr-sttd/test/client.test.mjs` | Zero-dependency node tests (pure functions + fail-closed + optional live round-trip) |

## Run it

```bash
# 1. build the daemon (see voice/tinyasr-sttd/README.md for models + build)
cd voice/tinyasr-sttd && cargo build --release

# 2. start it with a language pack
./target/release/tinyasr-sttd --model en-ru-uk.tzf --vad silero_vad.onnx --port 8791

# 3. in the UI: Settings → "TinyASR Offline STT Daemon" → Probe Daemon → Test Mic (3s)
```

The client defaults to `http://127.0.0.1:8791` and degrades to
`{ok:false, mode:'unavailable'}` when the daemon is not running — callers decide their own
fallback (cloud STT, browser SpeechRecognition, or nothing). It never fabricates a transcript.

## Verified on device (Lenovo Tab M8, ARM64 Cortex-A53, Termux)

Real measurements, 2026-12-29 — not estimates:

| Check | Result |
|---|---|
| Daemon build | `cargo build --release` OK (rustc 1.98.1, clang, 984 KB binary) |
| `/health` | `{"ok":true, langs:["en","ru","uk"], tinyasr_api:10, threads:8}` |
| JFK sample (11.0 s, 16 kHz) | *"And so my fellow Americans. Ask not what your country can do for you. Ask what you can do for your country."* — exact, 22 word timestamps |
| Throughput | **RTF 0.29** (3.2 s wall for 11 s audio, 8 threads, beam 4) — ~3.4× real-time |
| 48 kHz input | daemon-side linear resample verified (same transcript) |
| Node client round-trip | 9/9 checks pass incl. live speech via `fetch` |
| Fail-closed | garbage body → `not a RIFF/WAVE file`; unknown lang → valid-JSON error listing available langs; dead endpoint → `mode:'unavailable'`; `--host 0.0.0.0` → refused (exit 3) unless `CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1` |

## Security & Reliability Posture (v0.2.0)

- Binds `127.0.0.1` only; non-loopback bind is **refused** (exit 3) unless `CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1`.
- **Allowlisted CORS + `OPTIONS` preflight (204):** loopback (`127.0.0.1`, `localhost`, `[::1]`, any valid port) and Tauri WebView (`tauri://localhost`, `http(s)://tauri.localhost`) plus optional `CONSTRUCT_U_TINYASR_CORS_ORIGINS`; never wildcard `*`.
- **Bounded concurrency & timeouts:** per-socket 10s read / 30s write timeouts, buffered EOF-safe header parser, `MAX_CONCURRENT = 8` (`503`), `413` over 32 MiB, `405` on wrong HTTP verb, serialized decode mutex so `/health` stays responsive during active transcription and Chrome preconnects.
- **Upgraded WAV front-end:** PCM 16-bit and IEEE float32, 1..=8 channels auto-mixed to mono, anti-aliased box-average downsampling to 16 kHz; fails closed on empty/invalid chunks.
- **Optional `--lid <tinylid.bin>` & `--para <tinypar.tpar>`:** enables `?lang=auto` language detection and paragraph formatting.

## Dependency & License (Vendored — No 2 GB Clone)

`voice/tinyasr-sttd/vendor/tinyasr/` vendors the 22 source files (`Cargo.toml`, `LICENSE`, `src/**`, **~725 KiB**) of [`dkaraush/tinyasr`](https://github.com/dkaraush/tinyasr) at commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (**Apache-2.0**, post-`ded454fb`). Every file is SHA-1 verified against upstream in `vendor/tinyasr/UPSTREAM.txt`. Builds work completely offline without pulling the ~1.3–2 GB upstream git history or the older GPL-3.0-or-later crates.io `0.1.0` tarball. Model weights (`.tzf`) are not bundled and carry their own HF repo terms.

## Android/Tauri note

The daemon is a plain localhost HTTP service — on Android it runs as a Termux process today;
a Tauri sidecar integration (bundle the binary, spawn it from Rust, same 127.0.0.1 contract)
is a natural follow-up and deliberately out of scope for this PR.
