/**
 * AI Voice Studio · worker.js
 * Cloudflare Workers serverless backend
 *
 * ── Setup ──────────────────────────────────────────────────────────────────
 * 1. Deploy with: wrangler deploy
 * 2. Set your Qwen3-TTS API key as an environment variable:
 *      wrangler secret put QWEN_API_KEY
 * 3. Update WORKER_URL in script.js to your deployed worker URL
 *
 * ── Qwen3-TTS API ──────────────────────────────────────────────────────────
 * Endpoint: https://dashscope.aliyuncs.com/api/v1/services/aigc/text2audioresult/call
 * Docs:     https://help.aliyun.com/zh/model-studio/qwen-tts-api
 * ──────────────────────────────────────────────────────────────────────────
 */

// ── Dialect → voice mapping (Qwen3-TTS voice IDs) ───────────────────────────
// Adjust these to valid voice IDs from your Qwen3-TTS account.
const DIALECT_VOICE_MAP = {
  algerian: 'loongstella',   // Arabic (Maghrebi-adjacent, closest available)
  moroccan: 'loongstella',
  tunisian: 'loongstella',
  libyan:   'loongstella',
  saudi:    'longxiaochun',  // MSA / Gulf-style voice
  egyptian: 'longxiaoyun',  // Egyptian-style Arabic voice
};

// ── Dialect display names for prompt context ─────────────────────────────────
const DIALECT_LABEL = {
  algerian: 'Algerian Arabic (Darja)',
  moroccan: 'Moroccan Arabic (Darija)',
  tunisian: 'Tunisian Arabic',
  libyan:   'Libyan Arabic',
  saudi:    'Saudi Arabic (Gulf)',
  egyptian: 'Egyptian Arabic',
};

// ── Tone transformation ───────────────────────────────────────────────────────
/**
 * Rewrite the text prompt to instruct the TTS model on delivery style.
 * For Qwen3-TTS the "prompt" field sets speaking style.
 */
function buildSpeakingPrompt(tone) {
  if (tone === 'marketing') {
    return (
      'Speak in an energetic, confident, and persuasive advertising tone. ' +
      'Use dynamic pacing, emphasize key words, and sound exciting and compelling. ' +
      'Deliver as a professional radio or TV commercial voice-over.'
    );
  }
  // normal / casual
  return (
    'Speak naturally and conversationally, like a friendly person talking to a friend. ' +
    'Use a relaxed, warm, and clear tone.'
  );
}

// ── Marketing text rewrite via Qwen LLM (optional enhancement) ───────────────
/**
 * If tone is "marketing", call a quick completion to rewrite the text into
 * ad-copy style before sending to TTS. Falls back to original on error.
 */
async function rewriteForMarketing(text, dialect, apiKey) {
  try {
    const systemPrompt =
      `You are a professional copywriter specialising in ${DIALECT_LABEL[dialect]} advertising. ` +
      `Rewrite the following text into high-converting, energetic marketing copy in the SAME DIALECT. ` +
      `Keep it under 600 characters. Return ONLY the rewritten text, no explanation.`;

    const resp = await fetch(
      'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model:       'qwen-turbo',
          max_tokens:  300,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user',   content: text },
          ],
        }),
      }
    );

    if (!resp.ok) return text; // Fall back silently
    const data  = await resp.json();
    const rewritten = data?.choices?.[0]?.message?.content?.trim();
    return rewritten || text;

  } catch (_) {
    return text; // Always fall back gracefully
  }
}

// ── CORS Headers ─────────────────────────────────────────────────────────────
const CORS_HEADERS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// ── Main Worker Handler ───────────────────────────────────────────────────────
export default {
  async fetch(request, env) {

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Only allow POST to /tts (or root)
    if (request.method !== 'POST') {
      return jsonError('Method not allowed', 405);
    }

    // ── Parse body ──
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return jsonError('Invalid JSON body', 400);
    }

    const { text, dialect = 'egyptian', tone = 'normal' } = body;

    // ── Validate ──
    if (!text || typeof text !== 'string' || !text.trim()) {
      return jsonError('text is required', 400);
    }
    if (text.length > 600) {
      return jsonError('text must be 600 characters or fewer', 400);
    }

    const apiKey = env.QWEN_API_KEY;
    if (!apiKey) {
      return jsonError('Server misconfiguration: missing API key', 500);
    }

    // ── Optionally rewrite for marketing tone ──
    let finalText = text.trim();
    if (tone === 'marketing') {
      finalText = await rewriteForMarketing(finalText, dialect, apiKey);
      // Ensure rewritten text is still within limit
      if (finalText.length > 600) finalText = finalText.slice(0, 600);
    }

    // ── Select voice ──
    const voice          = DIALECT_VOICE_MAP[dialect] || DIALECT_VOICE_MAP.egyptian;
    const speakingPrompt = buildSpeakingPrompt(tone);

    // ── Call Qwen3-TTS API ──
    let ttsResponse;
    try {
      ttsResponse = await fetch(
        'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2audioresult/call',
        {
          method: 'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'X-DashScope-DataInspection': 'enable',
          },
          body: JSON.stringify({
            model: 'qwen-tts-latest',
            input: {
              text:   finalText,
              voice:  voice,
            },
            parameters: {
              // Voice speaking style prompt
              voice_style_prompt: speakingPrompt,
              format:  'mp3',
              rate:    1.0,   // speech speed (0.5 – 2.0)
              pitch:   1.0,   // pitch (0.5 – 2.0)
              volume:  100,   // volume (0 – 100)
            },
          }),
        }
      );
    } catch (err) {
      return jsonError(`TTS API request failed: ${err.message}`, 502);
    }

    if (!ttsResponse.ok) {
      let detail = '';
      try { const d = await ttsResponse.json(); detail = d?.message || ''; } catch (_) {}
      return jsonError(`TTS API error (${ttsResponse.status})${detail ? ': ' + detail : ''}`, 502);
    }

    // ── Stream audio back to client ──
    const audioBuffer = await ttsResponse.arrayBuffer();

    return new Response(audioBuffer, {
      status:  200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type':        'audio/mpeg',
        'Content-Disposition': `attachment; filename="voice_${dialect}_${tone}.mp3"`,
        'Cache-Control':       'no-store',
      },
    });
  },
};

// ── Helper ───────────────────────────────────────────────────────────────────
function jsonError(message, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}
