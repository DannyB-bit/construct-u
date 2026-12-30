//! Safe Rust wrapper around the embedded pure-C11 FEQ v4.6 inference engines
//! (`qmxy_muse_glimmer_30b.c` and `qmxy_qwen4_256.c`).
//!
//! Copyright (c) 2026 TheAiCollective.art — Apache-2.0 License

use crate::downloader::{find_spec, resolve_tokenizer_path, resolve_weights_dir};
use crate::loop_guard::{sanitize_loop_tail, LoopTrip, StreamLoopBreaker};
use crate::tokenizer::{
    split_muse_glimmer_output, split_qwen4_output, trim_messages_to_budget, MuseStreamFilter,
    SimpleBPE, MG_EOS_0, MG_EOS_1, Q4_EOS, Q4_IM_END,
};
use serde::{Deserialize, Serialize};
use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_double, c_float, c_int, c_void};
use std::path::Path;
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};

type FeqTokCb = extern "C" fn(token_id: c_int, ctx: *mut c_void) -> c_int;
type FeqStatsCb = extern "C" fn(
    phase: *const c_char,
    done: c_int,
    total: c_int,
    tps: c_double,
    lru_pct: c_double,
    nvme_gib: c_double,
    ctx: *mut c_void,
);

extern "C" {
    fn feq_host_avail_ram_mib() -> c_double;
    fn feq_host_nproc() -> c_int;
    fn feq_free_disk_gib(path: *const c_char) -> c_double;

    fn feq_mg_init(
        weights_dir: *const c_char,
        use_rvq92: c_int,
        lru_mb: c_int,
        threads: c_int,
        max_ctx: c_int,
    ) -> *mut c_void;
    fn feq_mg_run_turn(
        handle: *mut c_void,
        prompt: *const c_int,
        n_prompt: c_int,
        gen_max: c_int,
        temp: c_float,
        top_p: c_float,
        top_k: c_int,
        rep_pen: c_float,
        seed: u64,
        tok_cb: Option<FeqTokCb>,
        stats_cb: Option<FeqStatsCb>,
        cb_ctx: *mut c_void,
    ) -> c_int;
    fn feq_mg_warm(handle: *mut c_void, prompt: *const c_int, n_prompt: c_int) -> c_int;
    fn feq_mg_free(handle: *mut c_void);

    fn feq_q4_init(
        weights_dir: *const c_char,
        lru_mb: c_int,
        threads: c_int,
        io_threads: c_int,
        max_ctx: c_int,
        moe_top_k: c_int,
        kv_i8: c_int,
    ) -> *mut c_void;
    fn feq_q4_run_turn(
        handle: *mut c_void,
        prompt: *const c_int,
        n_prompt: c_int,
        gen_max: c_int,
        moe_top_k: c_int,
        temp: c_float,
        top_p: c_float,
        top_k: c_int,
        rep_pen: c_float,
        seed: u64,
        tok_cb: Option<FeqTokCb>,
        stats_cb: Option<FeqStatsCb>,
        cb_ctx: *mut c_void,
    ) -> c_int;
    fn feq_q4_warm(
        handle: *mut c_void,
        prompt: *const c_int,
        n_prompt: c_int,
        moe_top_k: c_int,
    ) -> c_int;
    fn feq_q4_free(handle: *mut c_void);
}

pub fn free_disk_gib(path: &Path) -> Option<f64> {
    let cpath = CString::new(path.to_string_lossy().as_bytes()).ok()?;
    let val = unsafe { feq_free_disk_gib(cpath.as_ptr()) };
    if val >= 0.0 && val.is_finite() {
        Some((val * 100.0).round() / 100.0)
    } else {
        None
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct LiveStats {
    pub phase: String,
    pub prefill_done: i32,
    pub prefill_total: i32,
    pub decode_tps: f64,
    pub lru_hit_pct: f64,
    pub nvme_gib: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EngineMeta {
    pub ready: bool,
    pub active_model: Option<String>,
    pub loading_model: Option<String>,
    pub arch: Option<String>,
    pub mode: String,
    pub last_error: Option<String>,
}

impl Default for EngineMeta {
    fn default() -> Self {
        Self {
            ready: false,
            active_model: None,
            loading_model: None,
            arch: None,
            mode: "turbo".to_string(),
            last_error: None,
        }
    }
}

struct EngineInner {
    handle: *mut c_void,
    model_id: Option<String>,
    arch: Option<String>,
    tokenizer: Option<SimpleBPE>,
    max_ctx: usize,
}

unsafe impl Send for EngineInner {}

impl Drop for EngineInner {
    fn drop(&mut self) {
        self.free_handle();
    }
}

impl EngineInner {
    fn free_handle(&mut self) {
        if !self.handle.is_null() {
            unsafe {
                if self.arch.as_deref() == Some("muse_glimmer_1_5_30b") {
                    feq_mg_free(self.handle);
                } else {
                    feq_q4_free(self.handle);
                }
            }
            self.handle = std::ptr::null_mut();
        }
        self.model_id = None;
        self.arch = None;
        self.tokenizer = None;
    }
}

#[derive(Clone)]
pub struct EmbeddedEngine {
    inner: Arc<Mutex<EngineInner>>,
    pub meta: Arc<Mutex<EngineMeta>>,
    pub stats: Arc<Mutex<LiveStats>>,
}

struct CallbackCtx<'a> {
    tok: &'a SimpleBPE,
    is_muse: bool,
    raw_bytes: Vec<u8>,
    full_raw: String,
    muse_filter: MuseStreamFilter,
    loop_guard_enabled: bool,
    loop_breaker: StreamLoopBreaker,
    loop_trip: Option<LoopTrip>,
    tx: Option<Sender<String>>,
    stats: Arc<Mutex<LiveStats>>,
}

pub struct GenerateOutcome {
    pub content: String,
    pub reasoning: String,
    pub finish_reason: &'static str,
    pub loop_trip: Option<LoopTrip>,
}

extern "C" fn on_token_trampoline(token_id: c_int, ctx: *mut c_void) -> c_int {
    let cb = unsafe { &mut *(ctx as *mut CallbackCtx<'_>) };
    let is_eos = if cb.is_muse {
        token_id == MG_EOS_0 || token_id == MG_EOS_1
    } else {
        token_id == Q4_EOS || token_id == Q4_IM_END
    };
    if is_eos {
        return 1;
    }
    let mut delta = String::new();
    cb.tok.decode_token_bytes(token_id, &mut cb.raw_bytes, &mut delta);
    if !delta.is_empty() {
        cb.full_raw.push_str(&delta);
        if cb.loop_guard_enabled {
            if let Some(trip) = cb.loop_breaker.push(&delta) {
                cb.loop_trip = Some(trip);
                if let Some(tx) = &cb.tx {
                    let close_tag = if cb.full_raw.contains("<think>") && !cb.full_raw.contains("</think>") {
                        "</think>"
                    } else {
                        ""
                    };
                    let _ = tx.send(format!(
                        "{}\n\n*[Stopped a repetition loop — toggle Think OFF or rephrase.]*",
                        close_tag
                    ));
                }
                return 1; // Halt C11 FEQ generation immediately
            }
        }
        if let Some(tx) = &cb.tx {
            let emit_chunk = if cb.is_muse {
                cb.muse_filter.push(&delta)
            } else {
                delta
            };
            if !emit_chunk.is_empty() && tx.send(emit_chunk).is_err() {
                return 1; // Client disconnected — abort generation immediately
            }
        }
    }
    0
}

extern "C" fn on_stats_trampoline(
    phase: *const c_char,
    done: c_int,
    total: c_int,
    tps: c_double,
    lru_pct: c_double,
    nvme_gib: c_double,
    ctx: *mut c_void,
) {
    let cb = unsafe { &*(ctx as *const CallbackCtx<'_>) };
    let ph = if phase.is_null() {
        "decode"
    } else {
        unsafe { CStr::from_ptr(phase) }.to_str().unwrap_or("decode")
    };
    if let Ok(mut s) = cb.stats.lock() {
        s.phase = ph.to_string();
        if ph == "prefill" {
            s.prefill_done = done;
            s.prefill_total = total;
        } else {
            s.decode_tps = (tps * 100.0).round() / 100.0;
        }
        s.lru_hit_pct = (lru_pct * 10.0).round() / 10.0;
        s.nvme_gib = (nvme_gib * 100.0).round() / 100.0;
    }
}

impl EmbeddedEngine {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(EngineInner {
                handle: std::ptr::null_mut(),
                model_id: None,
                arch: None,
                tokenizer: None,
                max_ctx: 2048,
            })),
            meta: Arc::new(Mutex::new(EngineMeta::default())),
            stats: Arc::new(Mutex::new(LiveStats::default())),
        }
    }

    pub fn get_meta(&self) -> EngineMeta {
        self.meta.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn get_stats(&self) -> LiveStats {
        self.stats.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn set_mode(&self, mode: &str) -> Result<(), String> {
        let clean = mode.trim().to_ascii_lowercase();
        if !matches!(clean.as_str(), "auto" | "exact" | "turbo" | "canp") {
            return Err(format!("Unsupported mode: {}", mode));
        }
        if let Ok(mut m) = self.meta.lock() {
            m.mode = clean;
        }
        Ok(())
    }

    pub fn unload_model(&self, model_id: &str) {
        if let Ok(mut inner) = self.inner.lock() {
            if inner.model_id.as_deref() == Some(model_id) {
                inner.free_handle();
                if let Ok(mut m) = self.meta.lock() {
                    m.ready = false;
                    m.active_model = None;
                    m.loading_model = None;
                    m.arch = None;
                }
            }
        }
    }

    pub fn load_model(&self, model_id: &str, model_root: &Path, tier: &str) -> Result<(), String> {
        let spec = find_spec(model_id).ok_or_else(|| format!("Unknown model: {}", model_id))?;
        if let Ok(mut m) = self.meta.lock() {
            m.loading_model = Some(spec.id.to_string());
            m.last_error = None;
        }
        let clear_loading = |meta: &Arc<Mutex<EngineMeta>>| {
            if let Ok(mut m) = meta.lock() {
                m.loading_model = None;
            }
        };

        let tok_path = match resolve_tokenizer_path(model_root, spec) {
            Some(p) => p,
            None => {
                clear_loading(&self.meta);
                return Err(format!("Missing tokenizer.json in {}", model_root.display()));
            }
        };
        let weights_dir = resolve_weights_dir(model_root, spec);
        let tok = match SimpleBPE::from_file(&tok_path) {
            Ok(t) => t,
            Err(e) => {
                clear_loading(&self.meta);
                return Err(e);
            }
        };

        let w_cstr = match CString::new(weights_dir.to_string_lossy().as_bytes()) {
            Ok(s) => s,
            Err(_) => {
                clear_loading(&self.meta);
                return Err("weights_dir contains NUL byte".to_string());
            }
        };
        let avail_mib = unsafe { feq_host_avail_ram_mib() }.max(512.0);
        let nproc = unsafe { feq_host_nproc() }.max(1);

        let (lru_mb, threads, io_threads, max_ctx, moe_top_k) = if cfg!(target_os = "android") {
            (256, nproc.clamp(2, 4), 2, 2048, 6)
        } else if spec.id == "muse-glimmer-1.5-30b" {
            let lru = ((avail_mib * 0.45) as i32).clamp(256, 4096);
            (lru, nproc.clamp(1, 8), 4, 4096, 6)
        } else {
            let lru = ((avail_mib * 0.40) as i32).clamp(512, 3200);
            (lru, nproc.clamp(1, 8), 4, 4096, 6)
        };

        let mut inner = match self.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                clear_loading(&self.meta);
                return Err("engine lock poisoned".to_string());
            }
        };
        inner.free_handle();

        let handle = if spec.id == "muse-glimmer-1.5-30b" {
            let use_rvq92 = if tier == "rvq92"
                || (weights_dir.join("mlp_rvq92/layer_00.rvq92").is_file()
                    && !weights_dir.join("mlp_nvq2f68/layer_00.nvq2f68").is_file())
            {
                1
            } else {
                0
            };
            unsafe { feq_mg_init(w_cstr.as_ptr(), use_rvq92, lru_mb, threads, max_ctx) }
        } else {
            unsafe { feq_q4_init(w_cstr.as_ptr(), lru_mb, threads, io_threads, max_ctx, moe_top_k, 1) }
        };

        if handle.is_null() {
            let msg = format!("Native C11 engine failed to initialize {}", spec.display_name);
            if let Ok(mut m) = self.meta.lock() {
                m.ready = false;
                m.active_model = None;
                m.loading_model = None;
                m.arch = None;
                m.last_error = Some(msg.clone());
            }
            return Err(msg);
        }

        inner.handle = handle;
        inner.model_id = Some(spec.id.to_string());
        inner.arch = Some(spec.arch.to_string());
        inner.tokenizer = Some(tok);
        inner.max_ctx = max_ctx as usize;

        if let Ok(mut m) = self.meta.lock() {
            m.ready = true;
            m.active_model = Some(spec.id.to_string());
            m.loading_model = None;
            m.arch = Some(spec.arch.to_string());
            m.last_error = None;
        }
        Ok(())
    }

    pub fn generate(
        &self,
        messages: &[(String, String)],
        think: bool,
        max_tokens: i32,
        temp: f32,
        top_p: f32,
        top_k: i32,
        rep_pen: f32,
        seed: u64,
        stream_tx: Option<Sender<String>>,
    ) -> Result<(String, String), String> {
        let out = self.generate_with_options(messages, think, max_tokens, temp, top_p, top_k, rep_pen, seed, true, stream_tx)?;
        Ok((out.content, out.reasoning))
    }

    #[allow(clippy::too_many_arguments)]
    pub fn generate_with_options(
        &self,
        messages: &[(String, String)],
        think: bool,
        max_tokens: i32,
        temp: f32,
        top_p: f32,
        top_k: i32,
        rep_pen: f32,
        seed: u64,
        loop_guard: bool,
        stream_tx: Option<Sender<String>>,
    ) -> Result<GenerateOutcome, String> {
        let mode = self.get_meta().mode;
        let moe_top_k = if mode == "exact" { 8 } else { 6 };

        let inner = self.inner.lock().map_err(|_| "engine lock poisoned")?;
        if inner.handle.is_null() {
            return Err("No local model loaded yet — tap Download & Start first.".to_string());
        }
        let is_muse = inner.arch.as_deref() == Some("muse_glimmer_1_5_30b");
        let tok = inner
            .tokenizer
            .as_ref()
            .ok_or_else(|| "Tokenizer not loaded".to_string())?;
        let reserve = max_tokens.clamp(64, 512) as usize;
        let prompt_budget = inner.max_ctx.saturating_sub(reserve).max(256);
        let prompt_ids = trim_messages_to_budget(tok, is_muse, messages, think, prompt_budget);
        if prompt_ids.is_empty() {
            return Err("Empty prompt".to_string());
        }

        let mut cb_ctx = CallbackCtx {
            tok,
            is_muse,
            raw_bytes: Vec::new(),
            full_raw: String::new(),
            muse_filter: MuseStreamFilter::new(),
            loop_guard_enabled: loop_guard,
            loop_breaker: StreamLoopBreaker::new(),
            loop_trip: None,
            tx: stream_tx,
            stats: self.stats.clone(),
        };

        let rc = unsafe {
            if is_muse {
                feq_mg_run_turn(
                    inner.handle,
                    prompt_ids.as_ptr(),
                    prompt_ids.len() as c_int,
                    max_tokens.clamp(1, 2048),
                    temp,
                    top_p,
                    top_k,
                    rep_pen,
                    seed,
                    Some(on_token_trampoline),
                    Some(on_stats_trampoline),
                    &mut cb_ctx as *mut CallbackCtx<'_> as *mut c_void,
                )
            } else {
                feq_q4_run_turn(
                    inner.handle,
                    prompt_ids.as_ptr(),
                    prompt_ids.len() as c_int,
                    max_tokens.clamp(1, 2048),
                    moe_top_k,
                    temp,
                    top_p,
                    top_k,
                    rep_pen,
                    seed,
                    Some(on_token_trampoline),
                    Some(on_stats_trampoline),
                    &mut cb_ctx as *mut CallbackCtx<'_> as *mut c_void,
                )
            }
        };
        if cb_ctx.is_muse {
            if let Some(tx) = &cb_ctx.tx {
                let tail = cb_ctx.muse_filter.finish();
                if !tail.is_empty() {
                    let _ = tx.send(tail);
                }
            }
        }
        if rc < 0 {
            return Err(format!("Native engine turn failed (code {})", rc));
        }

        let finish_reason = if cb_ctx.loop_trip.is_some() { "loop_guard" } else { "stop" };
        let sanitized_raw = match &cb_ctx.loop_trip {
            Some(trip) => sanitize_loop_tail(&cb_ctx.full_raw, trip),
            None => cb_ctx.full_raw.clone(),
        };
        let (content, reasoning) = if is_muse {
            split_muse_glimmer_output(&sanitized_raw)
        } else {
            split_qwen4_output(&sanitized_raw)
        };
        Ok(GenerateOutcome {
            content,
            reasoning,
            finish_reason,
            loop_trip: cb_ctx.loop_trip,
        })
    }

    pub fn warm(&self, messages: &[(String, String)], think: bool) -> Result<serde_json::Value, String> {
        if messages.is_empty() {
            return Ok(serde_json::json!({ "ok": true, "skipped": "empty" }));
        }
        let inner = match self.inner.try_lock() {
            Ok(g) => g,
            Err(std::sync::TryLockError::WouldBlock) => {
                return Ok(serde_json::json!({ "ok": true, "skipped": "busy" }));
            }
            Err(_) => return Err("engine lock poisoned".to_string()),
        };
        if inner.handle.is_null() {
            return Ok(serde_json::json!({ "ok": true, "skipped": "unloaded" }));
        }
        let is_muse = inner.arch.as_deref() == Some("muse_glimmer_1_5_30b");
        let tok = match inner.tokenizer.as_ref() {
            Some(t) => t,
            None => return Ok(serde_json::json!({ "ok": true, "skipped": "no_tokenizer" })),
        };
        let prompt_budget = inner.max_ctx.saturating_sub(256).max(256);
        let prompt_ids = trim_messages_to_budget(tok, is_muse, messages, think, prompt_budget);
        if prompt_ids.is_empty() {
            return Ok(serde_json::json!({ "ok": true, "skipped": "empty_ids" }));
        }
        let mode = self.get_meta().mode;
        let moe_top_k = if mode == "exact" { 8 } else { 6 };
        let rc = unsafe {
            if is_muse {
                feq_mg_warm(inner.handle, prompt_ids.as_ptr(), prompt_ids.len() as c_int)
            } else {
                feq_q4_warm(inner.handle, prompt_ids.as_ptr(), prompt_ids.len() as c_int, moe_top_k)
            }
        };
        if rc < 0 {
            return Err(format!("Native warm failed (code {})", rc));
        }
        Ok(serde_json::json!({
            "ok": true,
            "newly_prefilled": rc,
            "total": prompt_ids.len()
        }))
    }
}
