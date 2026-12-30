//! tinyasr-sttd — Construct U offline speech-to-text daemon (v0.2.0).
//!
//! Wraps the vendored tinyasr INT4 Zipformer ASR engine (Apache-2.0, zero-dependency Rust)
//! in a concurrent, timeout-bounded, localhost-only HTTP service with allowlisted CORS,
//! anti-aliased multi-channel/float32 WAV decoding, and optional tinylid / tinypar support.
//!
//! Endpoints:
//!   GET  /                       -> service info & endpoints
//!   GET  /health                 -> service info, languages, lid/para capability flags
//!   POST /transcribe?lang=<code> -> WAV body in (PCM16 or float32, 1..8ch), JSON out
//!   OPTIONS *                    -> CORS preflight (204 No Content for allowlisted origins)

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const VERSION: &str = "0.2.0";
const SERVICE: &str = "construct-u-tinyasr-sttd";
const MAX_HEADER: usize = 64 * 1024;
const MAX_BODY: usize = 32 * 1024 * 1024;
const MAX_CONCURRENT: usize = 8;
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const WRITE_TIMEOUT: Duration = Duration::from_secs(30);
const TARGET_RATE: u32 = 16_000;

struct HttpErr {
    status: &'static str,
    msg: String,
}

impl HttpErr {
    fn bad(msg: impl Into<String>) -> Self {
        Self { status: "400 Bad Request", msg: msg.into() }
    }
    fn too_large(msg: impl Into<String>) -> Self {
        Self { status: "413 Payload Too Large", msg: msg.into() }
    }
    fn header_too_large(msg: impl Into<String>) -> Self {
        Self { status: "431 Request Header Fields Too Large", msg: msg.into() }
    }
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn json_error(msg: &str) -> String {
    format!("{{\"ok\":false,\"error\":\"{}\"}}", json_escape(msg))
}

fn is_valid_port(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) && s.parse::<u16>().is_ok_and(|p| p >= 1)
}

fn is_allowed_origin(origin: &str, extra: &[String]) -> bool {
    let o = origin.trim();
    if o.is_empty() || o == "null" {
        return false;
    }
    if matches!(o, "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost") {
        return true;
    }
    if extra.iter().any(|e| e == o) {
        return true;
    }
    for prefix in ["http://127.0.0.1", "http://localhost", "http://[::1]"] {
        if o == prefix {
            return true;
        }
        if let Some(rest) = o.strip_prefix(prefix).and_then(|r| r.strip_prefix(':')) {
            if is_valid_port(rest) {
                return true;
            }
        }
    }
    false
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        if bytes[i] == b'+' {
            out.push(b' ');
        } else {
            out.push(bytes[i]);
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn query_param(query: &str, key: &str) -> Option<String> {
    query
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .find(|(k, _)| percent_decode(k) == key)
        .map(|(_, v)| percent_decode(v))
}

struct Wav {
    samples: Vec<f32>, // 16 kHz mono, [-1, 1]
    source_rate: u32,
    source_channels: u16,
}

fn resample_to_target(samples: Vec<f32>, rate: u32) -> Vec<f32> {
    if rate == TARGET_RATE || samples.is_empty() {
        return samples;
    }
    let ratio = rate as f64 / TARGET_RATE as f64;
    let out_len = ((samples.len() as f64) / ratio).floor() as usize;
    if out_len == 0 {
        return Vec::new();
    }
    let mut resampled = Vec::with_capacity(out_len);
    if rate > TARGET_RATE {
        // Anti-aliased box-average over each output bin window
        for i in 0..out_len {
            let start = (i as f64 * ratio).floor() as usize;
            let end = (((i + 1) as f64 * ratio).ceil() as usize).clamp(start + 1, samples.len());
            let mut sum = 0.0f32;
            for &s in &samples[start.min(samples.len() - 1)..end] {
                sum += s;
            }
            let count = (end - start.min(samples.len() - 1)).max(1) as f32;
            resampled.push((sum / count).clamp(-1.0, 1.0));
        }
    } else {
        for i in 0..out_len {
            let src = i as f64 * ratio;
            let i0 = src as usize;
            let frac = (src - i0 as f64) as f32;
            let a = samples[i0.min(samples.len() - 1)];
            let b = samples[(i0 + 1).min(samples.len() - 1)];
            resampled.push((a + (b - a) * frac).clamp(-1.0, 1.0));
        }
    }
    resampled
}

fn parse_wav(bytes: &[u8]) -> Result<Wav, String> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a RIFF/WAVE file".into());
    }
    let mut pos = 12usize;
    let mut fmt: Option<(u16, u16, u32, u16)> = None;
    let mut data: Option<&[u8]> = None;
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let size = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().unwrap()) as usize;
        let body_start = pos + 8;
        let body_end = body_start.checked_add(size).ok_or("chunk size overflow")?;
        if body_end > bytes.len() {
            return Err("truncated chunk".into());
        }
        match id {
            b"fmt " => {
                if size < 16 {
                    return Err("fmt chunk too small".into());
                }
                let tag = u16::from_le_bytes(bytes[body_start..body_start + 2].try_into().unwrap());
                let channels = u16::from_le_bytes(bytes[body_start + 2..body_start + 4].try_into().unwrap());
                let rate = u32::from_le_bytes(bytes[body_start + 4..body_start + 8].try_into().unwrap());
                let bits = u16::from_le_bytes(bytes[body_start + 14..body_start + 16].try_into().unwrap());
                fmt = Some((tag, channels, rate, bits));
            }
            b"data" => data = Some(&bytes[body_start..body_end]),
            _ => {}
        }
        let step = body_end.checked_add(size & 1).ok_or("chunk alignment overflow")?;
        pos = step;
    }
    let (tag, channels, rate, bits) = fmt.ok_or("missing fmt chunk")?;
    let data = data.ok_or("missing data chunk")?;
    if channels == 0 || channels > 8 {
        return Err(format!("expected 1..=8 channels, got {channels}"));
    }
    if rate == 0 {
        return Err("invalid sample rate".into());
    }
    let bytes_per_sample = match (tag, bits) {
        (1, 16) => 2usize,
        (3, 32) => 4usize,
        (1, b) => return Err(format!("expected 16-bit PCM, got {b}-bit")),
        (3, b) => return Err(format!("expected 32-bit float WAV, got {b}-bit")),
        _ => return Err(format!("unsupported WAV format tag {tag} ({bits}-bit); use PCM16 or float32")),
    };
    let frame_bytes = bytes_per_sample * channels as usize;
    let frames = data.len() / frame_bytes;
    if frames == 0 {
        return Err("empty WAV audio data".into());
    }
    let inv_ch = 1.0f32 / channels as f32;
    let mut samples = Vec::with_capacity(frames);
    for f in 0..frames {
        let base = f * frame_bytes;
        let mut sum = 0.0f32;
        for c in 0..channels as usize {
            let off = base + c * bytes_per_sample;
            let s = if tag == 1 {
                i16::from_le_bytes([data[off], data[off + 1]]) as f32 / 32768.0
            } else {
                let v = f32::from_le_bytes([data[off], data[off + 1], data[off + 2], data[off + 3]]);
                if v.is_finite() { v } else { 0.0 }
            };
            sum += s;
        }
        samples.push((sum * inv_ch).clamp(-1.0, 1.0));
    }
    let samples = resample_to_target(samples, rate);
    if samples.is_empty() {
        return Err("audio too short after resampling to 16 kHz".into());
    }
    Ok(Wav { samples, source_rate: rate, source_channels: channels })
}

struct Request {
    method: String,
    path: String,
    query: String,
    origin: Option<String>,
    body: Vec<u8>,
}

fn find_header_end(buf: &[u8]) -> Option<(usize, usize)> {
    for i in 0..buf.len() {
        if i + 4 <= buf.len() && &buf[i..i + 4] == b"\r\n\r\n" {
            return Some((i, 4));
        }
        if i + 2 <= buf.len() && &buf[i..i + 2] == b"\n\n" {
            return Some((i, 2));
        }
    }
    None
}

fn read_request(stream: &mut TcpStream) -> Result<Request, HttpErr> {
    let mut buf: Vec<u8> = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let (hdr_len, sep_len) = loop {
        if let Some(found) = find_header_end(&buf) {
            break found;
        }
        if buf.len() > MAX_HEADER {
            return Err(HttpErr::header_too_large("header too large"));
        }
        let n = stream.read(&mut tmp).map_err(|e| HttpErr::bad(format!("read failed: {e}")))?;
        if n == 0 {
            return Err(HttpErr::bad("unexpected EOF while reading headers"));
        }
        buf.extend_from_slice(&tmp[..n]);
    };
    if buf[..hdr_len].contains(&0) {
        return Err(HttpErr::bad("NUL byte in headers"));
    }
    let header_end = hdr_len + sep_len;
    let head = std::str::from_utf8(&buf[..hdr_len]).map_err(|_| HttpErr::bad("headers not valid UTF-8"))?;
    let mut lines = head.lines();
    let request_line = lines.next().ok_or_else(|| HttpErr::bad("empty request"))?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("").to_string();
    if method.is_empty() || target.is_empty() {
        return Err(HttpErr::bad("malformed request line"));
    }
    let mut content_length: Option<usize> = None;
    let mut origin: Option<String> = None;
    for l in lines {
        let Some((k, v)) = l.split_once(':') else { continue };
        let kl = k.trim().to_ascii_lowercase();
        let val = v.trim();
        if kl == "transfer-encoding" && val.to_ascii_lowercase().contains("chunked") {
            return Err(HttpErr::bad("chunked transfer encoding not supported"));
        } else if kl == "content-length" {
            let parsed = val.parse::<usize>().map_err(|_| HttpErr::bad("invalid Content-Length header"))?;
            if let Some(prev) = content_length {
                if prev != parsed {
                    return Err(HttpErr::bad("conflicting Content-Length headers"));
                }
            }
            content_length = Some(parsed);
        } else if kl == "origin" && !val.is_empty() {
            origin = Some(val.to_string());
        }
    }
    let content_length = content_length.unwrap_or(0);
    if content_length > MAX_BODY {
        return Err(HttpErr::too_large(format!("body exceeds {MAX_BODY} byte cap")));
    }
    let (path, query) = match target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (target, String::new()),
    };
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        let already = buf.len().saturating_sub(header_end);
        let need = content_length.min(already);
        body[..need].copy_from_slice(&buf[header_end..header_end + need]);
        if need < content_length {
            stream.read_exact(&mut body[need..]).map_err(|e| HttpErr::bad(format!("incomplete body: {e}")))?;
        }
    }
    Ok(Request { method, path, query, origin, body })
}

fn respond(stream: &mut TcpStream, status: &str, body: &str, cors_origin: Option<&str>, is_preflight: bool) {
    let mut head = format!("HTTP/1.1 {status}\r\n");
    if let Some(o) = cors_origin {
        head.push_str(&format!("Access-Control-Allow-Origin: {o}\r\nVary: Origin\r\n"));
        if is_preflight {
            head.push_str("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            head.push_str("Access-Control-Allow-Headers: Content-Type\r\n");
            head.push_str("Access-Control-Max-Age: 600\r\n");
        }
    } else {
        head.push_str("Vary: Origin\r\n");
    }
    if is_preflight {
        head.push_str("Content-Length: 0\r\nConnection: close\r\n\r\n");
        let _ = stream.write_all(head.as_bytes());
    } else {
        head.push_str(&format!(
            "Content-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        ));
        let _ = stream.write_all(head.as_bytes());
    }
    let _ = stream.flush();
}

struct DaemonState {
    models: Option<tinyasr::Models>,
    lid: Option<tinyasr::lid::Model>,
    has_para: bool,
    langs: Vec<String>,
    default_lang: String,
    model_path: String,
    bind_addr: String,
    threads: usize,
    beam: usize,
    extra_cors: Vec<String>,
    transcribe_lock: Mutex<()>,
    in_flight: AtomicUsize,
}

fn transcribe(models: &tinyasr::Models, lang: &str, beam: usize, pcm: &[f32]) -> Result<(String, Vec<tinyasr::Word>, f32), String> {
    let mut t = tinyasr::Transcription::new(models, lang, beam)?;
    for chunk in pcm.chunks(16_000) {
        t.push(chunk);
    }
    t.finish();
    let mut words = Vec::new();
    for piece in t {
        words.extend(piece);
    }
    let mut text = String::new();
    for w in &words {
        if !w.join && !text.is_empty() {
            text.push(' ');
        }
        text.push_str(&w.text);
    }
    Ok((text, words, pcm.len() as f32 / TARGET_RATE as f32))
}

fn words_json(words: &[tinyasr::Word]) -> String {
    let mut s = String::from("[");
    for (i, w) in words.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str(&format!(
            "{{\"text\":\"{}\",\"start\":{:.3},\"end\":{:.3}}}",
            json_escape(&w.text),
            w.start,
            w.end
        ));
    }
    s.push(']');
    s
}

fn handle_connection(mut stream: TcpStream, st: &DaemonState) {
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(WRITE_TIMEOUT));
    let started = Instant::now();

    let req = match read_request(&mut stream) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("- -> {} ({})", e.status, e.msg);
            respond(&mut stream, e.status, &json_error(&e.msg), None, false);
            return;
        }
    };
    let cors = req.origin.as_deref().filter(|o| is_allowed_origin(o, &st.extra_cors));
    let log_line = format!("{} {}{}", req.method, req.path, if req.query.is_empty() { String::new() } else { format!("?{}", req.query) });

    if req.method == "OPTIONS" && matches!(req.path.as_str(), "/" | "/health" | "/transcribe") {
        respond(&mut stream, "204 No Content", "", cors, true);
        return;
    }

    let (status, body) = match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/health") => (
            "200 OK",
            format!(
                "{{\"ok\":true,\"service\":\"{SERVICE}\",\"version\":\"{VERSION}\",\"tinyasr_api\":{},\"langs\":[{}],\"default_lang\":\"{}\",\"model\":\"{}\",\"lid\":{},\"para\":{},\"threads\":{},\"beam\":{},\"bind\":\"{}\"}}",
                tinyasr::version(),
                st.langs.iter().map(|l| format!("\"{}\"", json_escape(l))).collect::<Vec<_>>().join(","),
                json_escape(&st.default_lang),
                json_escape(&st.model_path),
                st.lid.is_some(),
                st.has_para,
                st.threads,
                st.beam,
                json_escape(&st.bind_addr),
            ),
        ),
        ("POST", "/transcribe") => handle_transcribe(st, &req, started),
        ("GET", "/") => (
            "200 OK",
            format!("{{\"ok\":true,\"service\":\"{SERVICE}\",\"version\":\"{VERSION}\",\"endpoints\":[\"GET /health\",\"POST /transcribe?lang=<code>\"]}}"),
        ),
        (_, "/health" | "/transcribe" | "/") => (
            "405 Method Not Allowed",
            json_error("method not allowed"),
        ),
        _ => ("404 Not Found", json_error("not found; try GET /health or POST /transcribe")),
    };
    eprintln!("{log_line} -> {status} ({} ms)", started.elapsed().as_millis());
    respond(&mut stream, status, &body, cors, false);
}

fn handle_transcribe(st: &DaemonState, req: &Request, started: Instant) -> (&'static str, String) {
    let raw_lang = query_param(&req.query, "lang").unwrap_or_else(|| st.default_lang.clone());
    let is_auto = raw_lang.eq_ignore_ascii_case("auto");
    if !is_auto && !st.langs.iter().any(|l| l.eq_ignore_ascii_case(&raw_lang)) {
        let avail = st.langs.join(", ");
        return ("400 Bad Request", json_error(&format!("language '{raw_lang}' not in model; available: {avail}")));
    }
    if is_auto && st.lid.is_none() {
        return ("400 Bad Request", json_error("lang=auto requires starting tinyasr-sttd with --lid <tinylid.bin>"));
    }
    let wav = match parse_wav(&req.body) {
        Ok(w) => w,
        Err(e) => return ("400 Bad Request", json_error(&e)),
    };
    let Some(models) = st.models.as_ref() else {
        return ("503 Service Unavailable", json_error("models not loaded"));
    };
    let _guard = st.transcribe_lock.lock().unwrap_or_else(|p| p.into_inner());
    let (chosen_lang, lid_prob): (String, Option<f32>) = if is_auto {
        let refs: Vec<&str> = st.langs.iter().map(|s| s.as_str()).collect();
        match st.lid.as_ref().and_then(|m| m.detect(&wav.samples, &refs)) {
            Some((l, p)) => (l, Some(p)),
            None => (st.default_lang.clone(), None),
        }
    } else {
        (raw_lang, None)
    };
    match transcribe(models, &chosen_lang, st.beam, &wav.samples) {
        Ok((text, words, duration_s)) => {
            let elapsed = started.elapsed();
            let lid_field = match lid_prob {
                Some(p) => format!(",\"lid_prob\":{p:.4}"),
                None => String::new(),
            };
            (
                "200 OK",
                format!(
                    "{{\"ok\":true,\"lang\":\"{}\",\"text\":\"{}\",\"words\":{},\"audio_s\":{:.3},\"source_rate\":{},\"source_channels\":{},\"elapsed_ms\":{},\"rtf\":{:.4},\"tinyasr_api\":{}{}}}",
                    json_escape(&chosen_lang),
                    json_escape(&text),
                    words_json(&words),
                    duration_s,
                    wav.source_rate,
                    wav.source_channels,
                    elapsed.as_millis(),
                    elapsed.as_secs_f64() / f64::from(duration_s.max(0.001f32)),
                    tinyasr::version(),
                    lid_field,
                ),
            )
        }
        Err(e) => ("500 Internal Server Error", json_error(&format!("transcription failed: {e}"))),
    }
}

fn parse_extra_cors() -> Vec<String> {
    std::env::var("CONSTRUCT_U_TINYASR_CORS_ORIGINS")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (mut model, mut vad, mut lid_path, mut para_path) = (None, None, None, None);
    let mut host = "127.0.0.1".to_string();
    let mut port: u16 = 8791;
    let mut lang: Option<String> = None;
    let mut threads: Option<usize> = None;
    let mut beam: usize = 4;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        let next = |idx: &mut usize| -> Option<String> { *idx += 1; args.get(*idx).cloned() };
        match a {
            "--model" => model = next(&mut i),
            "--vad" => vad = next(&mut i),
            "--lid" => lid_path = next(&mut i),
            "--para" => para_path = next(&mut i),
            "--host" => host = next(&mut i).unwrap_or(host),
            "--port" => port = next(&mut i).and_then(|p| p.parse().ok()).unwrap_or(port),
            "--lang" => lang = next(&mut i),
            "--threads" => threads = next(&mut i).and_then(|t| t.parse().ok()),
            "--beam" => beam = next(&mut i).and_then(|b| b.parse().ok()).unwrap_or(beam),
            "-h" | "--help" => {
                println!("tinyasr-sttd {VERSION} — offline STT daemon for Construct U");
                println!("usage: tinyasr-sttd --model <asr.tzf> --vad <silero_vad.onnx> [--lid <tinylid.bin>] [--para <tinypar.tpar>] [--host 127.0.0.1] [--port 8791] [--lang en] [--threads N] [--beam N]");
                return;
            }
            other => { eprintln!("unknown argument: {other}"); std::process::exit(2); }
        }
        i += 1;
    }
    let model = model.unwrap_or_else(|| { eprintln!("--model <path.tzf> is required"); std::process::exit(2); });
    let vad = vad.unwrap_or_else(|| { eprintln!("--vad <path.onnx> is required"); std::process::exit(2); });

    if host != "127.0.0.1" && host != "localhost" && host != "::1" {
        if std::env::var("CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL").ok().as_deref() != Some("1") {
            eprintln!("refusing to bind non-loopback host '{host}' (fail-closed).");
            eprintln!("set CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1 to override.");
            std::process::exit(3);
        }
        eprintln!("WARNING: binding external host '{host}' — transcription exposed to network.");
    }

    let mut models = match tinyasr::Models::load_file(&model, &vad) {
        Ok(m) => m,
        Err(e) => { eprintln!("model load failed: {e}"); std::process::exit(4); }
    };
    let mut has_para = false;
    if let Some(pp) = &para_path {
        if let Err(e) = models.set_para_file(Some(std::path::Path::new(pp))) {
            eprintln!("para model load failed: {e}"); std::process::exit(4);
        }
        has_para = true;
    }
    let t = threads.unwrap_or_else(|| std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1));
    models.set_threads(t);
    let lid = if let Some(lp) = &lid_path {
        let mut lm = tinyasr::lid::Model::from_file(lp).unwrap_or_else(|e| { eprintln!("lid model load failed: {e}"); std::process::exit(4); });
        if let Ok(vb) = std::fs::read(&vad) { let _ = lm.set_vad(&vb); }
        lm.set_threads(t);
        Some(lm)
    } else { None };
    let langs: Vec<String> = models.langs().into_iter().map(|s| s.to_string()).collect();
    let default_lang = lang.unwrap_or_else(|| langs.first().cloned().unwrap_or_else(|| "en".into()));
    let listener = TcpListener::bind((host.as_str(), port)).unwrap_or_else(|e| { eprintln!("bind {host}:{port} failed: {e}"); std::process::exit(5); });
    let bind_addr = format!("{host}:{port}");
    let extra_cors = parse_extra_cors();
    eprintln!("{SERVICE} {VERSION} ready on http://{bind_addr} (tinyasr API v{}, langs: {}, lid: {}, para: {has_para}, threads: {t}, beam: {beam})",
        tinyasr::version(), langs.join(","), lid.is_some());
    let state = Arc::new(DaemonState {
        models: Some(models), lid, has_para, langs, default_lang,
        model_path: model, bind_addr, threads: t, beam, extra_cors,
        transcribe_lock: Mutex::new(()), in_flight: AtomicUsize::new(0),
    });
    for stream in listener.incoming() {
        let mut stream = match stream { Ok(s) => s, Err(_) => continue };
        let prev = state.in_flight.fetch_add(1, Ordering::AcqRel);
        if prev >= MAX_CONCURRENT {
            state.in_flight.fetch_sub(1, Ordering::AcqRel);
            respond(&mut stream, "503 Service Unavailable", &json_error("daemon busy"), None, false);
            continue;
        }
        let st = Arc::clone(&state);
        std::thread::spawn(move || {
            handle_connection(stream, &st);
            st.in_flight.fetch_sub(1, Ordering::AcqRel);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_wav(tag: u16, channels: u16, rate: u32, bits: u16, data: &[u8]) -> Vec<u8> {
        let mut v = Vec::with_capacity(44 + data.len());
        let byte_rate = rate * channels as u32 * (bits as u32 / 8);
        let align = channels * (bits / 8);
        v.extend_from_slice(b"RIFF");
        v.extend_from_slice(&(36u32 + data.len() as u32).to_le_bytes());
        v.extend_from_slice(b"WAVEfmt ");
        v.extend_from_slice(&16u32.to_le_bytes());
        v.extend_from_slice(&tag.to_le_bytes());
        v.extend_from_slice(&channels.to_le_bytes());
        v.extend_from_slice(&rate.to_le_bytes());
        v.extend_from_slice(&byte_rate.to_le_bytes());
        v.extend_from_slice(&align.to_le_bytes());
        v.extend_from_slice(&bits.to_le_bytes());
        v.extend_from_slice(b"data");
        v.extend_from_slice(&(data.len() as u32).to_le_bytes());
        v.extend_from_slice(data);
        v
    }

    fn test_state() -> Arc<DaemonState> {
        Arc::new(DaemonState {
            models: None, lid: None, has_para: false,
            langs: vec!["en".into(), "ru".into()],
            default_lang: "en".into(), model_path: "test.tzf".into(),
            bind_addr: "127.0.0.1:0".into(), threads: 1, beam: 4,
            extra_cors: vec!["https://allowed.example".into()],
            transcribe_lock: Mutex::new(()), in_flight: AtomicUsize::new(0),
        })
    }

    fn send_raw(addr: std::net::SocketAddr, req: &[u8]) -> String {
        let mut s = TcpStream::connect(addr).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        s.write_all(req).unwrap();
        let _ = s.shutdown(std::net::Shutdown::Write);
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn cors_allowlist_blocks_spoofs() {
        let extra = vec!["https://custom.local".to_string()];
        for ok in ["http://127.0.0.1:8765", "http://localhost:8765", "http://[::1]:8765", "http://127.0.0.1", "tauri://localhost", "https://tauri.localhost", "https://custom.local"] {
            assert!(is_allowed_origin(ok, &extra), "should allow {ok}");
        }
        for bad in ["", "null", "https://evil.com", "http://127.0.0.1.evil.com:8765", "http://localhost.attacker.io", "http://127.0.0.1:99999", "http://127.0.0.1:0", "http://127.0.0.1:abc"] {
            assert!(!is_allowed_origin(bad, &extra), "should reject {bad}");
        }
    }

    #[test]
    fn wav_pcm16_float32_stereo_and_fail_closed() {
        let pcm16: Vec<u8> = [0i16, 16384, -16384, 32767].iter().flat_map(|s| s.to_le_bytes()).collect();
        let w = parse_wav(&make_wav(1, 1, 16_000, 16, &pcm16)).unwrap();
        assert_eq!(w.samples.len(), 4);
        assert_eq!(w.source_channels, 1);

        let stereo: Vec<u8> = (0..480).flat_map(|_| [16384i16, -16384i16].into_iter().flat_map(|s| s.to_le_bytes())).collect();
        let ws = parse_wav(&make_wav(1, 2, 48_000, 16, &stereo)).unwrap();
        assert_eq!(ws.source_channels, 2);
        assert_eq!(ws.samples.len(), 160);
        assert!(ws.samples[80].abs() < 1e-4);

        let f32b: Vec<u8> = [0.25f32, -0.5, 1.5, f32::NAN].iter().flat_map(|s| s.to_le_bytes()).collect();
        let wf = parse_wav(&make_wav(3, 1, 16_000, 32, &f32b)).unwrap();
        assert_eq!(wf.samples.len(), 4);
        assert!((wf.samples[0] - 0.25).abs() < 1e-6);
        assert_eq!(wf.samples[2], 1.0);
        assert_eq!(wf.samples[3], 0.0);

        assert!(parse_wav(&make_wav(1, 1, 16_000, 16, &[])).is_err());
        assert!(parse_wav(&make_wav(7, 1, 16_000, 16, &pcm16)).is_err());
        assert!(parse_wav(b"not wav").is_err());
    }

    #[test]
    fn query_param_percent_decodes() {
        assert_eq!(query_param("a=1&lang=en%2Dus", "lang").as_deref(), Some("en-us"));
        assert_eq!(query_param("lang=%22bad%0A", "lang").as_deref(), Some("\"bad\n"));
    }

    #[test]
    fn tcp_cors_eof_limits_and_concurrency() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let st = test_state();
        let st_srv = Arc::clone(&st);
        std::thread::spawn(move || {
            for s in listener.incoming().flatten() {
                let s_st = Arc::clone(&st_srv);
                std::thread::spawn(move || handle_connection(s, &s_st));
            }
        });

        // 1. Allowed loopback origin gets CORS header
        let r1 = send_raw(addr, b"GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: http://127.0.0.1:8765\r\n\r\n");
        assert!(r1.starts_with("HTTP/1.1 200 OK"), "{r1}");
        assert!(r1.contains("Access-Control-Allow-Origin: http://127.0.0.1:8765"), "{r1}");
        assert!(r1.contains("Vary: Origin"), "{r1}");

        // 2. Evil origin gets NO Allow-Origin header
        let r2 = send_raw(addr, b"GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: https://evil.com\r\n\r\n");
        assert!(r2.starts_with("HTTP/1.1 200 OK"), "{r2}");
        assert!(!r2.contains("Access-Control-Allow-Origin"), "{r2}");

        // 3. OPTIONS preflight returns 204
        let r3 = send_raw(addr, b"OPTIONS /transcribe HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: http://127.0.0.1:8765\r\nAccess-Control-Request-Method: POST\r\n\r\n");
        assert!(r3.starts_with("HTTP/1.1 204 No Content"), "{r3}");
        assert!(r3.contains("Access-Control-Allow-Methods: GET, POST, OPTIONS"), "{r3}");

        // 4. Clean EOF (0 bytes) and partial header EOF return immediately (no spin)
        let r4 = send_raw(addr, b"");
        assert!(r4.contains("unexpected EOF"), "{r4}");
        let r5 = send_raw(addr, b"GET /hea");
        assert!(r5.contains("unexpected EOF"), "{r5}");

        // 5. Stalled idle socket (Chrome preconnect) must NOT block /health
        let _idle = TcpStream::connect(addr).unwrap();
        let t0 = Instant::now();
        let r6 = send_raw(addr, b"GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert!(r6.starts_with("HTTP/1.1 200 OK") && t0.elapsed() < Duration::from_secs(1), "{r6}");

        // 6. Malformed Content-Length -> 400; oversized -> 413
        let r7 = send_raw(addr, b"POST /transcribe HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: nope\r\n\r\n");
        assert!(r7.starts_with("HTTP/1.1 400 Bad Request"), "{r7}");
        let r8 = send_raw(addr, b"POST /transcribe HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 40000000\r\n\r\n");
        assert!(r8.starts_with("HTTP/1.1 413 Payload Too Large"), "{r8}");

        // 7. Unknown lang with quotes/newline stays valid escaped JSON
        let r9 = send_raw(addr, b"POST /transcribe?lang=%22bad%0A HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n");
        assert!(r9.starts_with("HTTP/1.1 400 Bad Request"), "{r9}");
        assert!(r9.contains("\\\"bad\\n"), "{r9}");

        // 8. Unsupported method -> 405
        let r10 = send_raw(addr, b"DELETE /health HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert!(r10.starts_with("HTTP/1.1 405 Method Not Allowed"), "{r10}");
    }
}
