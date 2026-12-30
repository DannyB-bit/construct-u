//! Built-in OpenAI-compatible HTTP/1.1 + CORS + SSE server on `127.0.0.1:8080`.
//! Runs directly inside Construct U (Android APK & Desktop) with zero Python / zero Termux.
//!
//! Copyright (c) 2026 TheAiCollective.art — Apache-2.0 License

use crate::downloader::{
    delete_installed_model, download_model, find_installed_model, find_spec, list_installed_models,
    DownloaderState,
};
use crate::engine::{free_disk_gib, EmbeddedEngine};
use regex::Regex;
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
            "engine": "feq-v4.7.5-native",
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
        eprintln!("[feq_embedded] Native FEQ v4.7.5 HTTP server listening on http://127.0.0.1:8080");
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
        ("GET", "/v1/web/search") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let val = native_live_web_search(&q);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("GET", "/v1/web/github") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let repo = extract_query_param(raw_path, "repo").unwrap_or_default();
            let val = native_github_search(&q, &repo);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("GET", "/v1/web/hf") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let repo = extract_query_param(raw_path, "repo").unwrap_or_default();
            let val = native_hf_search(&q, &repo);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("GET", "/v1/web/kaggle") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let val = native_kaggle_search(&q);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("GET", "/v1/web/arxiv") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let id = extract_query_param(raw_path, "id").unwrap_or_default();
            let val = native_arxiv_search(&q, &id);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("GET", "/v1/web/option_rag") => {
            let q = extract_query_param(raw_path, "q").unwrap_or_default();
            let val = native_option_rag(&q);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("POST", "/v1/web/option_rag") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let q = req
                .get("question")
                .or_else(|| req.get("q"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let val = native_option_rag(q);
            write_json(&mut writer, 200, "OK", &val)
        }
        ("POST", "/v1/feq/warm") => {
            let req: Value = serde_json::from_slice(&body_bytes).unwrap_or(json!({}));
            let messages = parse_messages(&req);
            let think = req.get("think").and_then(|v| v.as_bool()).unwrap_or(false);
            match state.engine.warm(&messages, think) {
                Ok(val) => write_json(&mut writer, 200, "OK", &val),
                Err(e) => write_json(&mut writer, 400, "Bad Request", &json!({ "ok": false, "error": e })),
            }
        }
        ("GET", "/v1/web/fetch") => {
            let u = extract_query_param(raw_path, "url").unwrap_or_default();
            let val = native_live_web_fetch(&u);
            let code = if val.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) { 200 } else { 400 };
            let txt = if code == 200 { "OK" } else { "Bad Request" };
            write_json(&mut writer, code, txt, &val)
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
            let is_muse = meta_now.arch.as_deref() == Some("muse_glimmer_1_5_30b");
            let temp = req.get("temperature").and_then(|v| v.as_f64()).unwrap_or(0.2) as f32;
            let top_p = req.get("top_p").and_then(|v| v.as_f64()).unwrap_or(0.95) as f32;
            let default_top_k = if is_muse { 64 } else { 20 };
            let top_k = req.get("top_k").and_then(|v| v.as_i64()).unwrap_or(default_top_k) as i32;
            let rep_pen = req
                .get("repeat_penalty")
                .and_then(|v| v.as_f64())
                .unwrap_or(if temp > 0.0 { 1.02 } else { 1.0 }) as f32;
            let seed = req.get("seed").and_then(|v| v.as_u64()).unwrap_or(0);
            let loop_guard = req.get("loop_guard").and_then(|v| v.as_bool()).unwrap_or(true);
            let created = unix_ts();
            let cid = format!("chatcmpl-{}", created);
            let model_name = req
                .get("model")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| state.engine.get_meta().active_model)
                .unwrap_or_else(|| "muse-glimmer-1.5-30b".to_string());

            if !stream {
                match state.engine.generate_with_options(&messages, think, max_tokens, temp, top_p, top_k, rep_pen, seed, loop_guard, None) {
                    Ok(out) => {
                        let mut msg = json!({ "role": "assistant", "content": out.content });
                        if !out.reasoning.is_empty() {
                            msg["reasoning_content"] = Value::String(out.reasoning);
                        }
                        let mut body = json!({
                            "id": cid,
                            "object": "chat.completion",
                            "created": created,
                            "model": model_name,
                            "choices": [{ "index": 0, "message": msg, "finish_reason": out.finish_reason }],
                            "feq_stats": state.engine.get_stats()
                        });
                        if let Some(lt) = out.loop_trip {
                            body["loop_guard"] = json!({
                                "tripped": true,
                                "reason": lt.reason,
                                "period_chars": lt.period_chars,
                                "trim_chars": lt.trim_chars,
                                "sample": lt.sample
                            });
                        }
                        write_json(&mut writer, 200, "OK", &body)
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
                    eng.generate_with_options(&messages, think, max_tokens, temp, top_p, top_k, rep_pen, seed, loop_guard, Some(tx))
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
                let mut finish_reason = "stop";
                let mut lg_val = Value::Null;
                if let Ok(Ok(out)) = worker.join() {
                    finish_reason = out.finish_reason;
                    if let Some(lt) = out.loop_trip {
                        lg_val = json!({
                            "tripped": true,
                            "reason": lt.reason,
                            "period_chars": lt.period_chars,
                            "trim_chars": lt.trim_chars,
                            "sample": lt.sample
                        });
                    }
                }
                let mut done = json!({
                    "id": cid,
                    "object": "chat.completion.chunk",
                    "created": created,
                    "model": model_name,
                    "choices": [{ "index": 0, "delta": {}, "finish_reason": finish_reason }],
                    "feq_stats": state.engine.get_stats()
                });
                if !lg_val.is_null() {
                    done["loop_guard"] = lg_val;
                }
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

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hi = (bytes[i + 1] as char).to_digit(16);
                let lo = (bytes[i + 2] as char).to_digit(16);
                if let (Some(h), Some(l)) = (hi, lo) {
                    out.push(((h << 4) | l) as u8);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn extract_query_param(raw_path: &str, key: &str) -> Option<String> {
    let (_, qs) = raw_path.split_once('?')?;
    for pair in qs.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(percent_decode(v));
            }
        }
    }
    None
}

fn url_encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
}

fn parse_rss_items(xml: &str, limit: usize) -> Vec<Value> {
    let item_re = Regex::new(r"(?is)<item>(.*?)</item>").unwrap();
    let title_re = Regex::new(r"(?is)<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>").unwrap();
    let link_re = Regex::new(r"(?is)<link>(.*?)</link>").unwrap();
    let pub_re = Regex::new(r"(?is)<pubDate>(.*?)</pubDate>").unwrap();
    let src_re = Regex::new(r"(?is)<source[^>]*>(.*?)</source>").unwrap();
    let mut out = Vec::new();
    for cap in item_re.captures_iter(xml).take(limit) {
        let block = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let title = title_re
            .captures(block)
            .and_then(|c| c.get(1))
            .map(|m| decode_html_entities(m.as_str().trim()))
            .unwrap_or_default();
        let url = link_re
            .captures(block)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
            .unwrap_or_default();
        let pub_date = pub_re
            .captures(block)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
            .unwrap_or_default();
        let src_name = src_re
            .captures(block)
            .and_then(|c| c.get(1))
            .map(|m| decode_html_entities(m.as_str().trim()))
            .unwrap_or_else(|| "Google News".to_string());
        if !title.is_empty() && !url.is_empty() {
            let snippet = if pub_date.is_empty() {
                src_name
            } else {
                format!("{} · {}", src_name, pub_date)
            };
            out.push(json!({
                "title": title,
                "url": url,
                "snippet": snippet,
                "source": "Live News"
            }));
        }
    }
    out
}

fn is_public_http_url(url: &str) -> bool {
    let trimmed = url.trim();
    let rest = if let Some(r) = trimmed.strip_prefix("https://") {
        r
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        r
    } else {
        return false;
    };
    let authority = rest.split(&['/', '?', '#'][..]).next().unwrap_or("");
    let host_raw = if authority.starts_with('[') {
        authority.split(']').next().unwrap_or("").trim_start_matches('[')
    } else {
        authority.split(':').next().unwrap_or("")
    };
    let host = host_raw.trim().to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host == "::1"
        || host == "0.0.0.0"
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.starts_with("127.")
        || host.starts_with("10.")
        || host.starts_with("192.168.")
        || host.starts_with("169.254.")
    {
        return false;
    }
    if let Some(after_172) = host.strip_prefix("172.") {
        if let Some(oct2) = after_172.split('.').next().and_then(|s| s.parse::<u8>().ok()) {
            if (16..=31).contains(&oct2) {
                return false;
            }
        }
    }
    true
}

fn native_live_weather(query: &str) -> Option<Value> {
    let wx_re = Regex::new(r"(?i)\b(weather|forecast|temperature|rain|snow)\b").ok()?;
    if !wx_re.is_match(query) {
        return None;
    }
    let loc_re = Regex::new(r"(?i)\b(?:in|for|at)\s+([A-Za-z][A-Za-z .,'-]{1,40})").ok()?;
    let raw_loc = loc_re
        .captures(query)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
        .unwrap_or_else(|| query.to_string());
    let strip_re = Regex::new(r"(?i)\b(what|is|the|weather|forecast|temperature|like|today|tonight|tomorrow|right|now|outside|current|in|for|at|rain|snow)\b").ok()?;
    let loc = strip_re.replace_all(&raw_loc, " ").trim().trim_matches(|c: char| " ?.,!".contains(c)).to_string();
    if loc.is_empty() {
        return None;
    }
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(4)).build();
    let geo_url = format!("https://geocoding-api.open-meteo.com/v1/search?name={}&count=1&format=json", url_encode_component(&loc));
    let geo: Value = agent.get(&geo_url).set("User-Agent", "ConstructU/1.28").call().ok()?.into_json().ok()?;
    let p = geo.get("results")?.as_array()?.first()?;
    let lat = p.get("latitude")?.as_f64()?;
    let lon = p.get("longitude")?.as_f64()?;
    let name = p.get("name").and_then(|v| v.as_str()).unwrap_or(&loc);
    let fc_url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current_weather=true&temperature_unit=fahrenheit&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto",
        lat, lon
    );
    let fc: Value = agent.get(&fc_url).set("User-Agent", "ConstructU/1.28").call().ok()?.into_json().ok()?;
    let cw = fc.get("current_weather")?;
    let temp_f = cw.get("temperature")?.as_f64()?;
    let temp_c = ((temp_f - 32.0) * 5.0 / 9.0 * 10.0).round() / 10.0;
    let wind = cw.get("windspeed").and_then(|v| v.as_f64()).unwrap_or(0.0);
    Some(json!({
        "title": format!("Weather in {}: {}°F ({}°C)", name, temp_f, temp_c),
        "url": format!("https://open-meteo.com/en/docs#latitude={}&longitude={}", lat, lon),
        "snippet": format!("Current temperature: {}°F ({}°C), wind {} km/h.", temp_f, temp_c, wind),
        "source": "Live Weather"
    }))
}

fn classify_search_intent(query: &str) -> &'static str {
    let low = query.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
    if has(&["kaggle", "competition", "leaderboard", "dataset", "benchmark"]) {
        "datasets"
    } else if has(&[
        "arxiv",
        "paper",
        "preprint",
        "transformer",
        "quantiz",
        "speculative",
        "lora",
        "huggingface",
        "hugging face",
        "gguf",
        "safetensors",
    ]) {
        "ml-research"
    } else if has(&[
        "github",
        "repo",
        "rust",
        "python",
        "typescript",
        "javascript",
        "c++",
        "compiler",
        "crate",
        "npm",
        "pypi",
        "bug",
        "error",
        "api",
        "sdk",
    ]) {
        "code"
    } else if has(&[
        "news", "today", "tonight", "weather", "score", "kickoff", "game", "price", "bitcoin", "btc",
        "eth", "stock",
    ]) {
        "live-news"
    } else {
        "general"
    }
}

fn parse_arxiv_atom(xml: &str, max_items: usize) -> Vec<Value> {
    let entry_re = match Regex::new(r"(?is)<entry>(.*?)</entry>") {
        Ok(r) => r,
        Err(_) => return Vec::new(),
    };
    let tag_text = |block: &str, tag: &str| -> String {
        let pat = format!(r"(?is)<{}[^>]*>(.*?)</{}>", tag, tag);
        Regex::new(&pat)
            .ok()
            .and_then(|r| r.captures(block))
            .and_then(|c| c.get(1))
            .map(|m| decode_html_entities(&m.as_str().split_whitespace().collect::<Vec<_>>().join(" ")))
            .unwrap_or_default()
    };
    let mut out = Vec::new();
    for cap in entry_re.captures_iter(xml).take(max_items) {
        let blk = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let title = tag_text(blk, "title");
        let summary = tag_text(blk, "summary");
        let aid = tag_text(blk, "id");
        let pub_d: String = tag_text(blk, "published").chars().take(10).collect();
        if !title.is_empty() && !aid.is_empty() {
            let snip: String = summary.chars().take(320).collect();
            out.push(json!({
                "title": title,
                "url": aid,
                "snippet": format!("{} — {}", pub_d, snip),
                "source": "Preprints"
            }));
        }
    }
    out
}

fn native_github_search(query: &str, repo: &str) -> Value {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(4)).build();
    let r_clean = repo.trim().trim_matches('/');
    if !r_clean.is_empty() && r_clean.contains('/') && !r_clean.contains(' ') {
        let url = format!("https://api.github.com/repos/{}", r_clean);
        if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.32").call() {
            if let Ok(meta) = resp.into_json::<Value>() {
                let item = json!({
                    "title": format!("{} (★ {})", meta.get("full_name").and_then(|v| v.as_str()).unwrap_or(r_clean), meta.get("stargazers_count").and_then(|v| v.as_u64()).unwrap_or(0)),
                    "url": meta.get("html_url").and_then(|v| v.as_str()).map(|s| s.to_string()).unwrap_or_else(|| format!("https://github.com/{}", r_clean)),
                    "snippet": format!("{} · forks {} · {}", meta.get("language").and_then(|v| v.as_str()).unwrap_or("multi"), meta.get("forks_count").and_then(|v| v.as_u64()).unwrap_or(0), meta.get("description").and_then(|v| v.as_str()).unwrap_or("")),
                    "source": "Open Code"
                });
                return json!({ "ok": true, "repo": r_clean, "results": [item] });
            }
        }
        return json!({ "ok": false, "repo": r_clean, "results": [] });
    }
    let q = query.trim();
    if q.is_empty() {
        return json!({ "ok": true, "query": "", "results": [] });
    }
    let url = format!("https://api.github.com/search/repositories?q={}&sort=stars&per_page=5", url_encode_component(q));
    let mut results = Vec::new();
    if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.32").call() {
        if let Ok(d) = resp.into_json::<Value>() {
            if let Some(items) = d.get("items").and_then(|v| v.as_array()) {
                for r in items.iter().take(5) {
                    if let (Some(name), Some(href)) = (
                        r.get("full_name").and_then(|v| v.as_str()),
                        r.get("html_url").and_then(|v| v.as_str()),
                    ) {
                        results.push(json!({
                            "title": name,
                            "url": href,
                            "snippet": format!("{} · ★ {} · {}", r.get("language").and_then(|v| v.as_str()).unwrap_or("multi"), r.get("stargazers_count").and_then(|v| v.as_u64()).unwrap_or(0), r.get("description").and_then(|v| v.as_str()).unwrap_or("Repository")),
                            "source": "Open Code"
                        }));
                    }
                }
            }
        }
    }
    json!({ "ok": true, "query": q, "results": results })
}

fn native_hf_search(query: &str, repo: &str) -> Value {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(4)).build();
    let r_clean = repo.trim().trim_matches('/');
    if !r_clean.is_empty() && r_clean.contains('/') && !r_clean.contains(' ') {
        let url = format!("https://huggingface.co/api/models/{}", r_clean);
        if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.32").call() {
            if let Ok(m) = resp.into_json::<Value>() {
                let item = json!({
                    "title": r_clean,
                    "url": format!("https://huggingface.co/{}", r_clean),
                    "snippet": format!("downloads={} · likes={} · {}", m.get("downloads").and_then(|v| v.as_u64()).unwrap_or(0), m.get("likes").and_then(|v| v.as_u64()).unwrap_or(0), m.get("pipeline_tag").and_then(|v| v.as_str()).unwrap_or("llm")),
                    "source": "Model Hub"
                });
                return json!({ "ok": true, "repo": r_clean, "results": [item] });
            }
        }
        return json!({ "ok": false, "repo": r_clean, "results": [] });
    }
    let q = query.trim();
    if q.is_empty() {
        return json!({ "ok": true, "query": "", "results": [] });
    }
    let url = format!("https://huggingface.co/api/models?search={}&sort=downloads&direction=-1&limit=5", url_encode_component(q));
    let mut results = Vec::new();
    if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.32").call() {
        if let Ok(Value::Array(rows)) = resp.into_json::<Value>() {
            for m in rows.iter().take(5) {
                if let Some(mid) = m.get("id").and_then(|v| v.as_str()) {
                    results.push(json!({
                        "title": mid,
                        "url": format!("https://huggingface.co/{}", mid),
                        "snippet": format!("model · downloads={} · likes={} · {}", m.get("downloads").and_then(|v| v.as_u64()).unwrap_or(0), m.get("likes").and_then(|v| v.as_u64()).unwrap_or(0), m.get("pipeline_tag").and_then(|v| v.as_str()).unwrap_or("llm")),
                        "source": "Model Hub"
                    }));
                }
            }
        }
    }
    json!({ "ok": true, "query": q, "results": results })
}

fn native_kaggle_search(query: &str) -> Value {
    let q = query.trim();
    if q.is_empty() {
        return json!({ "ok": true, "query": "", "results": [] });
    }
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(3)).build();
    let mut results = Vec::new();
    let comp_url = format!("https://www.kaggle.com/api/v1/competitions/list?search={}", url_encode_component(q));
    if let Ok(resp) = agent.get(&comp_url).set("User-Agent", "ConstructU/1.32").call() {
        if let Ok(Value::Array(rows)) = resp.into_json::<Value>() {
            for r in rows.iter().take(4) {
                let title = r.get("title").and_then(|v| v.as_str()).unwrap_or("");
                let ref_s = r.get("ref").and_then(|v| v.as_str()).unwrap_or("");
                if !title.is_empty() && !ref_s.is_empty() {
                    let href = if ref_s.starts_with("http") { ref_s.to_string() } else { format!("https://www.kaggle.com/competitions/{}", ref_s.trim_start_matches('/')) };
                    results.push(json!({
                        "title": title,
                        "url": href,
                        "snippet": format!("Competition · reward={} · metric={}", r.get("reward").and_then(|v| v.as_str()).unwrap_or("Knowledge"), r.get("evaluationMetric").and_then(|v| v.as_str()).unwrap_or("N/A")),
                        "source": "ML Benchmarks"
                    }));
                }
            }
        }
    }
    if results.is_empty() {
        let rss_url = format!("https://news.google.com/rss/search?q={}&hl=en-US&gl=US&ceid=US:en", url_encode_component(&format!("site:kaggle.com {}", q)));
        if let Ok(resp) = agent.get(&rss_url).set("User-Agent", "Mozilla/5.0 ConstructU/1.32").call() {
            if let Ok(xml) = resp.into_string() {
                for mut it in parse_rss_items(&xml, 4) {
                    it["source"] = json!("ML Benchmarks");
                    results.push(it);
                }
            }
        }
    }
    json!({ "ok": true, "query": q, "results": results })
}

fn native_arxiv_search(query: &str, id: &str) -> Value {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(4)).build();
    let aid = id.trim();
    let q = query.trim();
    let url = if !aid.is_empty() {
        format!("https://export.arxiv.org/api/query?id_list={}", url_encode_component(aid))
    } else if !q.is_empty() {
        format!("https://export.arxiv.org/api/query?search_query=all:{}&start=0&max_results=5&sortBy=relevance", url_encode_component(q))
    } else {
        return json!({ "ok": true, "query": "", "results": [] });
    };
    let mut results = Vec::new();
    if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.32").call() {
        if let Ok(xml) = resp.into_string() {
            results = parse_arxiv_atom(&xml, 5);
        }
    }
    json!({ "ok": true, "query": if !aid.is_empty() { aid } else { q }, "results": results })
}

fn is_hle_contaminated(text: &str) -> bool {
    let low = text.to_lowercase();
    low.contains("cais/hle")
        || low.contains("humanity's last exam")
        || low.contains("humanitys_last_exam")
        || low.contains("hle-diamond")
        || low.contains("hle-rolling")
        || low.contains("hle:3r2s:")
}

fn reconstruct_openalex_abstract_rs(inv: &Value) -> String {
    let Some(map) = inv.as_object() else {
        return String::new();
    };
    let mut pairs: Vec<(usize, &str)> = Vec::new();
    for (word, pos_val) in map {
        if let Some(arr) = pos_val.as_array() {
            for p in arr {
                if let Some(idx) = p.as_u64() {
                    if idx < 180 {
                        pairs.push((idx as usize, word.as_str()));
                    }
                }
            }
        }
    }
    pairs.sort_by_key(|(i, _)| *i);
    let mut s = pairs
        .into_iter()
        .map(|(_, w)| w)
        .collect::<Vec<_>>()
        .join(" ");
    if s.chars().count() > 600 {
        s = s.chars().take(600).collect();
    }
    s
}

fn native_option_rag(question: &str) -> Value {
    let q_trim = question.trim();
    if q_trim.is_empty() {
        return json!({ "ok": false, "error": "Empty question", "passages": [], "candidate_options": [], "evidence_confidence": "low" });
    }
    let t0 = std::time::Instant::now();
    // Compact search query: strip LaTeX punctuation and take first 7 informative words
    let cleaned: String = q_trim
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' { c } else { ' ' })
        .collect();
    let core_q = cleaned
        .split_whitespace()
        .filter(|w| w.len() >= 4)
        .take(7)
        .collect::<Vec<_>>()
        .join(" ");
    let mut passages: Vec<Value> = Vec::new();
    std::thread::scope(|s| {
        let wiki_h = s.spawn(|| {
            let agent = ureq::AgentBuilder::new().timeout(Duration::from_millis(1800)).build();
            let url = format!(
                "https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch={}&gsrlimit=4&prop=extracts|info&exintro=1&explaintext=1&exchars=900&inprop=url&format=json",
                url_encode_component(&core_q)
            );
            let mut out = Vec::new();
            if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.33 (+https://TheAiCollective.art)").call() {
                if let Ok(d) = resp.into_json::<Value>() {
                    if let Some(pages) = d.pointer("/query/pages").and_then(|v| v.as_object()) {
                        for p in pages.values() {
                            let title = p.get("title").and_then(|v| v.as_str()).unwrap_or("");
                            let ext = p.get("extract").and_then(|v| v.as_str()).unwrap_or("");
                            let href = p.get("fullurl").and_then(|v| v.as_str()).unwrap_or("");
                            if !title.is_empty() && !ext.is_empty() && !is_hle_contaminated(ext) && !is_hle_contaminated(href) {
                                let snip: String = ext.chars().take(320).collect();
                                out.push(json!({ "title": title, "url": href, "source": "Encyclopedia", "text": snip, "score": 5.0 }));
                            }
                        }
                    }
                }
            }
            out
        });
        let wd_h = s.spawn(|| {
            let agent = ureq::AgentBuilder::new().timeout(Duration::from_millis(1500)).build();
            let ent_q = core_q.split_whitespace().take(3).collect::<Vec<_>>().join(" ");
            let url = format!(
                "https://www.wikidata.org/w/api.php?action=wbsearchentities&search={}&language=en&limit=3&format=json",
                url_encode_component(&ent_q)
            );
            let mut out = Vec::new();
            if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.33 (+https://TheAiCollective.art)").call() {
                if let Ok(d) = resp.into_json::<Value>() {
                    if let Some(items) = d.get("search").and_then(|v| v.as_array()) {
                        for it in items {
                            let lbl = it.get("label").and_then(|v| v.as_str()).unwrap_or("");
                            let desc = it.get("description").and_then(|v| v.as_str()).unwrap_or("");
                            let uri = it.get("concepturi").and_then(|v| v.as_str()).unwrap_or("");
                            if !lbl.is_empty() && !desc.is_empty() && !is_hle_contaminated(desc) {
                                out.push(json!({ "title": lbl, "url": uri, "source": "Entity Facts", "text": format!("{}: {}", lbl, desc), "score": 3.5 }));
                            }
                        }
                    }
                }
            }
            out
        });
        let oa_h = s.spawn(|| {
            let agent = ureq::AgentBuilder::new().timeout(Duration::from_millis(2000)).build();
            let url = format!(
                "https://api.openalex.org/works?search={}&per-page=3&select=id,doi,title,publication_year,abstract_inverted_index&mailto=research@theaicollective.art",
                url_encode_component(&core_q)
            );
            let mut out = Vec::new();
            if let Ok(resp) = agent.get(&url).set("User-Agent", "ConstructU/1.33 (+https://TheAiCollective.art)").call() {
                if let Ok(d) = resp.into_json::<Value>() {
                    if let Some(rows) = d.get("results").and_then(|v| v.as_array()) {
                        for w in rows {
                            let title = w.get("title").and_then(|v| v.as_str()).unwrap_or("");
                            let href = w.get("doi").or_else(|| w.get("id")).and_then(|v| v.as_str()).unwrap_or("");
                            let abs = w.get("abstract_inverted_index").map(reconstruct_openalex_abstract_rs).unwrap_or_default();
                            if !title.is_empty() && !is_hle_contaminated(title) && !is_hle_contaminated(&abs) {
                                let snip: String = (if abs.is_empty() { title.to_string() } else { format!("{} — {}", title, abs) }).chars().take(320).collect();
                                out.push(json!({ "title": title, "url": href, "source": "Research Abstracts", "text": snip, "score": 5.5 }));
                            }
                        }
                    }
                }
            }
            out
        });
        for h in [oa_h, wiki_h, wd_h] {
            if let Ok(rows) = h.join() {
                passages.extend(rows);
            }
        }
    });
    let conf = if passages.len() >= 4 {
        "high"
    } else if passages.len() >= 2 {
        "medium"
    } else {
        "low"
    };
    let mut lines = vec![format!("[Option-RAG Grounded Evidence | confidence={}]", conf)];
    for (i, p) in passages.iter().take(5).enumerate() {
        lines.push(format!(
            "[{}] ({} · {}): {}",
            i + 1,
            p.get("source").and_then(|v| v.as_str()).unwrap_or("Web"),
            p.get("title").and_then(|v| v.as_str()).unwrap_or(""),
            p.get("text").and_then(|v| v.as_str()).unwrap_or("")
        ));
    }
    json!({
        "ok": true,
        "query": core_q,
        "evidence_confidence": conf,
        "candidate_options": [],
        "passages": passages,
        "prompt_pack": lines.join("\n"),
        "latency_ms": t0.elapsed().as_millis() as u64
    })
}

fn native_live_web_search(query: &str) -> Value {
    let q = query.trim();
    if q.is_empty() {
        return json!({ "ok": true, "query": "", "intent": "general", "results": [] });
    }
    let intent = classify_search_intent(q);
    let mut results = Vec::new();
    std::thread::scope(|s| {
        let wx_h = s.spawn(|| native_live_weather(q));
        let rss_h = s.spawn(|| {
            let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(4)).build();
            let low = q.to_lowercase();
            let is_news = low.contains("news") || low.contains("headline") || low.contains("top stories");
            let is_generic = is_news
                && low
                    .split(|c: char| !c.is_alphanumeric())
                    .filter(|w| !w.is_empty())
                    .all(|w| {
                        matches!(
                            w,
                            "top" | "latest" | "breaking" | "today" | "todays" | "current" | "daily"
                                | "main" | "major" | "live" | "news" | "headline" | "headlines"
                                | "story" | "stories" | "update" | "updates" | "u" | "s" | "us"
                                | "usa" | "america" | "american" | "national" | "world" | "global"
                                | "international" | "tech" | "technology" | "ai" | "business"
                                | "economy" | "finance" | "market" | "markets" | "sports" | "sport"
                                | "science" | "health" | "in" | "the" | "of" | "for" | "and"
                        )
                    });
            let rss_url = if is_generic {
                if low.contains("u.s") || low.contains(" us") || low.starts_with("us ") || low.contains("usa") || low.contains("america") || low.contains("national") {
                    "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en".to_string()
                } else if low.contains("world") || low.contains("global") || low.contains("international") {
                    "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en".to_string()
                } else if low.contains("tech") {
                    "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en".to_string()
                } else if low.contains("business") || low.contains("economy") || low.contains("finance") || low.contains("market") {
                    "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en".to_string()
                } else if low.contains("sport") {
                    "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en".to_string()
                } else if low.contains("science") {
                    "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-US&gl=US&ceid=US:en".to_string()
                } else {
                    "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en".to_string()
                }
            } else {
                format!(
                    "https://news.google.com/rss/search?q={}&hl=en-US&gl=US&ceid=US:en",
                    url_encode_component(q)
                )
            };
            agent
                .get(&rss_url)
                .set("User-Agent", "Mozilla/5.0 ConstructU/1.33")
                .call()
                .ok()
                .and_then(|r| r.into_string().ok())
                .map(|xml| parse_rss_items(&xml, 6))
                .unwrap_or_default()
        });
        let gh_h = if matches!(intent, "code" | "ml-research" | "datasets") {
            Some(s.spawn(|| native_github_search(q, "")))
        } else {
            None
        };
        let hf_h = if matches!(intent, "ml-research" | "datasets") {
            Some(s.spawn(|| native_hf_search(q, "")))
        } else {
            None
        };
        let ax_h = if matches!(intent, "ml-research" | "datasets") {
            Some(s.spawn(|| native_arxiv_search(q, "")))
        } else {
            None
        };
        let kg_h = if intent == "datasets" {
            Some(s.spawn(|| native_kaggle_search(q)))
        } else {
            None
        };
        if let Ok(Some(wx)) = wx_h.join() {
            results.push(wx);
        }
        if let Ok(rss) = rss_h.join() {
            results.extend(rss);
        }
        for h in [gh_h, hf_h, ax_h, kg_h].into_iter().flatten() {
            if let Ok(v) = h.join() {
                if let Some(arr) = v.get("results").and_then(|x| x.as_array()) {
                    results.extend(arr.iter().take(3).cloned());
                }
            }
        }
    });
    json!({ "ok": true, "query": q, "intent": intent, "results": results })
}

fn resolve_link_url(base_url: &str, href: &str) -> Option<String> {
    let h = href.trim();
    if h.is_empty()
        || h.starts_with('#')
        || h.starts_with("javascript:")
        || h.starts_with("mailto:")
        || h.starts_with("tel:")
    {
        return None;
    }
    let resolved = if h.starts_with("http://") || h.starts_with("https://") {
        h.to_string()
    } else if h.starts_with("//") {
        let scheme = base_url.split("://").next().unwrap_or("https");
        format!("{}:{}", scheme, h)
    } else {
        let scheme_end = base_url.find("://")? + 3;
        let rest = &base_url[scheme_end..];
        let origin_len = rest.find('/').unwrap_or(rest.len());
        let origin = &base_url[..scheme_end + origin_len];
        if h.starts_with('/') {
            format!("{}{}", origin, h)
        } else {
            let dir_base = match base_url.rfind('/') {
                Some(idx) if idx >= scheme_end + origin_len => &base_url[..idx + 1],
                _ => return Some(format!("{}/{}", origin, h)),
            };
            format!("{}{}", dir_base, h)
        }
    };
    let no_frag = resolved.split('#').next().unwrap_or("").to_string();
    if is_public_http_url(&no_frag) {
        Some(no_frag)
    } else {
        None
    }
}

fn extract_url_domain(url: &str) -> String {
    let rest = url.split("://").nth(1).unwrap_or(url);
    let host_port = rest.split('/').next().unwrap_or(rest);
    host_port.split(':').next().unwrap_or(host_port).to_lowercase()
}

fn native_live_web_fetch(url: &str) -> Value {
    let clean = url.trim();
    if !is_public_http_url(clean) {
        return json!({ "ok": false, "url": clean, "error": "Only public http:// and https:// URLs are allowed." });
    }
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(5)).build();
    let resp = match agent
        .get(clean)
        .set("User-Agent", "Mozilla/5.0 ConstructU/1.29")
        .set("Accept", "text/html,text/plain;q=0.9,*/*;q=0.5")
        .call()
    {
        Ok(r) => r,
        Err(e) => return json!({ "ok": false, "url": clean, "error": format!("Fetch failed: {}", e) }),
    };
    let raw_full = match resp.into_string() {
        Ok(s) => s,
        Err(e) => return json!({ "ok": false, "url": clean, "error": format!("Read failed: {}", e) }),
    };
    let raw_bytes = raw_full.len().min(200_000);
    let raw: String = raw_full.chars().take(200_000).collect();
    let domain = extract_url_domain(clean);

    let title_re = Regex::new(r"(?is)<title[^>]*>(.*?)</title>").unwrap();
    let title = title_re
        .captures(&raw)
        .and_then(|c| c.get(1))
        .map(|m| decode_html_entities(m.as_str().trim()))
        .unwrap_or_else(|| clean.to_string());

    let strip_blocks = Regex::new(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</(?:script|style|noscript|svg)>").unwrap();
    let body_html = strip_blocks.replace_all(&raw, " ").to_string();
    let tag_re = Regex::new(r"(?s)<[^>]+>").unwrap();
    let ws_re = Regex::new(r"\s+").unwrap();

    // Extract up to 8 deduplicated headings (h1-h3)
    let h_re = Regex::new(r"(?is)<h[1-3][^>]*>(.*?)</h[1-3]>").unwrap();
    let mut headings: Vec<String> = Vec::new();
    let mut seen_h: Vec<String> = Vec::new();
    for cap in h_re.captures_iter(&body_html) {
        if let Some(m) = cap.get(1) {
            let htxt = decode_html_entities(&tag_re.replace_all(m.as_str(), " "));
            let clean_h = ws_re.replace_all(&htxt, " ").trim().to_string();
            let low = clean_h.to_lowercase();
            if clean_h.len() >= 3 && !seen_h.contains(&low) {
                seen_h.push(low);
                headings.push(clean_h.chars().take(100).collect());
                if headings.len() >= 8 {
                    break;
                }
            }
        }
    }

    // Extract up to 18 deduplicated public clickable links
    let a_re = Regex::new(r#"(?is)<a\s[^>]*?href=["']([^"']+)["'][^>]*>(.*?)</a>"#).unwrap();
    let mut links: Vec<Value> = Vec::new();
    let mut seen_u: Vec<String> = Vec::new();
    for cap in a_re.captures_iter(&body_html) {
        let href_raw = cap.get(1).map(|m| decode_html_entities(m.as_str())).unwrap_or_default();
        let label_raw = cap.get(2).map(|m| m.as_str()).unwrap_or_default();
        if let Some(abs_u) = resolve_link_url(clean, &href_raw) {
            if seen_u.contains(&abs_u) {
                continue;
            }
            let lbl_stripped = decode_html_entities(&tag_re.replace_all(label_raw, " "));
            let lbl = ws_re.replace_all(&lbl_stripped, " ").trim().to_string();
            if lbl.len() < 2 {
                continue;
            }
            seen_u.push(abs_u.clone());
            let id = links.len() + 1;
            links.push(json!({
                "id": id,
                "text": lbl.chars().take(72).collect::<String>(),
                "url": abs_u
            }));
            if links.len() >= 18 {
                break;
            }
        }
    }

    let para_re = Regex::new(r"(?i)</?(?:p|div|li|tr|h[1-6]|section|article|header|footer|br)\b[^>]*>").unwrap();
    let para_html = para_re.replace_all(&body_html, "\n");
    let no_tags = decode_html_entities(&tag_re.replace_all(&para_html, " "));
    let hws_re = Regex::new(r"[ \t\r\f\v]+").unwrap();
    let text: String = no_tags
        .split('\n')
        .map(|ln| hws_re.replace_all(ln, " ").trim().to_string())
        .filter(|ln| !ln.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
        .chars()
        .take(10_000)
        .collect();
    let total_chars = text.chars().count();

    json!({
        "ok": true,
        "url": clean,
        "domain": domain,
        "title": title.chars().take(200).collect::<String>(),
        "headings": headings,
        "links": links,
        "text": text,
        "totalChars": total_chars,
        "bytes": raw_bytes
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_query_param() {
        assert_eq!(
            extract_query_param("/v1/web/search?q=Eagles+NFL+today&foo=1", "q").as_deref(),
            Some("Eagles NFL today")
        );
        assert_eq!(
            extract_query_param("/v1/web/fetch?url=https%3A%2F%2Fexample.com", "url").as_deref(),
            Some("https://example.com")
        );
    }

    #[test]
    fn test_is_public_http_url_blocks_ssrf() {
        assert!(is_public_http_url("https://example.com/news"));
        assert!(is_public_http_url("http://espn.com/nfl"));
        assert!(!is_public_http_url("http://127.0.0.1:8080/health"));
        assert!(!is_public_http_url("http://localhost:8766/exec"));
        assert!(!is_public_http_url("http://192.168.1.1/admin"));
        assert!(!is_public_http_url("http://10.0.0.5/secret"));
        assert!(!is_public_http_url("http://172.16.5.1/internal"));
        assert!(!is_public_http_url("file:///etc/passwd"));
    }

    #[test]
    fn test_parse_rss_items() {
        let xml = r#"<rss><channel><item><title><![CDATA[Texans vs. Eagles Time &amp; TV]]></title><link>https://example.com/game</link><pubDate>Thu, 24 Dec 2026 15:00:00 GMT</pubDate><source>ESPN</source></item></channel></rss>"#;
        let items = parse_rss_items(xml, 5);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["title"], "Texans vs. Eagles Time & TV");
        assert_eq!(items[0]["url"], "https://example.com/game");
        assert_eq!(items[0]["source"], "Live News");
    }

    #[test]
    fn test_classify_search_intent() {
        assert_eq!(classify_search_intent("latest kaggle competition leaderboard"), "datasets");
        assert_eq!(classify_search_intent("arxiv paper speculative decoding"), "ml-research");
        assert_eq!(classify_search_intent("rust github compiler error"), "code");
        assert_eq!(classify_search_intent("weather today in philadelphia"), "live-news");
        assert_eq!(classify_search_intent("best sourdough recipe"), "general");
    }

    #[test]
    fn test_parse_arxiv_atom() {
        let xml = r#"<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2601.00001v1</id><published>2026-01-01T12:00:00Z</published><title>Fast CPU Speculative Drafting</title><summary>Zero-weight prompt lookup accelerates local LLMs.</summary></entry></feed>"#;
        let items = parse_arxiv_atom(xml, 3);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["title"], "Fast CPU Speculative Drafting");
        assert_eq!(items[0]["source"], "Preprints");
        assert_eq!(items[0]["url"], "http://arxiv.org/abs/2601.00001v1");
    }
}
