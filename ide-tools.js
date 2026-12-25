/* Construct U — IDE Tools: Undo Stack, Smart Formatter, Diff, Highlighter, ZIP Writer, Safe Preview */
(function (root) {
  'use strict';

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* 1. PER-FILE UNDO / REDO SNAPSHOT STACK */
  const MAX_HISTORY = 80;
  function createHistory() {
    const map = new Map();
    const ensure = (id) => {
      if (!map.has(id)) map.set(id, { undo: [], redo: [] });
      return map.get(id);
    };
    return {
      push(id, content) {
        const h = ensure(id);
        if (h.undo.length && h.undo[h.undo.length - 1] === content) return;
        h.undo.push(content);
        if (h.undo.length > MAX_HISTORY) h.undo.shift();
        h.redo = [];
      },
      undo(id, current) {
        const h = ensure(id);
        while (h.undo.length && h.undo[h.undo.length - 1] === current) h.undo.pop();
        if (!h.undo.length) return null;
        h.redo.push(current);
        return h.undo.pop();
      },
      redo(id, current) {
        const h = ensure(id);
        if (!h.redo.length) return null;
        h.undo.push(current);
        return h.redo.pop();
      },
      counts(id) {
        const h = ensure(id);
        return { undo: h.undo.length, redo: h.redo.length };
      },
      remove(id) { map.delete(id); }
    };
  }

  /* 2. STRING/COMMENT-AWARE FORMATTER */
  function countStructuralBraces(line, inBlockComment) {
    let opens = 0, closes = 0, inStr = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i], next = line[i + 1];
      if (inBlockComment) {
        if (ch === '*' && next === '/') { inBlockComment = false; i++; }
        continue;
      }
      if (inStr) {
        if (ch === '\\') { i++; continue; }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '/' && next === '/') break;
      if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
      if (ch === '{' || ch === '[' || ch === '(') opens++;
      else if (ch === '}' || ch === ']' || ch === ')') closes++;
    }
    return { opens, closes, inBlockComment };
  }

  function smartFormat(code, langId) {
    if (langId === 'json') {
      return { ok: true, text: JSON.stringify(JSON.parse(code), null, 2) };
    }
    if (langId === 'py' || langId === 'yaml' || langId === 'md' || langId === 'txt') {
      return { ok: true, text: code.replace(/\t/g, '  ').replace(/[ \t]+$/gm, '') };
    }
    const lines = code.replace(/\r\n/g, '\n').replace(/\t/g, '  ').split('\n');
    let depth = 0, inBlock = false;
    const out = lines.map((raw) => {
      const t = raw.trim();
      if (!t) return '';
      const startsClose = !inBlock && /^[}\])]/.test(t);
      if (startsClose) depth = Math.max(0, depth - 1);
      const result = '  '.repeat(depth) + t;
      const res = countStructuralBraces(t, inBlock);
      inBlock = res.inBlockComment;
      depth = Math.max(0, depth + res.opens - res.closes + (startsClose ? 1 : 0));
      return result;
    });
    return { ok: true, text: out.join('\n') };
  }

  /* 3. UNIFIED LINE DIFF (LCS for small/medium files, fast fallback for huge) */
  function computeDiff(oldText, newText) {
    const a = String(oldText || '').split('\n');
    const b = String(newText || '').split('\n');
    if (a.length * b.length > 160000) {
      const out = [];
      const max = Math.max(a.length, b.length);
      for (let i = 0; i < max; i++) {
        if (i < a.length && i < b.length && a[i] === b[i]) out.push({ type: 'eq', line: a[i] });
        else {
          if (i < a.length) out.push({ type: 'del', line: a[i] });
          if (i < b.length) out.push({ type: 'add', line: b[i] });
        }
      }
      return out;
    }
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const out = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { out.push({ type: 'eq', line: a[i++] }); j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: 'del', line: a[i++] });
      else out.push({ type: 'add', line: b[j++] });
    }
    while (i < m) out.push({ type: 'del', line: a[i++] });
    while (j < n) out.push({ type: 'add', line: b[j++] });
    return out;
  }

  /* 4. SAFE TOKEN SYNTAX HIGHLIGHTER (harmonized with language logo color) */
  const KW_RE = /\b(?:fn|let|mut|pub|struct|enum|impl|trait|match|if|else|for|while|loop|return|use|mod|crate|async|await|const|static|where|type|as|in|true|false|null|None|Some|Ok|Err|function|var|class|export|import|from|default|new|try|catch|finally|throw|switch|case|break|continue|void|int|float|double|char|bool|auto|template|typename|namespace|include|public|private|protected|interface|extends|implements|def|elif|pass|with|yield|lambda|package|func|defer|go|chan|select|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|ORDER|BY|LIMIT|CREATE|TABLE)\b/g;

  function highlightMarkup(src) {
    const markupRe = /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][\w:-]*|\/>|>)|(\s[A-Za-z_:][\w.:-]*(?=\s*=))|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = markupRe.exec(src)) !== null) {
      if (m.index > last) out += escapeHtml(src.slice(last, m.index));
      const esc = escapeHtml(m[0]);
      if (m[1]) out += `<span class="tok-cmt">${esc}</span>`;
      else if (m[2]) out += `<span class="tok-tag">${esc}</span>`;
      else if (m[3]) out += `<span class="tok-attr">${esc}</span>`;
      else if (m[4]) out += `<span class="tok-str">${esc}</span>`;
      else out += esc;
      last = markupRe.lastIndex;
    }
    if (last < src.length) out += escapeHtml(src.slice(last));
    if (src.endsWith('\n')) out += ' ';
    return out;
  }

  function highlightCss(src) {
    const cssRe = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(@[a-zA-Z-]+)|(\b[a-zA-Z-]+(?=\s*:))|(#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|dvh|dvw|ms|s|deg|fr|ch)?\b)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = cssRe.exec(src)) !== null) {
      if (m.index > last) out += escapeHtml(src.slice(last, m.index));
      const esc = escapeHtml(m[0]);
      if (m[1]) out += `<span class="tok-cmt">${esc}</span>`;
      else if (m[2]) out += `<span class="tok-str">${esc}</span>`;
      else if (m[3]) out += `<span class="tok-kw">${esc}</span>`;
      else if (m[4]) out += `<span class="tok-attr">${esc}</span>`;
      else if (m[5]) out += `<span class="tok-num">${esc}</span>`;
      else out += esc;
      last = cssRe.lastIndex;
    }
    if (last < src.length) out += escapeHtml(src.slice(last));
    if (src.endsWith('\n')) out += ' ';
    return out;
  }

  function highlightCode(code, langMeta) {
    const src = String(code || '');
    const id = String(langMeta?.id || '').toLowerCase();
    if (id === 'html' || id === 'xml' || id === 'svg') return highlightMarkup(src);
    if (id === 'css' || id === 'scss') return highlightCss(src);
    const cPrefix = langMeta?.comment || '//';
    const lineComment = (cPrefix === '#' || cPrefix === '--' || cPrefix === ';' || cPrefix === '%')
      ? `(?:${cPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*)`
      : `(?:\\/\\/[^\\n]*)`;
    const tokenRe = new RegExp(
      `(\\/\\*[\\s\\S]*?\\*\\/|${lineComment})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(\\d+(?:\\.\\d+)?(?:[xXbB][0-9a-fA-F]+)?)\\b|(${KW_RE.source})`,
      'g'
    );
    let out = '';
    let last = 0;
    let m;
    while ((m = tokenRe.exec(src)) !== null) {
      if (m.index > last) out += escapeHtml(src.slice(last, m.index));
      const esc = escapeHtml(m[0]);
      if (m[1]) out += `<span class="tok-cmt">${esc}</span>`;
      else if (m[2]) out += `<span class="tok-str">${esc}</span>`;
      else if (m[3]) out += `<span class="tok-num">${esc}</span>`;
      else if (m[4]) out += `<span class="tok-kw">${esc}</span>`;
      else out += esc;
      last = tokenRe.lastIndex;
    }
    if (last < src.length) out += escapeHtml(src.slice(last));
    if (src.endsWith('\n')) out += ' ';
    return out;
  }

  /* 5. SAFE JS PREVIEW (prevents </script> breakout) */
  function buildJsPreviewDoc(code, isDark) {
    const safeCode = String(code || '').replace(/<\/(script)/gi, '<\\/$1');
    const bg = isDark ? '#090c14' : '#ffffff';
    const fg = isDark ? '#f7f7f7' : '#0a0a0a';
    return `<!DOCTYPE html><html><head><style>body{margin:0;padding:12px;font-family:'JetBrains Mono',monospace;font-size:12px;white-space:pre-wrap;background:${bg};color:${fg};}.warn{color:#e5b94c;}.err{color:#ea5323;}.meta{color:#8aa3b8;}</style></head><body><div id="out"></div><script>
const out=document.getElementById('out');
const write=(cls,args)=>{const d=document.createElement('div');if(cls)d.className=cls;d.textContent=args.map(a=>{if(typeof a==='object'&&a!==null){try{return JSON.stringify(a,null,2);}catch{return String(a);}}return String(a);}).join(' ');out.appendChild(d);};
console.log=(...a)=>write('',a);console.warn=(...a)=>write('warn',a);console.error=(...a)=>write('err',a);
window.addEventListener('error',e=>write('err',['Error: '+e.message]));
window.addEventListener('unhandledrejection',e=>write('err',['Promise Error: '+(e.reason?.message||e.reason)]));
try{${safeCode}}catch(e){write('err',['Error: '+e.message]);}
</script></body></html>`;
  }

  /* 6. PURE-JS PKZIP WRITER (STORE method, zero dependencies) */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBytes(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = enc.encode(String(f.name || 'file.txt').replace(/^\/+/, ''));
      const dataBytes = enc.encode(String(f.content || ''));
      const crc = crc32(dataBytes);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);

      parts.push(local, dataBytes);
      central.push(cd);
      offset += local.length + dataBytes.length;
    }

    let cdSize = 0;
    for (const c of central) cdSize += c.length;
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    const total = new Uint8Array(offset + cdSize + 22);
    let pos = 0;
    for (const p of parts) { total.set(p, pos); pos += p.length; }
    for (const c of central) { total.set(c, pos); pos += c.length; }
    total.set(eocd, pos);
    return total;
  }

  function buildZipBlob(files) {
    return new Blob([buildZipBytes(files)], { type: 'application/zip' });
  }

  const api = {
    version: '1.0.0',
    createHistory,
    smartFormat,
    computeDiff,
    highlightCode,
    buildJsPreviewDoc,
    buildZipBytes,
    buildZipBlob,
    escapeHtml
  };

  root.ConstructUIdeTools = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
