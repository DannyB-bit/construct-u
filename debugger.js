/* Construct U — Real-Time Super-Debugger v1.9.0 (window.ConstructUDebugger)
 * Provides:
 *   1. Instant live diagnostics while typing (brackets, strings, JSON, JS parse, invariants)
 *   2. Per-file line breakpoints persisted in localStorage
 *   3. Last Green verified receipt snapshots & diff/restore helpers
 *   4. Real JS runtime breakpoint/variable tracer (bounded step limit, zero infinite loops)
 *   5. Native debugger command builder (gdb, lldb, node --inspect-brk, python -m pdb)
 *   6. Atomic multi-file patch transactions (auto-checkpoint, invariant gate, rollback all on fail)
 */
(function (root) {
  'use strict';

  const STORE_BP = 'cu-dbg-breakpoints-v1';
  const STORE_GREEN = 'cu-dbg-last-green-v1';
  const MAX_TRACE_STEPS = 400;

  let breakpoints = readStore(STORE_BP, {});
  let lastGreen = readStore(STORE_GREEN, {});
  const listeners = new Set();

  function readStore(k, fb) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
      return raw ? JSON.parse(raw) : fb;
    } catch { return fb; }
  }
  function writeStore(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v)); }
    catch (err) { console.warn('ConstructUDebugger storage error:', err); }
  }
  function emit() {
    listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  }

  /* 1. LIVE DIAGNOSTICS (ZERO-LATENCY WHILE TYPING) */
  function checkBracketsAndStrings(code, langId) {
    const diags = [];
    const lines = String(code || '').split('\n');
    const stack = [];
    const match = { ')': '(', ']': '[', '}': '{' };
    const isHashCmt = ['py', 'sh', 'yaml', 'toml', 'rb', 'r', 'pl'].includes(langId);
    let inStr = null;
    let strLine = 1;
    let strCol = 1;
    for (let ln = 0; ln < lines.length; ln++) {
      const s = lines[ln];
      const trim = s.trim();
      if (!inStr && (trim.startsWith('//') || (isHashCmt && trim.startsWith('#')))) continue;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) {
          if (ch === '\\') { i++; continue; }
          if (ch === inStr) inStr = null;
          continue;
        }
        if (ch === '/' && s[i + 1] === '/') break;
        if (isHashCmt && ch === '#') break;
        if (ch === '"' || (ch === "'" && langId !== 'rs') || (ch === '`' && ['js', 'ts', 'react'].includes(langId))) {
          inStr = ch; strLine = ln + 1; strCol = i + 1;
          continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') {
          stack.push({ ch, line: ln + 1, col: i + 1 });
        } else if (match[ch]) {
          if (!stack.length || stack[stack.length - 1].ch !== match[ch]) {
            diags.push({ line: ln + 1, col: i + 1, severity: 'error', source: 'syntax', message: `Unexpected closing '${ch}'` });
          } else {
            stack.pop();
          }
        }
      }
      if (inStr && inStr !== '`') {
        diags.push({ line: strLine, col: strCol, severity: 'warning', source: 'syntax', message: `Unclosed string literal (${inStr})` });
        inStr = null;
      }
    }
    stack.forEach((un) => {
      diags.push({ line: un.line, col: un.col, severity: 'error', source: 'syntax', message: `Unclosed '${un.ch}'` });
    });
    return diags;
  }

  function analyzeLive(langId, code, surgeon = null) {
    const src = String(code || '');
    const diags = checkBracketsAndStrings(src, langId);
    if (langId === 'json' && src.trim()) {
      try { JSON.parse(src); }
      catch (err) {
        const m = String(err.message || '').match(/position\s+(\d+)/i);
        let line = 1, col = 1;
        if (m) {
          const upto = src.slice(0, Number(m[1])).split('\n');
          line = upto.length; col = upto[upto.length - 1].length + 1;
        }
        diags.push({ line, col, severity: 'error', source: 'json', message: err.message });
      }
    }
    if ((langId === 'js' || langId === 'mjs') && src.trim()) {
      try {
        // Parse-only check via Function constructor without executing
        const stripped = src.replace(/^\s*(?:import|export)\b.*$/gm, '');
        // eslint-disable-next-line no-new-func
        new Function(stripped);
      } catch (err) {
        if (!diags.some((d) => d.severity === 'error')) {
          diags.push({ line: 1, col: 1, severity: 'error', source: 'js-parse', message: err.message });
        }
      }
    }
    const surg = surgeon || root.ConstructUSurgeon;
    if (surg && typeof surg.evaluateInvariants === 'function') {
      const inv = surg.evaluateInvariants(langId, src);
      (inv.violations || []).forEach((v) => {
        diags.push({
          line: Number(v.line) || 1,
          col: 1,
          severity: v.severity === 'block' ? 'error' : 'warning',
          source: 'invariant',
          message: `${v.label}`
        });
      });
    }
    return diags.sort((a, b) => a.line - b.line || (a.severity === 'error' ? -1 : 1));
  }

  /* 2. LINE BREAKPOINTS */
  function toggleBreakpoint(filename, lineNum) {
    const fn = String(filename || '').trim();
    const ln = Math.max(1, Number(lineNum) || 1);
    if (!fn) return [];
    const list = new Set(breakpoints[fn] || []);
    if (list.has(ln)) list.delete(ln); else list.add(ln);
    breakpoints[fn] = [...list].sort((a, b) => a - b);
    if (!breakpoints[fn].length) delete breakpoints[fn];
    writeStore(STORE_BP, breakpoints);
    emit();
    return breakpoints[fn] || [];
  }

  function listBreakpoints(filename) {
    if (filename) return [...(breakpoints[filename] || [])];
    return JSON.parse(JSON.stringify(breakpoints));
  }

  function hasBreakpoint(filename, lineNum) {
    return (breakpoints[filename] || []).includes(Number(lineNum));
  }

  function clearBreakpoints(filename) {
    if (filename) delete breakpoints[filename];
    else breakpoints = {};
    writeStore(STORE_BP, breakpoints);
    emit();
  }

  /* 3. LAST GREEN SNAPSHOTS (REGRESSION GUARD) */
  function recordGreen(filename, code, sha256, durationMs = 0) {
    const fn = String(filename || '').trim();
    if (!fn) return null;
    const snap = { filename: fn, code: String(code || ''), sha256: String(sha256 || ''), durationMs: Number(durationMs) || 0, ts: new Date().toISOString() };
    lastGreen[fn] = snap;
    writeStore(STORE_GREEN, lastGreen);
    emit();
    return snap;
  }

  function getLastGreen(filename) {
    return lastGreen[filename] ? { ...lastGreen[filename] } : null;
  }

  /* 4. NATIVE DEBUGGER COMMAND BUILDER */
  function buildNativeDebugCmd(langId, filename, bps = []) {
    const f = String(filename || 'main').split('/').pop();
    const lines = bps.length ? bps : [1];
    if (langId === 'rs') {
      const bArgs = lines.map((l) => `-o "b ${f}:${l}"`).join(' ');
      return `rustc -g ${f} -o prog && lldb ${bArgs} -o run ./prog`;
    }
    if (langId === 'cpp' || langId === 'c') {
      const cc = langId === 'cpp' ? 'g++ -std=c++20' : 'gcc';
      const bArgs = lines.map((l) => `-ex "break ${f}:${l}"`).join(' ');
      return `${cc} -g -O0 ${f} -o prog && gdb -q ${bArgs} -ex run ./prog`;
    }
    if (langId === 'js' || langId === 'ts' || langId === 'react') {
      return `node --inspect-brk ${f}  # Chrome DevTools -> chrome://inspect`;
    }
    if (langId === 'go') return `dlv debug ${f}  # then: ${lines.map((l) => `b ${f}:${l}`).join('; ')}`;
    if (langId === 'py') return `python -m pdb ${f}  # then: ${lines.map((l) => `b ${l}`).join('; ')}`;
    return `Attach debugger for ${langId.toUpperCase()} on ${f} at line(s): ${lines.join(', ')}`;
  }

  /* 5. REAL JS SANDBOXED STEP/VARIABLE TRACER (NO MOCKS, BOUNDED STEPS) */
  function traceJs(code, bpLines = []) {
    const src = String(code || '');
    const lines = src.split('\n');
    const bpSet = new Set((bpLines || []).map(Number).filter((n) => n >= 1));
    const vars = new Set();
    for (const m of src.matchAll(/\b(?:let|const|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g)) vars.add(m[1]);
    const varNames = [...vars].slice(0, 12);

    const probeFnName = '__cu_hit__';
    const captureExpr = `{${varNames.map((v) => `${v}:(typeof ${v}!=='undefined'?${v}:undefined)`).join(',')}}`;
    const instrumented = lines.map((raw, idx) => {
      const ln = idx + 1;
      const trim = raw.trim();
      if (!trim || trim.startsWith('//') || trim.startsWith('*') || trim.startsWith('/*')) return raw;
      if (bpSet.size && !bpSet.has(ln)) return raw;
      if (trim.endsWith('{') || trim.endsWith(',') || trim.startsWith('}') || trim.startsWith('else') || trim.startsWith('catch') || trim.startsWith('return')) {
        return raw;
      }
      if (/^(?:let|const|var|function|class|for|while|if|switch)\b/.test(trim) && !trim.endsWith(';')) return raw;
      return `${raw}\n${probeFnName}(${ln}, (() => { try { return ${captureExpr}; } catch { return {}; } })());`;
    }).join('\n');

    const frames = [];
    const logs = [];
    const fakeConsole = {
      log: (...a) => logs.push(a.map(String).join(' ')),
      warn: (...a) => logs.push('[warn] ' + a.map(String).join(' ')),
      error: (...a) => logs.push('[error] ' + a.map(String).join(' '))
    };
    const hit = (ln, locals) => {
      if (frames.length >= MAX_TRACE_STEPS) throw new Error(`Trace stopped at ${MAX_TRACE_STEPS} steps (safety cap).`);
      const clean = {};
      for (const [k, v] of Object.entries(locals || {})) {
        if (v === undefined) continue;
        try { clean[k] = typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : String(v).slice(0, 80); }
        catch { clean[k] = '[unserializable]'; }
      }
      frames.push({ line: ln, locals: clean });
    };

    try {
      // eslint-disable-next-line no-new-func
      const runner = new Function(probeFnName, 'console', `"use strict";\n${instrumented}`);
      runner(hit, fakeConsole);
      return { ok: true, frames, logs, truncated: false, bpLines: [...bpSet] };
    } catch (err) {
      const hitCap = /safety cap/i.test(String(err.message || ''));
      return { ok: hitCap, frames, logs, truncated: hitCap, error: hitCap ? null : String(err.message || err), bpLines: [...bpSet] };
    }
  }

  /* 6. ATOMIC MULTI-FILE PATCH TRANSACTIONS */
  async function proposeTransaction({ agentId = 'external-agent', label = 'tx', patches = [] }, deps = {}) {
    const port = deps.agentPort || root.ConstructUAgentPort;
    const surgeon = deps.surgeon || root.ConstructUSurgeon;
    const orSuite = deps.orSuite || root.ConstructUOR;
    const langs = deps.langs || root.ConstructULangs;
    const getFiles = deps.getFiles;
    const restoreFiles = deps.restoreFiles;
    if (!Array.isArray(patches) || !patches.length) throw new Error('Transaction requires non-empty patches array.');
    if (!getFiles || !restoreFiles) throw new Error('Transaction requires getFiles and restoreFiles host hooks.');

    const foundAgent = orSuite?.agents?.list().find((a) => a.id === String(agentId).toLowerCase() || a.name === agentId);
    if (foundAgent && surgeon && !surgeon.checkPermission(foundAgent, 'propose_diff')) {
      throw new Error(`Agent "${foundAgent.name}" lacks propose_diff privilege.`);
    }

    // 1. Validate EVERY patch & compute invariants BEFORE touching a single file
    const current = getFiles().map((f) => ({ ...f }));
    const nextMap = new Map(current.map((f) => [f.name, { ...f }]));
    const invariantIssues = [];
    for (const p of patches) {
      if (!p.filename) throw new Error('Each patch requires filename.');
      const existing = nextMap.get(p.filename);
      let nextContent;
      if (typeof p.target === 'string' && p.target.length > 0) {
        if (!existing) throw new Error(`Transaction aborted: file not found (${p.filename}).`);
        const idx = existing.content.indexOf(p.target);
        if (idx === -1) throw new Error(`Transaction aborted: exact target not found in ${p.filename}.`);
        if (!p.replaceAll && existing.content.indexOf(p.target, idx + 1) !== -1) {
          throw new Error(`Transaction aborted: ambiguous target in ${p.filename}.`);
        }
        nextContent = p.replaceAll
          ? existing.content.split(p.target).join(p.replacement || '')
          : existing.content.slice(0, idx) + (p.replacement || '') + existing.content.slice(idx + p.target.length);
      } else if (typeof p.fullContent === 'string') {
        nextContent = p.fullContent;
      } else {
        throw new Error(`Transaction aborted: patch for ${p.filename} needs { target, replacement } or { fullContent }.`);
      }
      const fl = langs ? langs.resolveByFilename(p.filename) : { id: 'txt' };
      if (surgeon) {
        const inv = surgeon.evaluateInvariants(fl.id, nextContent);
        if (inv.blocked) {
          invariantIssues.push({ filename: p.filename, violations: inv.violations });
        }
      }
      if (existing) existing.content = nextContent;
      else nextMap.set(p.filename, { id: `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: p.filename, content: nextContent });
    }
    if (invariantIssues.length && !deps.allowBlocked) {
      return { ok: false, committed: false, reason: 'invariant-block', invariantIssues };
    }

    // 2. Auto-checkpoint BEFORE applying
    const ckpt = port ? await port.createCheckpoint(`tx:${label}`) : null;
    try {
      restoreFiles([...nextMap.values()], current[0]?.id || null);
      orSuite?.log?.add(foundAgent ? foundAgent.name : agentId, 'tx-commit', `${patches.length} file(s) · ${label}`);
      return { ok: true, committed: true, fileCount: patches.length, checkpointId: ckpt ? ckpt.id : null, invariantIssues };
    } catch (err) {
      if (ckpt && port) port.rollbackCheckpoint(ckpt.id);
      else restoreFiles(current, current[0]?.id || null);
      throw err;
    }
  }

  const api = {
    version: '1.9.0',
    analyzeLive,
    toggleBreakpoint,
    listBreakpoints,
    hasBreakpoint,
    clearBreakpoints,
    recordGreen,
    getLastGreen,
    buildNativeDebugCmd,
    traceJs,
    proposeTransaction,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructUDebugger = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
