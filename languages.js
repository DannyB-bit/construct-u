/* Construct U — Universal Language Registry & Plugin Port (window.ConstructULangs) */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'cu-studio-lang-plugins';

  const BUILTIN_LANGUAGES = [
    // Core Web & Antigravity Explorer logo-matched languages
    { id: 'js',      name: 'Node.js / JS',  label: 'NODE',  color: '#e5b94c', ext: ['.js','.mjs','.cjs'], aliases: ['javascript','js','node','nodejs','es6'], runner: 'js', comment: '//', priority: 4, tier: 'core', starter: "// Node.js / JavaScript\nconsole.log('Construct U online');\n" },
    { id: 'react',   name: 'React',         label: 'REACT', color: '#61dafb', ext: ['.tsx','.jsx'], aliases: ['react','reactjs','jsx','tsx'], runner: 'none', comment: '//', priority: 3, tier: 'core', starter: "// React Component\nexport default function App() {\n  return <main><h1>Construct U</h1></main>;\n}\n" },
    { id: 'ts',      name: 'TypeScript',    label: 'TS',    color: '#3b9ae1', ext: ['.ts','.mts','.cts'], aliases: ['typescript'], runner: 'none', comment: '//', priority: 7, tier: 'core', starter: "// TypeScript\nexport function greet(name: string): string {\n  return `Hello, ${name}`;\n}\n" },
    { id: 'html',    name: 'HTML',          label: '<>',    color: '#e07b53', ext: ['.html','.htm','.xhtml'], aliases: ['html5'], runner: 'html', comment: '<!--', priority: 18, tier: 'web', starter: '<!DOCTYPE html>\n<html>\n<body>\n  <h2>Construct U</h2>\n</body>\n</html>\n' },
    { id: 'css',     name: 'CSS',           label: '{}',    color: '#56a8d6', ext: ['.css'], aliases: ['css3'], runner: 'none', comment: '/*', priority: 19, tier: 'web', starter: ':root {\n  --bg: #020102;\n  --fg: #f7f7f7;\n}\n' },
    { id: 'scss',    name: 'SCSS / Sass',   label: 'SASS',  color: '#d978a8', ext: ['.scss','.sass'], aliases: ['sass'], runner: 'none', comment: '//' },
    { id: 'less',    name: 'Less',          label: 'LESS',  color: '#6ca0d6', ext: ['.less'], aliases: [], runner: 'none', comment: '/*' },
    { id: 'vue',     name: 'Vue',           label: 'VUE',   color: '#42d392', ext: ['.vue'], aliases: ['vuejs'], runner: 'html', comment: '<!--' },
    { id: 'svelte',  name: 'Svelte',        label: 'SVT',   color: '#ff6a3d', ext: ['.svelte'], aliases: [], runner: 'html', comment: '<!--' },
    { id: 'astro',   name: 'Astro',         label: 'AST',   color: '#ff7e47', ext: ['.astro'], aliases: [], runner: 'html', comment: '<!--' },
    { id: 'wasm',    name: 'WebAssembly',   label: 'WASM',  color: '#9b7ef0', ext: ['.wat','.wast','.wasm'], aliases: ['wat','webassembly'], runner: 'none', comment: ';;' },
    { id: 'svg',     name: 'SVG / XML',     label: 'XML',   color: '#e08b5a', ext: ['.svg','.xml','.xsd','.xsl','.plist'], aliases: ['xml','xhtml','svg'], runner: 'html', comment: '<!--' },
    { id: 'graphql', name: 'GraphQL',       label: 'GQL',   color: '#e56bb3', ext: ['.graphql','.gql'], aliases: ['gql'], runner: 'none', comment: '#' },
    // Scripting & General
    { id: 'py',      name: 'Python',        label: 'PY',    color: '#35cbb4', ext: ['.py','.pyw','.pyi','.pyx','.ipynb'], aliases: ['python','python3','py3'], runner: 'none', comment: '#', priority: 99, tier: 'least-used', starter: '# Python (fallback / least-used)\nprint("Construct U // Python")\n' },
    { id: 'rb',      name: 'Ruby',          label: 'RB',    color: '#e05f68', ext: ['.rb','.erb','.rake','.gemspec'], filenames: ['Gemfile','Rakefile'], aliases: ['ruby'], runner: 'none', comment: '#', priority: 68, tier: 'scripting' },
    { id: 'php',     name: 'PHP',           label: 'PHP',   color: '#929be6', ext: ['.php','.phtml','.php8'], aliases: ['php'], runner: 'none', comment: '//', priority: 30, tier: 'web', starter: '<?php\ndeclare(strict_types=1);\n\necho "Construct U // PHP ready\\n";\n' },
    { id: 'perl',    name: 'Perl',          label: 'PL',    color: '#6bb8d6', ext: ['.pl','.pm','.t'], aliases: ['perl'], runner: 'none', comment: '#', priority: 65, tier: 'scripting' },
    { id: 'lua',     name: 'Lua',           label: 'LUA',   color: '#6b95e8', ext: ['.lua','.luau'], aliases: ['luau'], runner: 'none', comment: '--', priority: 35, tier: 'scripting', starter: '-- Lua\nprint("Construct U // Lua")\n' },
    { id: 'r',       name: 'R',             label: 'R',     color: '#5fa3e0', ext: ['.r','.rmd','.rdata'], aliases: ['rlang'], runner: 'none', comment: '#' },
    { id: 'julia',   name: 'Julia',         label: 'JL',    color: '#a87fe8', ext: ['.jl'], aliases: ['julia'], runner: 'none', comment: '#' },
    { id: 'tcl',     name: 'Tcl',           label: 'TCL',   color: '#e0895c', ext: ['.tcl'], aliases: [], runner: 'none', comment: '#' },
    // Systems & Compiled
    { id: 'c',       name: 'C',             label: 'C',     color: '#7499e6', ext: ['.c','.h'], aliases: ['clang'], runner: 'none', comment: '//', priority: 5, tier: 'core', starter: '#include <stdio.h>\n\nint main(void) {\n  puts("Construct U // C ready");\n  return 0;\n}\n' },
    { id: 'cpp',     name: 'C++',           label: 'C++',   color: '#639ee6', ext: ['.cpp','.cc','.cxx','.hpp','.hh','.hxx','.ino'], aliases: ['c++','cxx','arduino'], runner: 'none', comment: '//', priority: 2, tier: 'core', starter: '#include <iostream>\n\nint main() {\n  std::cout << "Construct U // C++ ready\\n";\n  return 0;\n}\n' },
    { id: 'cs',      name: 'C#',            label: 'C#',    color: '#9e7ce8', ext: ['.cs','.csx'], aliases: ['csharp','c#','dotnet'], runner: 'none', comment: '//', priority: 9, tier: 'core', starter: 'using System;\n\nConsole.WriteLine("Construct U // C# ready");\n' },
    { id: 'rs',      name: 'Rust',          label: 'RS',    color: '#e06c4e', ext: ['.rs'], aliases: ['rust'], runner: 'none', comment: '//', priority: 1, tier: 'core', starter: 'fn main() {\n    println!("Construct U // Rust ready");\n}\n' },
    { id: 'go',      name: 'Go',            label: 'GO',    color: '#4dd0e1', ext: ['.go'], filenames: ['go.mod','go.sum'], aliases: ['golang'], runner: 'none', comment: '//', priority: 6, tier: 'core', starter: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Construct U // Go ready")\n}\n' },
    { id: 'zig',     name: 'Zig',           label: 'ZIG',   color: '#f2a64b', ext: ['.zig','.zon'], aliases: ['ziglang'], runner: 'none', comment: '//', priority: 8, tier: 'systems' },
    { id: 'blood',   name: 'Blood',         label: 'BLD',   color: '#dc2626', ext: ['.blood'], aliases: ['bloodlang','blood-lang'], runner: 'bridge', comment: '//', priority: 9, tier: 'systems', starter: 'pub fn main() -> () needs { std.sys.Stdio } {\n    std.sys.Stdio.write_out("Construct U // Blood v0.0.27 ready\\n")?\n}\n\ntest "basic arithmetic" {\n    assert 2 + 2 == 4\n}\n' },
    { id: 'odin',    name: 'Odin',          label: 'ODIN',  color: '#5ca7e8', ext: ['.odin'], aliases: [], runner: 'none', comment: '//' },
    { id: 'nim',     name: 'Nim',           label: 'NIM',   color: '#e8c55a', ext: ['.nim','.nims'], aliases: [], runner: 'none', comment: '#' },
    { id: 'd',       name: 'D',             label: 'D',     color: '#e06767', ext: ['.d','.di'], aliases: ['dlang'], runner: 'none', comment: '//' },
    { id: 'v',       name: 'V',             label: 'V',     color: '#72a8e8', ext: ['.v','.vsh'], aliases: ['vlang'], runner: 'none', comment: '//' },
    { id: 'asm',     name: 'Assembly',      label: 'ASM',   color: '#a3b3c4', ext: ['.asm','.s','.nasm','.inc'], aliases: ['nasm','x86','arm64','s'], runner: 'none', comment: ';', priority: 13, tier: 'systems', starter: '; x86-64 / ARM64 Assembly\nsection .text\nglobal _start\n_start:\n    ret\n' },
    { id: 'fortran', name: 'Fortran',       label: 'F90',   color: '#9d82e6', ext: ['.f','.f90','.f95','.f03','.f08'], aliases: ['f90','f95'], runner: 'none', comment: '!', priority: 25, tier: 'systems', starter: 'program main\n  print *, "Construct U // Fortran"\nend program main\n' },
    { id: 'cobol',   name: 'COBOL',         label: 'CBL',   color: '#6ca0d6', ext: ['.cob','.cbl','.cpy'], aliases: [], runner: 'none', comment: '*>', priority: 60, tier: 'legacy' },
    { id: 'basic',   name: 'BASIC / VB',    label: 'BAS',   color: '#68aee6', ext: ['.bas','.vb','.vbs'], aliases: ['vb','visualbasic','qbasic','vbnet'], runner: 'none', comment: "'", priority: 70, tier: 'legacy', starter: "' BASIC / Visual Basic\nPRINT \"Construct U\"\n" },
    { id: 'ada',     name: 'Ada',           label: 'ADA',   color: '#52b8a8', ext: ['.ada','.adb','.ads'], aliases: [], runner: 'none', comment: '--' },
    { id: 'pascal',  name: 'Pascal / Delphi', label: 'PAS', color: '#58b3d6', ext: ['.pas','.pp','.dpr'], aliases: ['delphi'], runner: 'none', comment: '//', priority: 26, tier: 'legacy', starter: 'program ConstructU;\nbegin\n  WriteLn(\'Construct U // Pascal\');\nend.\n' },
    { id: 'mojo',    name: 'Mojo',          label: 'MOJO',  color: '#ff7d47', ext: ['.mojo','.🔥'], aliases: [], runner: 'none', comment: '#' },
    // JVM & Mobile
    { id: 'java',    name: 'Java',          label: 'JAVA',  color: '#e88b5a', ext: ['.java','.jav'], aliases: [], runner: 'none', comment: '//', priority: 10, tier: 'core', starter: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Construct U // Java ready");\n  }\n}\n' },
    { id: 'kt',      name: 'Kotlin',        label: 'KT',    color: '#a47ef0', ext: ['.kt','.kts'], aliases: ['kotlin'], runner: 'none', comment: '//', priority: 12, tier: 'jvm', starter: 'fun main() {\n    println("Construct U // Kotlin ready")\n}\n' },
    { id: 'scala',   name: 'Scala',         label: 'SCALA', color: '#e66363', ext: ['.scala','.sc','.sbt'], aliases: [], runner: 'none', comment: '//' },
    { id: 'groovy',  name: 'Groovy',        label: 'GRV',   color: '#6eb5d6', ext: ['.groovy','.gradle'], filenames: ['Jenkinsfile'], aliases: ['gradle'], runner: 'none', comment: '//' },
    { id: 'swift',   name: 'Swift',         label: 'SWF',   color: '#f27850', ext: ['.swift'], aliases: [], runner: 'none', comment: '//', priority: 11, tier: 'systems', starter: 'import Foundation\nprint("Construct U // Swift ready")\n' },
    { id: 'objc',    name: 'Objective-C',   label: 'OBJC',  color: '#6da1e6', ext: ['.m','.mm'], aliases: ['objective-c','obj-c'], runner: 'none', comment: '//' },
    { id: 'dart',    name: 'Dart / Flutter', label: 'DART', color: '#39bce8', ext: ['.dart'], aliases: ['flutter'], runner: 'none', comment: '//' },
    // Functional & Logic
    { id: 'hs',      name: 'Haskell',       label: 'HS',    color: '#9b82e6', ext: ['.hs','.lhs'], aliases: ['haskell'], runner: 'none', comment: '--' },
    { id: 'ocaml',   name: 'OCaml',         label: 'ML',    color: '#f09b4a', ext: ['.ml','.mli'], aliases: ['ml'], runner: 'none', comment: '(*' },
    { id: 'fs',      name: 'F#',            label: 'F#',    color: '#5caee8', ext: ['.fs','.fsi','.fsx'], aliases: ['fsharp','f#'], runner: 'none', comment: '//' },
    { id: 'elixir',  name: 'Elixir',        label: 'EX',    color: '#a87fe8', ext: ['.ex','.exs'], aliases: ['ex'], runner: 'none', comment: '#' },
    { id: 'erlang',  name: 'Erlang',        label: 'ERL',   color: '#e0637a', ext: ['.erl','.hrl'], aliases: ['erl'], runner: 'none', comment: '%' },
    { id: 'clojure', name: 'Clojure',       label: 'CLJ',   color: '#6ec47e', ext: ['.clj','.cljs','.cljc','.edn'], aliases: ['clj','cljs'], runner: 'none', comment: ';' },
    { id: 'lisp',    name: 'Lisp / Scheme', label: 'LISP',  color: '#d98cc4', ext: ['.lisp','.lsp','.cl','.scm','.rkt','.el'], aliases: ['scheme','racket','elisp'], runner: 'none', comment: ';' },
    { id: 'prolog',  name: 'Prolog',        label: 'PRO',   color: '#e07b63', ext: ['.pro','.plg'], aliases: [], runner: 'none', comment: '%' },
    { id: 'gleam',   name: 'Gleam',         label: 'GLM',   color: '#ffaff3', ext: ['.gleam'], aliases: [], runner: 'none', comment: '//' },
    { id: 'lean',    name: 'Lean / Coq',    label: 'LEAN',  color: '#7aa7e8', ext: ['.lean','.coq'], aliases: ['coq'], runner: 'none', comment: '--' },
    // Blockchain, Smart Contracts & ZK
    { id: 'sol',     name: 'Solidity',      label: 'SOL',   color: '#8aa4c8', ext: ['.sol'], aliases: ['solidity'], runner: 'none', comment: '//' },
    { id: 'vyper',   name: 'Vyper',         label: 'VY',    color: '#6ec4c4', ext: ['.vy'], aliases: [], runner: 'none', comment: '#' },
    { id: 'move',    name: 'Move',          label: 'MOVE',  color: '#5ec9e8', ext: ['.move'], aliases: ['aptos','sui'], runner: 'none', comment: '//' },
    { id: 'cairo',   name: 'Cairo',         label: 'CAIRO', color: '#f07c56', ext: ['.cairo'], aliases: ['starknet'], runner: 'none', comment: '//' },
    { id: 'circom',  name: 'Circom / ZK',   label: 'ZK',    color: '#c084fc', ext: ['.circom','.noir','.nr'], aliases: ['noir'], runner: 'none', comment: '//' },
    // GPU Shaders & Hardware HDL
    { id: 'glsl',    name: 'GLSL / HLSL',   label: 'SHDR',  color: '#5cd6c8', ext: ['.glsl','.vert','.frag','.comp','.hlsl','.wgsl','.metal','.cu','.cuh'], aliases: ['hlsl','wgsl','cuda','metal'], runner: 'none', comment: '//' },
    { id: 'verilog', name: 'Verilog / VHDL', label: 'HDL',  color: '#74d19c', ext: ['.sv','.svh','.vhd','.vhdl'], aliases: ['systemverilog','vhdl'], runner: 'none', comment: '//' },
    // Shell, Automation & DevOps
    { id: 'sh',      name: 'Shell / Bash',  label: 'SH',    color: '#5fd38d', ext: ['.sh','.bash','.zsh','.fish','.ksh'], filenames: ['.bashrc','.zshrc','.profile'], aliases: ['bash','shell','zsh','console'], runner: 'none', comment: '#' },
    { id: 'ps1',     name: 'PowerShell',    label: 'PS1',   color: '#58a6ff', ext: ['.ps1','.psm1','.psd1'], aliases: ['powershell','pwsh'], runner: 'none', comment: '#' },
    { id: 'bat',     name: 'Batch / CMD',   label: 'BAT',   color: '#9db5a3', ext: ['.bat','.cmd'], aliases: ['cmd','batch'], runner: 'none', comment: 'REM' },
    { id: 'docker',  name: 'Dockerfile',    label: 'DKR',   color: '#4ea8e8', ext: ['.dockerfile'], filenames: ['Dockerfile','Containerfile'], aliases: ['dockerfile'], runner: 'none', comment: '#' },
    { id: 'make',    name: 'Make / CMake',  label: 'MK',    color: '#c7a47e', ext: ['.mk','.cmake'], filenames: ['Makefile','makefile','CMakeLists.txt'], aliases: ['makefile','cmake'], runner: 'none', comment: '#' },
    { id: 'tf',      name: 'Terraform / HCL', label: 'HCL', color: '#a07ef0', ext: ['.tf','.tfvars','.hcl'], aliases: ['terraform','hcl'], runner: 'none', comment: '#' },
    { id: 'nix',     name: 'Nix',           label: 'NIX',   color: '#7ebae4', ext: ['.nix'], aliases: [], runner: 'none', comment: '#' },
    { id: 'nginx',   name: 'Nginx / Conf',  label: 'CONF',  color: '#52c47e', ext: ['.conf','.cfg','.ini','.env'], filenames: ['.env','.gitignore','.editorconfig','.dockerignore'], aliases: ['ini','dotenv','env','conf'], runner: 'none', comment: '#' },
    // Data, Query, Config & Docs
    { id: 'sql',     name: 'SQL',           label: 'SQL',   color: '#b786e8', ext: ['.sql','.psql','.mysql','.sqlite'], aliases: ['postgres','postgresql','mysql','sqlite','tsql'], runner: 'none', comment: '--', priority: 14, tier: 'core', starter: '-- SQL Query\nSELECT id, name\nFROM projects\nORDER BY id DESC\nLIMIT 25;\n' },
    { id: 'prisma',  name: 'Prisma / Proto', label: 'SCHM', color: '#6dd6e0', ext: ['.prisma','.proto','.thrift'], aliases: ['protobuf','proto'], runner: 'none', comment: '//' },
    { id: 'json',    name: 'JSON / JSONL',  label: '{}',    color: '#d9b25f', ext: ['.json','.jsonc','.json5','.jsonl','.geojson','.map'], aliases: ['jsonc','jsonl'], runner: 'json', comment: '' },
    { id: 'yaml',    name: 'YAML / TOML',   label: 'YML',   color: '#e06c75', ext: ['.yml','.yaml','.toml'], filenames: ['Cargo.toml','pyproject.toml'], aliases: ['yml','toml'], runner: 'none', comment: '#' },
    { id: 'csv',     name: 'CSV / TSV',     label: 'CSV',   color: '#7ec48f', ext: ['.csv','.tsv'], aliases: ['tsv'], runner: 'none', comment: '' },
    { id: 'md',      name: 'Markdown',      label: 'MD',    color: '#9eb2c4', ext: ['.md','.mdx','.markdown'], aliases: ['markdown','mdx'], runner: 'md', comment: '<!--' },
    { id: 'latex',   name: 'LaTeX / TeX',   label: 'TEX',   color: '#58b89b', ext: ['.tex','.bib','.sty','.cls'], aliases: ['tex'], runner: 'none', comment: '%' },
    { id: 'matlab',  name: 'MATLAB / Octave', label: 'MAT', color: '#e69458', ext: ['.mat','.mlx'], aliases: ['octave'], runner: 'none', comment: '%' },
    { id: 'regex',   name: 'RegEx',         label: 'RX',    color: '#e6788e', ext: ['.regex'], aliases: ['regexp'], runner: 'none', comment: '' },
    { id: 'diff',    name: 'Diff / Patch',  label: 'DIFF',  color: '#88c498', ext: ['.diff','.patch'], aliases: ['patch'], runner: 'none', comment: '' },
    { id: 'txt',     name: 'Plain Text',    label: 'TXT',   color: '#9aa5b1', ext: ['.txt','.log'], aliases: ['text','plaintext','plain'], runner: 'none', comment: '' }
  ];

  const BUILTIN_IDS = new Set(BUILTIN_LANGUAGES.map((l) => l.id));
  const listeners = new Set();
  const VALID_RUNNERS = new Set(['none', 'html', 'js', 'json', 'md']);
  let customLanguages = loadCustom();

  function safeStorageGet(k) {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null; }
    catch { return null; }
  }
  function safeStorageSet(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); }
    catch (err) { console.warn('ConstructULangs storage write failed:', err); }
  }

  function loadCustom() {
    try {
      const raw = safeStorageGet(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(normalizeSafe).filter(Boolean) : [];
    } catch (err) {
      console.warn('ConstructULangs failed reading plugins:', err);
      return [];
    }
  }

  function normExt(e) {
    const t = String(e || '').trim().toLowerCase();
    if (!t) return '';
    return t.startsWith('.') ? t : `.${t}`;
  }

  function normalize(input) {
    if (!input || typeof input !== 'object') throw new Error('Language plugin must be an object.');
    const id = String(input.id || '').trim().toLowerCase().replace(/[^a-z0-9_+-]/g, '');
    if (!id) throw new Error('Plugin requires a valid id (letters/digits/-/_/+).');
    const name = String(input.name || id).trim();
    if (!name) throw new Error('Plugin requires a display name.');
    const color = String(input.color || '').trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('Color must be a 6-digit hex like #e5b94c.');
    const extRaw = Array.isArray(input.ext) ? input.ext : String(input.ext || '').split(',');
    const ext = [...new Set(extRaw.map(normExt).filter(Boolean))];
    const aliasRaw = Array.isArray(input.aliases) ? input.aliases : String(input.aliases || '').split(',');
    const aliases = [...new Set(aliasRaw.map((a) => String(a || '').trim().toLowerCase()).filter(Boolean))];
    const fnRaw = Array.isArray(input.filenames) ? input.filenames : String(input.filenames || '').split(',');
    const filenames = [...new Set(fnRaw.map((f) => String(f || '').trim()).filter(Boolean))];
    const runner = VALID_RUNNERS.has(input.runner) ? input.runner : 'none';
    const label = String(input.label || (ext[0] ? ext[0].slice(1) : id)).trim().slice(0, 5).toUpperCase();
    const comment = String(input.comment || '').trim();
    const priority = Number.isFinite(Number(input.priority)) ? Number(input.priority) : 15;
    const tier = String(input.tier || 'plugin');
    const starter = typeof input.starter === 'string' ? input.starter : '';
    return { id, name, label, color: color.toLowerCase(), ext, filenames, aliases, runner, comment, priority, tier, starter, custom: true };
  }

  function normalizeSafe(item) {
    try { return normalize(item); } catch { return null; }
  }

  function emit() {
    listeners.forEach((fn) => {
      try { fn(list()); } catch (err) { console.error('ConstructULangs listener error:', err); }
    });
  }

  function list() {
    const byId = new Map();
    BUILTIN_LANGUAGES.forEach((l) => byId.set(l.id, { ...l, custom: false }));
    customLanguages.forEach((l) => byId.set(l.id, { ...l, custom: true }));
    return Array.from(byId.values())
      .map((l) => ({ ...l, priority: Number.isFinite(l.priority) ? l.priority : 50 }))
      .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  }

  function get(id) {
    const target = String(id || '').toLowerCase();
    return list().find((l) => l.id === target) || null;
  }

  function register(plugin) {
    const norm = normalize(plugin);
    customLanguages = customLanguages.filter((l) => l.id !== norm.id);
    customLanguages.push(norm);
    safeStorageSet(STORAGE_KEY, JSON.stringify(customLanguages));
    emit();
    return norm;
  }

  function registerMany(plugins) {
    if (!Array.isArray(plugins)) throw new Error('Expected an array of language plugins.');
    const added = plugins.map((p) => register(p));
    return added;
  }

  function remove(id) {
    const key = String(id || '').toLowerCase();
    const before = customLanguages.length;
    customLanguages = customLanguages.filter((l) => l.id !== key);
    if (customLanguages.length === before) return false;
    safeStorageSet(STORAGE_KEY, JSON.stringify(customLanguages));
    emit();
    return true;
  }

  function resetCustom() {
    customLanguages = [];
    safeStorageSet(STORAGE_KEY, '[]');
    emit();
  }

  function fallbackFor(token) {
    const clean = String(token || '').replace(/^\./, '').trim();
    const lbl = clean ? clean.slice(0, 5).toUpperCase() : 'TXT';
    return { id: clean.toLowerCase() || 'txt', name: clean ? clean.toUpperCase() : 'Plain Text', label: lbl, color: '#9aa5b1', ext: [], filenames: [], aliases: [], runner: 'none', comment: '', custom: false, fallback: true };
  }

  function resolveByFilename(filename) {
    const raw = String(filename || '').trim();
    if (!raw) return get('txt');
    const base = raw.split(/[\\/]/).pop();
    const lowerBase = base.toLowerCase();
    const all = [...customLanguages.map((l) => ({ ...l, custom: true })).reverse(), ...BUILTIN_LANGUAGES];
    for (const l of all) {
      if ((l.filenames || []).some((fn) => fn.toLowerCase() === lowerBase)) return l;
    }
    const dot = lowerBase.lastIndexOf('.');
    if (dot >= 0) {
      const ext = lowerBase.slice(dot);
      for (const l of all) {
        if ((l.ext || []).includes(ext)) return l;
      }
      return fallbackFor(ext);
    }
    return get('txt');
  }

  function resolveByFence(fence) {
    const q = String(fence || '').trim().toLowerCase();
    if (!q) return get('txt');
    const all = [...customLanguages.map((l) => ({ ...l, custom: true })).reverse(), ...BUILTIN_LANGUAGES];
    for (const l of all) {
      if (l.id === q || (l.aliases || []).includes(q) || (l.ext || []).includes(`.${q}`)) return l;
    }
    return fallbackFor(q);
  }

  function contrastOnDark(hex, bg = '#090c14') {
    const lum = (h) => {
      const c = h.replace('#', '');
      const rgb = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    };
    const [a, b] = [lum(hex), lum(bg)].sort((x, y) => y - x);
    return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
  }

  function exportJson() {
    return JSON.stringify(customLanguages, null, 2);
  }

  function importJson(jsonText) {
    const parsed = JSON.parse(String(jsonText || ''));
    return registerMany(Array.isArray(parsed) ? parsed : [parsed]);
  }

  const api = {
    version: '1.1.0',
    defaultStack: ['rs', 'cpp', 'react', 'js', 'c', 'go', 'ts', 'cs', 'java', 'sql', 'php', 'html', 'css'],
    leastUsed: ['py'],
    builtinCount: BUILTIN_LANGUAGES.length,
    isBuiltin: (id) => BUILTIN_IDS.has(String(id || '').toLowerCase()),
    list, get, register, registerMany, remove, resetCustom,
    resolveByFilename, resolveByFence, contrastOnDark,
    exportJson, importJson,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructULangs = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
