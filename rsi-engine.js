/* Construct U — Closed-Loop RSI & Learned Skills Engine (window.ConstructURsiEngine, v1.0.0)
 * Distills architecture from Zymatica.space-BODY (learn_prompt, learning_graph, learning_mutations)
 * and Zymatica-Rust-Body (agent_self_refinement, agent_skills):
 *   1. Persistent reusable Skills with <=60-char index descriptions (zero prompt bloat)
 *   2. Lexical + Hebbian useCount skill routing so the model improves with every session
 *   3. Automatic correction & verified self-healing lesson distillation into ConstructUChatMemory
 *   4. Unified Skill <-> Memory learning graph
 */
(function (global) {
  'use strict';

  const SKILLS_KEY = 'construct_u_rsi_skills_v1';
  const META_KEY = 'construct_u_rsi_meta_v1';
  const MAX_SKILLS = 80;
  const MAX_DESC_LEN = 60;
  const MAX_INSTR_LEN = 1200;

  const CORRECTION_RE = /\b(?:no,\s|actually,\s|instead of\s|don't do\s|do not\s|never do\s|always do\s|from now on\s|next time\s|remember to\s)/i;
  const STOP_WORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
    'have', 'has', 'had', 'not', 'but', 'all', 'can', 'will', 'just', 'your',
    'you', 'use', 'run', 'how', 'what', 'when', 'where', 'why', 'who', 'into',
    'about', 'more', 'some', 'like', 'make', 'want', 'need', 'please', 'help',
  ]);

  let skills = loadJson(SKILLS_KEY, []);
  if (!Array.isArray(skills)) skills = [];
  let meta = loadJson(META_KEY, { version: '1.0.0', cycles: 0, healedRuns: 0, lastCycleAt: '' });
  const listeners = new Set();

  function loadJson(key, fallback) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) { return fallback; }
  }

  function persist() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SKILLS_KEY, JSON.stringify(skills));
        global.localStorage.setItem(META_KEY, JSON.stringify(meta));
      }
    } catch (_e) {}
    listeners.forEach((fn) => { try { fn(stats()); } catch (_e) {} });
  }

  function slugify(raw) {
    const base = String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return base || `skill-${Date.now().toString(36)}`;
  }

  function clampDescription(desc, fallback) {
    let clean = String(desc || fallback || 'Reusable learned workflow.').replace(/\s+/g, ' ').trim();
    if (!clean) clean = 'Reusable learned workflow.';
    if (clean.length > MAX_DESC_LEN) {
      clean = clean.slice(0, MAX_DESC_LEN - 1).trimEnd();
      if (!/[.!?]$/.test(clean)) clean += '.';
    }
    return clean;
  }

  function termsOf(text) {
    const toks = String(text || '').toLowerCase().match(/[a-z0-9+#_.-]{3,}/g) || [];
    const set = new Set();
    for (const t of toks) {
      if (!STOP_WORDS.has(t)) set.add(t);
    }
    return set;
  }

  const BRIDGE_URL = 'http://127.0.0.1:8766';

  function pushSkill(path, payload) {
    if (typeof global.fetch !== 'function') return;
    global.fetch(`${BRIDGE_URL}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }).catch(() => {});
  }

  async function syncFromBridge() {
    if (typeof global.fetch !== 'function') return false;
    try {
      const r = await global.fetch(`${BRIDGE_URL}/brain/skills`);
      if (!r.ok) return false;
      const d = await r.json();
      if (!d || !d.ok || !Array.isArray(d.skills)) return false;
      const map = new Map(skills.map((s) => [s.name, s]));
      let changed = false;
      for (const rs of d.skills) {
        if (!rs || !rs.name) continue;
        if (!map.has(rs.name)) {
          map.set(rs.name, rs);
          changed = true;
        }
      }
      if (changed) {
        skills = Array.from(map.values()).slice(0, MAX_SKILLS);
        persist();
      }
      return true;
    } catch (_e) { return false; }
  }

  function learnSkill(input) {
    const src = input || {};
    const instructions = String(src.instructions || src.body || '').trim().slice(0, MAX_INSTR_LEN);
    if (!instructions) throw new Error('Skill instructions are required');
    const name = slugify(src.name || src.skill || src.title || instructions.split('\n')[0]);
    const description = clampDescription(src.description || src.desc, instructions.split('\n')[0]);
    const tags = Array.isArray(src.tags)
      ? src.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
      : [];
    const now = new Date().toISOString();

    const idx = skills.findIndex((s) => s.name === name);
    if (idx >= 0) {
      const prev = skills[idx];
      const updated = {
        ...prev,
        description,
        instructions,
        tags: tags.length ? tags : (prev.tags || []),
        source: String(src.source || prev.source || 'rsi'),
        pinned: src.pinned !== undefined ? Boolean(src.pinned) : Boolean(prev.pinned),
        updatedAt: now,
      };
      skills[idx] = updated;
      persist();
      pushSkill('/brain/skills/upsert', updated);
      return { ...updated, updated: true };
    }

    const created = {
      name,
      description,
      instructions,
      tags,
      source: String(src.source || 'rsi'),
      pinned: Boolean(src.pinned),
      useCount: 0,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: '',
    };
    skills.unshift(created);
    if (skills.length > MAX_SKILLS) {
      // Drop oldest unpinned low-use skill first
      let dropIdx = skills.length - 1;
      for (let i = skills.length - 1; i >= 0; i--) {
        if (!skills[i].pinned) { dropIdx = i; break; }
      }
      skills.splice(dropIdx, 1);
    }
    persist();
    pushSkill('/brain/skills/upsert', created);
    return { ...created, updated: false };
  }

  function importSkillPack(pack, opts) {
    const o = opts || {};
    const respectPinned = o.respectPinned !== false;
    const items = Array.isArray(pack) ? pack : (pack && Array.isArray(pack.skills) ? pack.skills : []);
    const defaultSource = (pack && !Array.isArray(pack) && pack.source) ? String(pack.source) : 'skill-pack';
    let imported = 0, updated = 0, skipped = 0;
    for (const raw of items) {
      if (!raw || !raw.instructions || !String(raw.instructions).trim()) { skipped += 1; continue; }
      const key = slugify(raw.name || raw.title || raw.instructions);
      const existing = skills.find((s) => s.name === key);
      if (existing && respectPinned && existing.pinned) { skipped += 1; continue; }
      const res = learnSkill({
        name: key,
        description: clampDescription(raw.description || raw.desc, raw.instructions),
        instructions: raw.instructions,
        tags: raw.tags,
        source: raw.source || defaultSource,
        pinned: existing ? existing.pinned : Boolean(raw.pinned),
      });
      if (res.updated) updated += 1;
      else imported += 1;
    }
    return { ok: true, imported, updated, skipped };
  }

  function deleteSkill(name) {
    const key = slugify(name);
    const target = skills.find((s) => s.name === key);
    if (!target) return { ok: false, message: `Skill '${key}' not found` };
    if (target.pinned) return { ok: false, message: `Skill '${key}' is pinned — unpin first` };
    skills = skills.filter((s) => s.name !== key);
    persist();
    pushSkill('/brain/skills/delete', { name: key });
    return { ok: true, name: key };
  }

  function pinSkill(name, pinned) {
    const key = slugify(name);
    const target = skills.find((s) => s.name === key);
    if (!target) return null;
    target.pinned = Boolean(pinned);
    target.updatedAt = new Date().toISOString();
    persist();
    return { ...target };
  }

  function matchSkills(query, limit) {
    if (!skills.length) return [];
    const qTerms = termsOf(query);
    const maxN = Math.max(1, limit || 2);
    const scored = [];
    for (const sk of skills) {
      const sTerms = termsOf(`${sk.name.replace(/-/g, ' ')} ${sk.description} ${(sk.tags || []).join(' ')} ${sk.instructions.slice(0, 240)}`);
      let overlap = 0;
      for (const t of qTerms) {
        if (sTerms.has(t)) overlap += 1;
      }
      if (overlap === 0 && !sk.pinned) continue;
      const score = overlap + Math.min(2, (sk.useCount || 0) * 0.25) + (sk.pinned ? 0.5 : 0);
      scored.push({ sk, score, overlap });
    }
    scored.sort((a, b) => b.score - a.score);
    const chosen = scored.slice(0, maxN).map((x) => x.sk);
    if (chosen.length) {
      const now = new Date().toISOString();
      for (const sk of chosen) {
        sk.useCount = (sk.useCount || 0) + 1;
        sk.lastUsedAt = now;
      }
      persist();
    }
    return chosen.map((s) => ({ ...s }));
  }

  function buildSkillPrompt(query) {
    if (!skills.length) return '';
    const matched = matchSkills(query, 2);
    const lines = [];
    if (matched.length) {
      lines.push('\n\n[LEARNED SKILLS — RSI]');
      for (const sk of matched) {
        lines.push(`- ${sk.name}: ${sk.description}\n  ${sk.instructions.replace(/\s+/g, ' ').slice(0, 320)}`);
      }
    }
    const pinnedNames = skills.filter((s) => s.pinned && !matched.some((m) => m.name === s.name)).map((s) => s.name).slice(0, 6);
    if (pinnedNames.length) {
      lines.push(`\n[PINNED SKILLS]: ${pinnedNames.join(', ')}`);
    }
    return lines.join('\n');
  }

  function buildLearnPrompt(topic) {
    const clean = String(topic || '').trim();
    const targetDesc = clean
      ? `Distill a reusable skill for: "${clean}"`
      : 'Distill the workflow or lesson we just worked on into a reusable skill';
    return (
      `${targetDesc}.\n` +
      'Follow these strict rules:\n' +
      '- Emit ONE tag: <tool name="learn_skill" skill="lowercase-hyphen-name" desc="One sentence <=60 chars.">concise actionable steps</tool>\n' +
      '- Then briefly confirm what you saved so future sessions can reuse it automatically.'
    );
  }

  function distillTurn(userText, assistantText, toolOutcomes) {
    const u = String(userText || '').trim();
    const outcomes = Array.isArray(toolOutcomes) ? toolOutcomes : [];
    let learnedLesson = '';
    let healed = false;

    // 1. Capture user corrections / durable preferences automatically into ConstructUChatMemory
    if (u.length >= 14 && !u.startsWith('/learn') && CORRECTION_RE.test(u)) {
      const lesson = u.replace(/\s+/g, ' ').slice(0, 140);
      if (global.ConstructUChatMemory && typeof global.ConstructUChatMemory.addMemory === 'function') {
        global.ConstructUChatMemory.addMemory(lesson, 'rsi-lesson');
        learnedLesson = lesson;
      }
    }

    // 2. Capture verified self-healing code loop (failed run_code -> passing run_code)
    let sawFail = false;
    let passedLang = '';
    for (const oc of outcomes) {
      if (oc && oc.name === 'run_code') {
        if (oc.error) sawFail = true;
        else if (sawFail) {
          healed = true;
          passedLang = oc.lang || 'code';
        }
      }
    }
    if (healed) {
      meta.healedRuns = (meta.healedRuns || 0) + 1;
      const summary = `Self-healed ${passedLang} code and verified exit 0 for: ${u.replace(/\s+/g, ' ').slice(0, 80)}`;
      if (global.ConstructUChatMemory && typeof global.ConstructUChatMemory.addMemory === 'function') {
        global.ConstructUChatMemory.addMemory(summary, 'rsi-verified');
      }
      if (global.ConstructULangRSI && typeof global.ConstructULangRSI.runCycle === 'function') {
        try {
          const langId = passedLang === 'rust' ? 'rs' : passedLang === 'javascript' ? 'js' : passedLang === 'python' ? 'py' : passedLang;
          global.ConstructULangRSI.runCycle(langId, u.slice(0, 100), [], summary);
        } catch (_e) {}
      }
    }

    meta.cycles = (meta.cycles || 0) + 1;
    meta.lastCycleAt = new Date().toISOString();
    persist();
    return { cycles: meta.cycles, healed, learnedLesson };
  }

  function getLearningGraph() {
    const nodes = [];
    const edges = [];
    const memories = (global.ConstructUChatMemory && typeof global.ConstructUChatMemory.listMemories === 'function')
      ? global.ConstructUChatMemory.listMemories()
      : [];

    for (const sk of skills) {
      nodes.push({
        id: `skill:${sk.name}`,
        kind: 'skill',
        label: sk.name,
        description: sk.description,
        useCount: sk.useCount || 0,
        pinned: Boolean(sk.pinned),
        terms: termsOf(`${sk.name.replace(/-/g, ' ')} ${sk.description} ${sk.instructions.slice(0, 200)}`),
      });
    }
    for (const mem of memories) {
      nodes.push({
        id: `memory:${mem.id}`,
        kind: 'memory',
        label: String(mem.text || '').slice(0, 48),
        category: mem.category || 'note',
        terms: termsOf(mem.text || ''),
      });
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let shared = 0;
        for (const t of a.terms) if (b.terms.has(t)) shared += 1;
        if (shared >= 1 && (a.kind !== b.kind || shared >= 2)) {
          edges.push({ from: a.id, to: b.id, weight: shared });
        }
      }
    }

    return {
      nodes: nodes.map(({ terms, ...rest }) => rest),
      edges,
      cycles: meta.cycles || 0,
      healedRuns: meta.healedRuns || 0,
    };
  }

  function stats() {
    const g = getLearningGraph();
    return {
      skills: skills.length,
      cycles: meta.cycles || 0,
      healedRuns: meta.healedRuns || 0,
      memories: g.nodes.filter((n) => n.kind === 'memory').length,
      edges: g.edges.length,
      lastCycleAt: meta.lastCycleAt || '',
    };
  }

  global.ConstructURsiEngine = {
    VERSION: '1.0.0',
    learnSkill,
    importSkillPack,
    listSkills: () => skills.map((s) => ({ ...s })),
    getSkill: (name) => {
      const k = slugify(name);
      const s = skills.find((x) => x.name === k);
      return s ? { ...s } : null;
    },
    deleteSkill,
    pinSkill,
    syncFromBridge,
    matchSkills,
    buildSkillPrompt,
    buildLearnPrompt,
    distillTurn,
    getLearningGraph,
    stats,
    exportJson: () => JSON.stringify({ meta, skills }, null, 2),
    clearAll: () => {
      skills = [];
      meta = { version: '1.0.0', cycles: 0, healedRuns: 0, lastCycleAt: '' };
      persist();
    },
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
