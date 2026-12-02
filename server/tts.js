const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, ttsCacheDir } = require('./db');
const { translate: googleTranslate } = require('@vitalets/google-translate-api');

const MAX_CHARS = 1000;
const MAX_TRANSLATION_SENTENCES = 80;
const MAX_TRANSLATION_CHARS = 12000;

// Each provider is enabled only when its key exists in the environment (.env).
const PROVIDERS = {
  openai: {
    label: 'OpenAI (studio quality)',
    enabled: () => !!process.env.OPENAI_API_KEY,
    voices: ['alloy', 'nova', 'onyx', 'shimmer', 'echo', 'fable'],
    defaultVoice: () => process.env.OPENAI_TTS_VOICE || 'alloy',
    async synth({ text, voice, speed }) {
      return fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.OPENAI_TTS_MODEL || 'tts-1', input: text, voice, speed, response_format: 'mp3' })
      });
    }
  },
  elevenlabs: {
    label: 'ElevenLabs (multilingual)',
    enabled: () => !!process.env.ELEVENLABS_API_KEY,
    voices: [],
    defaultVoice: () => process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM',
    async synth({ text, voice }) {
      return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2' })
      });
    }
  },
  yandex: {
    label: 'Yandex SpeechKit (Russian)',
    enabled: () => !!process.env.YANDEX_API_KEY,
    voices: ['alena', 'filipp', 'ermil', 'jane', 'omazh', 'zahar'],
    defaultVoice: () => process.env.YANDEX_VOICE || 'alena',
    async synth({ text, voice, speed, lang }) {
      const body = new URLSearchParams({ text, lang: lang === 'ru' ? 'ru-RU' : 'en-US', voice, format: 'mp3', speed: String(speed) });
      if (process.env.YANDEX_FOLDER_ID) body.set('folderId', process.env.YANDEX_FOLDER_ID);
      return fetch('https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize', {
        method: 'POST', headers: { Authorization: `Api-Key ${process.env.YANDEX_API_KEY}` }, body
      });
    }
  }
};

function listProviders() {
  return Object.entries(PROVIDERS)
    .filter(([, p]) => p.enabled())
    .map(([id, p]) => ({ id, label: p.label, voices: p.voices, defaultVoice: p.defaultVoice() }));
}

// Per-user limit so a client cannot burn a paid provider quota.
const usage = new Map();
function allow(userId) {
  const now = Date.now();
  const rec = usage.get(userId);
  if (!rec || rec.reset < now) { usage.set(userId, { n: 1, reset: now + 60_000 }); return true; }
  return ++rec.n <= Number(process.env.TTS_PER_MINUTE || 60);
}

async function translateWithOpenAI(sentences, source, target) {
  const body = {
    model: process.env.OPENAI_TRANSLATION_MODEL || 'gpt-4o-mini',
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: `You are a professional book translator. Translate each item from ${source === 'ru' ? 'Russian' : 'English'} to ${target === 'ru' ? 'Russian' : 'English'}. Preserve the exact array order, meaning, names, dialogue punctuation and paragraph-level context. Return only a JSON object in this exact shape: {"translations":["..."]}.` },
      { role: 'user', content: JSON.stringify({ sentences }) }
    ]
  };
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    console.error(`OpenAI translation failed with HTTP ${response.status}`);
    const err = new Error('OpenAI translation provider rejected the request.');
    err.status = 502;
    throw err;
  }
  const data = await response.json();
  let parsed;
  try { parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}'); } catch { parsed = null; }
  if (!parsed || !Array.isArray(parsed.translations) || parsed.translations.length !== sentences.length || parsed.translations.some((s) => typeof s !== 'string' || !s.trim())) {
    const err = new Error('Translation provider returned an invalid sentence list.');
    err.status = 502;
    throw err;
  }
  return parsed.translations.map((s) => s.trim());
}

function error502(message) {
  const err = new Error(message);
  err.status = 502;
  return err;
}

function isMyMemoryWarning(text) {
  return /MYMEMORY WARNING|QUERY LENGTH LIMIT EXCEEDED|NO QUERY SPECIFIED/i.test(String(text || ''));
}

async function translateOneSentenceFallback(text, source, target) {
  try {
    const result = await googleTranslate(text, { from: source, to: target });
    const translated = result && result.text;
    if (translated && !isMyMemoryWarning(translated)) return String(translated).trim();
  } catch (error) {
    console.error('Google Translate library failed, trying MyMemory:', error.message);
  }

  const langpair = source === 'ru' ? 'ru|en' : 'en|ru';
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langpair)}&of=json`;
  const response = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`MyMemory task failed with HTTP ${response.status}`);
  const data = await response.json();
  const translated = data?.responseData?.translatedText;
  if (!translated || isMyMemoryWarning(translated)) throw new Error('MyMemory did not return a usable translation');
  return String(translated).trim();
}

async function translateWithFallback(sentences, source, target) {
  const results = new Array(sentences.length);
  let cursor = 0;
  const worker = async () => {
    while (true) {
      const i = cursor++;
      if (i >= sentences.length) break;
      const sentence = sentences[i].trim();
      if (!sentence) {
        results[i] = sentences[i];
        continue;
      }
      results[i] = await translateOneSentenceFallback(sentence, source, target);
    }
  };
  const workers = Array.from({ length: Math.min(4, sentences.length) }, worker);
  await Promise.all(workers);
  return results;
}

async function translateSentences(sentences, source, target) {
  if (source === target) return sentences;
  sentences = sentences.map((s) => String(s).trim()).filter(Boolean);
  if (!sentences.length) return [];

  if (process.env.OPENAI_API_KEY) {
    try {
      return await translateWithOpenAI(sentences, source, target);
    } catch (openAiError) {
      console.error('OpenAI translation failed, falling back to MyMemory:', openAiError.message);
    }
  }

  return translateWithFallback(sentences, source, target).catch((fallbackError) => {
    console.error('MyMemory translation failed:', fallbackError.message);
    throw error502('Both translation providers (OpenAI and MyMemory) are currently unavailable. Set OPENAI_API_KEY for the most reliable cross-language narration.');
  });
}

function register(app, needUser) {
  app.get('/api/tts/providers', needUser, (req, res) => res.json({
    providers: listProviders(),
    translation: { enabled: !!process.env.OPENAI_API_KEY, provider: process.env.OPENAI_API_KEY ? 'openai' : null }
  }));

  // Translation is sentence-preserving so highlighting always maps to the original rendered sentence.
  app.post('/api/translate', needUser, async (req, res) => {
    const source = req.body.source === 'ru' ? 'ru' : 'en';
    const target = req.body.target === 'ru' ? 'ru' : 'en';
    const sentences = Array.isArray(req.body.sentences) ? req.body.sentences.map((s) => String(s).trim()).filter(Boolean) : [];
    if (!sentences.length) return res.status(400).json({ error: 'No sentences to translate' });
    if (sentences.length > MAX_TRANSLATION_SENTENCES || sentences.join('').length > MAX_TRANSLATION_CHARS) {
      return res.status(400).json({ error: `Translation is limited to ${MAX_TRANSLATION_SENTENCES} sentences or ${MAX_TRANSLATION_CHARS} characters at a time` });
    }
    try {
      const translations = await translateSentences(sentences, source, target);
      res.json({ source, target, translations });
    } catch (err) {
      res.status(err.status || 502).json({ error: err.message || 'Translation failed' });
    }
  });

  app.post('/api/tts', needUser, async (req, res) => {
    const id = String(req.body.provider || '');
    const provider = PROVIDERS[id];
    if (!provider || !provider.enabled()) return res.status(400).json({ error: 'This voice provider is not configured on the server' });
    const text = String(req.body.text || '').trim();
    if (!text) return res.status(400).json({ error: 'No text to read' });
    if (text.length > MAX_CHARS) return res.status(400).json({ error: `Text is too long (max ${MAX_CHARS} characters)` });
    const lang = req.body.lang === 'ru' ? 'ru' : 'en';
    const voice = String(req.body.voice || provider.defaultVoice()).slice(0, 80);
    if (provider.voices.length && !provider.voices.includes(voice)) return res.status(400).json({ error: 'Unknown voice' });
    const speed = Math.min(2, Math.max(0.5, Number(req.body.speed) || 1));
    const key = crypto.createHash('sha256').update(JSON.stringify([id, voice, lang, speed, text])).digest('hex');
    const file = path.join(ttsCacheDir, `${key}.mp3`);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    if (fs.existsSync(file)) return res.type('audio/mpeg').sendFile(file);
    if (!allow(req.user.id)) return res.status(429).json({ error: 'Too many voice requests. Wait a moment.' });
    try {
      const upstream = await provider.synth({ text, voice, speed, lang });
      if (!upstream.ok) {
        console.error(`TTS ${id} failed with HTTP ${upstream.status}`);
        return res.status(502).json({ error: 'The voice provider rejected the request. Check the API key on the server.' });
      }
      const audio = Buffer.from(await upstream.arrayBuffer());
      if (audio.length < 100) return res.status(502).json({ error: 'The voice provider returned no audio' });
      fs.writeFileSync(file, audio);
      db.prepare('INSERT OR REPLACE INTO tts_cache (cache_key, provider, language, voice, size) VALUES (?, ?, ?, ?, ?)')
        .run(key, id, lang, voice, audio.length);
      res.type('audio/mpeg').send(audio);
    } catch (e) {
      console.error('TTS error:', e.message);
      res.status(502).json({ error: 'Could not reach the voice provider' });
    }
  });
}

module.exports = { register, listProviders, translateSentences };
