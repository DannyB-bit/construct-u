/* Construct U — Surgical Engine v1.2.0 (window.ConstructUSurgeon)
 * Provides:
 *   1. Cross-file symbol call graph & Diff Impact Radius (LOW / MEDIUM / HIGH)
 *   2. Project Invariant Gatekeeper (built-in + custom regex safety rules, fail-closed)
 *   3. Real SHA-256 Cryptographic Execution Receipts (Web Crypto / Node crypto)
 *   4. Per-Agent Privilege Scope Enforcement (read_only / propose_diff / run_tests / network)
 *   5. Real Error Location Parser & Closed-Loop Surgery Prompt Builder
 */
(function (root) {
  'use strict';

  const STORE_RECEIPTS = 'cu-surgeon-receipts-v1';
  const STORE_INVARIANTS = 'cu-surgeon-invariants-v1';
  const VALID_SCOPES = ['read_only', 'propose_diff', 'run_tests', 'network'];

  const DEFAULT_INVARIANTS = [
    { id: 'no_secrets',         label: 'No hardcoded secrets / keys',       lang: '*',   severity: 'block', enabled: true,  pattern: '\\b(sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\\b|-----BEGIN [A-Z ]*PRIVATE KEY-----' },
    { id: 'no_script_breakout', label: 'No literal </script> in JS',        lang: 'js',  severity: 'block', enabled: true,  pattern: '<\\/script>' },
    { id: 'no_eval',            label: 'No eval() / new Function()',        lang: '*',   severity: 'block', enabled: true,  pattern: '\\b(?:eval\\s*\\(|new\\s+Function\\s*\\()' },
    { id: 'no_unwrap_rs',       label: 'Avoid .unwrap() in Rust',           lang: 'rs',  severity: 'warn',  enabled: true,  pattern: '\\.unwrap\\s*\\(' },
    { id: 'no_unsafe_undoc',    label: 'Rust unsafe requires // SAFETY:',   lang: 'rs',  severity: 'block', enabled: true,  custom: 'rust_unsafe' },
    { id: 'balanced_delims',    label: 'Balanced { } ( ) [ ] delimiters',   lang: '*',   severity: 'warn',  enabled: true,  custom: 'balanced' }
  ];

  const DECL_RE = /^\s*(?:export\s+)?(?:default\s+)?(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|function|struct|enum|trait|class|interface|type|def|func)\s+([a-zA-Z_][a-zA-Z0-9_]*)/;

  /* 1. CROSS-FILE CALL GRAPH & DIFF IMPACT RADIUS */
  function extractDecls(text) {
    const out = [];
    String(text || '').split('\n').forEach((line, idx) => {
      const m = line.match(DECL_RE);
      if (m) out.push({ name: m[1], line: idx + 1, signature: line.trim() });
    });
    return out;
  }

  function analyzeCallGraph(files) {
    const decls = new Map();
    for (const f of files || []) {
      for (const d of extractDecls(f.content)) {
        if (!decls.has(d.name)) decls.set(d.name, []);
        decls.get(d.name).push({ file: f.name, line: d.line, signature: d.signature });
      }
    }
    const callSites = new Map();
    const symNames = Array.from(decls.keys()).filter((n) => n.length >= 2);
    for (const f of files || []) {
      const lines = String(f.content || '').split('\n');
      lines.forEach((line, idx) => {
        const ln = idx + 1;
        for (const sym of symNames) {
          const isOwnDecl = (decls.get(sym) || []).some((d) => d.file === f.name && d.line === ln);
          if (isOwnDecl) continue;
          const re = new RegExp(`\\b${sym}\\b`);
          if (re.test(line)) {
            if (!callSites.has(sym)) callSites.set(sym, []);
            callSites.get(sym).push({ file: f.name, line: ln, text: line.trim().slice(0, 72) });
          }
        }
      });
    }
    return {
      symbols: symNames.map((name) => ({
        name,
        declared: decls.get(name),
        callers: callSites.get(name) || []
      }))
    };
  }

  function computeImpactRadius(filename, oldContent, newContent, allFiles) {
    const oldMap = new Map(extractDecls(oldContent).map((d) => [d.name, d.signature]));
    const newMap = new Map(extractDecls(newContent).map((d) => [d.name, d.signature]));
    const changed = [];
    for (const [name, sig] of oldMap) {
      if (!newMap.has(name)) changed.push({ name, change: 'removed' });
      else if (newMap.get(name) !== sig) changed.push({ name, change: 'signature-changed' });
    }
    for (const [name] of newMap) {
      if (!oldMap.has(name)) changed.push({ name, change: 'added' });
    }
    const graph = analyzeCallGraph(allFiles || []);
    const bySym = new Map(graph.symbols.map((s) => [s.name, s]));
    const impactedCallers = [];
    const touchedFiles = new Set();
    for (const ch of changed) {
      if (ch.change === 'added') continue;
      const entry = bySym.get(ch.name);
      if (entry) {
        for (const c of entry.callers) {
          impactedCallers.push({ symbol: ch.name, change: ch.change, ...c });
          touchedFiles.add(c.file);
        }
      }
    }
    const crossFileCount = Array.from(touchedFiles).filter((f) => f !== filename).length;
    const hasRemoval = changed.some((c) => c.change === 'removed');
    let risk = 'LOW';
    if (crossFileCount >= 1 && (hasRemoval || impactedCallers.length >= 3)) risk = 'HIGH';
    else if (hasRemoval || impactedCallers.length >= 1) risk = 'MEDIUM';
    return { risk, changed, callers: impactedCallers, affectedFiles: Array.from(touchedFiles), crossFileCount };
  }

  /* 2. PROJECT INVARIANT GATEKEEPER */
  function readStore(k, fb) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeStore(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v)); }
    catch (err) { console.warn('ConstructUSurgeon store error:', err); }
  }

  let invariants = readStore(STORE_INVARIANTS, DEFAULT_INVARIANTS);
  let receipts = readStore(STORE_RECEIPTS, []);
  const listeners = new Set();
  function emit() { listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } }); }

  function checkDelims(code) {
    let b = 0, p = 0, k = 0, inStr = null, inBlk = false;
    const lines = String(code || '').split('\n');
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        const ch = line[i], nx = line[i + 1];
        if (inBlk) { if (ch === '*' && nx === '/') { inBlk = false; i++; } continue; }
        if (inStr) { if (ch === '\\') { i++; continue; } if (ch === inStr) inStr = null; continue; }
        if (ch === '/' && nx === '/') break;
        if (ch === '/' && nx === '*') { inBlk = true; i++; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
        if (ch === '{') b++; else if (ch === '}') b--;
        else if (ch === '(') p++; else if (ch === ')') p--;
        else if (ch === '[') k++; else if (ch === ']') k--;
      }
    }
    return { b, p, k, ok: b === 0 && p === 0 && k === 0 };
  }

  function evaluateInvariants(langId, code) {
    const src = String(code || '');
    const lines = src.split('\n');
    const results = [];
    for (const rule of invariants) {
      if (!rule.enabled) continue;
      if (rule.lang !== '*' && rule.lang !== langId) continue;
      if (rule.custom === 'rust_unsafe') {
        lines.forEach((line, idx) => {
          if (/\bunsafe\s*\{/.test(line)) {
            const prev = idx > 0 ? lines[idx - 1] : '';
            if (!/\/\/\s*SAFETY:/i.test(prev) && !/\/\/\s*SAFETY:/i.test(line)) {
              results.push({ ruleId: rule.id, label: rule.label, severity: rule.severity, line: idx + 1, detail: 'unsafe block missing // SAFETY: comment' });
            }
          }
        });
      } else if (rule.custom === 'balanced') {
        const d = checkDelims(src);
        if (!d.ok) results.push({ ruleId: rule.id, label: rule.label, severity: rule.severity, line: lines.length, detail: `delta {}=${d.b}, ()=${d.p}, []=${d.k}` });
      } else if (rule.pattern) {
        let re;
        try { re = new RegExp(rule.pattern, 'i'); } catch { continue; }
        lines.forEach((line, idx) => {
          if (re.test(line)) results.push({ ruleId: rule.id, label: rule.label, severity: rule.severity, line: idx + 1, detail: line.trim().slice(0, 72) });
        });
      }
    }
    const blocked = results.some((r) => r.severity === 'block');
    return { passed: results.length === 0, blocked, violations: results };
  }

  function addInvariant(rule) {
    if (!rule || !rule.label || !rule.pattern) throw new Error('Invariant needs label and regex pattern.');
    new RegExp(rule.pattern); // fail-closed invalid regex
    const id = `inv_${Date.now().toString(36)}`;
    const rec = {
      id,
      label: String(rule.label).trim(),
      lang: String(rule.lang || '*').trim().toLowerCase(),
      severity: rule.severity === 'warn' ? 'warn' : 'block',
      enabled: true,
      pattern: String(rule.pattern)
    };
    invariants.push(rec);
    writeStore(STORE_INVARIANTS, invariants);
    emit();
    return rec;
  }

  function toggleInvariant(id) {
    const r = invariants.find((x) => x.id === id);
    if (!r) return false;
    r.enabled = !r.enabled;
    writeStore(STORE_INVARIANTS, invariants);
    emit();
    return true;
  }

  function removeInvariant(id) {
    const before = invariants.length;
    invariants = invariants.filter((x) => x.id !== id || DEFAULT_INVARIANTS.some((d) => d.id === id));
    if (invariants.length === before) return false;
    writeStore(STORE_INVARIANTS, invariants);
    emit();
    return true;
  }

  /* 3. REAL SHA-256 CRYPTOGRAPHIC EXECUTION RECEIPTS */
  async function hashText(text) {
    const str = String(text || '');
    if (root.crypto && root.crypto.subtle) {
      const buf = new TextEncoder().encode(str);
      const dig = await root.crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(dig)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    if (typeof require === 'function') {
      return require('crypto').createHash('sha256').update(str, 'utf8').digest('hex');
    }
    throw new Error('No SHA-256 crypto backend available.');
  }

  async function createReceipt({ action, actor, lang, osTarget, filename, code, stdout = '', exitCode = 0, durationMs = 0, invariantsPassed = true, risk = 'LOW' }) {
    const [sha256, stdoutSha256] = await Promise.all([hashText(code), hashText(stdout)]);
    const rec = {
      id: `rcpt_${Date.now().toString(36)}_${sha256.slice(0, 6)}`,
      ts: new Date().toISOString(),
      action: String(action || 'run'),
      actor: String(actor || 'human'),
      lang: String(lang || 'txt'),
      osTarget: String(osTarget || 'universal'),
      filename: String(filename || ''),
      sha256,
      stdoutSha256,
      exitCode: Number(exitCode),
      durationMs: Math.round(Number(durationMs) || 0),
      invariantsPassed: Boolean(invariantsPassed),
      risk: String(risk || 'LOW')
    };
    receipts.unshift(rec);
    if (receipts.length > 120) receipts.length = 120;
    writeStore(STORE_RECEIPTS, receipts);
    emit();
    return rec;
  }

  /* 4. PER-AGENT PRIVILEGE SCOPES (FAIL-CLOSED) */
  function checkPermission(agent, scope) {
    if (!VALID_SCOPES.includes(scope)) return false;
    const caps = Array.isArray(agent?.capabilities) && agent.capabilities.length ? agent.capabilities : ['read_only', 'propose_diff'];
    if (scope === 'read_only') return true;
    return caps.includes(scope);
  }

  /* 5. REAL MULTI-LANGUAGE COMPILER / RUNTIME ERROR PARSER */
  function parseErrorLocations(stderrText) {
    const out = [];
    const seen = new Set();
    const text = String(stderrText || '');
    const add = (line, msg) => {
      const ln = parseInt(line, 10);
      if (!Number.isFinite(ln) || ln < 1) return;
      const key = `${ln}:${msg.slice(0, 40)}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ line: ln, message: msg.trim().slice(0, 140) });
    };
    for (const m of text.matchAll(/-->\s*[^\s:]+:(\d+):\d+/g)) add(m[1], 'Rust compiler location');
    for (const m of text.matchAll(/(?:error(?:\[E\d+\])?|warning):\s*([^\n]+)/gi)) add(out[out.length - 1]?.line || 1, m[1]);
    for (const m of text.matchAll(/[^\s:()]+\.(?:c|cc|cpp|cxx|h|hpp|go|rs|js|mjs|ts|tsx|jsx):(\d+)(?::\d+)?:\s*([^\n]+)/gi)) add(m[1], m[2]);
    for (const m of text.matchAll(/File\s+"[^"]+",\s*line\s+(\d+)/gi)) add(m[1], 'Python traceback line');
    return out.slice(0, 12);
  }

  function buildRepairPrompt({ filename, langName, osTarget, code, stderr, ragHits = [], invariants = [], attempt = 1, maxAttempts = 5 }) {
    const locs = parseErrorLocations(stderr);
    const invText = invariants.length ? invariants.map((v) => `- [${v.severity.toUpperCase()}] L${v.line}: ${v.label} (${v.detail})`).join('\n') : 'All invariants passed.';
    const ragText = ragHits.length ? ragHits.map((h) => `- ${h.source}: ${h.text}`).join('\n') : 'None retrieved.';
    return [
      `SURGICAL REPAIR PASS ${attempt}/${maxAttempts} — Target: ${filename} (${langName}, OS: ${osTarget})`,
      `Produce a MINIMAL, exact replacement inside a single fenced \`\`\`${filename.split('.').pop() || 'txt'} code block. Do not change unrelated logic.`,
      ``,
      `[COMPILER / RUNTIME FAILURE]`,
      String(stderr || '(empty stderr)').slice(0, 2000),
      locs.length ? `\n[PARSED ERROR LINES]\n${locs.map((l) => `- L${l.line}: ${l.message}`).join('\n')}` : '',
      `\n[INVARIANT VIOLATIONS]\n${invText}`,
      `\n[${langName.toUpperCase()} EXPERT RAG CONTEXT]\n${ragText}`,
      `\n[CURRENT FILE: ${filename}]\n${String(code || '').slice(0, 12000)}`
    ].filter(Boolean).join('\n');
  }

  const api = {
    version: '1.2.0',
    VALID_SCOPES,
    analyzeCallGraph,
    computeImpactRadius,
    evaluateInvariants,
    listInvariants: () => invariants.map((x) => ({ ...x })),
    addInvariant,
    toggleInvariant,
    removeInvariant,
    hashText,
    createReceipt,
    listReceipts: () => [...receipts],
    clearReceipts: () => { receipts = []; writeStore(STORE_RECEIPTS, []); emit(); },
    exportReceiptsJson: () => JSON.stringify(receipts, null, 2),
    checkPermission,
    parseErrorLocations,
    buildRepairPrompt,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructUSurgeon = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
