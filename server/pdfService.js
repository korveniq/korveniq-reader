const path = require('path');
const { PDFParse } = require('pdf-parse');
const Tesseract = require('tesseract.js');

const MAX_CHUNK = 220; // browsers cut off very long speech utterances

const COVER_COLORS = [
  '#4f46e5', '#2563eb', '#0d9488', '#059669', '#d97706',
  '#dc2626', '#7c3aed', '#db2777', '#475569'
];

function getRandomColor(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COVER_COLORS[Math.abs(hash) % COVER_COLORS.length];
}

function detectLanguage(text) {
  const cyr = (String(text || '').match(/[\u0400-\u04FF]/g) || []).length;
  const lat = (String(text || '').match(/[A-Za-z]/g) || []).length;
  return cyr > lat ? 'ru' : 'en';
}

function countWords(text) {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function cleanText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function reflowPage(raw) {
  const cleaned = cleanText(String(raw || '').replace(/^-- \d+ of \d+ --$/gm, ''));
  const lines = cleaned.split('\n').map((l) => l.trim());
  const maxLen = Math.max(0, ...lines.map((l) => l.length));
  const paragraphs = [];
  let cur = '';
  const flush = () => {
    if (cur.trim()) paragraphs.push(cur.trim());
    cur = '';
  };

  for (const line of lines) {
    if (!line) { flush(); continue; }
    if (/^\d{1,4}$/.test(line)) continue; // page number
    if (cur && /\p{L}-$/u.test(cur) && /^\p{Ll}/u.test(line)) {
      cur = cur.slice(0, -1) + line;
    } else {
      cur = cur ? `${cur} ${line}` : line;
    }
    if (/[.!?…»"”)]$/.test(line) && line.length < maxLen * 0.7) flush();
  }
  flush();
  return paragraphs.join('\n\n');
}

function chunkLong(sentence) {
  if (sentence.length <= MAX_CHUNK) return [sentence];
  const tokens = [];
  for (const t of sentence.split(/(?<=[,;:])\s+/)) {
    if (t.length <= MAX_CHUNK) tokens.push(t);
    else tokens.push(...t.split(/\s+/));
  }
  const out = [];
  let cur = '';
  for (const t of tokens) {
    if (cur && cur.length + 1 + t.length > MAX_CHUNK) {
      out.push(cur);
      cur = t;
    } else {
      cur = cur ? `${cur} ${t}` : t;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function splitIntoSentences(text, lang = 'en') {
  const out = [];
  let seg = null;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try { seg = new Intl.Segmenter(lang, { granularity: 'sentence' }); } catch { seg = null; }
  }
  for (const para of cleanText(text).split(/\n{2,}/)) {
    const flat = para.replace(/\s*\n\s*/g, ' ').trim();
    if (!flat) continue;
    const parts = seg
      ? Array.from(seg.segment(flat), (s) => s.segment.trim())
      : flat.match(/[^.!?…]+[.!?…]+["»”)]*|[^.!?…]+$/g) || [flat];
    for (const p of parts) {
      const t = p.trim();
      if (t) out.push(...chunkLong(t));
    }
  }
  return out;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Fallback OCR routine for scanned / image-only documents using tesseract.js
 */
async function performOcr(buffer, langHint = 'eng+rus') {
  try {
    const { data: { text } } = await Tesseract.recognize(buffer, langHint, {
      logger: () => {}
    });
    return cleanText(text);
  } catch (err) {
    console.error('Tesseract OCR error:', err.message);
    return '';
  }
}

async function parsePdf(buffer, filename = '') {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    let textResult;
    try {
      textResult = await parser.getText({ pageJoiner: '', cellSeparator: ' ' });
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        throw httpError(422, 'This PDF is password-protected and cannot be read.');
      }
      throw httpError(422, 'This file could not be read as a PDF.');
    }

    let meta = {};
    try {
      const infoResult = await parser.getInfo();
      meta = (infoResult && infoResult.info) || {};
    } catch { /* metadata is optional */ }

    let pages = (textResult.pages || [])
      .map((p) => reflowPage(p.text))
      .filter((t) => t.length > 0)
      .map((text, i) => ({ pageNumber: i + 1, text, wordCount: countWords(text) }));

    let needsOcr = false;

    // If text layer is missing (scanned document), attempt OCR fallback
    if (pages.length === 0) {
      console.log(`[PDF] No text layer found in ${filename}, attempting OCR with tesseract.js...`);
      const ocrText = await performOcr(buffer);
      if (ocrText && ocrText.length > 20) {
        const paragraphs = ocrText.split(/\n{2,}/).filter(Boolean);
        pages = [{ pageNumber: 1, text: ocrText, wordCount: countWords(ocrText) }];
        needsOcr = true;
      } else {
        throw httpError(422, 'No readable text found in this PDF. Scanned image OCR yielded no text.');
      }
    }

    const fullText = pages.map((p) => p.text).join('\n\n');
    let title = typeof meta.Title === 'string' ? meta.Title.trim() : '';
    if (title.length < 2 || /^(microsoft word|untitled)|\.(docx?|pdf|indd)$/i.test(title)) {
      title = path.basename(filename, path.extname(filename)).replace(/[_]+/g, ' ').trim();
    }
    const author = typeof meta.Author === 'string' && meta.Author.trim() ? meta.Author.trim() : 'Unknown Author';

    return {
      title: title || 'Untitled Document',
      author,
      language: detectLanguage(fullText),
      totalPages: pages.length,
      totalWords: countWords(fullText),
      pages,
      coverColor: getRandomColor(title),
      needsOcr
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

module.exports = {
  parsePdf,
  performOcr,
  detectLanguage,
  splitIntoSentences,
  cleanText,
  reflowPage,
  countWords,
  getRandomColor
};
