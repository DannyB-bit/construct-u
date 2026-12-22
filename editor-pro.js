/* Construct U — Editor Pro v1.4.0 (window.ConstructUEditorPro)
 * Zero-build native editor upgrades:
 *   1. Code Folding (balanced brace block detection + lossless fold markers)
 *   2. Multi-Cursor selection helpers (findOccurrences, nextMatch, batchReplace)
 *   3. Matching bracket finder & auto-close pair lookup
 *   4. Windowed syntax highlighting (fast viewport-only tokenization for 10,000+ lines)
 *   5. Live diagnostic line lookup & formatting
 */
(function (root) {
  'use strict';

  const OPEN_TO_CLOSE = { '{': '}', '(': ')', '[': ']', '"': '"', "'": "'", '`': '`' };
  const CLOSE_TO_OPEN = { '}': '{', ')': '(', ']': '[' };
  const WINDOW_THRESHOLD_LINES = 400;
  const WINDOW_OVERSCAN = 30;

  /* 1. CODE FOLDING */
  function findFoldRegions(text) {
    const lines = String(text || '').split('\n');
    const stack = [];
    const regions = [];
    let inStr = null;
    for (let ln = 0; ln < lines.length; ln++) {
      const s = lines[ln];
      const trimmed = s.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inStr) {
          if (ch === '\\') { i++; continue; }
          if (ch === inStr) inStr = null;
          continue;
        }
        if (ch === '/' && s[i + 1] === '/') break;
        if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
        if (ch === '{') {
          stack.push(ln);
        } else if (ch === '}' && stack.length) {
          const start = stack.pop();
          if (ln > start) {
            regions.push({ startLine: start + 1, endLine: ln + 1, lineCount: ln - start });
          }
        }
      }
    }
    return regions.sort((a, b) => a.startLine - b.startLine);
  }

  function applyFoldView(text, foldedStarts) {
    const set = foldedStarts instanceof Set ? foldedStarts : new Set(foldedStarts || []);
    if (!set.size) return { text, hiddenLines: 0, lineMap: null };
    const lines = String(text || '').split('\n');
    const regions = findFoldRegions(text);
    const byStart = new Map();
    regions.forEach((r) => { if (set.has(r.startLine)) byStart.set(r.startLine, r); });
    const out = [];
    const lineMap = [];
    let hidden = 0;
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1;
      const reg = byStart.get(ln);
      if (reg && reg.endLine > ln) {
        out.push(`${lines[i]}  /* ... ${reg.lineCount} lines folded ... */`);
        lineMap.push(ln);
        hidden += (reg.endLine - ln - 1);
        i = reg.endLine - 2; // next iteration lands on closing brace line
      } else {
        out.push(lines[i]);
        lineMap.push(ln);
      }
    }
    return { text: out.join('\n'), hiddenLines: hidden, lineMap };
  }

  /* 2. MULTI-CURSOR OCCURRENCE ENGINE (Ctrl+D) */
  function findOccurrences(text, needle) {
    const src = String(text || '');
    const term = String(needle || '');
    if (!term) return [];
    const hits = [];
    let idx = 0;
    while ((idx = src.indexOf(term, idx)) !== -1) {
      hits.push({ start: idx, end: idx + term.length });
      idx += term.length;
    }
    return hits;
  }

  function nextOccurrence(text, needle, afterPos) {
    const hits = findOccurrences(text, needle);
    if (!hits.length) return null;
    return hits.find((h) => h.start >= afterPos) || hits[0];
  }

  function replaceAllOccurrences(text, needle, replacement) {
    const hits = findOccurrences(text, needle);
    if (!hits.length) return { text, count: 0 };
    return { text: String(text).split(needle).join(String(replacement)), count: hits.length };
  }

  /* 3. MATCHING BRACKET & AUTO-CLOSE */
  function autoClosePair(ch) {
    return OPEN_TO_CLOSE[ch] || null;
  }

  function findMatchingBracket(text, pos) {
    const s = String(text || '');
    if (pos < 0 || pos >= s.length) return null;
    const ch = s[pos];
    const open = OPEN_TO_CLOSE[ch] && !CLOSE_TO_OPEN[ch] && ch !== '"' && ch !== "'" && ch !== '`';
    const close = Boolean(CLOSE_TO_OPEN[ch]);
    if (!open && !close) return null;
    const target = open ? OPEN_TO_CLOSE[ch] : CLOSE_TO_OPEN[ch];
    const step = open ? 1 : -1;
    let depth = 0;
    for (let i = pos; i >= 0 && i < s.length; i += step) {
      if (s[i] === ch) depth++;
      else if (s[i] === target) {
        depth--;
        if (depth === 0) return { from: pos, to: i, ch, target };
      }
    }
    return null;
  }

  /* 4. WINDOWED SYNTAX HIGHLIGHTING (FAST FOR 10,000+ LINES) */
  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function windowedHighlight(text, meta, scrollTop, lineHeight, viewportHeight, highlightFn) {
    const src = String(text || '');
    const lines = src.split('\n');
    if (lines.length <= WINDOW_THRESHOLD_LINES) {
      return { html: highlightFn(src, meta), windowed: false, startLine: 1, endLine: lines.length };
    }
    const lh = Math.max(12, Number(lineHeight) || 20);
    const firstVis = Math.max(0, Math.floor((Number(scrollTop) || 0) / lh) - WINDOW_OVERSCAN);
    const visCount = Math.ceil((Number(viewportHeight) || 600) / lh) + WINDOW_OVERSCAN * 2;
    const lastVis = Math.min(lines.length, firstVis + visCount);
    const before = lines.slice(0, firstVis).join('\n');
    const mid = lines.slice(firstVis, lastVis).join('\n');
    const after = lines.slice(lastVis).join('\n');
    const parts = [];
    if (before) parts.push(esc(before) + '\n');
    parts.push(highlightFn(mid, meta));
    if (after) parts.push('\n' + esc(after));
    return { html: parts.join(''), windowed: true, startLine: firstVis + 1, endLine: lastVis };
  }

  /* 5. LIVE DIAGNOSTICS HELPERS */
  function findDiagOnLine(diags, lineNum) {
    return (diags || []).filter((d) => Number(d.line) === Number(lineNum));
  }

  function summarizeDiagnostics(diags) {
    const list = diags || [];
    const errors = list.filter((d) => d.severity === 'error').length;
    const warnings = list.filter((d) => d.severity === 'warning').length;
    return { total: list.length, errors, warnings, clean: list.length === 0 };
  }

  const api = {
    version: '1.4.0',
    WINDOW_THRESHOLD_LINES,
    findFoldRegions,
    applyFoldView,
    findOccurrences,
    nextOccurrence,
    replaceAllOccurrences,
    autoClosePair,
    findMatchingBracket,
    windowedHighlight,
    findDiagOnLine,
    summarizeDiagnostics
  };

  root.ConstructUEditorPro = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
