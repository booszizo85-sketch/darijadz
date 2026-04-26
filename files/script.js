/**
 * AI Voice Studio · script.js
 * Handles UI logic: char counter, validation, API call, audio playback
 */

// ── DOM References ──────────────────────────────────────────────────────────
const textInput     = document.getElementById('textInput');
const charCount     = document.getElementById('charCount');
const charCounter   = document.querySelector('.char-counter');
const dialectSelect = document.getElementById('dialectSelect');
const toneSelect    = document.getElementById('toneSelect');
const btnGenerate   = document.getElementById('btnGenerate');
const btnExample    = document.getElementById('btnExample');
const btnDownload   = document.getElementById('btnDownload');
const spinner       = document.getElementById('spinner');
const btnText       = btnGenerate.querySelector('.btn-text');
const messageEl     = document.getElementById('message');
const audioSection  = document.getElementById('audioSection');
const audioPlayer   = document.getElementById('audioPlayer');

// ── Worker endpoint (change to your deployed Cloudflare Worker URL) ─────────
const WORKER_URL = '/api/tts'; // e.g. https://your-worker.workers.dev/tts

// ── Sample text for "Try Example" ───────────────────────────────────────────
const EXAMPLES = {
  algerian: 'مرحبا بيك في استوديو الذكاء الاصطناعي! هنا نحولو كلامك لصوت طبيعي وجميل.',
  moroccan:  'مرحبا بيك فاستوديو ديال الذكاء الاصطناعي! كنحولو كلامك لصوت طبيعي ومزيان.',
  tunisian:  'أهلا بيك في استوديو الذكاء الاصطناعي! نحولو كلامك لصوت طبيعي وبهي.',
  libyan:    'أهلاً بك في استوديو الذكاء الاصطناعي! نحوّل كلامك لصوت طبيعي وجميل.',
  saudi:     'أهلاً وسهلاً بك في استوديو الذكاء الاصطناعي! هنا نحوّل كلامك إلى صوت طبيعي.',
  egyptian:  'أهلاً بيك في استوديو الذكاء الاصطناعي! بنحوّل كلامك لصوت طبيعي وجميل.',
};

// ── Character Counter ────────────────────────────────────────────────────────
textInput.addEventListener('input', () => {
  const len = textInput.value.length;
  charCount.textContent = len;

  charCounter.classList.toggle('warn',  len >= 480 && len < 600);
  charCounter.classList.toggle('limit', len >= 600);

  // Hard-block beyond 600 (belt-and-suspenders beyond maxlength)
  if (len > 600) textInput.value = textInput.value.slice(0, 600);
});

// ── Try Example Button ───────────────────────────────────────────────────────
btnExample.addEventListener('click', () => {
  const dialect = dialectSelect.value;
  textInput.value = EXAMPLES[dialect] || EXAMPLES.egyptian;
  textInput.dispatchEvent(new Event('input')); // Trigger counter update
  textInput.focus();
  hideMessage();
});

// Update example when dialect changes
dialectSelect.addEventListener('change', () => {
  if (textInput.value.trim() === '') {
    // If empty, pre-fill silently; don't overwrite user content
  }
});

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Show a styled message (type: 'error' | 'success') */
function showMessage(text, type = 'error') {
  messageEl.textContent = text;
  messageEl.className   = `message ${type}`;
  messageEl.hidden      = false;
}

function hideMessage() {
  messageEl.hidden = true;
}

/** Set loading state on/off */
function setLoading(loading) {
  btnGenerate.disabled = loading;
  btnText.textContent  = loading ? 'Generating…' : 'Generate Voice';
  spinner.hidden       = !loading;
}

/** Trigger browser file download for an audio blob */
function downloadBlob(blob, filename = 'voice.mp3') {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href    = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ── Generate Button ──────────────────────────────────────────────────────────
btnGenerate.addEventListener('click', async () => {
  const text    = textInput.value.trim();
  const dialect = dialectSelect.value;
  const tone    = toneSelect.value;

  // ── Validation ──
  if (!text) {
    showMessage('⚠️  Please enter some text before generating.');
    textInput.focus();
    return;
  }
  if (text.length > 600) {
    showMessage('⚠️  Text exceeds 600 characters. Please shorten it.');
    return;
  }

  hideMessage();
  setLoading(true);
  audioSection.hidden = true;

  try {
    // POST to Cloudflare Worker
    const response = await fetch(WORKER_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text, dialect, tone }),
    });

    if (!response.ok) {
      // Try to parse error from worker
      let errMsg = `Server error (${response.status})`;
      try {
        const err = await response.json();
        errMsg = err.error || errMsg;
      } catch (_) { /* swallow */ }
      throw new Error(errMsg);
    }

    // Expect binary audio (mp3)
    const blob     = await response.blob();
    const audioUrl = URL.createObjectURL(blob);

    // Render audio player
    audioPlayer.src  = audioUrl;
    audioSection.hidden = false;

    // Auto-play
    try { await audioPlayer.play(); } catch (_) { /* browser may block autoplay */ }

    // Wire up download button
    btnDownload.onclick = () => downloadBlob(blob, `voice_${dialect}_${tone}.mp3`);

    showMessage('✦ Audio generated successfully!', 'success');

  } catch (err) {
    showMessage(`❌  ${err.message || 'Failed to generate audio. Please try again.'}`);
  } finally {
    setLoading(false);
  }
});

// ── Allow Ctrl+Enter to generate ────────────────────────────────────────────
textInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    btnGenerate.click();
  }
});
