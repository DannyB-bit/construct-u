//! Built-in OpenAI-compatible HTTP/1.1 + CORS + SSE server on `127.0.0.1:8080`.
//! Runs directly inside Construct U (Android APK & Desktop) with zero Python / zero Termux.
//!
//! Copyright (c) 2026 TheAiCollective.art — Apache-2.0 License

use crate::downloader::{
    delete_installed_model, download_model, find_installed_model, find_spec, list_installed_models,
    DownloaderState,
};
use crate::engine::{free_disk_gib, EmbeddedEngine};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone)]
pub struct AppState {
    pub engine: EmbeddedEngine,
    pub downloader: Arc<DownloaderState>,
    pub models_root: PathBuf,
}

impl AppState {
    pub fn status_json(&self) -> Value {
        let meta = self.engine.get_meta();
        let dl = self.downloader.snapshot();
        let stats = self.engine.get_stats();
        let installed = list_installed_models(&self.models_root);
        json!({
            "ok": meta.ready,
            "embedded": true,
            "engine": "feq-v4.6-native",
            "active_model": meta.active_model,
            "loading_model": meta.loading_model,
            "arch": meta.arch,
            "mode": meta.mode,
            "error": meta.last_error,
            "free_disk_gib": free_disk_gib(&self.models_root),
            "installed_models": installed,
            "download": dl,
            "last_stats": {
                "phase": stats.phase,
                "prefill_done": stats.prefill_done,
                "prefill_total": stats.prefill_total,
                "decode_tps": stats.decode_tps,
                "lru_hit_pct": stats.lru_hit_pct,
                "nvme_gib": stats.nvme_gib,
            }
        })
    }

    pub fn start_download(&self, model_id: &str, tier: &str) -> Result<Value, String> {
        let spec = find_spec(model_id).ok_or_else(|| format!("Unknown model: {}", model_id))?;
        if self.downloader.is_active() {
            return Err("A download is already in progress.".to_string());
        }
        let clean_tier = if tier.eq_ignore_ascii_case("rvq92") {
            "rvq92"
        } else {
            "nvq2f68"
        }
        .to_string();

        // If already complete on disk, load directly!
        if let Some(existing) = find_installed_model(&self.models_root, spec.id) {
            let state = self.clone();
            let mid = spec.id.to_string();
            let t = clean_tier.clone();
            thread::spawn(move || {
                let _ = state.engine.load_model(&mid, &existing, &t);
            });
            return Ok(json!({ "ok": true, "already_installed": true, "model": spec.id }));
        }

        let state = self.clone();
        let t = clean_tier.clone();
        thread::spawn(move || {
            if let Ok(dest) = download_model(&state.models_root, spec, &t, &state.downloader) {
                let _ = state.engine.load_model(spec.id, &dest, &t);
            }
        });
        Ok(json!({ "ok": true, "started": true, "model": spec.id, "tier": clean_tier }))
    }

    pub fn load_installed(&self, model_id: &str, tier: &str) -> Result<Value, String> {
        let spec = find_spec(model_id).ok_or_else(|| format!("Unknown model: {}", model_id))?;
        let root = find_installed_model(&self.models_root, spec.id)
            .ok_or_else(|| format!("{} is not downloaded yet.", spec.display_name))?;
        let t = if tier.eq_ignore_ascii_case("rvq92") {
            "rvq92"
        } else {
            "nvq2f68"
        }
        .to_string();
        let state = self.clone();
        let mid = spec.id.to_string();
        thread::spawn(move || {
            let _ = state.engine.load_model(&mid, &root, &t);
        });
        Ok(json!({ "ok": true, "loading": true, "model": spec.id }))
    }

    pub fn delete_model(&self, model_id: &str) -> Result<Value, String> {
        let spec = find_spec(model_id).ok_or_else(|| format!("Unknown model: {}", model_id))?;
        let dl = self.downloader.snapshot();
        if dl.active && dl.model == spec.id {
            self.downloader.cancel_active();
        }
        self.engine.unload_model(spec.id);
        let removed = delete_installed_model(&self.models_root, spec.id)?;
        let mut st = self.status_json();
        st["deleted"] = json!(removed);
        Ok(st)
    }
}

pub fn spawn_embedded_server(state: AppState) {
    // Auto-load any already-downloaded model in the background (prefers Muse-Glimmer on startup).
    let auto_state = state.clone();
    thread::spawn(move || {
        let installed = list_installed_models(&auto_state.models_root);
        if let Some(first) = installed.first() {
            if let Some(root) = find_installed_model(&auto_state.models_root, first) {
                let _ = auto_state.engine.load_model(first, &root, "nvq2f68");
            }
        }
    });

    thread::spawn(move || {
        let listener = match TcpListener::bind("127.0.0.1:8080") {
            Ok(l) => l,
            Err(e) => {
                // External `feq serve` already bound :8080 — gracefully stand aside.
                eprintln!("[feq_embedded] :8080 unavailable ({}), deferring to external server", e);
                return;
            }
        };
        eprintln!("[feq_embedded] Native FEQ v4.6 HTTP server listening on http://127.0.0.1:8080");
        for stream in listener.incoming() {
            if let Ok(s) = stream {
                let st = state.clone();
                thread::spawn(move || {
                    let _ = handle_connection(s, st);
                });
            }
        }
    });
}

fn cors_headers() -> &'static str {
    "Access-Control-Allow-Origin: *\r\n\
     Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
     Access-Control-Allow-Headers: Content-Type, Authorization\r\n"
}

fn write_json(stream: &mut TcpStream, code: u16, status_text: &str, body: &Value) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
    let hdr = format!(
        "HTTP/1.1 {} {}\r\n{}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        code,
        status_text,
        cors_headers(),
        bytes.len()
    );
    stream.write_all(hdr.as_bytes())?;
    stream.write_all(&bytes)?;
    stream.flush()
}

fn unix_ts() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn parse_messages(req: &Value) -> Vec<(String, String)> {
    let mut out = Vec::new();
    if let Some(arr) = req.get("messages").and_then(|v| v.as_array()) {
        for msg in arr {
            let role = msg
                .get("role")
                .and_then(|v| v.as_str())
                .unwrap_or("user")
                .to_string();
            let content = if let Some(s) = msg.get("content").and_then(|v| v.as_str()) {
                s.to_string()
            } else if let Some(parts) = msg.get("content").and_then(|v| v.as_array()) {
                parts
                    .iter()
                    .filter_map(|p| {
                        if p.get("type").and_then(|v| v.as_str()) == Some("text") {
                            p.get("text").and_then(|v| v.as_str())
                        } else {
                            None
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            } else {
                String::new()
            };
            out.push((role, content));
        }
    }
    out
}

fn handle_connection(stream: TcpStream, state: AppState) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_ascii_uppercase();
    let raw_path = parts.next().unwrap_or("/");
    let path = raw_path
        .split('?')
        .next()
        .unwrap_or("/")
        .trim_end_matches('/');
    let route = if path.is_empty() { "/" } else { path };

    let mut content_len: usize = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    let mut body_bytes = vec![0u8; content_len.min(16 * 1024 * 1024)];
    if !body_bytes.is_empty() {
        reader.read_exact(&mut body_bytes)?;
    }

    let mut writer = stream;

    if method == "OPTIONS" {
        let hdr = format!(
            "HTTP/1.1 204 No Content\r\n{}Content-Length: 0\r\nConnection: close\r\n\r\n",
            cors_headers()
        );
        writer.write_all(hdr.as_bytes())?;
        return writer.flush();
    }

    match (method.as_str(), route) {
        ("GET", "/health") => {
            let meta = state.engine.get_meta();
            write_json(
                &mut writer,
                200,
                "OK",
                &json!({
                    "status": "ok",
                    "embedded": true,
                    "ready": meta.ready,
                    "model": meta.active_model.unwrap_or_default(),
                    "mode": meta.mode
                }),
            )
        }
        ("GET", "/v1/models") => {
            let meta = state.engine.get_meta();
            let mut data = Vec::new();
            if let Some(active) = meta.active_model {
                data.push(json!({
                    "id": active,
                    "object": "model",
                    "created": unix_ts(),
                    "owned_by": "TheAiCollective.art"
                }));
            }
            for m in list_installed_models(&state.models_root) {
                if !data.iter().any(|x| x.get("id").and_then(|v| v.as_str()) == Some(m.as_str())) {
                    data.push(json!({
                        "id": m,
                        "object": "model",
                        "created": unix_ts(),
                        "owned_by": "TheAiCollective.art"
                    }));
                }
            }
            write_json(&mut writer, 200, "OK", &json!({ "object": "list", "data": data }))
        }
        ("GET", "/v1/feq/status") => {
            write_json(&mut writer, 200, "OK", &state.status_json())
        }
        ("POST", "/v1/feq/mode") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let mode = req.get("mode").and_then(|v| v.as_str()).unwrap_or("turbo");
            match state.engine.set_mode(mode) {
                Ok(()) => write_json(&mut writer, 200, "OK", &state.status_json()),
                Err(e) => write_json(&mut writer, 400, "Bad Request", &json!({ "ok": false, "error": { "message": e } })),
            }
        }
        ("POST", "/v1/feq/download") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let model_id = req
                .get("model")
                .and_then(|v| v.as_str())
                .unwrap_or("muse-glimmer-1.5-30b");
            let tier = req
                .get("tier")
                .and_then(|v| v.as_str())
                .unwrap_or("nvq2f68");
            match state.start_download(model_id, tier) {
                Ok(val) => write_json(&mut writer, 200, "OK", &val),
                Err(e) => write_json(&mut writer, 400, "Bad Request", &json!({ "ok": false, "error": { "message": e } })),
            }
        }
        ("POST", "/v1/feq/cancel-download") => {
            state.downloader.cancel_active();
            write_json(&mut writer, 200, "OK", &json!({ "ok": true, "cancelled": true }))
        }
        ("POST", "/v1/feq/load") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let model_id = req
                .get("model")
                .and_then(|v| v.as_str())
                .unwrap_or("muse-glimmer-1.5-30b");
            let tier = req
                .get("tier")
                .and_then(|v| v.as_str())
                .unwrap_or("nvq2f68");
            match state.load_installed(model_id, tier) {
                Ok(val) => write_json(&mut writer, 200, "OK", &val),
                Err(e) => write_json(&mut writer, 400, "Bad Request", &json!({ "ok": false, "error": { "message": e } })),
            }
        }
        ("POST", "/v1/feq/delete") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let model_id = req
                .get("model")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            match state.delete_model(model_id) {
                Ok(val) => write_json(&mut writer, 200, "OK", &val),
                Err(e) => write_json(&mut writer, 400, "Bad Request", &json!({ "ok": false, "error": { "message": e } })),
            }
        }
        ("POST", "/v1/chat/completions") => {
            let meta_now = state.engine.get_meta();
            if meta_now.loading_model.is_some() {
                return write_json(
                    &mut writer,
                    503,
                    "Service Unavailable",
                    &json!({ "error": { "message": "Model is still loading — please wait a few seconds." } }),
                );
            }
            if !meta_now.ready {
                return write_json(
                    &mut writer,
                    503,
                    "Service Unavailable",
                    &json!({ "error": { "message": "No local model loaded. Tap Download & Start to install Muse-Glimmer-1.5-30B or Qwen4-35B." } }),
                );
            }
            let req: Value = match serde_json::from_slice(&body_bytes) {
                Ok(v) => v,
                Err(e) => {
                    return write_json(
                        &mut writer,
                        400,
                        "Bad Request",
                        &json!({ "error": { "message": format!("Invalid JSON: {}", e) } }),
                    );
                }
            };
            if let Some(m) = req.get("mode").and_then(|v| v.as_str()) {
                if matches!(m, "auto" | "exact" | "turbo" | "canp") {
                    let _ = state.engine.set_mode(m);
                }
            }
            let messages = parse_messages(&req);
            let max_tokens = req.get("max_tokens").and_then(|v| v.as_i64()).unwrap_or(512) as i32;
            let stream = req.get("stream").and_then(|v| v.as_bool()).unwrap_or(false);
            let think = req
                .pointer("/chat_template_kwargs/enable_thinking")
                .and_then(|v| v.as_bool())
                .or_else(|| req.pointer("/extra_body/think").and_then(|v| v.as_bool()))
                .or_else(|| req.get("think").and_then(|v| v.as_bool()))
                .unwrap_or(false);
            let temp = req.get("temperature").and_then(|v| v.as_f64()).unwrap_or(0.35) as f32;
            let top_p = req.get("top_p").and_then(|v| v.as_f64()).unwrap_or(0.9) as f32;
            let top_k = req.get("top_k").and_then(|v| v.as_i64()).unwrap_or(20) as i32;
            let rep_pen = req
                .get("repeat_penalty")
                .and_then(|v| v.as_f64())
                .unwrap_or(if temp > 0.0 { 1.06 } else { 1.0 }) as f32;
            let seed = req.get("seed").and_then(|v| v.as_u64()).unwrap_or(0);
            let created = unix_ts();
            let cid = format!("chatcmpl-{}", created);
            let model_name = req
                .get("model")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| state.engine.get_meta().active_model)
                .unwrap_or_else(|| "muse-glimmer-1.5-30b".to_string());

            if !stream {
                match state.engine.generate(&messages, think, max_tokens, temp, top_p, top_k, rep_pen, seed, None) {
                    Ok((content, reasoning)) => {
                        let mut msg = json!({ "role": "assistant", "content": content });
                        if !reasoning.is_empty() {
                            msg["reasoning_content"] = Value::String(reasoning);
                        }
                        write_json(
                            &mut writer,
                            200,
                            "OK",
                            &json!({
                                "id": cid,
                                "object": "chat.completion",
                                "created": created,
                                "model": model_name,
                                "choices": [{ "index": 0, "message": msg, "finish_reason": "stop" }],
                                "feq_stats": state.engine.get_stats()
                            }),
                        )
                    }
                    Err(e) => write_json(
                        &mut writer,
                        503,
                        "Service Unavailable",
                        &json!({ "error": { "message": e } }),
                    ),
                }
            } else {
                let hdr = format!(
                    "HTTP/1.1 200 OK\r\n{}Content-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
                    cors_headers()
                );
                writer.write_all(hdr.as_bytes())?;
                writer.flush()?;

                let (tx, rx) = mpsc::channel::<String>();
                let eng = state.engine.clone();
                let worker = thread::spawn(move || {
                    eng.generate(&messages, think, max_tokens, temp, top_p, top_k, rep_pen, seed, Some(tx))
                });

                for delta in rx {
                    let evt = json!({
                        "id": cid,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": model_name,
                        "choices": [{ "index": 0, "delta": { "content": delta }, "finish_reason": null }],
                        "feq_stats": state.engine.get_stats()
                    });
                    let line = format!("data: {}\n\n", evt);
                    if writer.write_all(line.as_bytes()).is_err() || writer.flush().is_err() {
                        break;
                    }
                }
                let _ = worker.join();
                let done = json!({
                    "id": cid,
                    "object": "chat.completion.chunk",
                    "created": created,
                    "model": model_name,
                    "choices": [{ "index": 0, "delta": {}, "finish_reason": "stop" }],
                    "feq_stats": state.engine.get_stats()
                });
                let _ = writer.write_all(format!("data: {}\n\ndata: [DONE]\n\n", done).as_bytes());
                writer.flush()
            }
        }
        _ => write_json(
            &mut writer,
            404,
            "Not Found",
            &json!({ "error": { "message": format!("Not found: {}", route) } }),
        ),
    }
}
