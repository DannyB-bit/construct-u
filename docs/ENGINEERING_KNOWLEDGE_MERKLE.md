# Construct U — Engineering Knowledge Merkle Tree Blueprint

> **Global Merkle Root (`SHA-256`):** `8f5829b58a034f8cc3ac0fdb0e5d377623dcd277ea6bbf5a4e8c29cf9b743685`  
> **Databases:** `77` verified leaves · **`8` domains** · **`21` live APIs** · **`5` offline/local fallbacks**  
> **Integrity Law:** Odd-aware binary SHA-256 fold (`zchain-core` parity). Tampering with **1 byte** of any URL, API endpoint, or trust tier breaks the Global Merkle Root.

## 1. Merkle Tree Architecture

```mermaid
flowchart TD
  ROOT["GLOBAL ROOT<br/>8f5829b58a034f…"]
  ROOT --> code_and_deps["Code & Dependencies<br/>3dfb02a6610f…"]
  ROOT --> debug_and_security["Debug & White-Hat Security<br/>da739826a0fd…"]
  ROOT --> systems_and_ai["Systems & AI Research<br/>4d346c1957ee…"]
  ROOT --> verify_and_offline["Verify & Offline Resilience<br/>69e994b27dc5…"]
  code_and_deps --> languages_specs["Languages & Core Specifications (17)<br/>bcd1418b1cc5…"]
  code_and_deps --> package_registries["Package & Dependency Registries (10)<br/>8c8625e61318…"]
  debug_and_security --> debugging_qa["Debugging, Error Codes & Q&A (12)<br/>69401462d95b…"]
  debug_and_security --> security_whitehat["White-Hat Security, CVEs & Standards (9)<br/>6745b090c904…"]
  systems_and_ai --> systems_cloud_os["OS, Kernel, Networking & Cloud Specs (9)<br/>0a25f218cb78…"]
  systems_and_ai --> ai_ml_inference["AI, ML, Inference & Agent Protocols (10)<br/>2161dd4ce5ad…"]
  verify_and_offline --> testing_benchmarks["Verification, Fuzzing & Profiling (4)<br/>1c3d7cdf51af…"]
  verify_and_offline --> offline_local_fallbacks["Offline / Local & Zero-Internet Fallbacks (6)<br/>3a1511853b91…"]
```

## 2. Deterministic Routing & Escalation Playbooks

| Task / Intent | Primary Live Lookup Order | Fallback Chain |
| :--- | :--- | :--- |
| **Coding & Syntax** | `rust-std` / `cppreference` / `mdn-web` / `typescript-docs` / `python-docs` / `go-docs` | `docs-rs` → `devdocs-io` → `local-lang-rag` |
| **Debugging & Errors** | `rust-error-index` / `stackoverflow` / `github-issues` / `man7-pages` / `sanitizers-wiki` | `gdb-docs` / `lldb-docs` → `duckduckgo` → `iiab-offline` |
| **Dependencies & Versions** | `crates-io` / `npm-registry` / `pypi` / `pkg-go-dev` / `maven-central` / `nuget` | `docs-rs` → `conan-center` / `vcpkg` |
| **White-Hat Security & CVEs** | `osv-dev` / `nvd-cve` / `rustsec` / `ghsa` / `owasp-cheatsheets` / `cwe-mitre` | `sei-cert` → `mitre-attack-def` → `zchain-ledger` |
| **Systems, OS & Protocols** | `kernel-docs` / `rfc-editor` / `docker-docs` / `k8s-docs` / `apple-dev` / `rpi-docs` | `man7-pages` → `freebsd-handbook` |
| **AI, ML & Agent Research** | `huggingface-api` / `arxiv-api` / `openalex` / `semantic-scholar` / `mcp-spec` / `a2a-spec` | `wikipedia` → `duckduckgo` → `iiab-offline` |
| **Offline / Air-Gapped** | `local-brain-sqlite` (FTS5 + H64) → `local-lang-rag` (82 packs) → `iiab-offline` | `local-rustdoc` → `devdocs-io` |

## 3. Domain Subtree Root Manifest

| Group | Domain ID | Label | Leaves | Subtree Merkle Root |
| :--- | :--- | :--- | :---: | :--- |
| Code & Dependencies | `languages_specs` | Languages & Core Specifications | 17 | `bcd1418b1cc5fe87d633d16bc89d4b9c5b87f32047915473e99fd55413b4462b` |
| Code & Dependencies | `package_registries` | Package & Dependency Registries | 10 | `8c8625e61318aa134c82fc4361833b176f7b198d0f61f363a99e35c944bd455b` |
| Debug & White-Hat Security | `debugging_qa` | Debugging, Error Codes & Q&A | 12 | `69401462d95bea912b391b8b1ba98bae12238d049226fefad34c38d7444cf10a` |
| Debug & White-Hat Security | `security_whitehat` | White-Hat Security, CVEs & Standards | 9 | `6745b090c9042a00ff4b7a025dd8f4a89465d931ffce5b6e34bfd9a8a8208a90` |
| Systems & AI Research | `systems_cloud_os` | OS, Kernel, Networking & Cloud Specs | 9 | `0a25f218cb78da50d3455c310565fac33d15f611da7b831c0926a733296511a2` |
| Systems & AI Research | `ai_ml_inference` | AI, ML, Inference & Agent Protocols | 10 | `2161dd4ce5add459701afbb296d6ba9d81941a6f0f5ae94063888e894236dd30` |
| Verify & Offline Resilience | `testing_benchmarks` | Verification, Fuzzing & Profiling | 4 | `1c3d7cdf51af275d8f268014ecd67e7b53f5e9168dd86686c957478d2c69cb91` |
| Verify & Offline Resilience | `offline_local_fallbacks` | Offline / Local & Zero-Internet Fallbacks | 6 | `3a1511853b9188b567a573dc9a12844f85234409255e6b5084ea410f0ddca69b` |

## 4. Complete Verified Leaf Database Registry

### Languages & Core Specifications (`languages_specs` — root `bcd1418b1cc5fe87…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `blood-lang` | Blood Language & Compiler (pre-alpha) | `docs` | `T1-primary` | `https://blood-lang.org/` | `2a2239cf3622…` |
| `cppreference` | cppreference (C & C++) | `docs` | `T1-primary` | `https://en.cppreference.com/w/` | `46baf33e8f7a…` |
| `go-docs` | Go Language & Spec | `docs` | `T1-primary` | `https://go.dev/doc/` | `1ebd6d00e1cd…` |
| `java-se-docs` | Java SE API Docs | `docs` | `T1-primary` | `https://docs.oracle.com/en/java/javase/` | `20387dcfb4a8…` |
| `kotlin-docs` | Kotlin Documentation | `docs` | `T1-primary` | `https://kotlinlang.org/docs/home.html` | `0d83fcd4aae5…` |
| `mdn-web` | MDN Web Docs (JS/HTML/CSS/API) | `live-api` | `T1-primary` | `https://developer.mozilla.org/api/v1/search?q={q}&locale=en-US&size=5` | `94d9a344bd34…` |
| `postgres-docs` | PostgreSQL Documentation | `docs` | `T1-primary` | `https://www.postgresql.org/docs/current/` | `5b538d36006e…` |
| `python-docs` | Python 3 Standard Docs | `docs` | `T1-primary` | `https://docs.python.org/3/` | `8317aeec9d46…` |
| `react-docs` | React Official Docs | `docs` | `T1-primary` | `https://react.dev/reference/react` | `2114553e830c…` |
| `rust-book` | The Rust Programming Language | `docs` | `T1-primary` | `https://doc.rust-lang.org/book/` | `d3e020df1fce…` |
| `rust-ref` | The Rust Reference | `docs` | `T1-primary` | `https://doc.rust-lang.org/reference/` | `c435d8f9a0af…` |
| `rust-std` | Rust Standard Library Docs | `docs` | `T1-primary` | `https://doc.rust-lang.org/std/` | `aa88a7664e3f…` |
| `sqlite-docs` | SQLite Docs & FTS5 | `docs` | `T1-primary` | `https://www.sqlite.org/docs.html` | `40cc26be395c…` |
| `swift-docs` | Swift Documentation | `docs` | `T1-primary` | `https://docs.swift.org/swift-book/` | `191488e45da0…` |
| `typescript-docs` | TypeScript Handbook | `docs` | `T1-primary` | `https://www.typescriptlang.org/docs/` | `cbec648c2a1b…` |
| `wasm-spec` | WebAssembly Specification | `docs` | `T1-primary` | `https://webassembly.github.io/spec/core/` | `1131cb10d30c…` |
| `zig-ref` | Zig Language Reference | `docs` | `T1-primary` | `https://ziglang.org/documentation/master/` | `01cce7b5bf77…` |

### Package & Dependency Registries (`package_registries` — root `8c8625e61318aa13…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `conan-center` | Conan Center (C/C++) | `docs` | `T1-primary` | `https://conan.io/center` | `32342e167833…` |
| `crates-io` | crates.io Registry API | `live-api` | `T1-primary` | `https://crates.io/api/v1/crates?q={q}&per_page=5` | `76357a85dc4d…` |
| `docs-rs` | docs.rs Rust Crate Docs | `docs` | `T1-primary` | `https://docs.rs/` | `dfa8f7f70ad7…` |
| `maven-central` | Maven Central Search API | `live-api` | `T1-primary` | `https://search.maven.org/solrsearch/select?q={q}&rows=5&wt=json` | `87e448bc8fcd…` |
| `npm-registry` | npm Registry Search API | `live-api` | `T1-primary` | `https://registry.npmjs.org/-/v1/search?text={q}&size=5` | `2b803b945b6d…` |
| `nuget` | NuGet Package Index | `live-api` | `T1-primary` | `https://azuresearch-usnc.nuget.org/query?q={q}&take=5` | `dcb3bbf7ebaf…` |
| `pkg-go-dev` | pkg.go.dev Module Index | `docs` | `T1-primary` | `https://pkg.go.dev/` | `94d58f09ed8a…` |
| `pypi` | PyPI JSON API | `live-api` | `T1-primary` | `https://pypi.org/pypi/{q}/json` | `2ed967be35e5…` |
| `rubygems` | RubyGems API | `live-api` | `T1-primary` | `https://rubygems.org/api/v1/search.json?query={q}` | `63f008627d8e…` |
| `vcpkg` | vcpkg Registry (C/C++) | `docs` | `T1-primary` | `https://vcpkg.io/en/packages` | `1137a1190955…` |

### Debugging, Error Codes & Q&A (`debugging_qa` — root `69401462d95bea91…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `arch-wiki` | Arch Linux Wiki | `live-api` | `T2-community` | `https://wiki.archlinux.org/api.php?action=query&list=search&srsearch={q}&format=json` | `9b0ee8ebfbd5…` |
| `chrome-devtools` | Chrome DevTools Docs | `docs` | `T1-primary` | `https://developer.chrome.com/docs/devtools/` | `379d859bc539…` |
| `gdb-docs` | GDB Debugger Manual | `docs` | `T1-primary` | `https://sourceware.org/gdb/documentation/` | `80a72d7cb114…` |
| `github-issues` | GitHub Issues Search API | `live-api` | `T2-community` | `https://api.github.com/search/issues?q={q}&per_page=5` | `ccdf01c83063…` |
| `github-repos` | GitHub Repository Search API | `live-api` | `T2-community` | `https://api.github.com/search/repositories?q={q}&sort=stars&per_page=5` | `b89410a7966e…` |
| `hackernews` | Hacker News (Algolia API) | `live-api` | `T2-community` | `https://hn.algolia.com/api/v1/search?query={q}&hitsPerPage=5` | `465487f0aca5…` |
| `lldb-docs` | LLDB Debugger Manual | `docs` | `T1-primary` | `https://lldb.llvm.org/` | `364c1cb59116…` |
| `man7-pages` | Linux man-pages (man7.org) | `docs` | `T1-primary` | `https://man7.org/linux/man-pages/` | `7f312f844b60…` |
| `rust-error-index` | Rust Compiler Error Index | `docs` | `T1-primary` | `https://doc.rust-lang.org/error_codes/error-index.html` | `f78373d776fc…` |
| `sanitizers-wiki` | ASan / UBSan / TSan Docs | `docs` | `T1-primary` | `https://clang.llvm.org/docs/AddressSanitizer.html` | `3912fdb5c007…` |
| `serverfault` | Server Fault (Infra Q&A API) | `live-api` | `T2-community` | `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=serverfault&q={q}&pagesize=5` | `3a841c707957…` |
| `stackoverflow` | Stack Overflow (StackExchange API) | `live-api` | `T2-community` | `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&q={q}&pagesize=5` | `cd6ec4dcfb00…` |

### White-Hat Security, CVEs & Standards (`security_whitehat` — root `6745b090c9042a00…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `cwe-mitre` | MITRE CWE Weakness Catalog | `docs` | `T1-primary` | `https://cwe.mitre.org/` | `60beb64ec532…` |
| `ghsa` | GitHub Security Advisories | `docs` | `T1-primary` | `https://github.com/advisories` | `c852c3bb13c3…` |
| `mitre-attack-def` | MITRE ATT&CK (Defensive) | `docs` | `T1-primary` | `https://attack.mitre.org/` | `d07fa07c61d1…` |
| `nvd-cve` | NIST NVD CVE 2.0 API | `live-api` | `T1-primary` | `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch={q}&resultsPerPage=5` | `c410201f5e4f…` |
| `osv-dev` | OSV Vulnerability DB API | `live-api` | `T1-primary` | `https://api.osv.dev/v1/query` | `7189386bedd7…` |
| `owasp-cheatsheets` | OWASP Cheat Sheet Series | `docs` | `T1-primary` | `https://cheatsheetseries.owasp.org/` | `7a96f04aac6d…` |
| `owasp-top10` | OWASP Top Ten | `docs` | `T1-primary` | `https://owasp.org/www-project-top-ten/` | `ae55a83859af…` |
| `rustsec` | RustSec Advisory Database | `docs` | `T1-primary` | `https://rustsec.org/` | `b2554cad17d9…` |
| `sei-cert` | SEI CERT Secure Coding | `docs` | `T1-primary` | `https://wiki.sei.cmu.edu/confluence/display/seccode` | `bf4fdda351e6…` |

### OS, Kernel, Networking & Cloud Specs (`systems_cloud_os` — root `0a25f218cb78da50…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `android-dev` | Android Developers | `docs` | `T1-primary` | `https://developer.android.com/docs` | `385246eed6d6…` |
| `apple-dev` | Apple Developer Docs | `docs` | `T1-primary` | `https://developer.apple.com/documentation/` | `79bedc7ef67d…` |
| `docker-docs` | Docker Documentation | `docs` | `T1-primary` | `https://docs.docker.com/` | `66bf1908c9fe…` |
| `freebsd-handbook` | FreeBSD Handbook | `docs` | `T1-primary` | `https://docs.freebsd.org/en/books/handbook/` | `461b2c0f98b5…` |
| `k8s-docs` | Kubernetes Documentation | `docs` | `T1-primary` | `https://kubernetes.io/docs/` | `539a30dc196e…` |
| `kernel-docs` | Linux Kernel Documentation | `docs` | `T1-primary` | `https://docs.kernel.org/` | `2ca21068eb20…` |
| `ms-learn` | Microsoft Learn (.NET/Win32) | `docs` | `T1-primary` | `https://learn.microsoft.com/en-us/docs/` | `94e2793281cd…` |
| `rfc-editor` | IETF RFC Editor | `docs` | `T1-primary` | `https://www.rfc-editor.org/` | `52af36da5748…` |
| `rpi-docs` | Raspberry Pi Documentation | `docs` | `T1-primary` | `https://www.raspberrypi.com/documentation/` | `cc635c660c48…` |

### AI, ML, Inference & Agent Protocols (`ai_ml_inference` — root `2161dd4ce5add459…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `a2a-spec` | Agent2Agent (A2A) Protocol Spec | `docs` | `T1-primary` | `https://a2a-protocol.org/` | `415078f99500…` |
| `arxiv-api` | arXiv Preprint API | `live-api` | `T1-primary` | `https://export.arxiv.org/api/query?search_query=all:{q}&max_results=5` | `4af6a002317c…` |
| `duckduckgo` | DuckDuckGo Instant Answer API | `live-api` | `T2-community` | `https://api.duckduckgo.com/?q={q}&format=json&no_html=1&skip_disambig=1` | `7a024159dac1…` |
| `huggingface-api` | Hugging Face Hub API | `live-api` | `T1-primary` | `https://huggingface.co/api/models?search={q}&limit=5&sort=downloads&direction=-1` | `1f98d8277f16…` |
| `jax-docs` | JAX & Flax Documentation | `docs` | `T1-primary` | `https://jax.readthedocs.io/` | `9167c248ab94…` |
| `mcp-spec` | Model Context Protocol (MCP) Spec | `docs` | `T1-primary` | `https://modelcontextprotocol.io/docs/` | `7323249dc523…` |
| `openalex` | OpenAlex Scholarly Graph API | `live-api` | `T1-primary` | `https://api.openalex.org/works?search={q}&per-page=5` | `71f5e30a7e34…` |
| `pytorch-docs` | PyTorch Documentation | `docs` | `T1-primary` | `https://pytorch.org/docs/stable/` | `b5c8150a004e…` |
| `semantic-scholar` | Semantic Scholar API | `live-api` | `T1-primary` | `https://api.semanticscholar.org/graph/v1/paper/search?query={q}&limit=5&fields=title,year,citationCount,url` | `5cfd475a5dfb…` |
| `wikipedia` | Wikipedia Search API | `live-api` | `T2-community` | `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={q}&srlimit=5&format=json&origin=*` | `5c3ef3c66f3d…` |

### Verification, Fuzzing & Profiling (`testing_benchmarks` — root `1c3d7cdf51af275d…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `flamegraph-perf` | Linux perf & FlameGraph Guide | `docs` | `T1-primary` | `https://www.brendangregg.com/flamegraphs.html` | `97fe19360856…` |
| `googletest` | GoogleTest C++ Framework | `docs` | `T1-primary` | `https://google.github.io/googletest/` | `86cc72099eee…` |
| `oss-fuzz` | OSS-Fuzz & Fuzzing Docs | `docs` | `T1-primary` | `https://google.github.io/oss-fuzz/` | `3aff00c268a4…` |
| `playwright-docs` | Playwright E2E Docs | `docs` | `T1-primary` | `https://playwright.dev/docs/intro` | `85809cff1e80…` |

### Offline / Local & Zero-Internet Fallbacks (`offline_local_fallbacks` — root `3a1511853b9188b5…`)

| ID | Name | Mode | Trust | URL / Query API | Leaf Hash |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `devdocs-io` | DevDocs Unified Docs (Offline PWA) | `docs` | `T1-primary` | `https://devdocs.io/` | `47b9c4926697…` |
| `iiab-offline` | IIAB / Kiwix Offline ZIM Catalog | `offline-local` | `T3-local` | `http://127.0.0.1:8766/iiab/search?q={q}&limit=5` | `b1856b6ce4de…` |
| `local-brain-sqlite` | Construct U Brain SQLite FTS5 + H64 | `offline-local` | `T3-local` | `http://127.0.0.1:8766/brain/search?q={q}&limit=5` | `0b35643e972d…` |
| `local-lang-rag` | Construct U 82-Language Local RAG | `offline-local` | `T3-local` | `local://lang-rag.js` | `ad421e5d798d…` |
| `local-rustdoc` | Local rustup doc (Offline) | `offline-local` | `T3-local` | `local://rustup-doc` | `7594dea1ebaa…` |
| `zchain-ledger` | Construct U ZChain Verified Ledger | `offline-local` | `T3-local` | `http://127.0.0.1:8766/immune/audit` | `0c0cddb60513…` |

## 5. Live Bridge Endpoints & Commands

- **Verify integrity:** `python3 knowledge_merkle.py --verify`
- **Self-test (proofs + tamper rejection + routing):** `python3 knowledge_merkle.py --self-test`
- **Rebuild both artifacts:** `python3 knowledge_merkle.py --build`
- **Bridge HTTP API (`127.0.0.1:8766`):**
  - `GET /knowledge/blueprint` — global Merkle root, domain roots, live integrity status
  - `GET /knowledge/route?q=rust+E0308&limit=6` — route any coding/debug/CVE query to authoritative DBs
  - `GET /knowledge/proof?id=osv-dev` — cryptographic Merkle sibling inclusion proof
  - `POST /knowledge/fetch` `{id, query}` — **SSRF-safe allowlisted read-only query** (strictly restricted to verified `https://` live-API leaves)
- **Construct U Chat Commands & Tool:**
  - `/blueprint` — inspect Merkle root & open this file in the Code IDE
  - `/db <query>` — route any engineering, debugging, or security query through the Merkle tree
  - `<tool name="lookup_db">query</tool>` (autonomous agent routing)

## 6. Security & White-Hat Invariants

- **Zero Arbitrary SSRF:** `POST /knowledge/fetch` only connects to `https://` hostnames present inside `allowlistedApiHosts` after passing `verify_blueprint()`.
- **Fail-Closed Verification:** If `verify_blueprint()` detects a single tampered byte in `engineering-merkle.json`, routing and fetching refuse to execute until restored.
- **20-Watt Sparse Activation:** The catalog stays on disk; only the 3–6 matched database links/results enter the prompt when coding, debugging, or researching.
