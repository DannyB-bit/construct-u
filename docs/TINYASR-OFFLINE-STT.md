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
| `tinyasr-client.js` | Browser/Node client: capture → resample → WAV → POST; probe fail-closed |
| `frontend-ui.js` | Settings card: daemon URL config, probe, 3-second mic test |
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

## Security posture

- Binds `127.0.0.1` only; non-loopback bind is **refused** (fail-closed) behind an explicit env override.
- Strict RIFF/WAVE validation (PCM 16-bit mono; any rate resampled), 32 MiB body cap, no chunked encoding.
- No telemetry, no network calls from the daemon beyond the model files you point it at.

## Dependency & license note (read before merging)

`voice/tinyasr-sttd` pins tinyasr **by git rev** `c2e03f2` (2026-12-29 HEAD), whose
`LICENSE`/`Cargo.toml` are **Apache-2.0** (commit `ded454fb`, "License update from GPL-v3
to Apache 2.0"). Deliberately **not** consumed from crates.io: the published `tinyasr 0.1.0`
tarball (2026-12-16) is **GPL-3.0-or-later** (license field *and* bundled LICENSE file) —
incompatible with this repo's Apache-2.0 unless maintainers accept the re-license timeline.
Caveat: a full git-history clone of tinyasr is ~2 GB (quantized models live in the repo
tree); CI/build environments should account for that or vendor the ~800 KB `src/` instead.
Model weights (`.tzf`) carry their own license terms per the HF repo — verify before
redistribution.

## Android/Tauri note

The daemon is a plain localhost HTTP service — on Android it runs as a Termux process today;
a Tauri sidecar integration (bundle the binary, spawn it from Rust, same 127.0.0.1 contract)
is a natural follow-up and deliberately out of scope for this PR.
