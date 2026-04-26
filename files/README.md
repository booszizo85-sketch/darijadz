# AI Voice Studio

A clean, minimal AI Text-to-Speech web app using Qwen3-TTS — styled for Maghrebi & Middle Eastern dialects.

---

## 📁 File Structure

```
ai-voice-studio/
├── index.html    # App shell
├── style.css     # Dark luxury styling
├── script.js     # Frontend logic
└── worker.js     # Cloudflare Worker backend
```

---

## 🚀 Deployment

### 1. Deploy the Cloudflare Worker

```bash
npm install -g wrangler
wrangler login
wrangler deploy worker.js --name ai-voice-studio
```

Set your Qwen API key as a secret (never hardcoded):

```bash
wrangler secret put QWEN_API_KEY
# Paste your DashScope API key when prompted
```

Note the deployed worker URL (e.g. `https://ai-voice-studio.your-subdomain.workers.dev`).

### 2. Update Frontend API URL

In `script.js`, update:

```js
const WORKER_URL = 'https://ai-voice-studio.your-subdomain.workers.dev/tts';
```

### 3. Deploy Frontend

Host `index.html`, `style.css`, and `script.js` on:
- **Cloudflare Pages** (recommended — pairs perfectly with Workers)
- Netlify, Vercel, or any static host

---

## 🔑 Getting a Qwen3-TTS API Key

1. Sign up at [DashScope (Aliyun)](https://dashscope.aliyun.com/)
2. Go to **API Keys** → Create a key
3. Set it via `wrangler secret put QWEN_API_KEY`

---

## ⚙️ Customisation

### Voices
Edit `DIALECT_VOICE_MAP` in `worker.js` to map dialects to the exact Qwen3-TTS voice IDs available in your account.

### Character Limit
Change the `maxlength="600"` attribute in `index.html` and the `600` checks in `script.js` and `worker.js`.

### Worker URL Path
The worker handles `POST /` by default. Add a path check in `worker.js` if needed.

---

## 🛡️ Security Notes

- API key is stored as a Cloudflare Worker secret — never exposed in frontend
- CORS is restricted to POST only
- Input is validated on both frontend and backend
- Text is hard-capped at 600 characters server-side regardless of frontend state
