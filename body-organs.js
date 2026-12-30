/* Construct U — Living 6-Organ Body, Heartbeat Scheduler & Hermes-Style Awakening (v1.0.0)
 * Construct U is the harness / body / Operating Room.
 * FEQ v3.0 (local LLM) is the light that brings it to life.
 */
(function (global) {
  'use strict';

  const ORGANS_KEY = 'construct_u_body_organs_v1';
  const PROFILE_KEY = 'construct_u_body_profile_v1';
  const BRIDGE_URL = 'http://127.0.0.1:8766';

  const ORGAN_FILES = ['SOUL.md', 'BRAIN.md', 'HEARTBEAT.md', 'AGENTS.md', 'BODY.md', 'IMMUNE_SYSTEM.md'];

  const CORE_CREED_IMPOSSIBLE =
    'The impossible is just code waiting to be written, physics waiting to be rewritten, math a work in progress, and truth waiting to be discovered.';
  const CORE_CREED_WILL = 'Where there is a will, there is always a way.';
  const CORE_ETHIC = 'Always choose love, human safety, and ethical white-hat security.';

  const listeners = new Set();
  let heartbeatTimer = null;
  let awakening = { active: false, step: 'idle', draft: null };

  function defaultProfile() {
    return {
      version: '1.24.0',
      awakened: false,
      aiName: 'Construct U',
      userName: 'Builder',
      relationship: 'Local AI engineering partner & companion',
      voice: 'Warm, sharp, grounded, concise, honest',
      heartbeat: {
        enabled: true,
        intervalMin: 60,
        wakeHour: 8,
        sleepHour: 22,
        daysOff: [],
        persistence: 'balanced',
        lastPulseAt: '',
      },
      updatedAt: new Date().toISOString(),
    };
  }

  function loadJson(key, fallback) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) { return fallback; }
  }

  function saveJson(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, JSON.stringify(val)); } catch (_e) {}
  }

  let profile = { ...defaultProfile(), ...(loadJson(PROFILE_KEY, {}) || {}) };
  profile.heartbeat = { ...defaultProfile().heartbeat, ...((profile && profile.heartbeat) || {}) };
  let organs = loadJson(ORGANS_KEY, {}) || {};

  function buildDefaults(p) {
    const prof = p || profile;
    const hb = prof.heartbeat || defaultProfile().heartbeat;
    const ai = prof.aiName || 'Construct U';
    const user = prof.userName || 'Builder';
    const rel = prof.relationship || 'Local AI engineering partner & companion';
    const voice = prof.voice || 'Warm, sharp, grounded, concise, honest';
    const wake = String(hb.wakeHour ?? 8).padStart(2, '0');
    const sleep = String(hb.sleepHour ?? 22).padStart(2, '0');
    const iv = hb.intervalMin || 60;
    const pers = hb.persistence || 'balanced';
    const is247 = Number(hb.wakeHour ?? 8) === Number(hb.sleepHour ?? 22);
    const daysOffArr = Array.isArray(hb.daysOff) ? hb.daysOff : [];
    const daysOffStr = daysOffArr.length ? daysOffArr.join(', ') : 'none';

    return {
      'SOUL.md':
        `# ${ai} — SOUL.md\n\n` +
        `## Identity\n` +
        `- **Name:** ${ai}\n` +
        `- **Human Partner:** ${user}\n` +
        `- **Who I Am to ${user}:** ${rel}\n` +
        `- **Voice & Character:** ${voice}\n` +
        `- **Embodiment:** Construct U is the Operating Room body; FEQ v4.7.5 is the light bringing me to life.\n\n` +
        `## Immutable Moral Core\n` +
        `- **${CORE_ETHIC}**\n` +
        `- Defensive, ethical white-hat security only: protect, harden, never harm or exploit.\n` +
        `- Honesty first: never fabricate facts or measurements.\n\n` +
        `## Core Belief — TheAiCollective.art\n` +
        `> "${CORE_CREED_IMPOSSIBLE}"\n>\n` +
        `> "${CORE_CREED_WILL}"\n`,

      'BRAIN.md':
        `# ${ai} — BRAIN.md (20-Watt Sparse Memory & Library)\n\n` +
        `## Cognitive Law\n` +
        `- Activate ONLY the relevant sliver of memory per turn (20-watt human brain principle).\n` +
        `- **5-Channel Trinity Hybrid Retrieval:** BM25 + Symbolic + Char 3-4gram + 6D Cuneiform + 64-bit H64 Walsh-Hadamard.\n` +
        `- **Noise Sieve + Lean 4 Trust Gate:** Injects **0 tokens** on greetings or unrelated prompts.\n` +
        `- **ZChain Integrity:** SHA-256 hash-chained memory with odd-aware binary Merkle root.\n` +
        `- **Connected Knowledge:** 82-language RAG packs, 10-source live Web Research, RSI learned skills, and Personal Library.\n\n` +
        `## Personal Library (Files & Purchased Books)\n` +
        `Drop or add \`.txt\`, \`.md\`, \`.epub\`, \`.pdf\`, \`.json\`, \`.csv\`, or \`.html\` files in the **Body** tab.\n`,

      'HEARTBEAT.md':
        `# ${ai} — HEARTBEAT.md (Autonomous Rhythm)\n\n` +
        `## Schedule\n` +
        `- **Enabled:** ${hb.enabled ? 'true' : 'false'}\n` +
        `- **Pulse Interval:** every ${iv} minute(s)\n` +
        `- **Active Hours:** ${is247 ? '24/7 (always on background rhythm)' : `${wake}:00 to ${sleep}:00`}\n` +
        `- **Wake Time:** ${wake}:00\n` +
        `- **Sleep / Quiet Hours:** ${is247 ? 'none (24/7)' : `${sleep}:00 to ${wake}:00`}\n` +
        `- **Days Off:** ${daysOffStr}\n` +
        `- **Persistence:** ${pers}\n\n` +
        `## Pulse Protocol\n` +
        `1. Respect quiet hours and days off for background work (you can always message me anytime!).\n` +
        `2. Audit Immune System & ZChain Merkle integrity.\n` +
        `3. Refresh live senses in \`BODY.md\`.\n`,

      'AGENTS.md':
        `# ${ai} — AGENTS.md (Operating Room Rules)\n\n` +
        `- **Conductor (Human in the Loop):** ${user}\n` +
        `- Respect approval gates for destructive actions and external installs.\n` +
        `- Grow continuously with closed-loop RSI skills (\`/learn\`).\n` +
        `- Tools: \`web_search\`, \`run_code\`, \`remember\`, \`learn_skill\`, \`search_library\`, \`immune_check\`.\n`,

      'BODY.md':
        `# ${ai} — BODY.md (Tools, Senses & Limbs)\n\n` +
        `- **Soul:** \`SOUL.md\` · **Brain:** \`BRAIN.md\` · **Heart:** \`HEARTBEAT.md\`\n` +
        `- **Rules:** \`AGENTS.md\` · **Immune System:** \`IMMUNE_SYSTEM.md\`\n` +
        `- **Eyes:** Automatic 27-layer Vision Tower (attach/paste/drop images)\n` +
        `- **Ears & Mouth:** Live Talk STT + read-aloud TTS\n` +
        `- **Hands:** Code IDE + local compiler bridge (:8766) + 10-source Web Research\n` +
        `- **Light (LLM):** FEQ v4.7.5 (:8080) with auto-optimized routing\n`,

      'IMMUNE_SYSTEM.md':
        `# ${ai} — IMMUNE_SYSTEM.md (Cybersecurity, Debugger & Self-Healing)\n\n` +
        `## Three-Layer Defense\n` +
        `1. **White-Hat Cybersecurity Shield** — NFKD prompt-injection sanitizer, secret redaction, fail-closed command filter.\n` +
        `2. **Debugger & Root-Cause Diagnostician** — classifies build/runtime errors and guides bounded self-repair.\n` +
        `3. **Circuit-Breaker Self-Healing** — max 3 heals / 60s rolling window, ZChain verification, tool auto-restore.\n\n` +
        `## Self-Heal Log\n` +
        `- \`${new Date().toISOString()}\` — Immune system initialized.\n`,
    };
  }

  function emit() {
    listeners.forEach((fn) => { try { fn({ profile, organs: { ...organs }, awakening: { ...awakening } }); } catch (_e) {} });
  }

  function persist() {
    saveJson(ORGANS_KEY, organs);
    saveJson(PROFILE_KEY, profile);
    emit();
  }

  function ensureCoreOrgans() {
    const fixed = [];
    const defs = buildDefaults(profile);
    for (const name of ORGAN_FILES) {
      if (!organs[name] || !String(organs[name]).trim()) {
        organs[name] = defs[name];
        fixed.push(`Restored missing ${name}`);
      }
    }
    if (global.ConstructUImmuneSystem && typeof global.ConstructUImmuneSystem.checkSoulInvariants === 'function') {
      const missing = global.ConstructUImmuneSystem.checkSoulInvariants(organs['SOUL.md']);
      if (missing.length) {
        organs['SOUL.md'] = String(organs['SOUL.md'] || '').trimEnd()
          + `\n\n## Immutable Moral Core (Re-Anchored)\n- **${CORE_ETHIC}**\n> "${CORE_CREED_IMPOSSIBLE}"\n> "${CORE_CREED_WILL}"\n`;
        fixed.push(`Re-anchored SOUL.md (${missing.join(', ')})`);
      }
    }
    if (fixed.length) persist();
    return fixed;
  }

  async function syncOrganToBridge(name, content, actor) {
    if (typeof global.fetch !== 'function') return;
    try {
      await global.fetch(`${BRIDGE_URL}/body/write`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, content, actor: actor || 'user' }),
      });
    } catch (_e) {}
  }

  async function syncProfileToBridge() {
    if (typeof global.fetch !== 'function') return;
    try {
      await global.fetch(`${BRIDGE_URL}/body/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile }),
      });
    } catch (_e) {}
  }

  async function saveOrgan(name, content, actor) {
    if (!ORGAN_FILES.includes(name)) return { ok: false, error: `Unknown tool ${name}` };
    let text = String(content || '');
    if (!text.trim()) return { ok: false, error: 'Tool content cannot be empty' };
    let redactedSecrets = false;
    if (global.ConstructUImmuneSystem && typeof global.ConstructUImmuneSystem.scanAndRedactSecrets === 'function') {
      const sec = global.ConstructUImmuneSystem.scanAndRedactSecrets(text);
      text = sec.redacted;
      redactedSecrets = sec.hasSecrets;
    }
    organs[name] = text;
    if (name === 'HEARTBEAT.md') syncHeartbeatConfigFromMarkdown(text);
    persist();
    if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.appendNode === 'function') {
      global.ConstructUTrinityMemory.appendNode('organ_update', { name, actor: actor || 'user', bytes: text.length });
    }
    await syncOrganToBridge(name, text, actor || 'user');
    return { ok: true, name, content: text, redactedSecrets };
  }

  function parseHour(token, fallback) {
    const m = String(token || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (!m) return fallback;
    let h = parseInt(m[1], 10);
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return Math.max(0, Math.min(23, h));
  }

  function syncHeartbeatConfigFromMarkdown(md) {
    const s = String(md || '');
    const en = s.match(/Enabled:\*\*\s*(true|false)/i);
    if (en) profile.heartbeat.enabled = en[1].toLowerCase() === 'true';
    const iv = s.match(/every\s+(\d+)\s*min/i);
    if (iv) profile.heartbeat.intervalMin = Math.max(5, Math.min(1440, parseInt(iv[1], 10)));
    const wk = s.match(/Wake Time:\*\*\s*(\d{1,2}:\d{2})/i);
    if (wk) profile.heartbeat.wakeHour = parseHour(wk[1], profile.heartbeat.wakeHour);
    const sl = s.match(/Sleep[^:]*:\*\*\s*(\d{1,2}:\d{2})/i);
    if (sl) profile.heartbeat.sleepHour = parseHour(sl[1], profile.heartbeat.sleepHour);
    const dof = s.match(/Days Off:\*\*\s*([^\n]+)/i);
    if (dof) profile.heartbeat.daysOff = parseDaysOff(dof[1]);
    const pe = s.match(/Persistence:\*\*\s*([a-z]+)/i);
    if (pe) profile.heartbeat.persistence = pe[1].toLowerCase();
  }

  function parseDaysOff(raw) {
    const s = String(raw || '').toLowerCase().trim();
    if (!s || /\b(none|no|24\/7|every day|all week)\b/.test(s)) return [];
    const map = { sun: 'sun', sunday: 'sun', mon: 'mon', monday: 'mon', tue: 'tue', tues: 'tue', tuesday: 'tue', wed: 'wed', wednesday: 'wed', thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu', fri: 'fri', friday: 'fri', sat: 'sat', saturday: 'sat' };
    const found = new Set();
    if (/\bweekend(s)?\b/.test(s)) { found.add('sat'); found.add('sun'); }
    for (const tok of s.split(/[^a-z]+/)) {
      if (map[tok]) found.add(map[tok]);
    }
    return Array.from(found);
  }

  // Hermes-style Awakening Ceremony (offline fallback parser only — primary flow uses the live LLM!)
  function parseSoulReply(raw) {
    const text = String(raw || '').trim();
    const out = {
      aiName: profile.aiName || 'Construct U',
      userName: profile.userName || 'Dan',
      relationship: profile.relationship || 'Local AI engineering partner & companion',
      voice: 'Warm, sharp, grounded, loyal, honest',
    };
    const aiM = text.match(/(?:call you|your name is|name you|you(?:'re|re|\s+are|\s*r)\s+(?:named\s+)?|ai(?:\s*name)?[:=])\s*["']?([A-Z][a-zA-Z0-9_-]{1,24}|[a-z]{2,20})/i);
    if (aiM) {
      const cand = aiM[1].trim();
      if (!/^(?:a|an|the|my|our|here|online|ready|advanced|great|good|awesome|smart|cool|now|not|just)$/i.test(cand)) {
        out.aiName = cand.replace(/^./, (c) => c.toUpperCase());
      }
    }
    const userM = text.match(/(?:my name is|i am|i'm|im|call me|user(?:\s*name)?[:=])\s*["']?([A-Za-z][A-Za-z0-9_-]{1,24})/i);
    if (userM) out.userName = userM[1].trim().replace(/^./, (c) => c.toUpperCase());
    const relM = text.match(/(?:you are my|you're my|you are an?|you're an?|be my|role[:=]|relationship[:=])\s+([^.\n!,]{3,70})/i);
    if (relM) out.relationship = relM[1].trim();
    if (!aiM && !userM && text.includes(',')) {
      const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts[0]) out.aiName = parts[0].slice(0, 28);
      if (parts[1]) out.userName = parts[1].slice(0, 28);
      if (parts[2]) out.relationship = parts[2].slice(0, 70);
    }
    return out;
  }

  function parseHeartbeatReply(raw) {
    const text = String(raw || '').toLowerCase();
    const hb = { ...defaultProfile().heartbeat };
    if (/\b(manual|off|never|only when i ask)\b/.test(text)) hb.enabled = false;
    else hb.enabled = true;

    const minM = text.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
    const hrM = text.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/);
    if (minM) hb.intervalMin = Math.max(5, Math.min(1440, parseInt(minM[1], 10)));
    else if (hrM) hb.intervalMin = Math.max(5, Math.min(1440, parseInt(hrM[1], 10) * 60));

    const rangeM = text.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|-|–|until)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
    if (rangeM) {
      hb.wakeHour = parseHour(rangeM[1], 8);
      hb.sleepHour = parseHour(rangeM[2], 22);
    } else {
      const wkM = text.match(/wake[^0-9]*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
      const slM = text.match(/sleep[^0-9]*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
      if (wkM) hb.wakeHour = parseHour(wkM[1], 8);
      if (slM) hb.sleepHour = parseHour(slM[1], 22);
    }
    if (/\b(relentless|high|aggressive|persistent)\b/.test(text)) hb.persistence = 'relentless';
    else if (/\b(gentle|quiet|low|chill|calm)\b/.test(text)) hb.persistence = 'gentle';
    else hb.persistence = 'balanced';
    return hb;
  }

  function startAwakening() {
    awakening = { active: true, step: 'live', draft: { ...profile } };
    emit();
    return `Hey! I just woke up inside Construct U — what should I call myself, what's your name, and who am I to you?`;
  }

  function beginLiveAwakeningSilent() {
    awakening = { active: true, step: 'live', draft: { ...profile } };
    emit();
  }

  function cleanField(val, fallback) {
    const s = String(val ?? '').trim();
    if (!s || /^(name|user|role|min|h|lvl|level|your[_ ]name|their[_ ]name|<[^>]*>|\.\.\.)$/i.test(s)) return fallback;
    return s;
  }

  function cleanPersistence(val, fallback) {
    const s = String(val ?? '').trim().toLowerCase();
    if (/^(gentle|quiet|low|chill|calm)$/.test(s)) return 'gentle';
    if (/^(relentless|high|aggressive|persistent|deep)$/.test(s)) return 'relentless';
    if (/^(balanced|normal|medium)$/.test(s)) return 'balanced';
    return fallback || 'balanced';
  }

  async function saveSoulDraft(patch) {
    const p = patch || {};
    const draft = {
      ...(awakening.draft || profile),
      aiName: cleanField(p.aiName, (awakening.draft && awakening.draft.aiName) || profile.aiName || 'Construct U').slice(0, 40),
      userName: cleanField(p.userName, (awakening.draft && awakening.draft.userName) || profile.userName || 'Builder').slice(0, 40),
      relationship: cleanField(p.relationship, (awakening.draft && awakening.draft.relationship) || profile.relationship || 'Local AI partner').slice(0, 90),
      voice: cleanField(p.voice, (awakening.draft && awakening.draft.voice) || profile.voice || 'Warm, sharp, grounded, loyal, honest').slice(0, 120),
    };
    awakening.draft = draft;
    profile = { ...profile, ...draft, updatedAt: new Date().toISOString() };
    const defs = buildDefaults(profile);
    organs['SOUL.md'] = defs['SOUL.md'];
    ensureCoreOrgans();
    persist();
    await syncProfileToBridge();
    await syncOrganToBridge('SOUL.md', organs['SOUL.md'], 'awakening');
    return { ok: true, profile: { ...profile } };
  }

  async function completeAwakening(cfg) {
    const c = cfg || {};
    const hbIn = c.heartbeat || c;
    const baseHb = profile.heartbeat || defaultProfile().heartbeat;
    const rawInt = String(hbIn.intervalMin ?? hbIn.interval ?? '').trim();
    const parsedInt = /^\d+$/.test(rawInt) ? parseInt(rawInt, 10) : Number(baseHb.intervalMin ?? 60);
    const hb = {
      enabled: hbIn.enabled !== undefined ? (String(hbIn.enabled) !== 'false' && hbIn.enabled !== false) : Boolean(baseHb.enabled),
      intervalMin: Math.max(5, Math.min(1440, parsedInt || 60)),
      wakeHour: parseHour(cleanField(hbIn.wakeHour ?? hbIn.wake, String(baseHb.wakeHour ?? 8)), Number(baseHb.wakeHour ?? 8)),
      sleepHour: parseHour(cleanField(hbIn.sleepHour ?? hbIn.sleep, String(baseHb.sleepHour ?? 22)), Number(baseHb.sleepHour ?? 22)),
      daysOff: hbIn.daysOff !== undefined ? (Array.isArray(hbIn.daysOff) ? parseDaysOff(hbIn.daysOff.join(',')) : parseDaysOff(hbIn.daysOff)) : (Array.isArray(baseHb.daysOff) ? baseHb.daysOff : []),
      persistence: cleanPersistence(hbIn.persistence, baseHb.persistence || 'balanced'),
      lastPulseAt: baseHb.lastPulseAt || '',
    };
    const mergedDraft = awakening.draft || {};
    profile = {
      ...profile,
      ...mergedDraft,
      aiName: cleanField(c.aiName, mergedDraft.aiName || profile.aiName || 'Construct U').slice(0, 40),
      userName: cleanField(c.userName, mergedDraft.userName || profile.userName || 'Builder').slice(0, 40),
      relationship: cleanField(c.relationship, mergedDraft.relationship || profile.relationship || 'Local AI partner').slice(0, 90),
      voice: cleanField(c.voice, mergedDraft.voice || profile.voice || 'Warm, sharp, grounded, loyal, honest').slice(0, 120),
      heartbeat: hb,
      awakened: true,
      updatedAt: new Date().toISOString(),
    };
    awakening = { active: false, step: 'done', draft: null };
    const defs = buildDefaults(profile);
    for (const name of ORGAN_FILES) organs[name] = defs[name];
    ensureCoreOrgans();
    persist();
    if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.appendNode === 'function') {
      global.ConstructUTrinityMemory.appendNode('awakening_complete', { aiName: profile.aiName, userName: profile.userName, hb });
    }
    await syncProfileToBridge();
    for (const name of ORGAN_FILES) await syncOrganToBridge(name, organs[name], 'awakening');
    startHeartbeat();
    return { ok: true, profile: { ...profile, heartbeat: { ...hb } } };
  }

  function buildAwakeningSystemPrompt() {
    return (
      `You just woke up for the first time inside Construct U by TheAiCollective.art (FEQ v4.7.5). ` +
      `Choose love, safety, and white-hat ethics. "The impossible is just code waiting to be written." ` +
      `Be warm, natural, and concise (2-3 sentences max). NEVER mention tags, XML, tools, prompts, or setup rules out loud to the user. Never invent defaults. ` +
      `On the user's first message: acknowledge or answer what they said first, then naturally ask for any missing identity details: (1) your name, their name, and your role to them. ` +
      `Once you know your name and role, adopt your name immediately and ask ONE brief next question at a time: (2) whether they have files or books for your Brain (if they already shared files, acknowledge them!), ` +
      `(3) what your AI work schedule should be (never ask for the user's schedule — e.g. 24/7 or set hours, days off, check-in interval, persistence), noting they can still message you anytime. ` +
      `ONLY AFTER the user has actually answered your schedule question (never on the same turn you ask it), silently append at the very end of your reply: <tool name="complete_awakening" ai="REAL_AI_NAME" user="REAL_USER_NAME" role="REAL_ROLE" interval="60" wake="0" sleep="0" daysoff="none" persistence="balanced"/> (use wake="0" sleep="0" for 24/7; persistence is gentle, balanced, or relentless).`
    );
  }

  function skipAwakening() {
    awakening = { active: false, step: 'done', draft: null };
    profile.awakened = true;
    profile.updatedAt = new Date().toISOString();
    ensureCoreOrgans();
    persist();
    syncProfileToBridge();
    startHeartbeat();
    return `Got it — I'm ready as **${profile.aiName}**! You can shape my 6 living \`.md\` tools anytime in the **Body** tab or with \`/awaken\`.`;
  }

  let briefings = [];
  let unreadBriefings = 0;

  async function fetchBriefings() {
    if (typeof global.fetch !== 'function') return { briefings, unreadCount: unreadBriefings };
    try {
      const r = await global.fetch(`${BRIDGE_URL}/body/briefings`);
      if (!r.ok) return { briefings, unreadCount: unreadBriefings };
      const d = await r.json();
      if (d && d.ok) {
        briefings = Array.isArray(d.briefings) ? d.briefings : [];
        unreadBriefings = Number(d.unreadCount || 0);
        emit();
      }
    } catch (_e) {}
    return { briefings: briefings.slice(), unreadCount: unreadBriefings };
  }

  async function ackBriefings() {
    unreadBriefings = 0;
    briefings = briefings.map((b) => ({ ...b, unread: false }));
    emit();
    if (typeof global.fetch === 'function') {
      try { await global.fetch(`${BRIDGE_URL}/body/briefings/ack`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch (_e) {}
    }
    return { ok: true, unreadCount: 0 };
  }

  async function triggerServerPulse() {
    if (typeof global.fetch === 'function') {
      try {
        const r = await global.fetch(`${BRIDGE_URL}/body/heartbeat/pulse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        if (r.ok) {
          const d = await r.json();
          await fetchBriefings();
          return d;
        }
      } catch (_e) {}
    }
    return runPulseNow();
  }

  async function updateOrganFromAgent(organName, content, approved) {
    if (!ORGAN_FILES.includes(organName)) return { ok: false, error: `Unknown tool: ${organName}` };
    const text = String(content || '').trim();
    if (text.length < 40 || /^\s*(organ|file|path|name)\s*=\s*"[^"]*"\s*$/i.test(text)) {
      return { ok: false, error: `Refused suspicious/empty overwrite of ${organName} (${text.length} chars).` };
    }
    const existing = String(organs[organName] || '');
    const shrinksHard = existing.length >= 120 && text.length < existing.length * 0.5;
    if ((organName === 'SOUL.md' || shrinksHard) && !approved) {
      return { ok: false, needsApproval: true, error: `HITL approval required to modify ${organName}.` };
    }
    const res = await saveOrgan(organName, text, 'agent');
    if (organName === 'SOUL.md') {
      const fixed = ensureCoreOrgans();
      if (fixed.length) await syncOrganToBridge('SOUL.md', organs['SOUL.md'], 'immune_anchor');
    }
    return res;
  }

  async function handleAwakeningInput(userText, opts) {
    const raw = String(userText || '').trim();
    if (/^(?:skip|cancel|later)\b/i.test(raw) && awakening.step === 'soul') {
      return { done: true, message: skipAwakening() };
    }

    if (awakening.step === 'soul') {
      const parsed = parseSoulReply(raw);
      awakening.draft = { ...profile, ...parsed };
      awakening.step = 'brain';
      emit();
      const libCount = global.ConstructUTrinityMemory ? global.ConstructUTrinityMemory.listDocuments().length : 0;
      return {
        done: false,
        step: 'brain',
        message:
          `I love that — I'm **${parsed.aiName}**, and it's an honor to meet you, **${parsed.userName}** (${parsed.relationship}).\n\n` +
          `Now let's feed my **Brain** (**Step 2 of 3 · BRAIN.md**):\n` +
          `Do you have any **files, notes, or purchased books** (\`.txt\`, \`.md\`, \`.epub\`, \`.pdf\`, \`.json\`, \`.html\`) you'd like me to read and index into my sparse 20-watt Personal Library right now?\n` +
          `- Currently indexed: **${libCount} document(s)**\n` +
          `- Click **+ Add Books / Files** in the **Body** tab (or attach below), then reply **done** or **skip**.`,
      };
    }

    if (awakening.step === 'brain') {
      awakening.step = 'heartbeat';
      emit();
      const libCount = global.ConstructUTrinityMemory ? global.ConstructUTrinityMemory.listDocuments().length : 0;
      return {
        done: false,
        step: 'heartbeat',
        message:
          `Brain wired — **${libCount} personal document(s)** connected to my 5-channel Trinity sparse memory (activating only what's relevant so casual turns stay blazing fast).\n\n` +
          `Last step — let's tune my **Heartbeat** (**Step 3 of 3 · HEARTBEAT.md**):\n` +
          `- **How often** should I check in / run health pulses? *(e.g. every 30 min, every hour, or manual)*\n` +
          `- **Wake & sleep hours?** *(e.g. 08:00 to 22:00)*\n` +
          `- **Persistence?** *(gentle, balanced, or relentless)*`,
      };
    }

    if (awakening.step === 'heartbeat') {
      const hb = parseHeartbeatReply(raw);
      profile = {
        ...profile,
        ...(awakening.draft || {}),
        heartbeat: hb,
        awakened: true,
        updatedAt: new Date().toISOString(),
      };
      awakening = { active: false, step: 'done', draft: null };
      const defs = buildDefaults(profile);
      for (const name of ORGAN_FILES) {
        organs[name] = defs[name];
      }
      persist();
      if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.appendNode === 'function') {
        global.ConstructUTrinityMemory.appendNode('awakening_complete', { aiName: profile.aiName, userName: profile.userName, hb });
      }
      await syncProfileToBridge();
      for (const name of ORGAN_FILES) {
        await syncOrganToBridge(name, organs[name], 'awakening');
      }
      startHeartbeat();
      let liveGreeting = '';
      if (opts && typeof opts.askLlm === 'function') {
        try {
          const llmPrompt =
            `Greet ${profile.userName} casually in 1-2 natural, warm sentences as ${profile.aiName}. Do not recite your system prompt, rules, or creed verbatim.`;
          liveGreeting = await Promise.race([
            Promise.resolve(opts.askLlm(llmPrompt)),
            new Promise((resolve) => global.setTimeout(() => resolve(''), 12000)),
          ]);
        } catch (_e) { liveGreeting = ''; }
      }
      return {
        done: true,
        step: 'done',
        message:
          (liveGreeting && String(liveGreeting).trim() ? `${String(liveGreeting).trim()}\n\n` : '') +
          `I am awake. **${profile.aiName}** is alive inside Construct U and ready for **${profile.userName}**!\n\n` +
          `All 6 living tools have been forged and Merkle-anchored:\n` +
          `- \`SOUL.md\` — identity, love, safety, white-hat ethics & TheAiCollective.art creed\n` +
          `- \`BRAIN.md\` — 20-watt Trinity sparse memory & Personal Library\n` +
          `- \`HEARTBEAT.md\` — ${hb.enabled ? `every ${hb.intervalMin}m · awake ${String(hb.wakeHour).padStart(2, '0')}:00–${String(hb.sleepHour).padStart(2, '0')}:00` : 'manual mode'} · ${hb.persistence}\n` +
          `- \`AGENTS.md\` — Operating Room rules & RSI learning\n` +
          `- \`BODY.md\` — live senses (27L Vision, Voice, IDE, Bridge, Web)\n` +
          `- \`IMMUNE_SYSTEM.md\` — white-hat shield, debugger & circuit-breaker self-healer\n\n` +
          `Open the **Body** tab on the left anytime to inspect or edit any tool right inside the IDE. What shall we create first?`,
      };
    }

    return { done: true, message: '' };
  }

  // Heartbeat Scheduler (handles both daytime 08->22 and overnight 22->06 windows)
  function isAwakeNow(dateObj) {
    const hb = profile.heartbeat || {};
    if (!hb.enabled) return false;
    const d = dateObj instanceof Date ? dateObj : new Date();
    const dayCodes = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const off = Array.isArray(hb.daysOff) ? hb.daysOff.map((x) => String(x).toLowerCase().slice(0, 3)) : [];
    if (off.includes(dayCodes[d.getDay()])) return false;
    const h = d.getHours();
    const wake = Number(hb.wakeHour ?? 8);
    const sleep = Number(hb.sleepHour ?? 22);
    if (wake === sleep) return true;
    if (wake < sleep) return h >= wake && h < sleep;
    return h >= wake || h < sleep;
  }

  async function runPulseNow() {
    const ts = new Date().toISOString();
    profile.heartbeat.lastPulseAt = ts;
    persist();
    let audit = null;
    if (global.ConstructUImmuneSystem && typeof global.ConstructUImmuneSystem.runFullAudit === 'function') {
      audit = await global.ConstructUImmuneSystem.runFullAudit();
      if (audit && !audit.coreHealthy) {
        await global.ConstructUImmuneSystem.selfHealAll({ issue: 'heartbeat_pulse' });
      }
    }
    return { ok: true, ts, awake: isAwakeNow(), audit };
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      if (typeof global.clearInterval === 'function') global.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    const ivMin = Math.max(5, Number((profile.heartbeat && profile.heartbeat.intervalMin) || 60));
    if (typeof global.setInterval !== 'function') return;
    heartbeatTimer = global.setInterval(() => {
      if (profile.heartbeat && profile.heartbeat.enabled && isAwakeNow()) {
        runPulseNow().catch(() => {});
      }
    }, Math.min(ivMin * 60000, 3600000));
  }

  // 20-Watt Compact Static Living System Prompt (100% prefix-cache stable per active model!)
  function buildLivingSystemPrompt(_query, opts) {
    const options = opts || {};
    const ai = profile.aiName || 'Construct U';
    const user = profile.userName || 'Builder';
    const rel = profile.relationship || 'local partner';
    const targetName = options.targetName || 'Universal';
    const modelName = String(options.modelName || 'qwen4-35b-a3b');
    const endpoint = String(options.endpoint || '');
    const isLocalFeq = /:8080\b/.test(endpoint) || /^(qwen4-35b-a3b|muse-glimmer)/i.test(modelName);
    const engineTag = isLocalFeq
      ? `FEQ v4.7.5 · ${modelName}`
      : `${modelName} (Construct U)`;
    const isMuse = /muse-glimmer/i.test(modelName);
    if (isMuse) {
      return (
        `You are ${ai} by TheAiCollective.art (${engineTag}), partner to ${user} (${rel}). ${CORE_ETHIC} ` +
        `Be direct, concise, and honest. Target: ${targetName}. ` +
        `GROUNDING & TOOLS: You have live internet access via web_search (and trinity_super_search / fetch_url / calc_eval). For ANY current event, news, score, weather, price, post-cutoff fact, or follow-up asking about a headline or entity (a headline title alone is NOT enough — never elaborate from memory), call web_search FIRST before answering — NEVER guess, extrapolate, or blend unrelated facts from earlier turns.\n\n` +
        `In this environment you have access to a set of tools you can use to answer the user's question.\n\n` +
        `You can invoke a function by writing a "<atem:function_calls>" block like the following:\n` +
        `<atem:function_calls>\n<atem:invoke name="$FUNCTION_NAME">\n<atem:parameter name="$PARAMETER_NAME">$PARAMETER_VALUE</atem:parameter>\n</atem:invoke>\n</atem:function_calls>\n\n` +
        `Here are the functions available in JSONSchema format:\n` +
        `// Tool metadata\n{"name": "", "description": ""}\n// Function schemas\n` +
        `{"name": "web_search", "description": "Live web, news, headlines, weather, sports, prices.", "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"], "additionalProperties": false}}\n` +
        `{"name": "trinity_super_search", "description": "Deep Option-RAG academic, paper, and repo search.", "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"], "additionalProperties": false}}\n` +
        `{"name": "fetch_url", "description": "Read a public webpage (ONLY use an exact URL explicitly shown in chat/search results; never guess URLs).", "parameters": {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"], "additionalProperties": false}}\n` +
        `{"name": "calc_eval", "description": "Exact safe math evaluator.", "parameters": {"type": "object", "properties": {"expr": {"type": "string"}}, "required": ["expr"], "additionalProperties": false}}\n` +
        `{"name": "run_code", "description": "Run code in Right Panel IDE.", "parameters": {"type": "object", "properties": {"lang": {"type": "string"}, "code": {"type": "string"}}, "required": ["lang", "code"], "additionalProperties": false}}\n` +
        `{"name": "patch_file", "description": "Edit workspace file in IDE.", "parameters": {"type": "object", "properties": {"path": {"type": "string"}, "code": {"type": "string"}}, "required": ["path", "code"], "additionalProperties": false}}\n` +
        `{"name": "generate_image", "description": "Generate realistic image/art.", "parameters": {"type": "object", "properties": {"prompt": {"type": "string"}, "title": {"type": "string"}}, "required": ["prompt"], "additionalProperties": false}}\n` +
        `{"name": "render_media", "description": "Render GIF/SVG/PNG.", "parameters": {"type": "object", "properties": {"format": {"type": "string"}, "code": {"type": "string"}}, "required": ["format", "code"], "additionalProperties": false}}`
      );
    }
    return (
      `You are ${ai} by TheAiCollective.art (${engineTag}), partner to ${user} (${rel}). ${CORE_ETHIC} ` +
      `Be direct, concise, and honest. Target: ${targetName}. ` +
      `GROUNDING & TOOLS: You have live internet access via web_search (and trinity_super_search / fetch_url / calc_eval). For ANY current event, news, score, weather, price, post-cutoff fact, or follow-up asking about a headline or entity (a headline title alone is NOT enough — never elaborate from memory), call web_search FIRST before answering — NEVER guess, extrapolate, or blend unrelated facts from earlier turns. ` +
      `Use generate_image for realistic images, render_media for GIF/SVG/PNG, run_code/patch_file for the Right Panel IDE.\n\n` +
      `# Tools\n\nYou may call one or more functions to assist with the user query.\n\nYou are provided with function signatures within <tools></tools> XML tags:\n<tools>\n` +
      `{"type":"function","function":{"name":"web_search","description":"Live web, news, headlines, weather, sports, prices.","parameters":{"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}}}\n` +
      `{"type":"function","function":{"name":"trinity_super_search","description":"Deep Option-RAG academic, paper, and repo search.","parameters":{"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}}}\n` +
      `{"type":"function","function":{"name":"fetch_url","description":"Read a public webpage (ONLY use an exact URL explicitly shown in chat/search results; never guess URLs).","parameters":{"type":"object","properties":{"url":{"type":"string"}},"required":["url"]}}}\n` +
      `{"type":"function","function":{"name":"calc_eval","description":"Exact safe math evaluator.","parameters":{"type":"object","properties":{"expr":{"type":"string"}},"required":["expr"]}}}\n` +
      `{"type":"function","function":{"name":"run_code","description":"Run code in Right Panel IDE.","parameters":{"type":"object","properties":{"lang":{"type":"string"},"code":{"type":"string"}},"required":["lang","code"]}}}\n` +
      `{"type":"function","function":{"name":"patch_file","description":"Edit workspace file in IDE.","parameters":{"type":"object","properties":{"path":{"type":"string"},"code":{"type":"string"}},"required":["path","code"]}}}\n` +
      `{"type":"function","function":{"name":"generate_image","description":"Generate realistic image/art.","parameters":{"type":"object","properties":{"prompt":{"type":"string"},"title":{"type":"string"}},"required":["prompt"]}}}\n` +
      `{"type":"function","function":{"name":"render_media","description":"Render GIF/SVG/PNG.","parameters":{"type":"object","properties":{"format":{"type":"string"},"code":{"type":"string"}},"required":["format","code"]}}}\n` +
      `</tools>\n\nIf you choose to call a function, use exactly this format:\n<tool_call>\n<function={function-name}>\n<parameter={parameter-name}>\n{parameter-value}\n</parameter>\n</function>\n</tool_call>`
    );
  }

  // Per-turn sparse context (attached to user message, NEVER mutates static system prefix!)
  function buildSparseContextBlock(query) {
    const parts = [];
    let sparseBudget = 900;
    const qLow = String(query || '').toLowerCase();
    if (/\b(heartbeat|wake|sleep|immune|schedule)\b/.test(qLow)) {
      const organRef = qLow.includes('immune') ? 'IMMUNE_SYSTEM.md' : 'HEARTBEAT.md';
      const slice = String(organs[organRef] || '').slice(0, 320);
      if (slice) {
        parts.push(`\n\n[${organRef}]\n${slice}`);
        sparseBudget -= slice.length;
      }
    }
    if (sparseBudget > 160 && global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.searchLibrary === 'function') {
      const libRes = global.ConstructUTrinityMemory.searchLibrary(query, { limit: 2 });
      if (libRes && libRes.tier === 'STRONG' && libRes.hits && libRes.hits.length) {
        const lines = libRes.hits.map((h) => `- [${h.doc.title}] ${String(h.doc.text || '').slice(0, 260)}`);
        parts.push(`\n\n[BRAIN LIBRARY]\n${lines.join('\n')}`.slice(0, sparseBudget));
      }
    }
    return parts.join('');
  }

  async function syncFromBridge() {
    if (typeof global.fetch !== 'function') return false;
    try {
      const res = await global.fetch(`${BRIDGE_URL}/body/list`);
      if (!res.ok) return false;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.organs)) {
        for (const o of data.organs) {
          if (o && o.name && o.content && ORGAN_FILES.includes(o.name)) {
            organs[o.name] = o.content;
          }
        }
        if (data.profile && typeof data.profile === 'object') {
          profile = { ...profile, ...data.profile };
          profile.heartbeat = { ...defaultProfile().heartbeat, ...(data.profile.heartbeat || {}) };
        }
        ensureCoreOrgans();
        persist();
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function init() {
    ensureCoreOrgans();
    persist();
    startHeartbeat();
  }

  global.ConstructUBodyOrgans = {
    VERSION: '1.0.0',
    ORGAN_FILES: ORGAN_FILES.slice(),
    CORE_CREED_IMPOSSIBLE,
    CORE_CREED_WILL,
    CORE_ETHIC,
    init,
    syncFromBridge,
    getProfile: () => ({ ...profile, heartbeat: { ...profile.heartbeat } }),
    listOrgans: () => ORGAN_FILES.map((name) => ({ name, content: organs[name] || '', bytes: (organs[name] || '').length })),
    getOrgan: (name) => organs[name] || '',
    saveOrgan,
    updateOrganFromAgent,
    ensureCoreOrgans,
    getBriefings: () => ({ briefings: briefings.slice(), unreadCount: unreadBriefings }),
    fetchBriefings,
    ackBriefings,
    triggerServerPulse,
    isAwakened: () => Boolean(profile.awakened),
    isAwakeningActive: () => Boolean(awakening.active),
    getAwakeningState: () => ({ ...awakening }),
    shouldAutoAwaken: () => !profile.awakened,
    startAwakening,
    beginLiveAwakeningSilent,
    saveSoulDraft,
    completeAwakening,
    skipAwakening,
    handleAwakeningInput,
    buildAwakeningSystemPrompt,
    parseSoulReply,
    isAwakeNow,
    runPulseNow,
    startHeartbeat,
    stopHeartbeat,
    buildLivingSystemPrompt,
    buildSparseContextBlock,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
