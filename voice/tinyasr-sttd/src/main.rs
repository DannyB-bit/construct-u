//! tinyasr-sttd — Construct U offline speech-to-text daemon.
//!
//! Wraps the tinyasr INT4 Zipformer ASR engine (Apache-2.0, zero-dependency Rust) in a
//! localhost-only HTTP service so Construct U (and anything else on the device) can
//! transcribe audio with NO cloud STT dependency.
//!
//! Security posture (fail-closed, mirrors mcp_bridge.py):
//!   * binds 127.0.0.1 by default; non-loopback --host is refused unless
//!     CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1 is set (logged loudly when allowed)
//!   * strict WAV input: RIFF/WAVE, PCM 16-bit, mono; any sample rate is linearly
//!     resampled to the required 16 kHz (no hidden format surprises)
//!   * 32 MiB request body cap
//!
//! Endpoints:
//!   GET  /health                 -> service info + model languages
//!   POST /transcribe?lang=<code> -> WAV body in, JSON {text, words, ...} out
//!
//! Build:  cargo build --release
//! Run:    tinyasr-sttd --model en-ru-uk.tzf --vad silero_vad.onnx [--port 8791]
//! Test:   curl -s localhost:8791/health
//!         curl -s --data-binary @speech.wav localhost:8791/transcribe?lang=en

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Instant;

const VERSION: &str = "0.1.0";
const SERVICE: &str = "construct-u-tinyasr-sttd";
const MAX_BODY: usize = 32 * 1024 * 1024; // 32 MiB
const TARGET_RATE: u32 = 16_000;

// ---------------------------------------------------------------- JSON helpers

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

// ------------------------------------------------------------------ WAV parser

struct Wav {
    samples: Vec<f32>, // 16 kHz mono, [-1, 1]
    source_rate: u32,
}

/// Strict RIFF/WAVE parse: PCM (format tag 1), 16-bit, mono. Any rate is accepted
/// and linearly resampled to 16 kHz; everything else is an explicit error.
fn parse_wav(bytes: &[u8]) -> Result<Wav, String> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a RIFF/WAVE file".into());
    }
    let mut pos = 12usize;
    let mut fmt: Option<(u16, u16, u32, u16)> = None; // (tag, channels, rate, bits)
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
        pos = body_end + (size & 1); // chunks are word-aligned
    }
    let (tag, channels, rate, bits) = fmt.ok_or("missing fmt chunk")?;
    let data = data.ok_or("missing data chunk")?;
    if tag != 1 {
        return Err(format!("not PCM (format tag {tag}); only uncompressed PCM is supported"));
    }
    if channels != 1 {
        return Err(format!("expected mono, got {channels} channels"));
    }
    if bits != 16 {
        return Err(format!("expected 16-bit PCM, got {bits}-bit"));
    }
    if rate == 0 {
        return Err("invalid sample rate".into());
    }
    let n = data.len() / 2;
    let mut samples: Vec<f32> = Vec::with_capacity(n);
    for i in 0..n {
        let v = i16::from_le_bytes([data[2 * i], data[2 * i + 1]]);
        samples.push(v as f32 / 32768.0);
    }
    if rate != TARGET_RATE {
        // linear resample to 16 kHz (adequate for ASR front-end; the JS client
        // resamples with the Web Audio API before upload in the normal path)
        let ratio = rate as f64 / TARGET_RATE as f64;
        let out_len = ((samples.len() as f64) / ratio).floor() as usize;
        let mut resampled = Vec::with_capacity(out_len + 1);
        for i in 0..out_len {
            let src = i as f64 * ratio;
            let i0 = src as usize;
            let frac = (src - i0 as f64) as f32;
            let a = samples[i0.min(samples.len() - 1)];
            let b = samples[(i0 + 1).min(samples.len() - 1)];
            resampled.push(a + (b - a) * frac);
        }
        samples = resampled;
    }
    Ok(Wav { samples, source_rate: rate })
}

// ----------------------------------------------------------------------- HTTP

struct Request {
    method: String,
    path: String,
    query: String,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Result<Request, String> {
    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    let mut byte = [0u8; 1];
    let header_end = loop {
        if buf.len() > 64 * 1024 {
            return Err("header too large".into());
        }
        stream.read(&mut byte).map_err(|e| e.to_string())?;
        if byte[0] == 0 {
            return Err("NUL byte in headers".into());
        }
        buf.push(byte[0]);
        if buf.ends_with(b"\r\n\r\n") {
            break buf.len();
        }
        if buf.len() == 4 && buf.ends_with(b"\n\n") {
            break buf.len();
        }
    };
    let head = String::from_utf8_lossy(&buf[..header_end.saturating_sub(4)]).to_string();
    let mut lines = head.lines();
    let request_line = lines.next().ok_or("empty request")?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("/").to_string();
    let mut headers = Vec::new();
    for l in lines {
        if let Some((k, v)) = l.split_once(':') {
            headers.push((k.trim().to_ascii_lowercase(), v.trim().to_string()));
        }
    }
    let content_length: usize = headers
        .iter()
        .find(|(k, _)| k == "content-length")
        .and_then(|(_, v)| v.parse().ok())
        .unwrap_or(0);
    if headers.iter().any(|(k, v)| k == "transfer-encoding" && v.to_ascii_lowercase().contains("chunked")) {
        return Err("chunked transfer encoding not supported".into());
    }
    if content_length > MAX_BODY {
        return Err(format!("body exceeds {MAX_BODY} byte cap"));
    }
    let (path, query) = match target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (target.clone(), String::new()),
    };
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        // remainder of buf after headers
        let already = buf.len().saturating_sub(header_end);
        let need = content_length.min(already);
        body[..need].copy_from_slice(&buf[header_end..header_end + need]);
        if need < content_length {
            stream.read_exact(&mut body[need..]).map_err(|e| e.to_string())?;
        }
    }
    Ok(Request { method, path, query, body })
}

fn query_param(query: &str, key: &str) -> Option<String> {
    query.split('&').filter_map(|pair| pair.split_once('=')).find(|(k, _)| *k == key).map(|(_, v)| v.to_string())
}

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.flush();
}

fn json_error(msg: &str) -> String {
    format!("{{\"ok\":false,\"error\":\"{}\"}}", json_escape(msg))
}

// ----------------------------------------------------------------- transcribe

fn transcribe(
    models: &tinyasr::Models,
    lang: &str,
    beam: usize,
    pcm: &[f32],
) -> Result<(String, Vec<tinyasr::Word>, f32), String> {
    let mut t = tinyasr::Transcription::new(models, lang, beam)?;
    // push in bounded chunks (the engine keeps its own sliding window)
    for chunk in pcm.chunks(16_000) {
        t.push(chunk);
    }
    t.finish();
    let mut words: Vec<tinyasr::Word> = Vec::new();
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
    let duration_s = pcm.len() as f32 / TARGET_RATE as f32;
    Ok((text, words, duration_s))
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

// ----------------------------------------------------------------------- main

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut model: Option<String> = None;
    let mut vad: Option<String> = None;
    let mut host = "127.0.0.1".to_string();
    let mut port: u16 = 8791;
    let mut lang: Option<String> = None;
    let mut threads: Option<usize> = None;
    let mut beam: usize = 4;

    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        let next = |i: &mut usize| -> Option<String> {
            *i += 1;
            args.get(*i).cloned()
        };
        match a {
            "--model" => model = next(&mut i),
            "--vad" => vad = next(&mut i),
            "--host" => host = next(&mut i).unwrap_or(host),
            "--port" => port = next(&mut i).and_then(|p| p.parse().ok()).unwrap_or(port),
            "--lang" => lang = next(&mut i),
            "--threads" => threads = next(&mut i).and_then(|t| t.parse().ok()),
            "--beam" => beam = next(&mut i).and_then(|b| b.parse().ok()).unwrap_or(beam),
            "-h" | "--help" => {
                println!("tinyasr-sttd {VERSION} — offline STT daemon for Construct U");
                println!("usage: tinyasr-sttd --model <asr.tzf> --vad <silero_vad.onnx> [--host 127.0.0.1] [--port 8791] [--lang en] [--threads N] [--beam N]");
                return;
            }
            other => {
                eprintln!("unknown argument: {other}");
                std::process::exit(2);
            }
        }
        i += 1;
    }
    let model = model.unwrap_or_else(|| { eprintln!("--model <path.tzf> is required"); std::process::exit(2) });
    let vad = vad.unwrap_or_else(|| { eprintln!("--vad <path.onnx> is required"); std::process::exit(2) });

    // Fail-closed external bind gate
    if host != "127.0.0.1" && host != "localhost" && host != "::1" {
        if std::env::var("CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL").ok().as_deref() != Some("1") {
            eprintln!("refusing to bind non-loopback host '{host}' (fail-closed).");
            eprintln!("set CONSTRUCT_U_TINYASR_ALLOW_EXTERNAL=1 to override — and know what you are doing.");
            std::process::exit(3);
        }
        eprintln!("WARNING: binding external host '{host}' — this daemon exposes transcription to your network.");
    }

    let mut models = match tinyasr::Models::load_file(&model, &vad) {
        Ok(m) => m,
        Err(e) => { eprintln!("model load failed: {e}"); std::process::exit(4); }
    };
    let t = threads.unwrap_or_else(|| std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1));
    models.set_threads(t);
    let langs = models.langs();
    let default_lang: String = match &lang {
        Some(l) => l.clone(),
        None => langs.first().map(|s| s.to_string()).unwrap_or_else(|| String::from("en")),
    };

    let listener = match TcpListener::bind((host.as_str(), port)) {
        Ok(l) => l,
        Err(e) => { eprintln!("bind {}:{port} failed: {e}", host); std::process::exit(5); }
    };
    eprintln!("{SERVICE} {VERSION} ready on http://{host}:{port} (tinyasr API v{}, langs: {}, threads: {t}, beam: {beam})",
        tinyasr::version(), langs.join(","));

    for stream in listener.incoming() {
        let mut stream = match stream { Ok(s) => s, Err(_) => continue };
        let started = Instant::now();
        let mut log_line = String::from("- - - -");
        let result = (|| -> Result<(String, &'static str), String> {
            let req = read_request(&mut stream)?;
            log_line = format!("{} {}{}", req.method, req.path, if req.query.is_empty() { String::new() } else { format!("?{}", req.query) });
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/health") => {
                    let body = format!(
                        "{{\"ok\":true,\"service\":\"{SERVICE}\",\"version\":\"{VERSION}\",\"tinyasr_api\":{},\"langs\":[{}],\"default_lang\":\"{}\",\"model\":\"{}\",\"threads\":{t},\"beam\":{beam},\"bind\":\"{host}:{port}\"}}",
                        tinyasr::version(),
                        langs.iter().map(|l| format!("\"{}\"", json_escape(l))).collect::<Vec<_>>().join(","),
                        json_escape(&default_lang),
                        json_escape(&model),
                    );
                    Ok((body, "200 OK"))
                }
                ("POST", "/transcribe") => {
                    let req_lang = query_param(&req.query, "lang").unwrap_or_else(|| default_lang.clone());
                    if !langs.iter().any(|l| l.eq_ignore_ascii_case(&req_lang)) {
                        let avail = langs.iter().map(|l| json_escape(l)).collect::<Vec<_>>().join(", ");
                        return Ok((format!("{{\"ok\":false,\"error\":\"language '{req_lang}' not in model; available: {avail}\"}}"), "400 Bad Request"));
                    }
                    let wav = parse_wav(&req.body)?;
                    let (text, words, duration_s) = match transcribe(&models, &req_lang, beam, &wav.samples) {
                        Ok(v) => v,
                        Err(e) => return Ok((json_error(&format!("transcription failed: {e}")), "500 Internal Server Error".into())),
                    };
                    let elapsed = started.elapsed();
                    let body = format!(
                        "{{\"ok\":true,\"lang\":\"{}\",\"text\":\"{}\",\"words\":{},\"audio_s\":{:.3},\"source_rate\":{},\"elapsed_ms\":{},\"rtf\":{:.4},\"tinyasr_api\":{}}}",
                        json_escape(&req_lang),
                        json_escape(&text),
                        words_json(&words),
                        duration_s,
                        wav.source_rate,
                        elapsed.as_millis(),
                        elapsed.as_secs_f64() / f64::from(duration_s.max(0.001f32)),
                        tinyasr::version(),
                    );
                    Ok((body, "200 OK"))
                }
                ("GET", "/") => Ok((format!("{{\"ok\":true,\"service\":\"{SERVICE}\",\"endpoints\":[\"GET /health\",\"POST /transcribe?lang=<code>\"]}}"), "200 OK")),
                _ => Ok((json_error("not found; try GET /health or POST /transcribe"), "404 Not Found")),
            }
        })();
        match result {
            Ok((body, status)) => {
                eprintln!("{} -> {} ({} ms)", log_line, status, started.elapsed().as_millis());
                respond(&mut stream, &status, &body);
            }
            Err(e) => {
                eprintln!("{} -> 400 ({})", log_line, e);
                respond(&mut stream, "400 Bad Request", &json_error(&e));
            }
        }
    }
}
