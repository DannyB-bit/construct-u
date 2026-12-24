//! Pure-Rust Byte-Level BPE tokenizer and chat prompt builders matching
//! `feq/qwen4_bpe.py`, `feq/muse_glimmer_chat.py`, and `feq/chat_qwen4.py`.
//!
//! Copyright (c) 2026 TheAiCollective.art — Apache-2.0 License

use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

pub const MG_EOS_0: i32 = 200001;
pub const MG_EOS_1: i32 = 200008;
#[allow(dead_code)]
pub const MG_EOM: i32 = 200007;

pub const Q4_EOS: i32 = 248044;
pub const Q4_IM_END: i32 = 248046;
pub const Q4_THINK_OPEN: i32 = 248068;
pub const Q4_THINK_CLOSE: i32 = 248069;

fn build_byte_tables() -> ([char; 256], HashMap<char, u8>) {
    let mut bs: Vec<u8> = Vec::with_capacity(256);
    for b in b'!'..=b'~' {
        bs.push(b);
    }
    for b in 0xA1u8..=0xACu8 {
        bs.push(b);
    }
    for b in 0xAEu8..=0xFFu8 {
        bs.push(b);
    }
    let in_bs: HashSet<u8> = bs.iter().copied().collect();
    let mut cs: Vec<u32> = bs.iter().map(|&b| b as u32).collect();
    let mut n: u32 = 0;
    for b in 0u8..=255u8 {
        if !in_bs.contains(&b) {
            bs.push(b);
            cs.push(256 + n);
            n += 1;
        }
    }
    let mut b2u = ['\0'; 256];
    let mut u2b = HashMap::with_capacity(256);
    for (b, c_code) in bs.into_iter().zip(cs.into_iter()) {
        let ch = char::from_u32(c_code).unwrap_or('?');
        b2u[b as usize] = ch;
        u2b.insert(ch, b);
    }
    (b2u, u2b)
}

pub struct SimpleBPE {
    vocab: HashMap<String, i32>,
    id_to_tok: HashMap<i32, String>,
    bpe_ranks: HashMap<(String, String), usize>,
    b2u: [char; 256],
    u2b: HashMap<char, u8>,
    special_re: Option<Regex>,
    pre_re: Regex,
    word_cache: std::sync::Mutex<HashMap<String, Vec<i32>>>,
}

impl SimpleBPE {
    pub fn from_file(path: &Path) -> Result<Self, String> {
        let raw = fs::read_to_string(path)
            .map_err(|e| format!("Failed reading tokenizer {}: {}", path.display(), e))?;
        Self::from_json_str(&raw)
    }

    pub fn from_json_str(raw: &str) -> Result<Self, String> {
        let d: Value =
            serde_json::from_str(raw).map_err(|e| format!("Invalid tokenizer.json: {}", e))?;
        let mut vocab: HashMap<String, i32> = HashMap::new();
        let mut id_to_tok: HashMap<i32, String> = HashMap::new();

        if let Some(vobj) = d.pointer("/model/vocab").and_then(|v| v.as_object()) {
            vocab.reserve(vobj.len());
            id_to_tok.reserve(vobj.len());
            for (k, v) in vobj {
                if let Some(id) = v.as_i64() {
                    let id32 = id as i32;
                    vocab.insert(k.clone(), id32);
                    id_to_tok.insert(id32, k.clone());
                }
            }
        }

        if let Some(added) = d.get("added_tokens").and_then(|v| v.as_array()) {
            for item in added {
                if let (Some(content), Some(id)) = (
                    item.get("content").and_then(|v| v.as_str()),
                    item.get("id").and_then(|v| v.as_i64()),
                ) {
                    let id32 = id as i32;
                    vocab.insert(content.to_string(), id32);
                    id_to_tok.insert(id32, content.to_string());
                }
            }
        }

        let mut bpe_ranks: HashMap<(String, String), usize> = HashMap::new();
        if let Some(merges) = d.pointer("/model/merges").and_then(|v| v.as_array()) {
            bpe_ranks.reserve(merges.len());
            for (i, m) in merges.iter().enumerate() {
                if let Some(s) = m.as_str() {
                    if let Some((a, b)) = s.split_once(' ') {
                        bpe_ranks.insert((a.to_string(), b.to_string()), i);
                    }
                } else if let Some(arr) = m.as_array() {
                    if arr.len() >= 2 {
                        if let (Some(a), Some(b)) = (arr[0].as_str(), arr[1].as_str()) {
                            bpe_ranks.insert((a.to_string(), b.to_string()), i);
                        }
                    }
                }
            }
        }

        let mut specials: Vec<String> = vocab
            .keys()
            .filter(|t| t.starts_with("<|") && t.ends_with("|>"))
            .cloned()
            .collect();
        specials.sort_by(|a, b| b.len().cmp(&a.len()));
        let special_re = if specials.is_empty() {
            None
        } else {
            let pat = specials
                .iter()
                .map(|s| regex::escape(s))
                .collect::<Vec<_>>()
                .join("|");
            Regex::new(&pat).ok()
        };

        let pre_re =
            Regex::new(r"'s|'t|'re|'ve|'m|'ll|'d| ?[A-Za-z]+| ?[0-9]| ?[^\sA-Za-z0-9]+|\s+")
                .map_err(|e| format!("Failed compiling pre-tokenizer regex: {}", e))?;

        let (b2u, u2b) = build_byte_tables();
        Ok(Self {
            vocab,
            id_to_tok,
            bpe_ranks,
            b2u,
            u2b,
            special_re,
            pre_re,
            word_cache: std::sync::Mutex::new(HashMap::new()),
        })
    }

    fn bpe_word(&self, word: &str) -> Vec<i32> {
        if let Ok(cache) = self.word_cache.lock() {
            if let Some(hit) = cache.get(word) {
                return hit.clone();
            }
        }

        let mut syms: Vec<String> = word.chars().map(|c| c.to_string()).collect();
        if syms.len() > 1 {
            loop {
                let mut best_rank = usize::MAX;
                let mut best_pair: Option<(String, String)> = None;
                for i in 0..syms.len() - 1 {
                    let key = (syms[i].clone(), syms[i + 1].clone());
                    if let Some(&r) = self.bpe_ranks.get(&key) {
                        if r < best_rank {
                            best_rank = r;
                            best_pair = Some(key);
                        }
                    }
                }
                let Some((first, second)) = best_pair else {
                    break;
                };
                let mut next: Vec<String> = Vec::with_capacity(syms.len());
                let mut i = 0;
                while i < syms.len() {
                    if i + 1 < syms.len() && syms[i] == first && syms[i + 1] == second {
                        let mut merged = String::with_capacity(first.len() + second.len());
                        merged.push_str(&first);
                        merged.push_str(&second);
                        next.push(merged);
                        i += 2;
                    } else {
                        next.push(syms[i].clone());
                        i += 1;
                    }
                }
                syms = next;
                if syms.len() <= 1 {
                    break;
                }
            }
        }

        let mut out = Vec::with_capacity(syms.len());
        for s in syms {
            if let Some(&id) = self.vocab.get(&s) {
                out.push(id);
            }
        }

        if let Ok(mut cache) = self.word_cache.lock() {
            if cache.len() < 16384 {
                cache.insert(word.to_string(), out.clone());
            }
        }
        out
    }

    fn encode_plain(&self, seg: &str, out: &mut Vec<i32>) {
        if seg.is_empty() {
            return;
        }
        for m in self.pre_re.find_iter(seg) {
            let chunk = m.as_str();
            let mut mapped = String::with_capacity(chunk.len() * 2);
            for b in chunk.as_bytes() {
                mapped.push(self.b2u[*b as usize]);
            }
            out.extend(self.bpe_word(&mapped));
        }
    }

    pub fn encode(&self, text: &str) -> Vec<i32> {
        let mut ids = Vec::new();
        if let Some(re) = &self.special_re {
            let mut last = 0;
            for m in re.find_iter(text) {
                if m.start() > last {
                    self.encode_plain(&text[last..m.start()], &mut ids);
                }
                if let Some(&id) = self.vocab.get(m.as_str()) {
                    ids.push(id);
                } else {
                    self.encode_plain(m.as_str(), &mut ids);
                }
                last = m.end();
            }
            if last < text.len() {
                self.encode_plain(&text[last..], &mut ids);
            }
        } else {
            self.encode_plain(text, &mut ids);
        }
        ids
    }

    #[allow(dead_code)]
    pub fn decode(&self, ids: &[i32]) -> String {
        let mut bytes: Vec<u8> = Vec::new();
        let mut out = String::new();
        for id in ids {
            let Some(t) = self.id_to_tok.get(id) else {
                continue;
            };
            if t.starts_with("<|") && t.ends_with("|>") {
                if !bytes.is_empty() {
                    out.push_str(&String::from_utf8_lossy(&bytes));
                    bytes.clear();
                }
                out.push_str(t);
            } else {
                for ch in t.chars() {
                    if let Some(&b) = self.u2b.get(&ch) {
                        bytes.push(b);
                    } else {
                        if !bytes.is_empty() {
                            out.push_str(&String::from_utf8_lossy(&bytes));
                            bytes.clear();
                        }
                        out.push(ch);
                    }
                }
            }
        }
        if !bytes.is_empty() {
            out.push_str(&String::from_utf8_lossy(&bytes));
        }
        out
    }

    pub fn decode_token_bytes(&self, id: i32, out_bytes: &mut Vec<u8>, out_text: &mut String) {
        let Some(t) = self.id_to_tok.get(&id) else {
            return;
        };
        if t.starts_with("<|") && t.ends_with("|>") {
            if !out_bytes.is_empty() {
                out_text.push_str(&String::from_utf8_lossy(out_bytes));
                out_bytes.clear();
            }
            out_text.push_str(t);
            return;
        }
        for ch in t.chars() {
            if let Some(&b) = self.u2b.get(&ch) {
                out_bytes.push(b);
            } else {
                if !out_bytes.is_empty() {
                    out_text.push_str(&String::from_utf8_lossy(out_bytes));
                    out_bytes.clear();
                }
                out_text.push(ch);
            }
        }
        // Flush only valid UTF-8 prefix so multi-byte emojis/chars never emit replacement glyphs.
        while !out_bytes.is_empty() {
            match std::str::from_utf8(out_bytes) {
                Ok(s) => {
                    out_text.push_str(s);
                    out_bytes.clear();
                    break;
                }
                Err(e) => {
                    let valid = e.valid_up_to();
                    if valid > 0 {
                        if let Ok(s) = std::str::from_utf8(&out_bytes[..valid]) {
                            out_text.push_str(s);
                        }
                        out_bytes.drain(..valid);
                    }
                    if e.error_len().is_some() {
                        out_text.push('\u{FFFD}');
                        out_bytes.remove(0);
                    } else {
                        break;
                    }
                }
            }
        }
    }
}

fn escape_mg_special(val: &str) -> String {
    val.replace("<|", "< |")
        .replace("<image>", "< image>")
        .replace("<video>", "< video>")
}

pub fn build_muse_glimmer_prompt(messages: &[(String, String)], think: bool) -> String {
    let mut system_extra: Vec<String> = Vec::new();
    let mut history: Vec<(&str, &str)> = Vec::new();
    for (role, content) in messages {
        if role.trim().eq_ignore_ascii_case("system") {
            let trimmed = content.trim();
            if !trimmed.is_empty() {
                system_extra.push(escape_mg_special(trimmed));
            }
        } else {
            history.push((role.trim(), content.as_str()));
        }
    }

    let mut sys_parts: Vec<String> = Vec::new();
    sys_parts.push(
        "You are an open source large language model trained by Meta Superintelligence Labs"
            .to_string(),
    );
    sys_parts.extend(system_extra);
    sys_parts.push(format!("Reasoning strength: {}.", if think { 64 } else { 8 }));
    sys_parts.push("Valid recipients: self, user.".to_string());

    let mut out = String::new();
    out.push_str("<|begin_of_text|><|start|>system<|message|>");
    out.push_str(&sys_parts.join("\n\n"));
    out.push_str("<|eot|>");

    for (role, content) in history {
        let r = role.to_ascii_lowercase();
        let body = escape_mg_special(content);
        if r == "user" {
            out.push_str("<|start|>user<|message|>");
            out.push_str(&body);
            out.push_str("<|eot|>");
        } else if r == "assistant" {
            out.push_str("<|start|>assistant to=user<|message|>");
            out.push_str(&body);
            out.push_str("<|eot|>");
        } else {
            out.push_str("<|start|>");
            out.push_str(&r);
            out.push_str("<|message|>");
            out.push_str(&body);
            out.push_str("<|eot|>");
        }
    }
    out.push_str("<|start|>assistant");
    out
}

pub fn build_muse_glimmer_prompt_ids(
    tok: &SimpleBPE,
    messages: &[(String, String)],
    think: bool,
) -> Vec<i32> {
    tok.encode(&build_muse_glimmer_prompt(messages, think))
}

pub fn build_qwen4_prompt_ids(
    tok: &SimpleBPE,
    messages: &[(String, String)],
    think: bool,
) -> Vec<i32> {
    let mut ids = Vec::new();
    for (role, content) in messages {
        let r = role.trim().to_ascii_lowercase();
        let seg = format!("<|im_start|>{}\n{}<|im_end|>\n", r, content);
        ids.extend(tok.encode(&seg));
    }
    ids.extend(tok.encode("<|im_start|>assistant\n"));
    if !think {
        ids.push(Q4_THINK_OPEN);
        ids.push(271);
        ids.push(Q4_THINK_CLOSE);
        ids.push(271);
    }
    ids
}

pub fn split_muse_glimmer_output(raw: &str) -> (String, String) {
    let mut reasoning_parts: Vec<String> = Vec::new();
    let mut cursor = raw;
    let open_self = "to=self<|message|>";
    while let Some(pos) = cursor.find(open_self) {
        let after = &cursor[pos + open_self.len()..];
        if let Some(end) = after.find("<|eom|>") {
            let chunk = after[..end].trim();
            if !chunk.is_empty() {
                reasoning_parts.push(chunk.to_string());
            }
            cursor = &after[end + "<|eom|>".len()..];
        } else {
            break;
        }
    }

    let user_marker = "to=user<|message|>";
    let mut content = if let Some(pos) = raw.rfind(user_marker) {
        &raw[pos + user_marker.len()..]
    } else if let Some(pos) = raw.rfind("<|message|>") {
        &raw[pos + "<|message|>".len()..]
    } else {
        raw
    }
    .to_string();

    for sp in ["<|eot|>", "<|eom|>", "<|end_of_text|>", "<|begin_of_text|>"] {
        content = content.replace(sp, "");
    }
    (content.trim().to_string(), reasoning_parts.join("\n\n"))
}

pub fn split_qwen4_output(raw: &str) -> (String, String) {
    if let Some((head, tail)) = raw.split_once("</think>") {
        (
            tail.replace("<|im_end|>", "").replace("<|endoftext|>", "").trim().to_string(),
            head.replace("<think>", "").trim().to_string(),
        )
    } else {
        (
            raw.replace("<|im_end|>", "").replace("<|endoftext|>", "").trim().to_string(),
            String::new(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mini_tokenizer() -> SimpleBPE {
        let json = r#"{
            "model": {
                "vocab": {
                    "H": 0, "e": 1, "l": 2, "o": 3, "Ġ": 4, "w": 5, "r": 6, "d": 7,
                    "He": 8, "ll": 9, "Hel": 10, "lo": 11, "Hello": 12,
                    "a": 13, "s": 14, "i": 15, "t": 16, "n": 17, "\n": 18, "Ċ": 19,
                    "<|begin_of_text|>": 200000,
                    "<|end_of_text|>": 200001,
                    "<|eom|>": 200007,
                    "<|eot|>": 200008,
                    "<|start|>": 200022,
                    "<|message|>": 200023,
                    "<|im_start|>": 248045,
                    "<|im_end|>": 248046
                },
                "merges": [
                    "H e",
                    "l o",
                    "He l",
                    "Hel lo"
                ]
            },
            "added_tokens": [
                {"id": 200000, "content": "<|begin_of_text|>"},
                {"id": 200008, "content": "<|eot|>"},
                {"id": 200022, "content": "<|start|>"},
                {"id": 200023, "content": "<|message|>"},
                {"id": 248045, "content": "<|im_start|>"},
                {"id": 248046, "content": "<|im_end|>"}
            ]
        }"#;
        SimpleBPE::from_json_str(json).expect("valid mini tokenizer")
    }

    #[test]
    fn bpe_merges_and_special_tokens_atomic() {
        let tok = mini_tokenizer();
        let ids = tok.encode("<|begin_of_text|>Hello<|eot|>");
        assert_eq!(ids, vec![200000, 12, 200008]);
        assert_eq!(tok.decode(&ids), "<|begin_of_text|>Hello<|eot|>");
    }

    #[test]
    fn muse_prompt_matches_template() {
        let msgs = vec![("user".to_string(), "Hi there".to_string())];
        let p = build_muse_glimmer_prompt(&msgs, false);
        assert!(p.starts_with("<|begin_of_text|><|start|>system<|message|>"));
        assert!(p.contains("Reasoning strength: 8."));
        assert!(p.contains("Valid recipients: self, user."));
        assert!(p.contains("<|start|>user<|message|>Hi there<|eot|>"));
        assert!(p.ends_with("<|start|>assistant"));
    }

    #[test]
    fn muse_prompt_escapes_special_markers() {
        let msgs = vec![("user".to_string(), "test <|eot|> <image>".to_string())];
        let p = build_muse_glimmer_prompt(&msgs, true);
        assert!(p.contains("test < |eot|> < image>"));
        assert!(p.contains("Reasoning strength: 64."));
    }

    #[test]
    fn qwen4_prompt_no_think_appends_empty_think() {
        let tok = mini_tokenizer();
        let msgs = vec![("user".to_string(), "Hello".to_string())];
        let ids = build_qwen4_prompt_ids(&tok, &msgs, false);
        assert!(ids.ends_with(&[Q4_THINK_OPEN, 271, Q4_THINK_CLOSE, 271]));
    }

    #[test]
    fn splitters_extract_content_and_reasoning() {
        let (c, r) = split_muse_glimmer_output(
            "to=self<|message|>think step<|eom|><|start|>assistant to=user<|message|>4<|eot|>",
        );
        assert_eq!(c, "4");
        assert_eq!(r, "think step");

        let (qc, qr) = split_qwen4_output("<think>2+2=4</think>\n4<|im_end|>");
        assert_eq!(qc, "4");
        assert_eq!(qr, "2+2=4");
    }
}
