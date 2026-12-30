# tinyasr-sttd (v0.2.0) — offline STT daemon for Construct U

Localhost-only speech-to-text daemon wrapping the **vendored** [tinyasr](https://github.com/dkaraush/tinyasr)
INT4 Zipformer ASR engine (Apache-2.0, zero external Rust deps, ~725 KiB in `vendor/tinyasr/`)
so Construct U can transcribe voice input **fully offline** — no cloud STT, no 2 GB clone.

## Build

```bash
cd voice/tinyasr-sttd
cargo build --release        # -> target/release/tinyasr-sttd
```

Requires Rust ≥ 1.85 (edition 2024 inside the tinyasr dependency).

## Models

Download one language pack + the VAD model from Hugging Face (TelegramMessenger/TinyASR):

```bash
curl -sL -o en-ru-uk.tzf.gz  https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-ru-uk.tzf.gz
curl -sL -o silero_vad.onnx.gz https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz
gunzip -k en-ru-uk.tzf.gz silero_vad.onnx.gz
```

## Run

```bash
./target/release/tinyasr-sttd --model en-ru-uk.tzf --vad silero_vad.onnx --port 8791
# optional: --lid tinylid.bin  --para tinypar.tpar  --lang en  --threads 4  --beam 4  --host 127.0.0.1
```

## API

| Endpoint | Method | Body | Response |
|---|---|---|---|
| `/health` | GET | — | `{ok, service, version, tinyasr_api, langs[], default_lang, model, lid, para, threads, beam}` |
| `/transcribe?lang=en` | POST | WAV (PCM16 or float32, 1..=8ch; auto-mixed & anti-alias resampled to 16 kHz) | `{ok, lang, text, words[{text,start,end}], audio_s, source_rate, source_channels, elapsed_ms, rtf, tinyasr_api}` |

Security posture: binds `127.0.0.1` only (`CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1` required for non-loopback). Allowlisted CORS (`127.0.0.1`/`localhost`/`[::1]` + Tauri WebView origins, plus `CONSTRUCT_U_TINYASR_CORS_ORIGINS`), `OPTIONS` 204 preflight, 10s read / 30s write timeouts, `MAX_CONCURRENT = 8`, 32 MiB cap (`413`), no chunked encoding.

## Test

```bash
node test/client.test.mjs                      # pure-function + fail-closed tests
TINYASR_TEST_WAV=/path/to/speech.wav node test/client.test.mjs   # + live round-trip
```

## License note (flagged for maintainers)

The dependency is pinned **by git** (`github.com/dkaraush/tinyasr`), whose `LICENSE` and
`Cargo.toml` say **Apache-2.0** — compatible with Construct U. The *crates.io* metadata for
the published `tinyasr 0.1.0` crate says `GPL-3.0-or-later`, and the Hugging Face model card
text mentions GPL while its `LICENSE` file says Apache-2.0. That metadata conflict is
unresolved upstream; this crate deliberately does **not** consume the crates.io artifact
until the maintainer reconciles it.
