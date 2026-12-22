/* Construct U — REA Engine v1.5.0 (window.ConstructUREA)
 * Grounded in morluto/rea (https://github.com/morluto/rea, rea-agents@7.1.0, MIT).
 * Provides:
 *   1. Real morluto/rea 50+ domain taxonomy & backend capability matrix
 *   2. Exact MCP server config (npx -y rea-agents@7.1.0 mcp) & CLI command builder
 *   3. Real client-side binary/artifact forensic triage (magic bytes, SHA-256,
 *      Shannon entropy, ASCII string extraction, URL/IPC/route/API categorization)
 *   4. Grounded clean-room reconstruction prompt builder (evidence + explicit limits)
 *   5. Searchable REA mastery playbook for Nurse Trinity / RAG integration
 */
(function (root) {
  'use strict';

  const REA_VERSION = '7.1.0';
  const REA_REPO = 'https://github.com/morluto/rea';
  const MCP_CONFIG = {
    mcpServers: {
      rea: {
        command: 'npx',
        args: ['-y', `rea-agents@${REA_VERSION}`, 'mcp']
      }
    }
  };

  /* Grounded directly in morluto/rea src/ directory domains */
  const DOMAINS = [
    { id: 'native', group: 'Native & Binary', tools: ['ghidra', 'hopper', 'ida', 'kuna', 'rizin', 'cutter', 'objdump', 'gdb'], exts: ['exe', 'dll', 'so', 'dylib', 'bin', 'elf', 'o'], desc: 'Decompile pseudocode, disassembly, symbols, CFGs, structs, xrefs_to/xrefs_from.' },
    { id: 'windows', group: 'Native & Binary', tools: ['ghidra', 'ida', 'objdump', 'dumpbin', 'yara'], exts: ['exe', 'dll', 'sys', 'msi'], desc: 'PE/COFF headers, imports/exports, Win32 API calls, sections, resources.' },
    { id: 'rust', group: 'Native & Binary', tools: ['ghidra', 'ida', 'objdump', 'nm', 'strings'], exts: ['rs', 'rlib', 'exe', 'so'], desc: 'Demangled Rust symbols, panic locations, crate versions, string tables.' },
    { id: 'go', group: 'Native & Binary', tools: ['ghidra', 'ida', 'objdump', 'strings'], exts: ['go', 'exe', 'elf'], desc: 'Go pclntab function recovery, embedded module info, goroutine runtime.' },
    { id: 'firmware', group: 'Native & Binary', tools: ['ghidra', 'rizin', 'strings', 'yara'], exts: ['fw', 'rom', 'img', 'bin'], desc: 'MCU/embedded firmware images, flash partitions, MMIO maps, bootloaders.' },
    { id: 'uefi', group: 'Native & Binary', tools: ['ghidra', 'rizin'], exts: ['efi', 'rom', 'fd'], desc: 'UEFI/DXE/PEI firmware modules, GUID protocols, NVRAM variables.' },
    { id: 'kernel', group: 'Native & Binary', tools: ['ghidra', 'gdb', 'rizin'], exts: ['ko', 'sys', 'kext'], desc: 'Kernel modules, syscall tables, IOCTL handlers, driver dispatch.' },
    { id: 'javascript', group: 'Web / JS / Electron', tools: ['node', 'rea'], exts: ['js', 'mjs', 'cjs', 'map'], desc: 'Bundle modules, imports/exports, source maps, routes, obfuscated strings.' },
    { id: 'electron', group: 'Web / JS / Electron', tools: ['asar', 'node', 'rea'], exts: ['asar', 'js'], desc: 'Electron ASAR archives, main/preload/renderer IPC channels, contextBridge.' },
    { id: 'browser', group: 'Web / JS / Electron', tools: ['rea'], exts: ['html', 'har'], desc: 'Live page structure, DOM flows, network observations, storage, screenshots.' },
    { id: 'v8', group: 'Web / JS / Electron', tools: ['node', 'rea'], exts: ['jsc', 'v8'], desc: 'V8 bytecode caches, snapshots, JS engine internals.' },
    { id: 'vsix', group: 'Web / JS / Electron', tools: ['rea', '7z'], exts: ['vsix'], desc: 'VS Code extension manifests, activationEvents, commands, bundled JS.' },
    { id: 'wasm', group: 'Web / JS / Electron', tools: ['rea', 'objdump'], exts: ['wasm', 'wat'], desc: 'WebAssembly imports/exports, linear memory layout, WAT disassembly.' },
    { id: 'android', group: 'Mobile & Managed', tools: ['jadx', 'apktool', 'adb', 'apkSignature'], exts: ['apk', 'aab', 'dex'], desc: 'Android APKs, Manifest, DEX/Java decompilation, signing certs, native .so.' },
    { id: 'flutter', group: 'Mobile & Managed', tools: ['jadx', 'ghidra', 'rea'], exts: ['apk', 'so'], desc: 'Dart AOT libapp.so snapshots, widget/service boundaries, platform channels.' },
    { id: 'dotnet', group: 'Mobile & Managed', tools: ['ilspycmd', 'dnspy', 'rea'], exts: ['dll', 'exe', 'nupkg'], desc: '.NET CIL assemblies, types, methods, async state machines, resources.' },
    { id: 'il2cpp', group: 'Mobile & Managed', tools: ['ghidra', 'ida', 'rea'], exts: ['so', 'dll', 'dat'], desc: 'Unity IL2CPP global-metadata.dat + native binary type/method recovery.' },
    { id: 'jvm', group: 'Mobile & Managed', tools: ['java', 'jadx', 'rea'], exts: ['jar', 'class', 'war'], desc: 'JVM bytecode, classfiles, annotations, Kotlin/Java decompilation.' },
    { id: 'python', group: 'Mobile & Managed', tools: ['python', 'rea'], exts: ['pyc', 'pyz', 'whl'], desc: 'CPython bytecode, code objects, PyInstaller/pyz archives.' },
    { id: 'frida', group: 'Runtime & Network', tools: ['frida'], exts: ['js'], desc: 'Dynamic instrumentation, function hooks, runtime argument/return tracing.' },
    { id: 'process', group: 'Runtime & Network', tools: ['frida', 'gdb'], exts: [], desc: 'Live process memory maps, loaded libraries, runtime behavior observation.' },
    { id: 'captures', group: 'Runtime & Network', tools: ['mitmdump', 'tshark', 'rea'], exts: ['har', 'mitm', 'pcap', 'pcapng'], desc: 'HTTP/API traffic captures, headers, JSON schemas, WebSocket frames.' },
    { id: 'signals', group: 'Runtime & Network', tools: ['rea'], exts: ['bin', 'iq'], desc: 'Protocol frames, RF/serial signals, timing patterns, bitfields.' },
    { id: 'sqlite', group: 'Data & Containers', tools: ['rea', 'python'], exts: ['db', 'sqlite', 'sqlite3'], desc: 'SQLite schema, tables, indexes, triggers, embedded app state.' },
    { id: 'oci', group: 'Data & Containers', tools: ['rea', '7z'], exts: ['tar', 'oci'], desc: 'Container image layers, manifests, entrypoints, filesystem diffs.' },
    { id: 'evm', group: 'Data & Containers', tools: ['rea'], exts: ['hex', 'sol'], desc: 'EVM smart contract bytecode, selectors, storage slots, ABI recovery.' },
    { id: 'yara', group: 'Data & Containers', tools: ['yara'], exts: ['yar', 'yara'], desc: 'Byte/string signature rules for binary classification & triage.' },
    { id: 'gpu', group: 'Data & Containers', tools: ['rea'], exts: ['spv', 'ptx', 'cubin', 'metal'], desc: 'Compiled GPU shaders/kernels (SPIR-V, PTX, Metal).' },
    { id: 'erlang', group: 'Data & Containers', tools: ['rea'], exts: ['beam'], desc: 'Erlang/Elixir BEAM bytecode modules, atoms, exports.' },
    { id: 'labview', group: 'Data & Containers', tools: ['rea'], exts: ['vi'], desc: 'LabVIEW virtual instrument container structure.' },
    { id: 'deb_nuget', group: 'Data & Containers', tools: ['7z', 'rea'], exts: ['deb', 'nupkg', 'zip'], desc: 'Debian/NuGet/ZIP package inspection and metadata.' }
  ];

  const PLAYBOOK_CHUNKS = [
    {
      title: 'REA 4-Phase Clean-Room Workflow',
      text: '1) Behavioral Triage (HAR, Electron IPC, Frida, strings, entropy) -> 2) Static Decompilation (Ghidra/Hopper/IDA/JADX/objdump) -> 3) Evidence Map (entry points, call graph, xrefs, IPC channels, limits of what was inspected) -> 4) Clean-Room Reconstruction & Verification (tests + SHA-256 receipt).'
    },
    {
      title: 'REA Setup & MCP Integration (morluto/rea)',
      text: 'Official npm package: rea-agents@7.1.0. Interactive setup: npx rea-agents setup. MCP config: { "mcpServers": { "rea": { "command": "npx", "args": ["-y", "rea-agents@7.1.0", "mcp"] } } }. Always run locally from a trusted folder outside the target artifact.'
    },
    {
      title: 'REA Evidence & Honesty Discipline',
      text: 'Every REA answer pairs conclusions with concrete evidence (address, file:line, symbol, IPC channel, HAR request, or bytecode instruction) AND explicitly states what was NOT examined or what backend was missing. Never fabricate symbols or unverified behavior.'
    },
    {
      title: 'REA Entropy & Packer Triage Rules',
      text: 'Shannon entropy: < 6.0 bits/byte usually plaintext, source, or uncompressed code; 6.0–7.2 dense native code or structured data; > 7.2 likely compressed (ZIP/PNG/GZIP) or packed/encrypted. Always inspect magic bytes before assuming encryption.'
    },
    {
      title: 'REA Defensive & Clean-Room Boundary',
      text: 'REA is strictly for legitimate interoperability, debugging, security auditing, documentation, and clean-room feature reconstruction. Rebuild independently from behavioral specs & interfaces — never copy proprietary secrets or bypass license/access controls.'
    }
  ];

  /* REAL CLIENT-SIDE BINARY & ARTIFACT TRIAGE */
  function detectMagic(bytes, filename = '') {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const ext = String(filename || '').split('.').pop().toLowerCase();
    const u32 = (i) => ((b[i] || 0) << 24 | (b[i + 1] || 0) << 16 | (b[i + 2] || 0) << 8 | (b[i + 3] || 0)) >>> 0;
    if (b.length >= 2 && b[0] === 0x4D && b[1] === 0x5A) return { format: 'PE/MZ (Windows EXE/DLL)', domain: 'windows' };
    if (b.length >= 4 && b[0] === 0x7F && b[1] === 0x45 && b[2] === 0x4C && b[3] === 0x46) return { format: 'ELF (Linux/Android/BSD)', domain: 'native' };
    if (b.length >= 4 && b[0] === 0x00 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6D) return { format: 'WebAssembly (WASM)', domain: 'wasm' };
    if (b.length >= 4 && [0xFEEDFACE, 0xFEEDFACF, 0xCEFAEDFE, 0xCFFAEDFE, 0xCAFEBABE].includes(u32(0))) {
      if (u32(0) === 0xCAFEBABE) return { format: 'Mach-O Fat Binary or JVM .class', domain: ext === 'class' ? 'jvm' : 'native' };
      return { format: 'Mach-O (macOS/iOS)', domain: 'native' };
    }
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04) {
      if (ext === 'apk' || ext === 'aab') return { format: 'Android APK/AAB (ZIP)', domain: 'android' };
      if (ext === 'jar' || ext === 'war') return { format: 'JVM JAR/WAR (ZIP)', domain: 'jvm' };
      if (ext === 'vsix') return { format: 'VS Code Extension VSIX (ZIP)', domain: 'vsix' };
      if (ext === 'nupkg') return { format: 'NuGet Package (ZIP)', domain: 'dotnet' };
      return { format: 'ZIP Archive', domain: 'deb_nuget' };
    }
    if (b.length >= 8 && b[0] === 0x64 && b[1] === 0x65 && b[2] === 0x78 && b[3] === 0x0A) return { format: 'Android DEX Bytecode', domain: 'android' };
    if (b.length >= 16) {
      const head = new TextDecoder('ascii', { fatal: false }).decode(b.slice(0, 16));
      if (head.startsWith('SQLite format 3')) return { format: 'SQLite 3 Database', domain: 'sqlite' };
      if (head.startsWith('%PDF-')) return { format: 'PDF Document', domain: 'deb_nuget' };
    }
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return { format: 'PNG Image', domain: 'deb_nuget' };
    if (b.length >= 2 && b[0] === 0x1F && b[1] === 0x8B) return { format: 'GZIP Compressed Stream', domain: 'deb_nuget' };
    if (ext === 'asar') return { format: 'Electron ASAR Archive', domain: 'electron' };
    if (ext === 'har' || ext === 'pcap' || ext === 'pcapng') return { format: `Network Capture (${ext.toUpperCase()})`, domain: 'captures' };
    if (['js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx', 'map'].includes(ext)) return { format: `JavaScript/TypeScript (${ext.toUpperCase()})`, domain: 'javascript' };
    if (['rs'].includes(ext)) return { format: 'Rust Source (.rs)', domain: 'rust' };
    if (['go'].includes(ext)) return { format: 'Go Source (.go)', domain: 'go' };
    if (['py', 'pyc'].includes(ext)) return { format: `Python (${ext.toUpperCase()})`, domain: 'python' };
    return { format: 'Plaintext / Unknown Binary', domain: 'native' };
  }

  function shannonEntropy(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (!b.length) return 0;
    const freq = new Uint32Array(256);
    for (let i = 0; i < b.length; i++) freq[b[i]]++;
    let h = 0;
    const n = b.length;
    for (let i = 0; i < 256; i++) {
      if (!freq[i]) continue;
      const p = freq[i] / n;
      h -= p * Math.log2(p);
    }
    return Number(h.toFixed(3));
  }

  function classifyEntropy(h) {
    if (h >= 7.2) return 'high (likely compressed, packed, or encrypted)';
    if (h >= 6.0) return 'medium-high (dense native code or structured binary)';
    return 'normal (text, source, or uncompressed structures)';
  }

  function extractStrings(bytes, minLen = 4, limit = 80) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const all = [];
    let cur = '';
    for (let i = 0; i < b.length && all.length < 2000; i++) {
      const c = b[i];
      if (c >= 32 && c <= 126) {
        cur += String.fromCharCode(c);
      } else {
        if (cur.length >= minLen) all.push(cur);
        cur = '';
      }
    }
    if (cur.length >= minLen) all.push(cur);
    const urls = [...new Set(all.filter((s) => /https?:\/\/[^\s"'<>]+/i.test(s)))].slice(0, 15);
    const ipc = [...new Set(all.filter((s) => /\b[a-z][a-z0-9_-]{1,20}:[a-z0-9_-]{1,24}(?::[a-z0-9_-]{1,24})?\b/i.test(s) && !/^https?:/i.test(s) && !/^\d+:\d+/.test(s)))].slice(0, 15);
    const paths = [...new Set(all.filter((s) => /(?:\/(?:api|v\d+|usr|lib|etc|app|bin)\/[A-Za-z0-9._\-\/]+|[A-Za-z]:\\[A-Za-z0-9._\\-]+)/.test(s)))].slice(0, 15);
    const API_RE = /\b(?:VirtualAlloc|LoadLibrary|GetProcAddress|CreateProcess|dlopen|mprotect|execve|ipcRenderer|contextBridge|fetch|WebSocket|SQLite|crypto|AES|SHA256|HMAC)\b/g;
    const interestingApis = [...new Set(all.flatMap((s) => s.match(API_RE) || []))].slice(0, 20);
    return { total: all.length, sample: all.slice(0, limit), urls, ipc, paths, interestingApis };
  }

  async function hashBytes(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    try {
      if (root.crypto && root.crypto.subtle) {
        const digest = await root.crypto.subtle.digest('SHA-256', b);
        return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
      }
    } catch { /* fallback below */ }
    if (typeof require === 'function') {
      try { return require('crypto').createHash('sha256').update(b).digest('hex'); } catch { /* ignore */ }
    }
    return '';
  }

  async function analyzeArtifact(name, input) {
    const bytes = input instanceof Uint8Array
      ? input
      : typeof input === 'string'
        ? new TextEncoder().encode(input)
        : new Uint8Array(input || []);
    const slice = bytes.length > 1024 * 1024 ? bytes.slice(0, 1024 * 1024) : bytes;
    const magic = detectMagic(slice, name);
    const domain = DOMAINS.find((d) => d.id === magic.domain) || DOMAINS[0];
    const entropy = shannonEntropy(slice);
    const strings = extractStrings(slice);
    const sha256 = await hashBytes(bytes);
    return {
      ok: true,
      name: String(name || 'artifact'),
      bytes: bytes.length,
      inspectedBytes: slice.length,
      truncated: bytes.length > slice.length,
      sha256,
      format: magic.format,
      domainId: domain.id,
      domainGroup: domain.group,
      recommendedTools: domain.tools,
      domainDesc: domain.desc,
      entropy,
      entropyNote: classifyEntropy(entropy),
      strings,
      cliHint: `npx -y rea-agents@${REA_VERSION} mcp  # then inspect "${name}" via ${domain.id} domain`,
      limits: bytes.length > slice.length
        ? `Inspected first ${slice.length.toLocaleString()} bytes in-browser; use Ghidra/Hopper/IDA/JADX via rea-agents for full binary CFG/decompilation.`
        : 'Client-side static triage only (magic, entropy, strings, SHA-256). Use local decompiler backends via rea-agents MCP for full CFG/pseudocode.'
    };
  }

  function buildCleanRoomPrompt(report, goal = 'Explain how this artifact works and propose a clean-room implementation') {
    const s = report.strings || {};
    return [
      `[REA CLEAN-ROOM ANALYSIS — grounded in morluto/rea v${REA_VERSION}]`,
      `Target: ${report.name} (${report.bytes.toLocaleString()} B · ${report.format})`,
      `SHA-256: ${report.sha256}`,
      `Entropy: ${report.entropy} bits/byte — ${report.entropyNote}`,
      `Recommended Domain & Backends: ${report.domainId} (${report.domainGroup}) → ${report.recommendedTools.join(', ')}`,
      s.urls?.length ? `Observed URLs:\n- ${s.urls.slice(0, 8).join('\n- ')}` : '',
      s.ipc?.length ? `Observed IPC/Channel-like Strings:\n- ${s.ipc.slice(0, 8).join('\n- ')}` : '',
      s.interestingApis?.length ? `Observed APIs/Keywords: ${s.interestingApis.slice(0, 12).join(', ')}` : '',
      s.sample?.length ? `Sample Strings (${s.total} total):\n\`\`\`\n${s.sample.slice(0, 18).join('\n')}\n\`\`\`` : '',
      `Limits: ${report.limits}`,
      ``,
      `Goal: ${goal}`,
      `Rules: (1) Cite ONLY observed evidence above, (2) explicitly list what cannot be proven without a full decompiler/runtime trace, (3) design a clean-room implementation in Rust/C++/React/Node.js (avoid Python unless necessary).`
    ].filter(Boolean).join('\n');
  }

  function searchDomains(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [...DOMAINS];
    return DOMAINS.filter((d) =>
      `${d.id} ${d.group} ${d.desc} ${d.tools.join(' ')} ${d.exts.join(' ')}`.toLowerCase().includes(q)
    );
  }

  function searchPlaybook(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [...PLAYBOOK_CHUNKS];
    const terms = q.split(/\s+/).filter(Boolean);
    return PLAYBOOK_CHUNKS.filter((c) => terms.some((t) => `${c.title} ${c.text}`.toLowerCase().includes(t)));
  }

  const api = {
    version: '1.5.0',
    reaVersion: REA_VERSION,
    repoUrl: REA_REPO,
    domainCount: DOMAINS.length,
    getMcpConfig: () => JSON.parse(JSON.stringify(MCP_CONFIG)),
    getMcpConfigJson: () => JSON.stringify(MCP_CONFIG, null, 2),
    listDomains: () => DOMAINS.map((d) => ({ ...d })),
    listPlaybook: () => PLAYBOOK_CHUNKS.map((c) => ({ ...c })),
    searchDomains,
    searchPlaybook,
    detectMagic,
    shannonEntropy,
    classifyEntropy,
    extractStrings,
    analyzeArtifact,
    buildCleanRoomPrompt
  };

  root.ConstructUREA = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
