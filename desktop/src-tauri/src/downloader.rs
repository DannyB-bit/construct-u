//! Pure-Rust resumable Hugging Face downloader for FEQ v4.6 Anywhere packs.
//! Uses `ureq` + `rustls` (zero OpenSSL, works identically on Android ARM64 & all Desktop OSes).
//!
//! Copyright (c) 2026 TheAiCollective.art — Apache-2.0 License

use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ModelSpec {
    pub id: &'static str,
    pub display_name: &'static str,
    pub repo_id: &'static str,
    pub slug: &'static str,
    pub arch: &'static str,
    pub approx_gib: f64,
    pub recommended_for: &'static str,
    pub default_tier: &'static str,
}

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        id: "muse-glimmer-1.5-30b",
        display_name: "Muse-Glimmer-1.5-30B-Anywhere",
        repo_id: "TheAiCollectiveART/Muse-Glimmer-1.5-30B-Anywhere",
        slug: "TheAiCollectiveART--Muse-Glimmer-1.5-30B-Anywhere",
        arch: "muse_glimmer_1_5_30b",
        approx_gib: 9.15,
        recommended_for: "Android & Laptops (~520 MiB RAM)",
        default_tier: "nvq2f68",
    },
    ModelSpec {
        id: "qwen4-35b-a3b",
        display_name: "Qwen4-35B-A3B-Anywhere",
        repo_id: "TheAiCollectiveART/Qwen4-35b-a3b-Anywhere",
        slug: "TheAiCollectiveART--Qwen4-35b-a3b-Anywhere",
        arch: "qwen4_35b_a3b",
        approx_gib: 29.4,
        recommended_for: "Desktop & High-Storage Devices (35B MoE)",
        default_tier: "nvq2f68",
    },
];

pub fn find_spec(model_id: &str) -> Option<&'static ModelSpec> {
    let low = model_id.trim().to_ascii_lowercase();
    if low == "muse" || low.starts_with("muse-glimmer") {
        return Some(&MODELS[0]);
    }
    if low == "qwen4" || low.starts_with("qwen4-35b") {
        return Some(&MODELS[1]);
    }
    MODELS.iter().find(|m| m.id == low)
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct DownloadProgress {
    pub active: bool,
    pub model: String,
    pub tier: String,
    pub file: String,
    pub files_done: usize,
    pub files_total: usize,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub pct: f64,
    pub speed_mbps: f64,
    pub error: Option<String>,
}

pub struct DownloaderState {
    pub progress: Arc<Mutex<DownloadProgress>>,
    pub cancel: Arc<AtomicBool>,
}

impl DownloaderState {
    pub fn new() -> Self {
        Self {
            progress: Arc::new(Mutex::new(DownloadProgress::default())),
            cancel: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn snapshot(&self) -> DownloadProgress {
        self.progress.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn cancel_active(&self) {
        self.cancel.store(true, Ordering::SeqCst);
    }

    pub fn is_active(&self) -> bool {
        self.progress.lock().map(|g| g.active).unwrap_or(false)
    }
}

pub fn candidate_roots(models_root: &Path, spec: &ModelSpec) -> Vec<PathBuf> {
    let mut roots = vec![models_root.join(spec.slug)];
    if let Ok(env_dir) = std::env::var("QWEN4_ANYWHERE_DIR") {
        if spec.id == "qwen4-35b-a3b" && !env_dir.trim().is_empty() {
            let p = PathBuf::from(env_dir.trim());
            if let Some(parent) = p.parent() {
                if p.file_name().and_then(|s| s.to_str()) == Some("weights") {
                    roots.push(parent.to_path_buf());
                }
            }
            roots.push(p);
        }
    }
    #[cfg(not(target_os = "android"))]
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        roots.push(
            PathBuf::from(home)
                .join(".cache")
                .join("feq")
                .join("weights")
                .join(spec.slug),
        );
    }
    roots
}

pub fn is_model_complete(root: &Path, spec: &ModelSpec) -> bool {
    if spec.id == "muse-glimmer-1.5-30b" {
        let w = if root.join("weights/exact_norms.bin").is_file() {
            root.join("weights")
        } else {
            root.to_path_buf()
        };
        let has_tok = root.join("tokenizer.json").is_file() || w.join("tokenizer.json").is_file();
        let has_core = w.join("exact_norms.bin").is_file()
            && w.join("lm_head.q4_256").is_file()
            && w.join("attn_q4_256/layer_51.q4_256").is_file();
        let has_mlp = w.join("mlp_nvq2f68/layer_51.nvq2f68").is_file()
            || w.join("mlp_rvq92/layer_51.rvq92").is_file();
        has_tok && has_core && has_mlp
    } else {
        let w = if root.join("weights/q4_256/dense_q4_256.bin").is_file() {
            root.join("weights")
        } else {
            root.to_path_buf()
        };
        let has_tok = root.join("tokenizer.json").is_file()
            || root.join("engine/tokenizer.json").is_file()
            || w.join("tokenizer.json").is_file();
        has_tok
            && w.join("q4_256/dense_q4_256.bin").is_file()
            && w.join("kernel_a/manifest.json").is_file()
            && w.join("kernel_a/exact_routers_norms.bin").is_file()
            && w.join("engram_a/rows_q8.bin").is_file()
            && w.join("engram_b/rows_q8.bin").is_file()
            && w.join("nvq2f68_experts/layer_39.nvq2f68").is_file()
    }
}

pub fn find_installed_model(models_root: &Path, model_id: &str) -> Option<PathBuf> {
    let spec = find_spec(model_id)?;
    for root in candidate_roots(models_root, spec) {
        if is_model_complete(&root, spec) {
            return Some(root);
        }
    }
    None
}

pub fn list_installed_models(models_root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    for spec in MODELS {
        if find_installed_model(models_root, spec.id).is_some() {
            out.push(spec.id.to_string());
        }
    }
    out
}

pub fn delete_installed_model(models_root: &Path, model_id: &str) -> Result<bool, String> {
    let spec = find_spec(model_id).ok_or_else(|| format!("Unknown model: {}", model_id))?;
    let mut removed = false;
    for root in candidate_roots(models_root, spec) {
        if root.is_dir() && root.to_string_lossy().contains(spec.slug) {
            fs::remove_dir_all(&root)
                .map_err(|e| format!("Failed deleting {}: {}", root.display(), e))?;
            removed = true;
        }
    }
    Ok(removed)
}

pub fn resolve_weights_dir(root: &Path, spec: &ModelSpec) -> PathBuf {
    if spec.id == "muse-glimmer-1.5-30b" {
        let sub = root.join("weights");
        if sub.join("exact_norms.bin").is_file() {
            return sub;
        }
        root.to_path_buf()
    } else {
        let sub = root.join("weights");
        if sub.join("q4_256/dense_q4_256.bin").is_file() {
            return sub;
        }
        root.to_path_buf()
    }
}

pub fn resolve_tokenizer_path(root: &Path, spec: &ModelSpec) -> Option<PathBuf> {
    let candidates = [
        root.join("tokenizer.json"),
        root.join("engine/tokenizer.json"),
        root.join("weights/tokenizer.json"),
    ];
    let _ = spec;
    candidates.into_iter().find(|p| p.is_file())
}

#[derive(Deserialize)]
struct HfTreeItem {
    #[serde(rename = "type")]
    kind: String,
    path: String,
    #[serde(default)]
    size: u64,
}

fn should_include_file(spec: &ModelSpec, tier: &str, path: &str) -> bool {
    if spec.id == "muse-glimmer-1.5-30b" {
        if matches!(
            path,
            "config.json"
                | "generation_config.json"
                | "tokenizer.json"
                | "tokenizer_config.json"
                | "chat_template.jinja"
                | "LICENSE"
                | "NOTICE"
                | "README.md"
                | "weights/manifest.json"
                | "weights/bf16_parity_receipt.json"
                | "weights/exact_norms.bin"
                | "weights/embed_q8_rows.bin"
                | "weights/embed_q8_scales.bin"
                | "weights/lm_head.q4_256"
        ) {
            return true;
        }
        if path.starts_with("weights/attn_q4_256/") || path.starts_with("weights/codebooks/") {
            return true;
        }
        if tier == "rvq92" {
            return path.starts_with("weights/mlp_rvq92/");
        }
        return path.starts_with("weights/mlp_nvq2f68/");
    } else {
        if path == "engine/tokenizer.json" {
            return true;
        }
        if path.starts_with("weights/q4_256/experts/") {
            return false;
        }
        return path.starts_with("weights/kernel_a/")
            || path.starts_with("weights/q4_256/")
            || path.starts_with("weights/engram_a/")
            || path.starts_with("weights/engram_b/")
            || path.starts_with("weights/nvq2f68_experts/");
    }
}

fn list_hf_tree_dir(
    agent: &ureq::Agent,
    repo_id: &str,
    sub_dir: &str,
) -> Result<Vec<(String, u64)>, String> {
    let url = if sub_dir.is_empty() {
        format!("https://huggingface.co/api/models/{}/tree/main", repo_id)
    } else {
        format!(
            "https://huggingface.co/api/models/{}/tree/main/{}",
            repo_id, sub_dir
        )
    };
    let resp = agent
        .get(&url)
        .call()
        .map_err(|e| format!("Failed listing {}: {}", url, e))?;
    let items: Vec<HfTreeItem> = resp
        .into_json()
        .map_err(|e| format!("Invalid HF tree JSON for {}: {}", url, e))?;
    Ok(items
        .into_iter()
        .filter(|i| i.kind == "file")
        .map(|i| (i.path, i.size))
        .collect())
}

pub fn list_required_files(
    agent: &ureq::Agent,
    spec: &ModelSpec,
    tier: &str,
) -> Result<Vec<(String, u64)>, String> {
    let dirs: &[&str] = if spec.id == "muse-glimmer-1.5-30b" {
        if tier == "rvq92" {
            &[
                "",
                "weights",
                "weights/codebooks",
                "weights/attn_q4_256",
                "weights/mlp_rvq92",
            ]
        } else {
            &[
                "",
                "weights",
                "weights/codebooks",
                "weights/attn_q4_256",
                "weights/mlp_nvq2f68",
            ]
        }
    } else {
        &[
            "engine",
            "weights/kernel_a",
            "weights/q4_256",
            "weights/engram_a",
            "weights/engram_b",
            "weights/nvq2f68_experts",
        ]
    };

    let mut files = Vec::new();
    for d in dirs {
        let entries = list_hf_tree_dir(agent, spec.repo_id, d)?;
        for (p, sz) in entries {
            if should_include_file(spec, tier, &p) {
                files.push((p, sz));
            }
        }
    }
    Ok(files)
}

fn download_file_resumable(
    agent: &ureq::Agent,
    repo_id: &str,
    rel_path: &str,
    expected_size: u64,
    dest: &Path,
    base_bytes_done: u64,
    total_bytes: u64,
    start_instant: Instant,
    progress: &Arc<Mutex<DownloadProgress>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(), String> {
    if dest.is_file() {
        if let Ok(meta) = fs::metadata(dest) {
            if expected_size == 0 || meta.len() == expected_size {
                return Ok(());
            }
        }
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating {}: {}", parent.display(), e))?;
    }
    let part = dest.with_extension(format!(
        "{}.part",
        dest.extension().and_then(|s| s.to_str()).unwrap_or("bin")
    ));
    let url = format!("https://huggingface.co/{}/resolve/main/{}", repo_id, rel_path);

    let mut last_err = String::new();
    for attempt in 0..3u32 {
        if cancel.load(Ordering::SeqCst) {
            return Err("Download cancelled".to_string());
        }
        let existing = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        if expected_size > 0 && existing > expected_size {
            let _ = fs::remove_file(&part);
        }
        let existing = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);

        let mut req = agent.get(&url);
        if existing > 0 && (expected_size == 0 || existing < expected_size) {
            req = req.set("Range", &format!("bytes={}-", existing));
        }
        let resp = match req.call() {
            Ok(r) => r,
            Err(e) => {
                last_err = format!("HTTP error on {} (attempt {}): {}", rel_path, attempt + 1, e);
                std::thread::sleep(Duration::from_secs(2u64.pow(attempt)));
                continue;
            }
        };

        let status = resp.status();
        let (mut file, mut written_this_file) = if status == 206 && existing > 0 {
            let f = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&part)
                .map_err(|e| format!("Failed opening {}: {}", part.display(), e))?;
            (f, existing)
        } else if status == 200 || status == 206 {
            let f = OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(&part)
                .map_err(|e| format!("Failed creating {}: {}", part.display(), e))?;
            (f, 0u64)
        } else {
            last_err = format!("Unexpected HTTP {} on {}", status, rel_path);
            std::thread::sleep(Duration::from_secs(2u64.pow(attempt)));
            continue;
        };

        let mut reader = resp.into_reader();
        let mut buf = vec![0u8; 131_072]; // 128 KiB chunks
        let mut ok_io = true;
        loop {
            if cancel.load(Ordering::SeqCst) {
                return Err("Download cancelled".to_string());
            }
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if let Err(e) = file.write_all(&buf[..n]) {
                        return Err(format!("Disk write failed for {}: {}", dest.display(), e));
                    }
                    written_this_file += n as u64;
                    let cur_done = base_bytes_done + written_this_file;
                    let elapsed = start_instant.elapsed().as_secs_f64().max(0.001);
                    let speed = (cur_done as f64 / 1_048_576.0) / elapsed;
                    let pct = if total_bytes > 0 {
                        (cur_done as f64 * 100.0 / total_bytes as f64).min(99.9)
                    } else {
                        0.0
                    };
                    if let Ok(mut p) = progress.lock() {
                        p.bytes_done = cur_done;
                        p.pct = pct;
                        p.speed_mbps = (speed * 10.0).round() / 10.0;
                    }
                }
                Err(e) => {
                    last_err = format!("Read error on {} (attempt {}): {}", rel_path, attempt + 1, e);
                    ok_io = false;
                    break;
                }
            }
        }
        if ok_io {
            let _ = file.flush();
            drop(file);
            if expected_size > 0 && written_this_file != expected_size {
                last_err = format!(
                    "Size mismatch on {}: got {} expected {}",
                    rel_path, written_this_file, expected_size
                );
                std::thread::sleep(Duration::from_secs(1));
                continue;
            }
            fs::rename(&part, dest)
                .map_err(|e| format!("Failed finalizing {}: {}", dest.display(), e))?;
            return Ok(());
        }
        std::thread::sleep(Duration::from_secs(2u64.pow(attempt)));
    }
    Err(last_err)
}

pub fn download_model(
    models_root: &Path,
    spec: &ModelSpec,
    tier: &str,
    dl: &DownloaderState,
) -> Result<PathBuf, String> {
    dl.cancel.store(false, Ordering::SeqCst);
    {
        let mut p = dl.progress.lock().map_err(|_| "progress lock poisoned")?;
        *p = DownloadProgress {
            active: true,
            model: spec.id.to_string(),
            tier: tier.to_string(),
            file: "Fetching file list…".to_string(),
            ..Default::default()
        };
    }

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(90))
        .build();

    let files = match list_required_files(&agent, spec, tier) {
        Ok(f) if !f.is_empty() => f,
        Ok(_) => {
            let err = "No files returned from Hugging Face".to_string();
            if let Ok(mut p) = dl.progress.lock() {
                p.active = false;
                p.error = Some(err.clone());
            }
            return Err(err);
        }
        Err(e) => {
            if let Ok(mut p) = dl.progress.lock() {
                p.active = false;
                p.error = Some(e.clone());
            }
            return Err(e);
        }
    };

    let dest_root = models_root.join(spec.slug);
    fs::create_dir_all(&dest_root)
        .map_err(|e| format!("Failed creating {}: {}", dest_root.display(), e))?;

    let total_bytes: u64 = files.iter().map(|(_, s)| *s).sum();
    let already_bytes: u64 = files
        .iter()
        .map(|(rel_path, expected_size)| {
            let dp = dest_root.join(rel_path);
            if dp.is_file() {
                if let Ok(m) = fs::metadata(&dp) {
                    if *expected_size == 0 || m.len() == *expected_size {
                        return *expected_size;
                    }
                }
            }
            0
        })
        .sum();
    let remaining_bytes = total_bytes.saturating_sub(already_bytes);
    if remaining_bytes > 0 {
        if let Some(avail_gib) = crate::engine::free_disk_gib(&dest_root) {
            let need_gib = (remaining_bytes as f64) / 1_073_741_824.0;
            if avail_gib > 0.0 && avail_gib < need_gib + 0.5 {
                let err = format!(
                    "Not enough free storage: need {:.2} GiB free (only {:.2} GiB available). Free up space or connect to a computer over Wi-Fi.",
                    need_gib + 0.5,
                    avail_gib
                );
                if let Ok(mut p) = dl.progress.lock() {
                    p.active = false;
                    p.error = Some(err.clone());
                }
                return Err(err);
            }
        }
    }
    let files_total = files.len();
    let mut completed_bytes: u64 = 0;
    let start_instant = Instant::now();

    if let Ok(mut p) = dl.progress.lock() {
        p.files_total = files_total;
        p.bytes_total = total_bytes;
    }

    for (idx, (rel_path, expected_size)) in files.iter().enumerate() {
        if let Ok(mut p) = dl.progress.lock() {
            p.file = rel_path.clone();
            p.files_done = idx;
        }
        let dest_path = dest_root.join(rel_path);
        match download_file_resumable(
            &agent,
            spec.repo_id,
            rel_path,
            *expected_size,
            &dest_path,
            completed_bytes,
            total_bytes,
            start_instant,
            &dl.progress,
            &dl.cancel,
        ) {
            Ok(()) => {
                completed_bytes += *expected_size;
                if let Ok(mut p) = dl.progress.lock() {
                    p.files_done = idx + 1;
                    p.bytes_done = completed_bytes;
                    if total_bytes > 0 {
                        p.pct = ((completed_bytes as f64 * 100.0 / total_bytes as f64).min(100.0)
                            * 10.0)
                            .round()
                            / 10.0;
                    }
                }
            }
            Err(err) => {
                if let Ok(mut p) = dl.progress.lock() {
                    p.active = false;
                    p.error = Some(err.clone());
                }
                return Err(err);
            }
        }
    }

    if let Ok(mut p) = dl.progress.lock() {
        p.active = false;
        p.files_done = files_total;
        p.bytes_done = total_bytes;
        p.pct = 100.0;
        p.file = "Complete — Loading model…".to_string();
        p.error = None;
    }
    Ok(dest_root)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn muse_filter_selects_nvq_or_rvq_only() {
        let spec = find_spec("muse-glimmer-1.5-30b").unwrap();
        assert!(should_include_file(spec, "nvq2f68", "tokenizer.json"));
        assert!(should_include_file(
            spec,
            "nvq2f68",
            "weights/attn_q4_256/layer_00.q4_256"
        ));
        assert!(should_include_file(
            spec,
            "nvq2f68",
            "weights/mlp_nvq2f68/layer_00.nvq2f68"
        ));
        assert!(!should_include_file(
            spec,
            "nvq2f68",
            "weights/mlp_rvq92/layer_00.rvq92"
        ));
        assert!(should_include_file(
            spec,
            "rvq92",
            "weights/mlp_rvq92/layer_00.rvq92"
        ));
        assert!(!should_include_file(
            spec,
            "rvq92",
            "weights/mlp_nvq2f68/layer_00.nvq2f68"
        ));
    }

    #[test]
    fn qwen4_filter_excludes_optional_full_experts() {
        let spec = find_spec("qwen4-35b-a3b").unwrap();
        assert!(should_include_file(spec, "nvq2f68", "engine/tokenizer.json"));
        assert!(should_include_file(
            spec,
            "nvq2f68",
            "weights/q4_256/dense_q4_256.bin"
        ));
        assert!(should_include_file(
            spec,
            "nvq2f68",
            "weights/nvq2f68_experts/layer_00.nvq2f68"
        ));
        assert!(!should_include_file(
            spec,
            "nvq2f68",
            "weights/q4_256/experts/layer_00.q4_256"
        ));
    }
}
