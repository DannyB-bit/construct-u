/* Construct U — Curated Ecosystem Blueprints (Monty, Google ADK/OSV/gemma.cpp/LiteRT, Ai2, LLM-from-Scratch) */
(function (global) {
  'use strict';

  const BLUEPRINTS = [
    {
      id: 'monty', tier: 'Tier 1 · Sandbox', lang: 'py', title: 'pydantic/monty — Safe Rust Python VM',
      repo: 'https://github.com/pydantic/monty',
      summary: 'Sub-millisecond deny-by-default Python subset VM written in Rust. Zero host fs/env/network access for untrusted A2A agent snippets.',
      filename: 'monty_sandbox_demo.py',
      code: '# Install: pip install pydantic-monty\n# Construct U route: POST http://127.0.0.1:8766/sandbox/monty\nimport pydantic_monty\n\nvm = pydantic_monty.Monty("x + y * 2", inputs=["x", "y"])\nprint(vm.run(inputs={"x": 4, "y": 5}))  # -> 14\n',
    },
    {
      id: 'osv-scanner', tier: 'Tier 1 · Security', lang: 'sh', title: 'google/osv-scanner — CVE Audit',
      repo: 'https://github.com/google/osv-scanner',
      summary: 'Scans Cargo.lock, package-lock.json, go.mod & requirements.txt for known CVEs. Wired into Construct U /security/osv.',
      filename: 'osv_scan.sh',
      code: '# Windows: winget install Google.OSVScanner\n# macOS:   brew install osv-scanner\n# Go:      go install github.com/google/osv-scanner/cmd/osv-scanner@latest\nosv-scanner scan --format json .\n',
    },
    {
      id: 'adk-go', tier: 'Tier 1 · Agents', lang: 'go', title: 'google/adk-go — Go Agent Toolkit',
      repo: 'https://github.com/google/adk-go',
      summary: 'Fast Go agent framework with memory, tools, and workflows — natural companion to Construct U A2A 0.2.5 endpoints.',
      filename: 'adk_go_starter.go',
      code: '// go get google.golang.org/adk\n// Pair with Construct U A2A Card: http://127.0.0.1:8767/.well-known/agent.json\npackage main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("ADK-Go agent ready -> connect to Construct U /a2a")\n}\n',
    },
    {
      id: 'adk-recipes', tier: 'Tier 1 · Patterns', lang: 'json', title: 'google/adk-recipes — Multi-Agent Patterns',
      repo: 'https://github.com/google/adk-recipes',
      summary: 'Battle-tested Google ADK agent recipes ready to adapt into Construct U Operating Room / A2A peer workflows.',
      filename: 'adk_recipe_manifest.json',
      code: '{\n  "source": "https://github.com/google/adk-recipes",\n  "constructU_a2a_card": "http://127.0.0.1:8767/.well-known/agent.json",\n  "recommended_skills": ["get_state", "propose_transaction", "run_verify", "run_sandbox"]\n}\n',
    },
    {
      id: 'gemma-cpp', tier: 'Tier 1 · Edge C++', lang: 'cpp', title: 'google/gemma.cpp — Local C++ Inference',
      repo: 'https://github.com/google/gemma.cpp',
      summary: 'Lightweight pure C++ inference engine for Gemma models. Great fit for Construct U C++ (#2 priority) & Raspberry Pi 4 edge nodes.',
      filename: 'gemma_cpp_build.sh',
      code: '# Pure C++ Gemma build (run on Linux/Pi 4 or dev machine with CMake)\ngit clone https://github.com/google/gemma.cpp\ncd gemma.cpp\ncmake -B build -DCMAKE_BUILD_TYPE=Release\ncmake --build build -j2\n',
    },
    {
      id: 'litert', tier: 'Tier 1 · Mobile', lang: 'json', title: 'google-ai-edge/LiteRT — On-Device Mobile AI',
      repo: 'https://github.com/google-ai-edge/LiteRT',
      summary: 'Successor to TensorFlow Lite for Android, iOS, and embedded edge accelerators — pairs with Construct U All-OS target matrix.',
      filename: 'litert_targets.json',
      code: '{\n  "runtime": "LiteRT",\n  "targets": ["android-arm64", "ios-arm64", "linux-arm64"],\n  "note": "Export quantized .tflite / LiteRT bundles for mobile deployment"\n}\n',
    },
    {
      id: 'googletest', tier: 'Tier 2 · Verify', lang: 'cpp', title: 'google/googletest — C++ Unit Tests',
      repo: 'https://github.com/google/googletest',
      summary: 'Standard C++ testing harness for verifiable Surgery Loop & run_verify SHA-256 receipts.',
      filename: 'sample_gtest.cpp',
      code: '#include <gtest/gtest.h>\n\nTEST(ConstructU, BasicSanity) {\n  EXPECT_EQ(2 + 2, 4);\n}\n',
    },
    {
      id: 'oss-fuzz', tier: 'Tier 2 · Fuzzing', lang: 'rs', title: 'google/oss-fuzz — Continuous Fuzzing',
      repo: 'https://github.com/google/oss-fuzz',
      summary: 'Automated fuzzing harness concept for hardening Rust (#1) and C++ (#2) parsers before shipping.',
      filename: 'fuzz_target.rs',
      code: '// cargo-fuzz style target for Rust (#1 priority)\npub fn fuzz_parse_packet(data: &[u8]) -> Option<u8> {\n    data.first().copied()\n}\n',
    },
    {
      id: 'allenai-tulu', tier: 'Tier 3 · Remote GPU', lang: 'json', title: 'allenai/Tülu 3 & Molmo — RLVR + 3D Grounding',
      repo: 'https://huggingface.co/allenai',
      summary: 'Open weights & RLVR recipes (pair verifiable exitCode==0 rewards with Colab/Kaggle GPU). Molmo adds 2D/3D pointing for UI QA & 3D Spaces.',
      filename: 'allenai_colab_plan.json',
      code: '{\n  "org": "https://huggingface.co/allenai",\n  "models": ["OLMo", "Molmo (2D/3D grounding)", "Tulu 3 (RLVR)"],\n  "reward_signal": "http://127.0.0.1:8766/verify -> exitCode == 0 && invariantsPassed",\n  "compute": "Google Colab Pro / Kaggle GPU (offload from local 6GB PC)"\n}\n',
    },
    {
      id: 'train-llm', tier: 'Tier 3 · Remote GPU', lang: 'json', title: 'train-llm-from-scratch — Plain PyTorch Track',
      repo: 'https://github.com/FareedKhan-dev/train-llm-from-scratch',
      summary: 'Zero-wrapper PyTorch pipeline: BPE → RoPE/RMSNorm/SwiGLU/GQA/MoE → SFT → DPO/PPO/GRPO. Run on Colab/Kaggle GPU.',
      filename: 'llm_scratch_roadmap.json',
      code: '{\n  "repo": "https://github.com/FareedKhan-dev/train-llm-from-scratch",\n  "stages": ["BPE Tokenizer", "Decoder Block (RoPE/RMSNorm/SwiGLU/GQA)", "Pre-training", "SFT", "DPO / GRPO"],\n  "compute": "Colab Pro / Kaggle GPU"\n}\n',
    },
    {
      id: 'genai-processors', tier: 'Tier 2 · Pipeline', lang: 'py', title: 'google-gemini/genai-processors — Parallel Pipelines',
      repo: 'https://github.com/google-gemini/genai-processors',
      summary: 'Runs many Gemini calls and transforms concurrently as one composable streaming pipeline.',
      filename: 'genai_processors_note.py',
      code: '# Install: pip install genai-processors\n# Repo: https://github.com/google-gemini/genai-processors\n# Use for concurrent streaming multi-step Gemini pipelines.\n',
    },
    {
      id: 'python-genai', tier: 'Tier 2 · SDK', lang: 'py', title: 'googleapis/python-genai — Official Gemini SDK',
      repo: 'https://github.com/googleapis/python-genai',
      summary: 'Official Python SDK for Google Gemini APIs (text, multimodal, structured outputs, function calling).',
      filename: 'gemini_sdk_starter.py',
      code: '# Install: pip install google-genai\nfrom google import genai\n\nclient = genai.Client()  # reads GEMINI_API_KEY from env\nresp = client.models.generate_content(model="gemini-2.5-flash", contents="Hello from Construct U")\nprint(resp.text)\n',
    },
    {
      id: 'jax', tier: 'Tier 3 · Remote GPU', lang: 'py', title: 'jax-ml/jax — High-Speed Array & Autodiff Engine',
      repo: 'https://github.com/jax-ml/jax',
      summary: 'JIT-compiled NumPy + autodiff library behind Google DeepMind research. Run GPU/TPU workloads on Colab or Kaggle.',
      filename: 'jax_colab_starter.py',
      code: '# Run on Colab Pro / Kaggle GPU/TPU: pip install jax[cuda12]\nimport jax\nimport jax.numpy as jnp\n\n@jax.jit\ndef f(x):\n    return jnp.sum(x ** 2)\n\nprint(jax.grad(f)(jnp.array([1.0, 2.0, 3.0])))\n',
    },
    {
      id: 'flax', tier: 'Tier 3 · Remote GPU', lang: 'json', title: 'google/flax — Neural Networks on JAX',
      repo: 'https://github.com/google/flax',
      summary: 'Modern neural network library built on top of JAX (NNX API). Pair with jax-ml/jax on Colab/Kaggle GPU or TPU.',
      filename: 'flax_colab_plan.json',
      code: '{\n  "repo": "https://github.com/google/flax",\n  "install": "pip install flax jax",\n  "compute": "Google Colab Pro / Kaggle GPU/TPU (not local 6GB PC)"\n}\n',
    },
    {
      id: 'sentencepiece', tier: 'Tier 3 · Tokenizer', lang: 'sh', title: 'google/sentencepiece — Subword Tokenizer',
      repo: 'https://github.com/google/sentencepiece',
      summary: 'Unsupervised C++ text tokenizer (BPE / unigram) for training custom LLM vocabularies without pre-tokenization.',
      filename: 'sentencepiece_train.sh',
      code: '# Python wrapper: pip install sentencepiece\n# C++ build: https://github.com/google/sentencepiece\nspm_train --input=corpus.txt --model_prefix=cu_tok --vocab_size=8000 --model_type=bpe\n',
    },
    {
      id: 'google-research', tier: 'Tier 3 · Research', lang: 'json', title: 'google-research — Open Research Code Index',
      repo: 'https://github.com/google-research/google-research',
      summary: 'Monorepo housing source code behind hundreds of Google Research papers. Browse selectively or link into FrontEnd.',
      filename: 'google_research_ref.json',
      code: '{\n  "repo": "https://github.com/google-research/google-research",\n  "tip": "Use sparse checkout for a single paper subfolder instead of cloning the full monorepo"\n}\n',
    },
    {
      id: 'weathernext', tier: 'Tier 3 · Science', lang: 'json', title: 'google-deepmind/weathernext — Weather & Cyclone AI',
      repo: 'https://github.com/google-deepmind/weathernext',
      summary: 'DeepMind probabilistic weather and cyclone forecasting models — great science blueprint for Colab/Kaggle GPU runs.',
      filename: 'weathernext_ref.json',
      code: '{\n  "repo": "https://github.com/google-deepmind/weathernext",\n  "compute": "Google Colab Pro / Kaggle GPU / Cloud TPU"\n}\n',
    },
    {
      id: 'iiab', tier: 'Tier 1 · Offline Pi 4', lang: 'sh', title: 'iiab/iiab — Internet-in-a-Box Offline Library',
      repo: 'https://github.com/iiab/iiab',
      summary: 'Turns a Raspberry Pi 4 into a 100% offline Wi-Fi library (Wikipedia, StackOverflow, DevDocs, Maps, e-books). Plugs directly into Construct U /iiab/status & /iiab/search.',
      filename: 'iiab_pi4_install.sh',
      code: '# Run on Raspberry Pi OS 64-bit (192.168.1.207):\ncurl iiab.io/install.txt | bash\n# After install, probe inside Construct U FrontEnd -> Blueprints -> IIAB / Kiwix:\n#   http://box.lan  or  http://192.168.1.207:8080\n',
    },
    {
      id: 'kiwix-tools', tier: 'Tier 1 · Offline ZIM', lang: 'sh', title: 'kiwix/kiwix-tools — Local .zim Search Server',
      repo: 'https://github.com/kiwix/kiwix-tools',
      summary: 'Standalone lightweight HTTP server for serving Wikipedia, StackOverflow, and DevDocs .zim archives over LAN with zero internet.',
      filename: 'kiwix_serve.sh',
      code: '# Serve local .zim archives on port 8080 (connect Construct U IIAB_URL=http://127.0.0.1:8080)\nkiwix-serve --port 8080 /path/to/wikipedia_en_mini.zim /path/to/stackoverflow.zim\n',
    },
    {
      id: 'voicestudio', tier: 'Tier 2 · Voice GPU', lang: 'json', title: 'debpalash/VoiceStudio — Local AI Voice Studio',
      repo: 'https://github.com/debpalash/VoiceStudio',
      summary: 'Open-source local ElevenLabs alternative (voice cloning, design, dubbing, dictation, 646 languages via OmniVoice). Run on GPU host/Colab & connect URL here.',
      filename: 'voicestudio_config.json',
      code: '{\n  "repo": "https://github.com/debpalash/VoiceStudio",\n  "endpoint_example": "http://127.0.0.1:8008",\n  "fallback": "browser speechSynthesis / SpeechRecognition when offline",\n  "compute": "GPU desktop / Colab Pro / Kaggle (not local 6GB laptop)"\n}\n',
    },
  ];

  async function fetchHostStatus() {
    try {
      const r = await fetch('http://127.0.0.1:8766/sandbox/status');
      return await r.json();
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  global.ConstructUEcosystem = { VERSION: '1.18.0', BLUEPRINTS, fetchHostStatus };
})(window);
