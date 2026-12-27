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
    special_set: std::collections::HashSet<String>,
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

        let mut special_set: std::collections::HashSet<String> = vocab
            .keys()
            .filter(|t| t.starts_with("<|") && t.ends_with("|>"))
            .cloned()
            .collect();
        if let Some(added) = d.get("added_tokens").and_then(|v| v.as_array()) {
            for at in added {
                if let Some(tok_s) = at.get("content").and_then(|v| v.as_str()) {
                    let is_spec = at.get("special").and_then(|v| v.as_bool()).unwrap_or(false)
                        || matches!(
                            tok_s,
                            "<tool_call>"
                                | "</tool_call>"
                                | "<tool_response>"
                                | "</tool_response>"
                                | "<think>"
                                | "</think>"
                        );
                    if is_spec && vocab.contains_key(tok_s) {
                        special_set.insert(tok_s.to_string());
                    }
                }
            }
        }
        let mut specials: Vec<String> = special_set.iter().cloned().collect();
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

        let pre_json = d
            .get("pre_tokenizer")
            .map(|v| v.to_string())
            .unwrap_or_default();
        let is_o200k = pre_json.contains(r"\p{N}{1,3}")
            || (vocab.contains_key("=user") && vocab.len() <= 210_000);
        let pre_pat = if is_o200k {
            r"[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]*[\p{Ll}\p{Lm}\p{Lo}\p{M}]+(?i:'s|'t|'re|'ve|'m|'ll|'d)?|[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]+[\p{Ll}\p{Lm}\p{Lo}\p{M}]*(?i:'s|'t|'re|'ve|'m|'ll|'d)?|\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n/]*|\s*[\r\n]+|\s+"
        } else {
            r"(?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\r\n\p{L}\p{N}]?[\p{L}\p{M}]+|\p{N}| ?[^\s\p{L}\p{M}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+"
        };
        let pre_re = Regex::new(pre_pat)
            .map_err(|e| format!("Failed compiling pre-tokenizer regex: {}", e))?;

        let (b2u, u2b) = build_byte_tables();
        Ok(Self {
            vocab,
            id_to_tok,
            bpe_ranks,
            b2u,
            u2b,
            special_set,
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
        let push_chunk = |chunk: &str, out: &mut Vec<i32>| {
            let mut mapped = String::with_capacity(chunk.len() * 2);
            for b in chunk.as_bytes() {
                mapped.push(self.b2u[*b as usize]);
            }
            out.extend(self.bpe_word(&mapped));
        };
        for m in self.pre_re.find_iter(seg) {
            let chunk = m.as_str();
            // Emulate `\s+(?!\S)` lookahead without requiring fancy-regex:
            // when a multi-char horizontal whitespace run is followed by non-whitespace,
            // split off its trailing whitespace char so it pairs cleanly with the next token.
            if !chunk.contains('\n')
                && !chunk.contains('\r')
                && chunk.chars().all(|c| c.is_whitespace())
                && m.end() < seg.len()
            {
                let mut iter = chunk.char_indices().rev();
                if let Some((last_idx, _)) = iter.next() {
                    if last_idx > 0
                        && seg[m.end()..]
                            .chars()
                            .next()
                            .map(|c| !c.is_whitespace())
                            .unwrap_or(false)
                    {
                        push_chunk(&chunk[..last_idx], out);
                        push_chunk(&chunk[last_idx..], out);
                        continue;
                    }
                }
            }
            push_chunk(chunk, out);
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
            if self.special_set.contains(t) {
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
        if self.special_set.contains(t) {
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

fn utc_today_iso() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // Howard Hinnant civil-from-days (exact Gregorian UTC YYYY-MM-DD, zero deps)
    let z = (secs / 86_400) as i64 + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02}", y, m, d)
}

fn extract_mg_compact_call_name(body: &str) -> Option<String> {
    let idx = body.find("to=")?;
    let rest = &body[idx + 3..];
    let paren = rest.find('(')?;
    let name = rest[..paren].trim();
    if !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
    {
        Some(name.to_string())
    } else {
        None
    }
}

fn extract_mg_tool_name(body: &str) -> String {
    if let Some(idx) = body.find("<atem:invoke") {
        let rest = &body[idx..];
        if let Some(nidx) = rest.find("name=\"") {
            let after = &rest[nidx + 6..];
            if let Some(end) = after.find('"') {
                return after[..end].to_string();
            }
        }
    }
    if let Some(cname) = extract_mg_compact_call_name(body) {
        return cname;
    }
    if let Some(idx) = body.find("<tool_output") {
        let rest = &body[idx..];
        if let Some(nidx) = rest.find("name=\"") {
            let after = &rest[nidx + 6..];
            if let Some(end) = after.find('"') {
                return after[..end].to_string();
            }
        }
    }
    "web_search".to_string()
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
    let has_tools = system_extra
        .iter()
        .any(|s| s.contains("<atem:function_calls>") || s.contains("// Function schemas"));

    let mut sys_parts: Vec<String> = Vec::new();
    sys_parts.push(
        "You are an open source large language model trained by Meta Superintelligence Labs"
            .to_string(),
    );
    sys_parts.push("Knowledge cutoff: 2026-02-28.".to_string());
    sys_parts.push(format!("Current date: {}.", utc_today_iso()));
    sys_parts.extend(system_extra);
    // Trained Meta reasoning_effort buckets: low=8, medium=32, high=256, xhigh=512
    sys_parts.push(format!("Reasoning strength: {}.", if think { 256 } else { 8 }));
    if has_tools {
        sys_parts.push(
            "Use the appropriate recipient for each message:\n\n\
            - \"self\": private reasoning and tool planning.\n\
            - \"commentary\": user-visible intermediate updates while the assistant will continue working, \
            including messages sent to the user before or between tool calls.\n\
            - \"tool\" or \"[tool name]\": the name of the tool to call.\n\
            - \"user\": messages that end the assistant turn, such as a completed response or clarification \
            question that waits for the user's reply; do not use for pre-tool updates or partial responses.\n\n\
            # Valid recipients: \"self\", \"commentary\", \"[func_name] (e.g., web_search)\", \"user\"."
                .to_string(),
        );
    } else {
        sys_parts.push(
            "Use the appropriate recipient for each message:\n\n\
            - \"self\": private reasoning and tool planning.\n\
            - \"commentary\": user-visible intermediate updates while the assistant will continue working, \
            including messages sent to the user before or between tool calls.\n\
            - \"user\": messages that end the assistant turn, such as a completed response or clarification \
            question that waits for the user's reply; do not use for pre-tool updates or partial responses.\n\n\
            # Valid recipients: \"self\", \"commentary\", \"user\"."
                .to_string(),
        );
    }

    let mut out = String::new();
    out.push_str("<|begin_of_text|><|start|>system<|message|>");
    out.push_str(&sys_parts.join("\n\n"));
    out.push_str("<|eot|>");

    let mut last_tool_name = "web_search".to_string();
    for (role, content) in history {
        let r = role.to_ascii_lowercase();
        let body = escape_mg_special(content);
        if r == "user" {
            out.push_str("<|start|>user<|message|>");
            out.push_str(&body);
            out.push_str("<|eot|>");
        } else if r == "assistant" {
            if body.contains("<atem:function_calls>") || extract_mg_compact_call_name(&body).is_some() {
                let tn = extract_mg_tool_name(&body);
                last_tool_name = tn.clone();
                out.push_str(&format!("<|start|>assistant to={}<|message|>{}<|eot|>", tn, body));
            } else {
                out.push_str("<|start|>assistant to=user<|message|>");
                out.push_str(&body);
                out.push_str("<|eot|>");
            }
        } else if r == "tool" {
            let tn = if body.contains("<tool_output") {
                extract_mg_tool_name(&body)
            } else {
                last_tool_name.clone()
            };
            let inner = if body.contains("<tool_output") {
                body
            } else {
                format!("<tool_output name=\"{}\">\n{}\n</tool_output>", tn, body)
            };
            out.push_str(&format!("<|start|>tool {}<|message|>{}<|eot|>", tn, inner));
        } else {
            out.push_str("<|start|>");
            out.push_str(&r);
            out.push_str("<|message|>");
            out.push_str(&body);
            out.push_str("<|eot|>");
        }
    }
    if think {
        out.push_str("<|start|>assistant");
    } else if has_tools {
        out.push_str("<|start|>assistant to=");
    } else {
        out.push_str("<|start|>assistant to=user<|message|>");
    }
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
    let effort = if think { "high" } else { "off" };
    let effort_hdr = format!("Reasoning effort is set to {}.", effort);
    let mut sys_parts: Vec<String> = Vec::new();
    let mut rest: Vec<(&str, &str)> = Vec::new();
    for (role, content) in messages {
        let r = role.trim();
        if r.eq_ignore_ascii_case("system") || r.eq_ignore_ascii_case("developer") {
            let trimmed = content.trim();
            if !trimmed.is_empty() {
                sys_parts.push(trimmed.to_string());
            }
        } else {
            rest.push((r, content.as_str()));
        }
    }
    let full_sys = if sys_parts.is_empty() {
        effort_hdr
    } else {
        let joined = sys_parts.join("\n\n");
        if joined.starts_with("Reasoning effort is set to ") {
            joined
        } else {
            format!("{}\n\n{}", effort_hdr, joined)
        }
    };
    let mut ids = Vec::new();
    ids.extend(tok.encode(&format!("<|im_start|>system\n{}<|im_end|>\n", full_sys)));
    for (r, content) in rest {
        let r_low = r.to_ascii_lowercase();
        if r_low == "tool" {
            ids.extend(tok.encode(&format!("<|im_start|>tool\n{}\n<|im_end|>\n", content)));
        } else if r_low == "assistant" {
            ids.extend(tok.encode("<|im_start|>assistant\n"));
            if !content.trim_start().starts_with("<think>") {
                ids.push(Q4_THINK_OPEN);
                ids.push(Q4_THINK_CLOSE);
            }
            ids.extend(tok.encode(&format!("{}<|im_end|>\n", content)));
        } else {
            ids.extend(tok.encode(&format!("<|im_start|>{}\n{}<|im_end|>\n", r_low, content)));
        }
    }
    ids.extend(tok.encode("<|im_start|>assistant\n"));
    ids.push(Q4_THINK_OPEN);
    if !think {
        ids.push(Q4_THINK_CLOSE);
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
    let mut content = if let Some(start_idx) = raw.find("<atem:function_calls>") {
        if let Some(end_rel) = raw[start_idx..].find("</atem:function_calls>") {
            &raw[start_idx..start_idx + end_rel + "</atem:function_calls>".len()]
        } else {
            &raw[start_idx..]
        }
    } else if let Some(pos) = raw.rfind(user_marker) {
        &raw[pos + user_marker.len()..]
    } else if let Some(pos) = raw.find(open_self) {
        if !raw[pos + open_self.len()..].contains("<|eom|>") {
            let mut rem = raw[pos + open_self.len()..].to_string();
            for sp in ["<|eot|>", "<|eom|>", "<|end_of_text|>", "<|begin_of_text|>"] {
                rem = rem.replace(sp, "");
            }
            if !rem.trim().is_empty() {
                reasoning_parts.push(rem.trim().to_string());
            }
            &raw[..pos]
        } else if let Some(mpos) = raw.rfind("<|message|>") {
            &raw[mpos + "<|message|>".len()..]
        } else {
            raw
        }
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

/// Stateful streaming channel translator for Muse-Glimmer-1.5-30B-Anywhere.
/// Converts `to=self<|message|>...<|eom|>` / `to=user<|message|>...<|eot|>` into
/// Construct U's `<think>...</think>` + clean answer stream without leaking raw markers.
pub struct MuseStreamFilter {
    buf: String,
    in_think: bool,
    seen_channel: bool,
    trim_leading_ws: bool,
}

impl MuseStreamFilter {
    const TOKENS: &'static [&'static str] = &[
        "<|start|>assistant to=self<|message|>",
        "<|start|>assistant to=commentary<|message|>",
        "<|start|>assistant to=web_search<|message|>",
        "<|start|>assistant to=trinity_super_search<|message|>",
        "<|start|>assistant to=user<|message|>",
        "<|start|>assistant",
        "to=self<|message|>",
        "to=commentary<|message|>",
        "to=web_search<|message|>",
        "to=trinity_super_search<|message|>",
        "to=user<|message|>",
        "<|eom|>",
        "<|eot|>",
        "<|end_of_text|>",
        "<|begin_of_text|>",
        "<|message|>",
    ];

    pub fn new() -> Self {
        Self {
            buf: String::new(),
            in_think: false,
            seen_channel: false,
            trim_leading_ws: true,
        }
    }

    fn is_prefix_of_token(s: &str) -> bool {
        if s.is_empty() {
            return false;
        }
        Self::TOKENS.iter().any(|t| t.starts_with(s))
    }

    fn drain(&mut self, flush_all: bool) -> String {
        let mut out = String::new();
        while !self.buf.is_empty() {
            if self.trim_leading_ws {
                let trimmed = self.buf.trim_start_matches([' ', '\t', '\r', '\n']);
                let drop_n = self.buf.len() - trimmed.len();
                if drop_n > 0 {
                    self.buf.drain(..drop_n);
                    if self.buf.is_empty() {
                        break;
                    }
                }
            }

            // 1. Strip arbitrary tool recipient headers like `web_search<|message|>` or `to=web_search<|message|>`
            if let Some(mpos) = self.buf.find("<|message|>") {
                let prefix = &self.buf[..mpos];
                let clean_pfx = prefix.trim_start_matches("<|start|>assistant").trim();
                let is_valid_recip = clean_pfx.starts_with("to=")
                    || (!clean_pfx.is_empty()
                        && clean_pfx.len() <= 40
                        && clean_pfx.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-')));
                if is_valid_recip {
                    let is_self = clean_pfx == "self" || clean_pfx == "to=self";
                    let drain_end = mpos + "<|message|>".len();
                    self.buf.drain(..drain_end);
                    self.trim_leading_ws = true;
                    self.seen_channel = true;
                    if is_self {
                        if !self.in_think {
                            out.push_str("<think>");
                            self.in_think = true;
                        }
                    } else if self.in_think {
                        out.push_str("</think>\n");
                        self.in_think = false;
                    }
                    continue;
                }
            }

            // 2. Check exact match at start of buffer (longest first).
            let mut matched: Option<&'static str> = None;
            for &tok in Self::TOKENS {
                if self.buf.starts_with(tok) {
                    matched = Some(tok);
                    break;
                }
            }
            if let Some(tok) = matched {
                self.buf.drain(..tok.len());
                self.trim_leading_ws = true;
                if tok.contains("to=self") {
                    self.seen_channel = true;
                    if !self.in_think {
                        out.push_str("<think>");
                        self.in_think = true;
                    }
                } else if tok.contains("to=user") || tok.contains("to=commentary") || tok == "<|message|>" {
                    self.seen_channel = true;
                    if self.in_think {
                        out.push_str("</think>\n");
                        self.in_think = false;
                    }
                } else if tok == "<|eom|>" {
                    if self.in_think {
                        out.push_str("</think>\n");
                        self.in_think = false;
                    }
                }
                continue;
            }

            // 2. If we're not flushing, hold back any trailing prefix that could start a marker.
            if !flush_all {
                if Self::is_prefix_of_token(&self.buf) {
                    break;
                }
                // Also avoid emitting leading whitespace before a possible `to=self` / `to=user`
                if !self.seen_channel && self.buf.chars().all(|c| c.is_whitespace()) {
                    break;
                }
                // Find earliest '<' or 't' where a control token could begin.
                let mut hold_at: Option<usize> = None;
                for (idx, ch) in self.buf.char_indices() {
                    if ch == '<' || ch == 't' {
                        let tail = &self.buf[idx..];
                        if Self::TOKENS.iter().any(|t| t.starts_with(tail) || tail.starts_with(t)) {
                            hold_at = Some(idx);
                            break;
                        }
                    }
                }
                if let Some(idx) = hold_at {
                    if idx > 0 {
                        out.push_str(&self.buf[..idx]);
                        self.buf.drain(..idx);
                        self.trim_leading_ws = false;
                        continue;
                    }
                    break;
                }
            }

            // 3. Emit safe chunk up to next potential marker start (or all remaining).
            let emit_len = if flush_all {
                self.buf.len()
            } else {
                self.buf
                    .char_indices()
                    .skip(1)
                    .find(|(idx, ch)| {
                        if *ch == '<' || *ch == 't' {
                            let tail = &self.buf[*idx..];
                            Self::TOKENS.iter().any(|t| t.starts_with(tail) || tail.starts_with(t))
                        } else {
                            false
                        }
                    })
                    .map(|(idx, _)| idx)
                    .unwrap_or(self.buf.len())
            };
            if emit_len == 0 {
                break;
            }
            out.push_str(&self.buf[..emit_len]);
            self.buf.drain(..emit_len);
            self.trim_leading_ws = false;
        }
        if flush_all && self.in_think {
            out.push_str("</think>");
            self.in_think = false;
        }
        out
    }

    pub fn push(&mut self, delta: &str) -> String {
        if delta.is_empty() {
            return String::new();
        }
        self.buf.push_str(delta);
        self.drain(false)
    }

    pub fn finish(&mut self) -> String {
        self.drain(true)
    }
}

/// Trim oldest middle conversation turns so tokenized prompt always fits within `budget`,
/// preserving system prompt(s) and the latest user message.
pub fn trim_messages_to_budget(
    tok: &SimpleBPE,
    is_muse: bool,
    messages: &[(String, String)],
    think: bool,
    budget: usize,
) -> Vec<i32> {
    let encode = |msgs: &[(String, String)]| -> Vec<i32> {
        if is_muse {
            build_muse_glimmer_prompt_ids(tok, msgs, think)
        } else {
            build_qwen4_prompt_ids(tok, msgs, think)
        }
    };

    let full = encode(messages);
    if full.len() <= budget {
        return full;
    }

    let mut sys: Vec<(String, String)> = Vec::new();
    let mut non_sys: Vec<(String, String)> = Vec::new();
    for m in messages {
        if m.0.trim().eq_ignore_ascii_case("system") {
            sys.push(m.clone());
        } else {
            non_sys.push(m.clone());
        }
    }

    // Drop oldest non-system turns until the prompt fits.
    let mut start = 0usize;
    while start + 1 < non_sys.len() {
        start += 1;
        let mut cand = sys.clone();
        cand.extend(non_sys[start..].iter().cloned());
        let ids = encode(&cand);
        if ids.len() <= budget {
            return ids;
        }
    }

    // If even system + latest user turn exceeds budget, truncate the latest user message safely.
    if let Some(last) = non_sys.last_mut() {
        let mut max_chars = last.1.len() / 2;
        for _ in 0..8 {
            let trimmed: String = last.1.chars().rev().take(max_chars.max(64)).collect::<Vec<_>>().into_iter().rev().collect();
            let mut cand = sys.clone();
            cand.push((last.0.clone(), trimmed));
            let ids = encode(&cand);
            if ids.len() <= budget {
                return ids;
            }
            max_chars /= 2;
        }
    }

    // Ultimate fallback: hard-truncate trailing tokens while preserving generation suffix.
    let mut ids = encode(&non_sys[non_sys.len().saturating_sub(1)..]);
    if ids.len() > budget {
        let keep_tail = 8.min(budget);
        let head = budget.saturating_sub(keep_tail);
        let mut out = ids[..head].to_vec();
        out.extend_from_slice(&ids[ids.len() - keep_tail..]);
        ids = out;
    }
    ids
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
        assert!(p.contains("Knowledge cutoff: 2026-02-28."));
        assert!(p.contains("Reasoning strength: 8."));
        assert!(p.contains("# Valid recipients: \"self\", \"commentary\", \"user\"."));
        assert!(p.contains("<|start|>user<|message|>Hi there<|eot|>"));
        assert!(p.ends_with("<|start|>assistant to=user<|message|>"));
        let p_think = build_muse_glimmer_prompt(&msgs, true);
        assert!(p_think.ends_with("<|start|>assistant"));
    }

    #[test]
    fn muse_prompt_escapes_special_markers() {
        let msgs = vec![("user".to_string(), "test <|eot|> <image>".to_string())];
        let p = build_muse_glimmer_prompt(&msgs, true);
        assert!(p.contains("test < |eot|> < image>"));
        assert!(p.contains("Reasoning strength: 256."));
    }

    #[test]
    fn o200k_preserves_eq_user_and_3digit_numbers() {
        let json = r#"{
            "model": {
                "vocab": {
                    "t": 1, "o": 2, "to": 3, "=": 4, "u": 5, "s": 6, "e": 7, "r": 8,
                    "=user": 76976, "1": 10, "8": 11, "5": 12, "0": 13,
                    "185": 500, "000": 501,
                    "<|message|>": 200023
                },
                "merges": ["t o", "= u", "=u s", "=us e", "=use r", "1 8", "18 5", "0 0", "00 0"]
            },
            "pre_tokenizer": {"type": "Sequence", "pretokenizers": [{"type": "Split", "pattern": {"Regex": "\\p{N}{1,3}"}}]},
            "added_tokens": [{"id": 200023, "content": "<|message|>"}]
        }"#;
        let tok = SimpleBPE::from_json_str(json).expect("valid o200k mini");
        let ids = tok.encode("to=user<|message|>");
        assert_eq!(ids, vec![3, 76976, 200023]);
        let nums = tok.encode("185000");
        assert_eq!(nums, vec![500, 501]);
    }

    #[test]
    fn qwen4_keeps_single_digits_and_prefix_punct() {
        let json = r#"{
            "model": {
                "vocab": {
                    "1": 10, "8": 11, "5": 12, "_": 20, "a": 21, "b": 22, "_ab": 300
                },
                "merges": ["_ a", "_a b"]
            },
            "pre_tokenizer": {"type": "Sequence", "pretokenizers": [{"type": "Split", "pattern": {"Regex": "\\p{N}"}}]}
        }"#;
        let tok = SimpleBPE::from_json_str(json).expect("valid qwen4 mini");
        assert_eq!(tok.encode("185"), vec![10, 11, 12]);
        assert_eq!(tok.encode("_ab"), vec![300]);
    }

    #[test]
    fn qwen4_prompt_no_think_appends_empty_think() {
        let tok = mini_tokenizer();
        let msgs = vec![("user".to_string(), "Hello".to_string())];
        let ids = build_qwen4_prompt_ids(&tok, &msgs, false);
        assert!(ids.ends_with(&[Q4_THINK_OPEN, Q4_THINK_CLOSE]));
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

    #[test]
    fn muse_stream_filter_translates_channels_byte_by_byte() {
        let sample = " to=self<|message|>Let me think.<|eom|><|start|>assistant to=user<|message|>Hello world!<|eot|>";
        let mut f = MuseStreamFilter::new();
        let mut out = String::new();
        for ch in sample.chars() {
            let s = ch.to_string();
            out.push_str(&f.push(&s));
        }
        out.push_str(&f.finish());
        assert_eq!(out, "<think>Let me think.</think>\nHello world!");
        assert!(!out.contains("to=self"));
        assert!(!out.contains("to=user"));
        assert!(!out.contains("<|eom|>"));
        assert!(!out.contains("<|eot|>"));
    }

    #[test]
    fn muse_stream_filter_handles_direct_answer_without_think() {
        let mut f = MuseStreamFilter::new();
        let mut out = f.push("to=user<|message|>Hi there");
        out.push_str(&f.push("!<|eot|>"));
        out.push_str(&f.finish());
        assert_eq!(out, "Hi there!");
    }

    #[test]
    fn muse_stream_filter_strips_commentary_channel() {
        let mut f = MuseStreamFilter::new();
        let mut out = f.push("to=self<|message|>plan<|eom|>");
        out.push_str(&f.push("<|start|>assistant to=commentary<|message|>Working...<|eom|>"));
        out.push_str(&f.push("<|start|>assistant to=user<|message|>Done!<|eot|>"));
        out.push_str(&f.finish());
        assert_eq!(out, "<think>plan</think>\nWorking...Done!");
        assert!(!out.contains("to=commentary"));
    }

    #[test]
    fn trim_messages_respects_budget_and_keeps_system_and_latest() {
        let tok = mini_tokenizer();
        let mut msgs = vec![("system".to_string(), "Hello".to_string())];
        for _ in 0..20 {
            msgs.push(("user".to_string(), "Hello Hello Hello".to_string()));
            msgs.push(("assistant".to_string(), "Hello Hello".to_string()));
        }
        msgs.push(("user".to_string(), "Hello".to_string()));
        let trimmed = trim_messages_to_budget(&tok, false, &msgs, true, 40);
        assert!(trimmed.len() <= 40);
        assert!(trimmed.contains(&248045)); // <|im_start|>
    }

    #[test]
    fn qwen4_history_inserts_think_pair_and_tool_role() {
        let tok = mini_tokenizer();
        let msgs = vec![
            ("user".to_string(), "Hello".to_string()),
            ("assistant".to_string(), "Hi".to_string()),
            ("tool".to_string(), "res".to_string()),
            ("user".to_string(), "Hello".to_string()),
        ];
        let ids = build_qwen4_prompt_ids(&tok, &msgs, false);
        let open_count = ids.iter().filter(|&&x| x == Q4_THINK_OPEN).count();
        let close_count = ids.iter().filter(|&&x| x == Q4_THINK_CLOSE).count();
        // Once for past assistant turn without <think>, once for trailing generation prompt
        assert_eq!(open_count, 2);
        assert_eq!(close_count, 2);
    }

    #[test]
    fn muse_prompt_has_current_date_compact_call_and_tool_output() {
        let msgs = vec![
            ("system".to_string(), "// Function schemas".to_string()),
            ("user".to_string(), "News?".to_string()),
            ("assistant".to_string(), "to=web_search(query=\"Cuba news\")".to_string()),
            ("tool".to_string(), "1. Headline".to_string()),
        ];
        let p = build_muse_glimmer_prompt(&msgs, false);
        assert!(p.contains("Current date: 20"));
        assert!(p.contains("<|start|>assistant to=web_search<|message|>to=web_search(query=\"Cuba news\")<|eot|>"));
        assert!(p.contains("<|start|>tool web_search<|message|><tool_output name=\"web_search\">\n1. Headline\n</tool_output><|eot|>"));
        assert!(p.ends_with("<|start|>assistant to="));
    }
}
