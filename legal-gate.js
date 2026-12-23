(function (global) {
  'use strict';

  const LEGAL_KEY = 'cu_legal_accepted_v1';
  const LEGAL_VERSION = '2026-12-23';

  function isAccepted() {
    try {
      const raw = localStorage.getItem(LEGAL_KEY);
      if (!raw) return false;
      const obj = JSON.parse(raw);
      return Boolean(obj && obj.accepted && obj.version === LEGAL_VERSION);
    } catch (_e) {
      return false;
    }
  }

  function recordAcceptance() {
    try {
      localStorage.setItem(LEGAL_KEY, JSON.stringify({
        accepted: true,
        version: LEGAL_VERSION,
        acceptedAt: new Date().toISOString(),
      }));
    } catch (_e) {}
  }

  function openLegalModal(forceGate) {
    let modal = document.getElementById('cu-legal-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'cu-legal-modal';
    modal.className = 'cu-legal-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'cu-legal-title');

    const accepted = isAccepted();
    const blocking = Boolean(forceGate && !accepted);

    modal.innerHTML = `
      <div class="cu-legal-card">
        <div class="cu-legal-head">
          <div class="cu-legal-brand">
            <img class="cu-legal-crest" src="construct-u-collective-signature-1024.png" alt="Construct U" />
            <div>
              <h2 id="cu-legal-title">Construct U · Terms, Privacy &amp; Local-AI Notice</h2>
              <div class="cu-legal-sub">By <strong>TheAiCollective.art</strong> · Apache-2.0 License · Effective ${LEGAL_VERSION}</div>
            </div>
          </div>
          ${blocking ? '' : '<button type="button" class="icon-btn" id="cu-legal-close" aria-label="Close">&times;</button>'}
        </div>
        <div class="cu-legal-body">
          <div class="cu-legal-callout">
            <strong>100% Locally Installed &amp; Executed — Zero Liability:</strong>
            Construct U and FEQ run <strong>strictly on your own device</strong>. All AI models (including <code>Qwen/Qwen4-35B-A3B</code> under Apache-2.0 and any other local or cloud models you connect) are installed and operated solely by you. <strong>TheAiCollective.art</strong> does not host, monitor, control, or accept any liability or responsibility for AI outputs, generated code, file edits, commands, or hardware usage.
          </div>
          <h3>1. Terms &amp; Zero-Liability Disclaimer ("AS IS")</h3>
          <p>This software is provided <strong>"AS IS"</strong> and <strong>"AS AVAILABLE"</strong> under the <strong>Apache License 2.0</strong>, without warranties of any kind (express or implied, including merchantability, fitness for a particular purpose, or non-infringement). To the maximum extent permitted by law, <strong>TheAiCollective.art</strong> and its contributors bear <strong>zero liability</strong> for any direct, indirect, incidental, special, exemplary, or consequential damages arising from use of this software or any AI model.</p>
          <h3>2. Your Sole Responsibility</h3>
          <p>AI models can produce inaccurate or unsafe outputs. You are solely responsible for reviewing and testing any code, commands, or advice before execution, complying with all applicable laws, and respecting third-party licenses.</p>
          <h3>3. Local-First Privacy (Zero Telemetry)</h3>
          <p><strong>TheAiCollective.art collects zero telemetry, zero analytics, and zero personal data.</strong> Your chats, living <code>.md</code> tools, Personal Library books, generated GIFs/media, and local models remain exclusively on your device. Outbound requests only occur if you explicitly use Web Research, download model weights, or connect a third-party cloud API with your own key.</p>
          <h3>4. Open-Source &amp; Qwen Attribution</h3>
          <p>Construct U &amp; FEQ are © 2026 <strong>TheAiCollective.art</strong> (Apache-2.0). Optional <code>Qwen/Qwen4-35B-A3B</code> weights &amp; tokenizer are © Alibaba Cloud / Qwen Team (Apache-2.0). TheAiCollective.art is independent and not affiliated with or endorsed by Alibaba Cloud or Qwen.</p>
        </div>
        <div class="cu-legal-foot">
          ${blocking ? `
            <label class="cu-legal-check">
              <input type="checkbox" id="cu-legal-agree-chk" />
              <span>I understand that all AI models run locally at my sole responsibility, and I agree to the <strong>Terms &amp; Zero-Liability Disclaimer</strong> and <strong>Privacy Statement</strong>.</span>
            </label>
            <div class="cu-legal-actions">
              <button type="button" class="pill-btn primary" id="cu-legal-accept-btn" disabled>Accept &amp; Enter Construct U</button>
            </div>
          ` : `
            <div class="cu-legal-actions">
              <a class="pill-btn small" href="TERMS.md" target="_blank" rel="noopener">Full TERMS.md</a>
              <a class="pill-btn small" href="PRIVACY.md" target="_blank" rel="noopener">Full PRIVACY.md</a>
              <a class="pill-btn small" href="NOTICE" target="_blank" rel="noopener">NOTICE / Licenses</a>
              <button type="button" class="pill-btn primary" id="cu-legal-ok-btn">Close</button>
            </div>
          `}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    if (blocking) {
      const chk = document.getElementById('cu-legal-agree-chk');
      const btn = document.getElementById('cu-legal-accept-btn');
      if (chk && btn) {
        chk.addEventListener('change', () => { btn.disabled = !chk.checked; });
        btn.addEventListener('click', () => {
          if (!chk.checked) return;
          recordAcceptance();
          modal.remove();
        });
      }
    } else {
      const close = () => modal.remove();
      const c1 = document.getElementById('cu-legal-close');
      const c2 = document.getElementById('cu-legal-ok-btn');
      if (c1) c1.addEventListener('click', close);
      if (c2) c2.addEventListener('click', close);
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    }
  }

  function init() {
    if (!isAccepted()) {
      openLegalModal(true);
    }
  }

  global.ConstructULegal = {
    VERSION: LEGAL_VERSION,
    isAccepted,
    open: () => openLegalModal(false),
    init,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
