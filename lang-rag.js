/* Construct U — Per-Language RAG Pack Engine (window.ConstructULangRAG)
 * Dedicated, scoped RAG knowledge packs for all 82 built-in languages + pluggable custom languages.
 * Integrates with ConstructULangs (registry) and ConstructUOR (Trinity BM25 + TF-IDF Cosine + Symbol + RRF k=60).
 */
(function (root) {
  'use strict';

  const STORE_KEY = 'cu-lang-rag-custom-v1';

  /* Deep multi-chunk RAG packs for Tier-1 / Core priority stack */
  const DEEP_PACKS = {
    rs: {
      docsUrl: 'https://doc.rust-lang.org/book/',
      registryUrl: 'https://crates.io/',
      testCmd: 'cargo test',
      lintCmd: 'cargo clippy --all-targets -- -D warnings',
      chunks: [
        { title: 'Ownership & Borrowing', kind: 'idiom', text: 'Prefer borrowing (&T, &mut T) over cloning. Keep lifetimes explicit only when elision fails. Use Cow<str> when returning either borrowed or owned text on hot paths.' },
        { title: 'Error Handling', kind: 'safety', text: 'Return Result<T, E> and propagate with ?. Never call .unwrap()/.expect() in production paths without a proven invariant. Use thiserror for libraries and anyhow for binaries.' },
        { title: 'Performance & Memory', kind: 'perf', text: 'Use Vec::with_capacity when size is known, iterators over index loops for bounds-check elision, &[T] slices instead of &Vec<T>, and cargo build --release with LTO for production.' },
        { title: 'Concurrency & Async', kind: 'concurrency', text: 'Rely on Send/Sync compile-time proofs. Avoid holding std::sync::MutexGuard across .await points; prefer tokio::sync primitives or drop the guard before awaiting.' },
        { title: 'Unsafe & FFI Boundary', kind: 'security', text: 'Isolate unsafe blocks, document every SAFETY invariant, validate raw pointer alignment/nullness, and expose safe wrappers for C/WASM/Android JNI/iOS XCFramework boundaries.' }
      ]
    },
    cpp: {
      docsUrl: 'https://en.cppreference.com/',
      registryUrl: 'https://vcpkg.io/',
      testCmd: 'ctest --output-on-failure',
      lintCmd: 'clang-tidy -checks=* src/*.cpp',
      chunks: [
        { title: 'RAII & Smart Pointers', kind: 'idiom', text: 'Manage all resources via RAII. Default to std::unique_ptr; use std::shared_ptr only for shared ownership and std::span / std::string_view for non-owning views.' },
        { title: 'Memory Safety & UB Prevention', kind: 'safety', text: 'Compile with -Wall -Wextra -Wpedantic and test under -fsanitize=address,undefined. Initialize every variable, avoid dangling string_view/references, and prefer .at() on untrusted indices.' },
        { title: 'Modern C++20 Performance', kind: 'perf', text: 'Use std::move for sink parameters, reserve() on std::vector, constexpr/consteval for compile-time work, and cache-friendly contiguous layouts over pointer-chasing trees.' },
        { title: 'Concurrency & Atomics', kind: 'concurrency', text: 'Use std::jthread (C++20), std::scoped_lock for multi-mutex acquisition without deadlock, and explicit memory_order only when benchmarked.' }
      ]
    },
    react: {
      docsUrl: 'https://react.dev/',
      registryUrl: 'https://www.npmjs.com/',
      testCmd: 'npm test',
      lintCmd: 'npx eslint src --ext .tsx,.jsx',
      chunks: [
        { title: 'Component & State Architecture', kind: 'idiom', text: 'Keep components pure and derive state during render instead of mirroring props in useEffect. Co-locate state near consumers and lift only when siblings must share it.' },
        { title: 'Effects & Cleanup', kind: 'safety', text: 'Use useEffect strictly for synchronizing with external systems (DOM, network, sockets). Always return a cleanup function (AbortController, clearInterval, removeEventListener).' },
        { title: 'Rendering Performance', kind: 'perf', text: 'Use stable unique keys (never array index on mutable lists). Memoize expensive derivations with useMemo/React.memo only after profiling actual re-renders.' },
        { title: 'XSS & Security', kind: 'security', text: 'Never pass untrusted HTML into dangerouslySetInnerHTML without strict sanitization. Validate URLs against javascript: schemes before binding href/src.' }
      ]
    },
    js: {
      docsUrl: 'https://nodejs.org/api/',
      registryUrl: 'https://www.npmjs.com/',
      testCmd: 'node --test',
      lintCmd: 'npx eslint .',
      chunks: [
        { title: 'Async & Event Loop Safety', kind: 'concurrency', text: 'Never block the event loop with sync I/O on servers. Use Promise.allSettled for parallel fan-outs, AbortController for timeouts, and explicit unhandledRejection handling.' },
        { title: 'Security & Injection Defense', kind: 'security', text: 'Avoid eval(), new Function(), shell string interpolation, and unsanitized innerHTML. Use parameterized SQL queries and validate JSON inputs against a schema.' },
        { title: 'Modern ESM & Performance', kind: 'perf', text: 'Prefer ES modules, node: prefix for built-ins, Map/Set for dynamic lookups instead of prototype-pollutable objects, and streaming APIs for large payloads.' }
      ]
    },
    c: {
      docsUrl: 'https://en.cppreference.com/w/c',
      registryUrl: 'https://conan.io/center',
      testCmd: 'ctest --output-on-failure',
      lintCmd: 'clang -Wall -Wextra -Werror -fsanitize=address,undefined',
      chunks: [
        { title: 'Bounds & Buffer Safety', kind: 'security', text: 'Always pass explicit buffer lengths alongside pointers. Use snprintf instead of sprintf, reject negative/overflowing sizes before malloc/calloc, and zero secrets after use.' },
        { title: 'Ownership & Error Codes', kind: 'idiom', text: 'Document who frees every heap allocation. Check every return value from malloc, open, read, and write; use goto cleanup for deterministic single-exit resource release.' },
        { title: 'SIMD & Cache Alignment', kind: 'perf', text: 'Use restrict pointers when buffers do not alias, align hot structs to 64-byte cache lines, and compile with -O3 -fno-strict-aliasing if type-punning is unavoidable.' }
      ]
    },
    go: {
      docsUrl: 'https://go.dev/doc/',
      registryUrl: 'https://pkg.go.dev/',
      testCmd: 'go test -race ./...',
      lintCmd: 'go vet ./...',
      chunks: [
        { title: 'Errors & Wrapping', kind: 'idiom', text: 'Always handle returned errors immediately; wrap context with fmt.Errorf("...: %w", err) and inspect with errors.Is / errors.As. Avoid panic for recoverable conditions.' },
        { title: 'Goroutine & Context Lifecycle', kind: 'concurrency', text: 'Pass context.Context as the first parameter for cancellation and deadlines. Always ensure every goroutine has a clear exit path and run tests with -race.' },
        { title: 'Performance & Slices', kind: 'perf', text: 'Preallocate slices with make([]T, 0, n), reuse buffers with sync.Pool on hot paths, and prefer small focused interfaces defined at the consumer.' }
      ]
    },
    ts: {
      docsUrl: 'https://www.typescriptlang.org/docs/',
      registryUrl: 'https://www.npmjs.com/',
      testCmd: 'npx tsc --noEmit && node --test',
      lintCmd: 'npx eslint . --ext .ts,.mts',
      chunks: [
        { title: 'Strict Type Discipline', kind: 'idiom', text: 'Enable strict: true, noUncheckedIndexedAccess, and exactOptionalPropertyTypes. Prefer unknown + narrowing type guards over any.' },
        { title: 'Discriminated Unions', kind: 'safety', text: 'Model states as tagged unions and assert exhaustiveness with never in switch default branches so missing cases fail at compile time.' }
      ]
    },
    zig: {
      docsUrl: 'https://ziglang.org/documentation/master/',
      registryUrl: 'https://ziglang.org/download/',
      testCmd: 'zig build test',
      lintCmd: 'zig fmt --check .',
      chunks: [
        { title: 'Explicit Allocators & defer', kind: 'idiom', text: 'Pass std.mem.Allocator explicitly to functions that allocate. Pair every allocation with defer/errdefer to prevent leaks on error paths.' },
        { title: 'Zero Hidden Control Flow', kind: 'perf', text: 'Leverage comptime generics and explicit error unions (!T) with zero hidden allocations or exceptions. Use std.testing.allocator in tests to catch leaks.' }
      ]
    },
    cs: {
      docsUrl: 'https://learn.microsoft.com/en-us/dotnet/csharp/',
      registryUrl: 'https://www.nuget.org/',
      testCmd: 'dotnet test',
      lintCmd: 'dotnet format --verify-no-changes',
      chunks: [
        { title: 'Async & Disposal', kind: 'concurrency', text: 'Use async/await end-to-end (avoid .Result/.Wait deadlocks), pass CancellationToken, and wrap IDisposable in using declarations.' },
        { title: 'Zero-Alloc & Security', kind: 'perf', text: 'Use Span<T>/Memory<T> on hot paths, nullable reference types enabled, and parameterized EF/SQL commands exclusively.' }
      ]
    },
    java: {
      docsUrl: 'https://docs.oracle.com/en/java/',
      registryUrl: 'https://central.sonatype.com/',
      testCmd: 'mvn test',
      lintCmd: 'mvn checkstyle:check',
      chunks: [
        { title: 'Modern Java & Safety', kind: 'idiom', text: 'Prefer immutable records, sealed interfaces, try-with-resources, and PreparedStatement / parameterized JPA queries to prevent SQL injection.' },
        { title: 'Concurrency & Crypto', kind: 'security', text: 'Use SecureRandom (never java.util.Random) for tokens, virtual threads (Java 21+) for I/O concurrency, and explicit timeouts on HTTP clients.' }
      ]
    },
    swift: {
      docsUrl: 'https://docs.swift.org/swift-book/',
      registryUrl: 'https://swiftpackageindex.com/',
      testCmd: 'swift test',
      lintCmd: 'swiftlint',
      chunks: [
        { title: 'Structured Concurrency & Safety', kind: 'concurrency', text: 'Use async/await, actors for isolated mutable state, and guard let/if let instead of force-unwrapping (!). Mark UI state @MainActor.' },
        { title: 'Value Semantics', kind: 'idiom', text: 'Default to structs/enums for data models and reserve classes for identity/lifecycle. Watch for retain cycles with [weak self] in escaping closures.' }
      ]
    },
    kt: {
      docsUrl: 'https://kotlinlang.org/docs/home.html',
      registryUrl: 'https://central.sonatype.com/',
      testCmd: './gradlew test',
      lintCmd: './gradlew lint',
      chunks: [
        { title: 'Null Safety & Coroutines', kind: 'concurrency', text: 'Eliminate !! in production; use ?. / ?: / sealed results. Run I/O on Dispatchers.IO inside structured CoroutineScope tied to lifecycle.' },
        { title: 'Android / JVM Robustness', kind: 'idiom', text: 'Use data classes for immutable state, StateFlow/Flow in Compose UIs, and explicit proguard/R8 keep rules for reflection.' }
      ]
    }
  };

  /* Official docs & registry map for the remaining built-in languages (complete 82/82 coverage) */
  const DOCS_MAP = {
    html:    ['https://developer.mozilla.org/en-US/docs/Web/HTML', 'https://www.npmjs.com/', 'Semantic landmarks, accessible ARIA labels, CSP headers, and valid nesting.'],
    css:     ['https://developer.mozilla.org/en-US/docs/Web/CSS', 'https://www.npmjs.com/', 'CSS custom properties, grid/flex layouts, prefers-reduced-motion, WCAG AA contrast >= 4.5:1.'],
    scss:    ['https://sass-lang.com/documentation/', 'https://www.npmjs.com/', 'Use @use/@forward modules instead of deprecated @import; keep nesting <= 3 levels.'],
    less:    ['https://lesscss.org/', 'https://www.npmjs.com/', 'Keep mixins lean and compile to CSS variables for runtime theming.'],
    vue:     ['https://vuejs.org/guide/introduction.html', 'https://www.npmjs.com/', 'Use <script setup>, typed defineProps, and avoid v-html on untrusted strings.'],
    svelte:  ['https://svelte.dev/docs', 'https://www.npmjs.com/', 'Keep reactive derivations pure and sanitize {@html} outputs.'],
    astro:   ['https://docs.astro.build/', 'https://www.npmjs.com/', 'Ship zero JS by default; hydrate only interactive islands with client:* directives.'],
    wasm:    ['https://webassembly.org/docs/', 'https://crates.io/', 'Validate linear memory bounds, prefer wasm32-unknown-unknown with Rust, stream WebAssembly.instantiateStreaming.'],
    svg:     ['https://developer.mozilla.org/en-US/docs/Web/SVG', 'https://www.w3.org/TR/xml/', 'Sanitize inline SVG against script/onload XSS; disable XML external entities (XXE).'],
    graphql: ['https://graphql.org/learn/', 'https://www.npmjs.com/', 'Enforce query depth/cost limits, disable introspection if sensitive, and use DataLoader against N+1.'],
    rb:      ['https://docs.ruby-lang.org/', 'https://rubygems.org/', 'Use frozen_string_literal: true, parameterized ActiveRecord queries, and avoid eval/send on user input.'],
    php:     ['https://www.php.net/docs.php', 'https://packagist.org/', 'Enable declare(strict_types=1), use PDO prepared statements, and htmlspecialchars() on output.'],
    perl:    ['https://perldoc.perl.org/', 'https://metacpan.org/', 'Always use strict and warnings; use three-argument open() with lexical filehandles.'],
    lua:     ['https://www.lua.org/manual/5.4/', 'https://luarocks.org/', 'Always declare locals to avoid global table pollution; sandbox untrusted chunks with empty env.'],
    r:       ['https://cran.r-project.org/manuals.html', 'https://cran.r-project.org/', 'Vectorize operations over row loops, pin versions with renv, and check NA propagation explicitly.'],
    julia:   ['https://docs.julialang.org/', 'https://juliahub.com/', 'Write type-stable functions inside modules (never benchmark globals) and verify with @code_warntype.'],
    tcl:     ['https://www.tcl-lang.org/doc/', 'https://core.tcl-lang.org/', 'Brace expr { ... } expressions to prevent double substitution and improve bytecode speed.'],
    blood:   ['https://blood-lang.org/', 'https://github.com/anomalyco/blood', 'Early pre-alpha (v0.0.27): use pub/priv, capability effects (needs/provide), std.Tape property tests, and blood check + blood lint. Note: std.crypto/TLS are unaudited; do not use in production.'],
    odin:    ['https://odin-lang.org/docs/', 'https://pkg.odin-lang.org/', 'Manage temp allocations with context.temp_allocator and free explicit heap allocations with defer.'],
    nim:     ['https://nim-lang.org/docs/', 'https://nimble.directory/', 'Use ORC memory management, explicit types on public procs, and strict nil/effect checks.'],
    d:       ['https://dlang.org/documentation.html', 'https://code.dlang.org/', 'Annotate functions @safe pure nothrow @nogc where possible and validate array bounds.'],
    v:       ['https://docs.vlang.io/', 'https://vpm.vlang.io/', 'Use Option (?T) and Result (!T) handling explicitly; avoid unchecked unsafe pointer casts.'],
    asm:     ['https://www.felixcloutier.com/x86/', 'https://www.nasm.us/docs.php', 'Preserve callee-saved registers & 16-byte stack alignment; document ABI & calling convention.'],
    fortran: ['https://fortran-lang.org/learn/', 'https://fpm.fortran-lang.org/', 'Always declare implicit none, use intent(in/out/inout), and prefer contiguous column-major access.'],
    cobol:   ['https://www.ibm.com/docs/en/cobol-zos', 'https://gnucobol.sourceforge.io/', 'Validate packed-decimal (COMP-3) ranges and handle FILE STATUS codes on every I/O operation.'],
    basic:   ['https://learn.microsoft.com/en-us/dotnet/visual-basic/', 'https://www.nuget.org/', 'Enable Option Strict On and Option Explicit On; use parameterized DB commands.'],
    ada:     ['https://adaic.org/resources/', 'https://alire.ada.dev/', 'Constrain numeric range types and leverage compile-time preconditions/postconditions (SPARK).'],
    pascal:  ['https://www.freepascal.org/docs.html', 'https://packages.lazarus-ide.org/', 'Enable range/overflow checking during builds and free objects in try..finally blocks.'],
    mojo:    ['https://docs.modular.com/mojo/', 'https://docs.modular.com/', 'Use fn with strict types, SIMD/vectorize hot kernels, and explicit ownership (owned/borrowed).'],
    scala:   ['https://docs.scala-lang.org/', 'https://index.scala-lang.org/', 'Prefer immutable case classes, sealed ADTs, and explicit Future/IO error channels.'],
    groovy:  ['https://groovy-lang.org/documentation.html', 'https://central.sonatype.com/', 'Use @CompileStatic on hot paths and avoid interpolating untrusted strings into shell commands.'],
    objc:    ['https://developer.apple.com/documentation/objectivec', 'https://cocoapods.org/', 'Enable ARC, annotate nullability (_Nonnull/_Nullable), and avoid retain cycles with __weak.'],
    dart:    ['https://dart.dev/guides', 'https://pub.dev/', 'Keep sound null safety enabled, dispose controllers/streams, and use const widgets in Flutter.'],
    hs:      ['https://www.haskell.org/documentation/', 'https://hackage.haskell.org/', 'Make illegal states unrepresentable with ADTs; watch space leaks with strict fields (!).'],
    ocaml:   ['https://ocaml.org/docs', 'https://opam.ocaml.org/', 'Match exhaustively on variants, keep module signatures (.mli) narrow, and favor immutable structures.'],
    fs:      ['https://learn.microsoft.com/en-us/dotnet/fsharp/', 'https://www.nuget.org/', 'Model domains with discriminated unions and Result pipelines; avoid null via Option.'],
    elixir:  ['https://hexdocs.pm/elixir/', 'https://hex.pm/', 'Design supervision trees with "let it crash" isolation and avoid unbounded dynamic atom creation.'],
    erlang:  ['https://www.erlang.org/doc/', 'https://hex.pm/', 'Isolate failure in OTP GenServer supervisors and guard mailbox backpressure.'],
    clojure: ['https://clojure.org/reference/documentation', 'https://clojars.org/', 'Favor pure transforms over persistent collections; isolate mutation in atoms/refs.'],
    lisp:    ['https://www.gnu.org/software/emacs/manual/', 'https://quickdocs.org/', 'Keep macros hygienic, avoid eval on untrusted forms, and preserve tail recursion.'],
    prolog:  ['https://www.swi-prolog.org/pldoc/', 'https://www.swi-prolog.org/pack/list', 'Use cuts (!) carefully to preserve declarativeness and prevent non-terminating left recursion.'],
    gleam:   ['https://gleam.run/documentation/', 'https://hex.pm/', 'Leverage exhaustive case matching and explicit Result values targeting Erlang/JS runtimes.'],
    lean:    ['https://lean-lang.org/documentation/', 'https://reservoir.lean-lang.org/', 'Keep proofs small and lemma-factored; verify zero sorry/axiom placeholders remain.'],
    sol:     ['https://docs.soliditylang.org/', 'https://www.openzeppelin.com/contracts', 'Follow checks-effects-interactions against reentrancy, validate msg.sender/access control, and pin pragma version.'],
    vyper:   ['https://docs.vyperlang.org/', 'https://github.com/vyperlang/vyper', 'Mark external functions @nonreentrant where state mutates and bound dynamic arrays explicitly.'],
    move:    ['https://move-language.github.io/move/', 'https://docs.sui.io/', 'Design linear resource abilities (key/store/drop/copy) strictly to prevent asset duplication.'],
    cairo:   ['https://book.cairo-lang.org/', 'https://scarbs.xyz/', 'Minimize felt/storage steps for STARK prover cost and assert overflow/caller invariants.'],
    circom:  ['https://docs.circom.io/', 'https://www.npmjs.com/', 'Ensure every signal assignment has a matching quadratic constraint (<==) to prevent under-constrained circuits.'],
    glsl:    ['https://www.khronos.org/opengl/wiki/Core_Language_(GLSL)', 'https://www.w3.org/TR/WGSL/', 'Guard divide-by-zero/NaN, avoid divergent branches in fragment loops, and minimize texture fetches.'],
    verilog: ['https://www.chipverify.com/systemverilog/', 'https://github.com/verilator/verilator', 'Use non-blocking (<=) for sequential always_ff, blocking (=) for always_comb, and avoid inferred latches.'],
    sh:      ['https://www.gnu.org/software/bash/manual/', 'https://www.shellcheck.net/', 'Start with set -euo pipefail, quote "$vars", pass ShellCheck, and never eval untrusted strings.'],
    ps1:     ['https://learn.microsoft.com/en-us/powershell/', 'https://www.powershellgallery.com/', 'Check $LASTEXITCODE for native commands, quote paths, and use Verb-Noun approved cmdlets.'],
    bat:     ['https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/windows-commands', 'https://learn.microsoft.com/', 'Quote %VAR% paths, check ERRORLEVEL, and enablelocal delayed expansion only when needed.'],
    docker:  ['https://docs.docker.com/reference/dockerfile/', 'https://hub.docker.com/', 'Use multi-stage minimal builds (alpine/distroless), pin digests, run as non-root USER, and add .dockerignore.'],
    make:    ['https://www.gnu.org/software/make/manual/', 'https://cmake.org/documentation/', 'Use real tabs in Makefile recipes, declare .PHONY targets, and prefer target_include_directories in CMake.'],
    tf:      ['https://developer.hashicorp.com/terraform/docs', 'https://registry.terraform.io/', 'Pin provider versions, store state encrypted remotely, never commit tfstate or secrets.'],
    nix:     ['https://nix.dev/', 'https://search.nixos.org/', 'Pin flake.lock inputs for bit-reproducible builds and avoid impure absolute paths.'],
    nginx:   ['https://nginx.org/en/docs/', 'https://nginx.org/', 'Set TLS 1.2+, HSTS, security headers, client_max_body_size, and validate with nginx -t.'],
    sql:     ['https://www.postgresql.org/docs/', 'https://www.sqlite.org/docs.html', 'Always use parameterized queries (never string concatenation), index WHERE/JOIN keys, and wrap multi-writes in transactions.'],
    prisma:  ['https://www.prisma.io/docs', 'https://protobuf.dev/', 'Review generated migrations before apply and keep protobuf field tags immutable for wire compatibility.'],
    json:    ['https://www.json.org/', 'https://json-schema.org/', 'Validate parsed payloads against explicit schemas; reject trailing commas, duplicate keys, or oversized bodies.'],
    yaml:    ['https://yaml.org/spec/', 'https://toml.io/', 'Quote strings that look like booleans/numbers (yes/no/012) and validate YAML/TOML before deploy.'],
    csv:     ['https://datatracker.ietf.org/doc/html/rfc4180', 'https://www.rfc-editor.org/', 'Quote embedded commas/newlines and neutralize formula-injection prefixes (=,+,-,@) on export.'],
    md:      ['https://spec.commonmark.org/', 'https://commonmark.org/', 'Use one H1, accessible alt text, explicit fenced code languages, and sanitize rendered HTML.'],
    latex:   ['https://www.latex-project.org/help/documentation/', 'https://ctan.org/', 'Escape user text (%,$,_,&,#), compile cleanly without undefined refs, and run --no-shell-escape on untrusted TeX.'],
    matlab:  ['https://www.mathworks.com/help/matlab/', 'https://octave.org/doc/', 'Vectorize matrix ops, preallocate arrays before loops, and verify floating-point conditioning.'],
    regex:   ['https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions', 'https://regex101.com/', 'Prevent ReDoS backtracking on untrusted input by avoiding nested quantifiers like (a+)+.'],
    diff:    ['https://www.gnu.org/software/diffutils/manual/', 'https://git-scm.com/docs/git-apply', 'Always generate unified diffs (-u) with context lines and verify clean apply via git apply --check.'],
    py:      ['https://docs.python.org/3/', 'https://pypi.org/', 'Fallback/least-used in Construct U. Use type hints, virtual environments, pathlib, parameterized SQL, and avoid eval/pickle on untrusted data.'],
    txt:     ['https://en.wikipedia.org/wiki/Plain_text', 'https://www.unicode.org/', 'Store UTF-8 with consistent line endings and avoid embedding secrets in plain logs.']
  };

  /* Extra deep chunks for web, DB, smart-contract/ZK, GPU, HDL & DevOps languages */
  const EXTRA_CHUNKS = {
    sql: [
      { title: 'Indexing & Query Plans', kind: 'perf', text: 'Inspect EXPLAIN ANALYZE on hot queries. Add composite indexes matching WHERE equality columns before range columns; avoid SELECT * and leading-wildcard LIKE on large tables.' },
      { title: 'Transactions & Integrity', kind: 'safety', text: 'Wrap multi-row mutations in explicit transactions with appropriate isolation level. Enforce FOREIGN KEY, NOT NULL, CHECK, and UNIQUE constraints in the schema.' }
    ],
    html: [
      { title: 'Security & CSP', kind: 'security', text: 'Ship strict Content-Security-Policy headers, rel="noopener noreferrer" on target="_blank" links, and sandbox untrusted iframes.' },
      { title: 'Accessibility & Performance', kind: 'idiom', text: 'Use semantic elements (<main>, <nav>, <button>), explicit width/height on images to prevent CLS, and defer/module scripts.' }
    ],
    css: [
      { title: 'Layout & Containment', kind: 'perf', text: 'Animate only transform and opacity for 60fps GPU compositing. Use container queries, clamp() fluid sizing, and CSS grid/flex over layout hacks.' },
      { title: 'Theme & Contrast Discipline', kind: 'safety', text: 'Drive colors through CSS custom properties on :root / [data-theme], honor prefers-reduced-motion, and keep text contrast >= 4.5:1.' }
    ],
    php: [
      { title: 'SQLi & XSS Defense', kind: 'security', text: 'Use PDO with ATTR_EMULATE_PREPARES => false and bound parameters. Escape HTML with htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, "UTF-8").' },
      { title: 'Strict Types & Static Analysis', kind: 'idiom', text: 'Use declare(strict_types=1), PHP 8.2+ typed properties/enums/readonly classes, and run PHPStan/Psalm.' }
    ],
    sol: [
      { title: 'Reentrancy & Access Control', kind: 'security', text: 'Follow Checks-Effects-Interactions, guard state-changing externals with ReentrancyGuard, and enforce explicit role modifiers on privileged functions.' },
      { title: 'Gas & Arithmetic Safety', kind: 'perf', text: 'Solidity >=0.8 checks overflow by default. Pack storage slots, cache storage reads in memory, and use custom errors instead of long revert strings.' }
    ],
    circom: [
      { title: 'Soundness & Constraints', kind: 'security', text: 'Never use <-- without explicit === constraint equations. Check signal ranges (Num2Bits/LessThan) to prevent field wrap-around attacks.' }
    ],
    glsl: [
      { title: 'Numerical & Branch Safety', kind: 'safety', text: 'Clamp denominators/pow bases to avoid NaN/Inf artifacts across GPUs; keep hot fragment shaders branchless using mix/step/smoothstep.' }
    ],
    verilog: [
      { title: 'Synthesis & Timing Hygiene', kind: 'safety', text: 'Drive every output on all branches of always_comb to prevent inferred latches. Synchronize asynchronous clock-domain crossings via 2-FF or async FIFO.' }
    ],
    docker: [
      { title: 'Hardening & Reproducibility', kind: 'security', text: 'Use multi-stage builds, pin base image SHA256 digests, run as non-root USER, avoid baking secrets into ENV/ARG, and keep .dockerignore tight.' }
    ],
    sh: [
      { title: 'Safe Scripting Discipline', kind: 'safety', text: 'Start scripts with set -euo pipefail and IFS=$"\\n\\t". Double-quote every expansion ("$var"), validate inputs, and run ShellCheck.' }
    ],
    ps1: [
      { title: 'Windows Reliability', kind: 'idiom', text: 'Set $ErrorActionPreference = "Stop", check $LASTEXITCODE after native executables, and remember PS 5.1 lacks && / || chaining.' }
    ]
  };

  const TEST_CMDS = {
    rb: ['bundle exec rspec', 'rubocop'],
    php: ['vendor/bin/phpunit', 'vendor/bin/phpstan analyse'],
    perl: ['prove -l t/', 'perl -cw script.pl'],
    lua: ['busted', 'luacheck .'],
    r: ['Rscript -e "testthat::test_local()"', 'Rscript -e "lintr::lint_dir()"'],
    julia: ['julia --project=. -e "using Pkg; Pkg.test()"', 'julia --check-bounds=yes'],
    sol: ['forge test', 'slither .'],
    vyper: ['pytest tests/', 'vyper -f abi contract.vy'],
    move: ['sui move test', 'aptos move test'],
    cairo: ['snforge test', 'scarb build'],
    circom: ['circom circuit.circom --r1cs --wasm', 'npx snarkjs info'],
    docker: ['docker build --no-cache .', 'hadolint Dockerfile'],
    sh: ['bats tests/', 'shellcheck *.sh'],
    ps1: ['Invoke-Pester', 'Invoke-ScriptAnalyzer -Path .'],
    tf: ['terraform validate', 'terraform fmt -check'],
    nix: ['nix flake check', 'nixfmt --check .'],
    sql: ['psql -v ON_ERROR_STOP=1 -f schema.sql', 'sqlfluff lint .'],
    html: ['npx html-validate .', 'npx stylelint "**/*.css"'],
    css: ['npx stylelint "**/*.css"', 'npx prettier --check .'],
    scss: ['npx sass --no-source-map input.scss out.css', 'npx stylelint "**/*.scss"'],
    vue: ['npm test', 'npx vue-tsc --noEmit'],
    svelte: ['npm test', 'npx svelte-check'],
    astro: ['npx astro check', 'npm run build'],
    dart: ['dart test', 'dart analyze'],
    hs: ['cabal test', 'hlint src/'],
    ocaml: ['dune runtest', 'ocamlformat --check'],
    fs: ['dotnet test', 'dotnet format --verify-no-changes'],
    elixir: ['mix test', 'mix credo --strict'],
    erlang: ['rebar3 eunit', 'rebar3 dialyzer'],
    clojure: ['clojure -M:test', 'clj-kondo --lint src'],
    gleam: ['gleam test', 'gleam format --check'],
    lean: ['lake build', 'lake env lean --json'],
    zig: ['zig build test', 'zig fmt --check .'],
    blood: ['blood test', 'blood check', 'blood lint'],
    odin: ['odin test .', 'odin check .'],
    nim: ['nimble test', 'nim check src/main.nim'],
    d: ['dub test', 'dmd -w -de -c source/*.d'],
    v: ['v test .', 'v vet .'],
    scala: ['sbt test', 'scalafmt --checkAll'],
    groovy: ['gradle test', 'gradle check'],
    fortran: ['fpm test', 'gfortran -Wall -Wextra -fcheck=all'],
    ada: ['alr test', 'gnatcheck'],
    pascal: ['fpc -Mobjfpc -Cr -Co program.pas', 'lazbuild'],
    mojo: ['mojo test', 'mojo format --check'],
    verilog: ['verilator --lint-only -Wall top.sv', 'iverilog -g2012 -Wall top.sv'],
    glsl: ['glslangValidator shader.frag', 'naga shader.wgsl'],
    wasm: ['wasm-validate module.wasm', 'wasm-tools validate module.wasm'],
    py: ['pytest', 'ruff check .']
  };

  let customChunks = loadCustomChunks();
  const listeners = new Set();

  function loadCustomChunks() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  }

  function saveCustomChunks() {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(customChunks)); }
    catch (err) { console.warn('ConstructULangRAG save error:', err); }
  }

  function emit() {
    listeners.forEach((fn) => { try { fn(); } catch (err) { console.error('LangRAG listener:', err); } });
  }

  function getRegistry() {
    if (root.ConstructULangs) return root.ConstructULangs;
    if (typeof require === 'function') {
      try { return require('./languages.js'); } catch { return null; }
    }
    return null;
  }

  function getLangMeta(langId) {
    const reg = getRegistry();
    return reg?.get(langId) || { id: langId, name: String(langId).toUpperCase(), ext: [`.${langId}`], aliases: [], tier: 'custom', priority: 50, comment: '//' };
  }

  function buildPack(langId) {
    const id = String(langId || 'rs').toLowerCase();
    const meta = getLangMeta(id);
    const deep = DEEP_PACKS[id];
    const dm = DOCS_MAP[id];
    const docsUrl = deep?.docsUrl || dm?.[0] || `https://en.wikipedia.org/wiki/${encodeURIComponent(meta.name)}`;
    const registryUrl = deep?.registryUrl || dm?.[1] || docsUrl;
    const cmds = TEST_CMDS[id] || [deep?.testCmd || 'Verify with project test suite', deep?.lintCmd || 'Verify with language linter/formatter'];
    const testCmd = deep?.testCmd || cmds[0];
    const lintCmd = deep?.lintCmd || cmds[1];

    const chunks = [];
    // Chunk 1: Official docs & identity metadata
    chunks.push({
      id: `${id}:docs`,
      title: `${meta.name} Official Docs & Spec`,
      kind: 'docs',
      text: `Language: ${meta.name} (id: ${id}, priority #${meta.priority || 50}, tier: ${meta.tier || 'general'}). Extensions: ${(meta.ext || []).join(', ') || id}. Aliases: ${(meta.aliases || []).join(', ') || 'none'}. Docs: ${docsUrl}. Registry: ${registryUrl}. Comment syntax: ${meta.comment || 'none'}.`,
      builtin: true
    });
    // Core deep or baseline idioms/safety chunks
    if (deep) {
      deep.chunks.forEach((c, idx) => chunks.push({ id: `${id}:deep-${idx}`, ...c, builtin: true }));
    } else if (dm?.[2]) {
      chunks.push({ id: `${id}:guide`, title: `${meta.name} Core Idioms & Safety`, kind: 'idiom', text: dm[2], builtin: true });
    }
    if (EXTRA_CHUNKS[id]) {
      EXTRA_CHUNKS[id].forEach((c, idx) => chunks.push({ id: `${id}:extra-${idx}`, ...c, builtin: true }));
    }
    // Chunk: Verification & toolchain commands
    chunks.push({
      id: `${id}:verify`,
      title: `${meta.name} Test & Lint Workflow`,
      kind: 'tooling',
      text: `Test command: ${testCmd}. Lint/check command: ${lintCmd}. Always verify exit code 0, assert edge cases, and keep edits minimal and typed.`,
      builtin: true
    });
    // Chunk: Security & Pre-Op Checklist
    chunks.push({
      id: `${id}:security`,
      title: `${meta.name} Pre-Op Security Checklist`,
      kind: 'security',
      text: `Validate all external inputs for ${meta.name}. Never hardcode API keys/secrets. Prefer parameterized queries, explicit bounds checks, safe error handling, and clean resource disposal.`,
      builtin: true
    });
    // User/agent ingested custom chunks
    (customChunks[id] || []).forEach((c) => chunks.push({ ...c, builtin: false }));

    return { id, name: meta.name, docsUrl, registryUrl, testCmd, lintCmd, priority: meta.priority || 50, tier: meta.tier || 'general', chunks };
  }

  function addChunk(langId, input) {
    const id = String(langId || '').trim().toLowerCase();
    if (!id) throw new Error('Language id is required.');
    const title = String(input?.title || '').trim();
    const text = String(input?.text || '').trim();
    if (!title || !text) throw new Error('RAG chunk requires both title and text.');
    const rec = {
      id: `${id}:c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      kind: String(input?.kind || 'custom').trim(),
      text,
      builtin: false
    };
    if (!customChunks[id]) customChunks[id] = [];
    customChunks[id].push(rec);
    saveCustomChunks();
    emit();
    return rec;
  }

  function removeCustom(langId, chunkId) {
    const id = String(langId || '').toLowerCase();
    if (!customChunks[id]) return false;
    const before = customChunks[id].length;
    customChunks[id] = customChunks[id].filter((c) => c.id !== chunkId);
    if (customChunks[id].length === before) return false;
    saveCustomChunks();
    emit();
    return true;
  }

  function getTrinityFn() {
    if (root.ConstructUOR?.trinitySearch) return root.ConstructUOR.trinitySearch;
    if (typeof require === 'function') {
      try { return require('./or-suite.js').trinitySearch; } catch { return null; }
    }
    return null;
  }

  function query(langId, q, extraDocs = [], limit = 8) {
    const pack = buildPack(langId);
    const docs = [
      ...pack.chunks.map((c) => ({ name: `[RAG:${pack.id}] ${c.title}`, content: c.text, kind: 'rag', ragKind: c.kind, chunkId: c.id, builtin: c.builtin })),
      ...(extraDocs || [])
    ];
    const search = getTrinityFn();
    if (!search) return [];
    return search(q, docs, limit);
  }

  function queryAll(q, extraDocs = [], limit = 10) {
    const reg = getRegistry();
    const allIds = reg ? reg.list().map((l) => l.id) : Object.keys({ ...DEEP_PACKS, ...DOCS_MAP });
    const docs = [];
    allIds.forEach((id) => {
      const p = buildPack(id);
      p.chunks.forEach((c) => docs.push({ name: `[RAG:${id}] ${c.title}`, content: c.text, kind: 'rag', ragKind: c.kind, chunkId: c.id, langId: id }));
    });
    docs.push(...(extraDocs || []));
    const search = getTrinityFn();
    return search ? search(q, docs, limit) : [];
  }

  function exportPack(langId) {
    const id = String(langId || '').toLowerCase();
    return JSON.stringify({ langId: id, customChunks: customChunks[id] || [] }, null, 2);
  }

  function importPack(jsonText) {
    const data = JSON.parse(String(jsonText || ''));
    const id = String(data.langId || '').toLowerCase();
    if (!id || !Array.isArray(data.customChunks)) throw new Error('Pack JSON needs { langId, customChunks: [] }.');
    const added = data.customChunks.map((c) => addChunk(id, c));
    return { langId: id, count: added.length };
  }

  function coverageReport() {
    const reg = getRegistry();
    const ids = reg ? reg.list().map((l) => l.id) : Object.keys({ ...DEEP_PACKS, ...DOCS_MAP });
    let totalChunks = 0;
    const missing = [];
    for (const id of ids) {
      const p = buildPack(id);
      totalChunks += p.chunks.length;
      if (p.chunks.length < 4 || !p.docsUrl.startsWith('https://')) missing.push(id);
    }
    return { languages: ids.length, totalChunks, minChunksPerLang: 4, missing };
  }

  const api = {
    version: '1.1.0',
    getPack: buildPack,
    addChunk,
    removeCustom,
    query,
    queryAll,
    exportPack,
    importPack,
    coverageReport,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };

  root.ConstructULangRAG = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
