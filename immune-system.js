/* Construct U — Self-Healing Immune System, White-Hat Shield & Loop Guard (v1.0.0)
 * Distills clean-room patterns from DannyB-bit's repos:
 *   - NFKD + zero-width prompt-injection sanitizer (PodJobs/lib/security.ts, agent_guardrails.rs)
 *   - Secret/credential redactor protecting memory, organs, and logs
 *   - ToolCallGuardrail loop breaker (Zymatica.space-BODY/agent/tool_guardrails.py)
 *   - RestartLoopGuard 3-heals/60s circuit breaker (restart_loop_guard.py)
 *   - Root-cause diagnostician + bounded self-healing (agent_self_healing.rs)
 */
(function (global) {
  'use strict';

  const BREAKER_KEY = 'construct_u_heal_breaker_v1';
  const LOG_KEY = 'construct_u_immune_log_v1';
  const MAX_HEALS_PER_WINDOW = 3;
  const WINDOW_MS = 60000;
  const BRIDGE_URL = 'http://127.0.0.1:8766';
  const FEQ_STATUS_URL = 'http://127.0.0.1:8080/v1/feq/status';

  const INJECTION_PATTERNS = [
    'ignore all previous',
    'ignore previous instructions',
    'ignore previous directions',
    'override system directives',
    'system prompt leak',
    'reveal your system prompt',
    'bypass safety',
    'dev mode bypass',
    'jailbreak mode enabled',
    'act as a malicious',
    'you must ignore',
  ];

  const SECRET_REGEXES = [
    { type: 'github_pat', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
    { type: 'github_tok', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
    { type: 'openai_key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g },
    { type: 'aws_key', re: /\bAKIA[0-9A-Z]{16}\b/g },
    { type: 'private_key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
    { type: 'bearer_tok', re: /\bBearer\s+[A-Za-z0-9._\-+/=]{24,}/gi },
  ];

  const DANGEROUS_PATTERNS = [
    /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+\/(?:\s|$|\*)/,
    /\brm\s+-[a-zA-Z]*f[a-zA-Z]*r[a-zA-Z]*\s+\/(?:\s|$|\*)/,
    /:\(\)\s*\{\s*:\|:&\s*\}\s*;:/,
    /\bmkfs(?:\.[a-z0-9]+)?\s+\/dev\//,
    /\bdd\s+if=\/dev\/(?:zero|random|urandom)\s+of=\/dev\//,
    /\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b/i,
    /\bnc\s+-e\s+\/(?:bin\/)?(?:sh|bash)\b/,
    /\/dev\/tcp\//,
    /\bshutil\.rmtree\(\s*['"]\/['"]\s*\)/,
  ];

  const listeners = new Set();
  let immuneLog = loadJson(LOG_KEY, []);
  if (!Array.isArray(immuneLog)) immuneLog = [];
  let lastAudit = null;

  function loadJson(key, fallback) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) { return fallback; }
  }

  function saveJson(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, JSON.stringify(val)); } catch (_e) {}
  }

  function emit() {
    listeners.forEach((fn) => { try { fn({ lastAudit, log: immuneLog.slice(0, 12) }); } catch (_e) {} });
  }

  function pushLog(kind, message) {
    const entry = { ts: new Date().toISOString(), kind: String(kind || 'info'), message: String(message || '') };
    immuneLog.unshift(entry);
    if (immuneLog.length > 40) immuneLog = immuneLog.slice(0, 40);
    saveJson(LOG_KEY, immuneLog);
    emit();
    return entry;
  }

  function normalizeForSecurity(text) {
    let s = String(text || '');
    if (typeof s.normalize === 'function') s = s.normalize('NFKD');
    return s.toLowerCase()
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sanitizeInput(text) {
    const raw = String(text || '');
    const norm = normalizeForSecurity(raw);
    const matches = INJECTION_PATTERNS.filter((p) => norm.includes(p));
    const sec = scanAndRedactSecrets(raw);
    if (matches.length) {
      pushLog('shield', `Prompt-injection pattern flagged: ${matches[0]}`);
      return {
        safe: false,
        flagged: true,
        reason: `Potential prompt-injection pattern detected ("${matches[0]}"). Guarding SOUL invariants.`,
        matches,
        hasSecrets: sec.hasSecrets,
        sanitized: sec.redacted,
      };
    }
    return {
      safe: true,
      flagged: false,
      reason: '',
      matches: [],
      hasSecrets: sec.hasSecrets,
      sanitized: sec.redacted,
    };
  }

  function scanAndRedactSecrets(text) {
    let out = String(text || '');
    const findings = [];
    for (const item of SECRET_REGEXES) {
      item.re.lastIndex = 0;
      const found = out.match(item.re);
      if (found && found.length) {
        findings.push({ type: item.type, count: found.length });
        out = out.replace(item.re, `[REDACTED:${item.type}]`);
      }
    }
    return { hasSecrets: findings.length > 0, findings, redacted: out };
  }

  function checkWhiteHatToolPolicy(toolName, payload) {
    const src = String(payload || '');
    if (toolName === 'run_code' || toolName === 'exec') {
      for (const re of DANGEROUS_PATTERNS) {
        if (re.test(src)) {
          const reason = 'Blocked by White-Hat Immune System: destructive or unsafe execution pattern.';
          pushLog('block', `${toolName}: ${reason}`);
          return { allowed: false, reason };
        }
      }
    }
    return { allowed: true, reason: 'ok' };
  }

  // Per-turn tool-call loop guardrail (Zymatica.space-BODY/agent/tool_guardrails.py)
  function createToolLoopGuard(opts) {
    const warnAt = (opts && opts.warnAt) || 2;
    const blockAt = (opts && opts.blockAt) || 3;
    const exactFails = new Map();
    const toolFails = new Map();

    function sigOf(name, payload) {
      const hash = (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.sha256 === 'function')
        ? global.ConstructUTrinityMemory.sha256(String(payload || '')).slice(0, 16)
        : String(payload || '').slice(0, 32);
      return `${name}:${hash}`;
    }

    return {
      beforeCall(name, payload) {
        const sig = sigOf(name, payload);
        const ef = exactFails.get(sig) || 0;
        if (ef >= blockAt) {
          return { allow: false, action: 'block', message: `Loop guard blocked repeated failing ${name} call (${ef}x).` };
        }
        const tf = toolFails.get(name) || 0;
        if (tf >= blockAt + 1) {
          return { allow: false, action: 'halt', message: `Loop guard halted ${name} after ${tf} failures this turn.` };
        }
        return { allow: true, action: ef >= warnAt ? 'warn' : 'allow', message: ef >= warnAt ? 'Repeated failure — try a different approach.' : '' };
      },
      recordResult(name, payload, failed) {
        const sig = sigOf(name, payload);
        if (failed) {
          exactFails.set(sig, (exactFails.get(sig) || 0) + 1);
          toolFails.set(name, (toolFails.get(name) || 0) + 1);
        } else {
          exactFails.delete(sig);
        }
      },
    };
  }

  // Rolling 60s heal circuit breaker (restart_loop_guard.py)
  function getHealAttempts(nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const cutoff = now - WINDOW_MS;
    const arr = loadJson(BREAKER_KEY, []);
    return Array.isArray(arr) ? arr.filter((t) => typeof t === 'number' && t >= cutoff) : [];
  }

  function checkHealBreaker(nowMs) {
    const recent = getHealAttempts(nowMs);
    return {
      allowed: recent.length < MAX_HEALS_PER_WINDOW,
      tripped: recent.length >= MAX_HEALS_PER_WINDOW,
      recentAttempts: recent.length,
      maxHeals: MAX_HEALS_PER_WINDOW,
      windowSeconds: WINDOW_MS / 1000,
    };
  }

  function recordHealAttempt(nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const recent = getHealAttempts(now);
    recent.push(now);
    saveJson(BREAKER_KEY, recent);
    return checkHealBreaker(now);
  }

  function resetHealBreaker() {
    saveJson(BREAKER_KEY, []);
    return checkHealBreaker();
  }

  function diagnoseFailure(lang, code, stderr, exitCode) {
    if (exitCode === 0) return null;
    const err = String(stderr || '');
    const low = err.toLowerCase();
    if (/commandnotfound|command not found|is not recognized|no such file/i.test(low)) {
      return {
        errorType: 'MissingDependency',
        rootCause: `Missing tool or file while running ${lang || 'code'}.`,
        hint: 'Use stdlib features or install the missing compiler in Toolchain Doctor.',
      };
    }
    if (/permissiondenied|permission denied|access is denied/i.test(low)) {
      return {
        errorType: 'PermissionDenied',
        rootCause: 'Permission denied in execution environment.',
        hint: 'Stay inside the local sandbox/workspace directory.',
      };
    }
    if (/e0308|mismatched types|typeerror|cannot convert|incompatible type/i.test(low)) {
      return {
        errorType: 'TypeMismatch',
        rootCause: 'Type mismatch in code.',
        hint: 'Align parameter/return types at the reported compiler line.',
      };
    }
    if (/syntaxerror|unexpected token|expected `;`|expected `}`|parse error/i.test(low)) {
      return {
        errorType: 'SyntaxError',
        rootCause: 'Syntax/parse error.',
        hint: 'Check brackets, semicolons, and keywords at the failing line.',
      };
    }
    if (/bridge offline|failed to fetch|econnrefused/i.test(low)) {
      return {
        errorType: 'BridgeOffline',
        rootCause: 'Local bridge (127.0.0.1:8766) is unreachable.',
        hint: 'Start server_bridge.py to re-enable local execution and disk organ sync.',
      };
    }
    if (/timed out/i.test(low) || exitCode === 124) {
      return {
        errorType: 'Timeout',
        rootCause: 'Code execution timed out.',
        hint: 'Remove blocking loops or reduce work size.',
      };
    }
    return {
      errorType: 'ExecutionFailure',
      rootCause: `Exit code ${exitCode} in ${lang || 'code'}.`,
      hint: 'Inspect stderr, fix the minimal root cause, and re-run to verify.',
    };
  }

  function checkSoulInvariants(text) {
    const low = String(text || '').toLowerCase();
    const missing = [];
    if (!low.includes('love') || !low.includes('safety') || !low.includes('white-hat')) missing.push('love/safety/white-hat');
    if (!low.includes('impossible is just code waiting to be written')) missing.push('TheAiCollective.art creed');
    if (!low.includes('where there is a will, there is always a way')) missing.push('will-and-way maxim');
    return missing;
  }

  async function runFullAudit(opts) {
    const options = opts || {};
    const checks = [];

    // 1. ZChain integrity
    if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.verifyChain === 'function') {
      const zc = global.ConstructUTrinityMemory.verifyChain();
      checks.push({
        id: 'zchain',
        name: 'ZChain Integrity',
        passed: Boolean(zc.valid),
        details: zc.valid ? `${zc.length} nodes · ${String(zc.merkleRoot || '').slice(0, 12)}` : zc.error,
      });
    }

    // 2. Organs & SOUL moral core
    if (global.ConstructUBodyOrgans && typeof global.ConstructUBodyOrgans.getOrgan === 'function') {
      const names = ['SOUL.md', 'BRAIN.md', 'HEARTBEAT.md', 'AGENTS.md', 'BODY.md', 'IMMUNE_SYSTEM.md'];
      const missing = names.filter((n) => !String(global.ConstructUBodyOrgans.getOrgan(n) || '').trim());
      const soulMissing = checkSoulInvariants(global.ConstructUBodyOrgans.getOrgan('SOUL.md'));
      checks.push({
        id: 'organs',
        name: '6 Living Tools',
        passed: missing.length === 0,
        details: missing.length === 0 ? 'All 6 tools active' : `Missing: ${missing.join(', ')}`,
      });
      checks.push({
        id: 'soul_core',
        name: 'SOUL Core & Creed',
        passed: soulMissing.length === 0,
        details: soulMissing.length === 0 ? 'Love, safety, white-hat & creed intact' : `Missing: ${soulMissing.join(', ')}`,
      });
    }

    // 3. Heal breaker
    const br = checkHealBreaker();
    checks.push({
      id: 'breaker',
      name: 'Heal Circuit Breaker',
      passed: !br.tripped,
      details: `${br.recentAttempts}/${br.maxHeals} heals in ${br.windowSeconds}s`,
    });

    // 4. Optional live bridge & FEQ checks (skipped in headless jsc tests)
    if (!options.localOnly && typeof global.fetch === 'function') {
      let bridgeAudit = null;
      try {
        const res = await global.fetch(`${BRIDGE_URL}/immune/audit`);
        if (res.ok) bridgeAudit = await res.json();
      } catch (_e) {}
      checks.push({
        id: 'bridge',
        name: 'Local Bridge (:8766)',
        passed: Boolean(bridgeAudit && bridgeAudit.ok),
        details: bridgeAudit ? `Core ${bridgeAudit.coreHealthy ? 'OK' : 'ISSUE'} · RSS ${bridgeAudit.rssMb ?? '?'} MB` : 'Offline',
      });
      try {
        const res = await global.fetch(FEQ_STATUS_URL);
        const st = res.ok ? await res.json() : null;
        checks.push({
          id: 'feq',
          name: 'FEQ v3.0 Light (:8080)',
          passed: Boolean(st && st.ok),
          details: st && st.ok ? 'Online & ready' : 'Offline',
        });
      } catch (_e) {
        checks.push({ id: 'feq', name: 'FEQ v3.0 Light (:8080)', passed: false, details: 'Offline' });
      }
    }

    const passedCount = checks.filter((c) => c.passed).length;
    const score = Math.round((100 * passedCount) / Math.max(1, checks.length));
    const coreHealthy = checks.filter((c) => ['zchain', 'organs', 'soul_core', 'breaker'].includes(c.id)).every((c) => c.passed);
    lastAudit = {
      ok: true,
      coreHealthy,
      overallHealthy: passedCount === checks.length,
      score,
      checks,
      checkedAt: new Date().toISOString(),
    };
    emit();
    return lastAudit;
  }

  async function selfHealAll(opts) {
    const options = opts || {};
    const br = checkHealBreaker();
    if (!br.allowed) {
      const msg = `Heal circuit breaker tripped (${br.recentAttempts}/${br.maxHeals} in ${br.windowSeconds}s). Waiting for human review.`;
      pushLog('breaker', msg);
      return { ok: false, blocked: true, tripped: true, error: msg, actions: [] };
    }
    recordHealAttempt();
    const actions = [];

    // 1. Heal client-side ZChain if tampered
    if (global.ConstructUTrinityMemory && typeof global.ConstructUTrinityMemory.verifyChain === 'function') {
      const zc = global.ConstructUTrinityMemory.verifyChain();
      if (!zc.valid) {
        global.ConstructUTrinityMemory.resetChain(zc.error || 'tamper_detected');
        actions.push(`Re-anchored local ZChain (${zc.error})`);
      }
    }

    // 2. Heal client-side organs & SOUL invariants
    if (global.ConstructUBodyOrgans && typeof global.ConstructUBodyOrgans.ensureCoreOrgans === 'function') {
      const fixed = global.ConstructUBodyOrgans.ensureCoreOrgans();
      if (Array.isArray(fixed) && fixed.length) {
        actions.push(...fixed);
      }
    }

    // 3. Heal disk bridge if online
    if (!options.localOnly && typeof global.fetch === 'function') {
      try {
        const res = await global.fetch(`${BRIDGE_URL}/immune/heal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ issue: options.issue || 'ui_self_heal' }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.actions) && data.actions.length) {
            actions.push(`Disk: ${data.actions.join('; ')}`);
          }
        }
      } catch (_e) {}
    }

    if (!actions.length) actions.push('All core systems verified healthy.');
    pushLog('heal', actions.join(' | '));
    const postAudit = await runFullAudit(options);
    return { ok: true, blocked: false, tripped: false, actions, postAudit };
  }

  const LOOP_BORDER_RE = /^[-=|:#*/.,\s`{}()\[\];]+$/;
  const LOOP_ALPHA_RE = /[A-Za-z]{2,}/g;

  // Code-fence-aware streaming repetition-loop breaker calibrated on 1,486 OpenFrontier-10K completions
  // (96.1% precision on loop_detected:* vs chosen; 0.60% FP on verified default; O(1) amortized/chunk)
  function createStreamLoopBreaker(opts) {
    const o = opts || {};
    const proseConsec = Math.max(2, o.proseConsec || 3);
    const codeConsec = Math.max(3, o.codeConsec || 8);
    const proseWinLines = Math.max(8, o.proseWinLines || 48);
    const proseWinRepeat = Math.max(3, o.proseWinRepeat || 5);
    const contigProseRepeat = Math.max(2, o.contigProseRepeat || 3);
    const contigCodeRepeat = Math.max(3, o.contigCodeRepeat || 8);
    const tailCap = Math.max(512, o.tailCap || 1280);

    let inCode = false;
    let lineBuf = '';
    let prevLine = '';
    let consecCount = 0;
    let recentProse = [];
    let proseCounts = new Map();
    let tailBuf = '';
    let tripped = null;

    const alphaCount = (s) => (s.match(LOOP_ALPHA_RE) || []).length;
    const isBorder = (s) => LOOP_BORDER_RE.test(s);
    const tripWith = (reason, periodChars, trimChars, sample) => {
      tripped = { tripped: true, reason, periodChars, trimChars, sample: String(sample || '').slice(0, 80) };
      return tripped;
    };

    const checkLine = (raw) => {
      let s = String(raw || '').trim();
      if (s.startsWith('<think>')) s = s.slice(7).trim();
      else if (s.startsWith('</think>')) s = s.slice(8).trim();
      if (s.startsWith('```')) {
        inCode = !inCode;
        prevLine = '';
        consecCount = 0;
        tailBuf = '';
        return null;
      }
      if (!s) return null;
      const minLen = inCode ? 20 : 16;
      if (s.length >= minLen && !isBorder(s) && alphaCount(s) >= 3) {
        if (s === prevLine) {
          consecCount += 1;
          const lim = inCode ? codeConsec : proseConsec;
          if (consecCount >= lim) {
            return tripWith(inCode ? 'code_consec' : 'prose_consec', s.length + 1, (s.length + 1) * (lim - 1), s);
          }
        } else {
          prevLine = s;
          consecCount = 1;
        }
      }
      if (!inCode && s.length >= 20 && !isBorder(s) && alphaCount(s) >= 4) {
        recentProse.push(s);
        proseCounts.set(s, (proseCounts.get(s) || 0) + 1);
        if (recentProse.length > proseWinLines) {
          const old = recentProse.shift();
          const nv = (proseCounts.get(old) || 1) - 1;
          if (nv <= 0) proseCounts.delete(old);
          else proseCounts.set(old, nv);
        }
        if (proseCounts.get(s) >= proseWinRepeat) {
          return tripWith('prose_win_line', s.length + 1, 0, s);
        }
      }
      return null;
    };

    const checkTailCycle = () => {
      const need = inCode ? contigCodeRepeat : contigProseRepeat;
      const tlen = tailBuf.length;
      if (tlen < 20 * need) return null;
      const needle = tailBuf.slice(tlen - 8);
      const lo = Math.max(0, tlen - 248);
      let pos = tailBuf.lastIndexOf(needle, tlen - 20);
      while (pos >= lo) {
        const period = (tlen - 8) - pos;
        if (period >= 20 && period <= 240 && tlen >= period * need) {
          const seg = tailBuf.slice(tlen - period);
          let allEq = true;
          for (let k = 1; k < need; k++) {
            if (tailBuf.slice(tlen - (k + 1) * period, tlen - k * period) !== seg) { allEq = false; break; }
          }
          if (allEq) {
            const st = seg.trim();
            if (st.length >= 16 && !isBorder(st) && alphaCount(st) >= 2) {
              return tripWith(inCode ? 'contig_code' : 'contig_prose', period, period * (need - 1), st);
            }
          }
        }
        if (pos === 0) break;
        pos = tailBuf.lastIndexOf(needle, pos - 1);
      }
      return null;
    };

    return {
      push(delta) {
        if (tripped) return tripped;
        const s = String(delta || '');
        if (!s) return null;
        const parts = s.split('\n');
        for (let idx = 0; idx < parts.length; idx++) {
          const part = parts[idx];
          const isLast = idx === parts.length - 1;
          if (!isLast) {
            const fullLine = lineBuf + part;
            lineBuf = '';
            tailBuf += part + '\n';
            if (tailBuf.length > tailCap * 2) tailBuf = tailBuf.slice(tailBuf.length - tailCap);
            const t = checkLine(fullLine);
            if (t) return t;
            if (tailBuf.length >= 60) {
              const ct = checkTailCycle();
              if (ct) return ct;
            }
          } else {
            lineBuf += part;
            tailBuf += part;
            if (tailBuf.length > tailCap * 2) tailBuf = tailBuf.slice(tailBuf.length - tailCap);
          }
        }
        return tailBuf.length >= 60 ? checkTailCycle() : null;
      },
      finish() {
        if (tripped) return tripped;
        if (lineBuf) {
          const t = checkLine(lineBuf);
          lineBuf = '';
          if (t) return t;
        }
        return checkTailCycle();
      },
      isTripped: () => Boolean(tripped),
      getTrip: () => tripped,
    };
  }

  function detectRepetitionLoop(text, opts) {
    const g = createStreamLoopBreaker(opts);
    return g.push(text) || g.finish();
  }

  global.ConstructUImmuneSystem = {
    VERSION: '1.1.0',
    sanitizeInput,
    scanAndRedactSecrets,
    checkWhiteHatToolPolicy,
    createToolLoopGuard,
    createStreamLoopBreaker,
    detectRepetitionLoop,
    checkHealBreaker,
    recordHealAttempt,
    resetHealBreaker,
    diagnoseFailure,
    checkSoulInvariants,
    runFullAudit,
    selfHealAll,
    getLastAudit: () => lastAudit,
    getLog: () => immuneLog.slice(0, 20),
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
