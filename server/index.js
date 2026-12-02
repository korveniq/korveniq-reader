require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, uploadsDir, newId } = require('./db');
const { parsePdf, splitIntoSentences } = require('./pdfService');
const { parseDocument, ACCEPTED, extension } = require('./documentService');
const { seedIfEmpty } = require('./seed');
const auth = require('./auth');

const PORT = Number(process.env.PORT || 5001);
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 50);
const LANGS = ['ru', 'en'];
const MIME = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  fb2: 'application/xml',
  txt: 'text/plain; charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

// A user sees the shared sample books and their own uploads; progress is per user.
const SELECT_BOOK = `SELECT b.id, b.title, b.author, b.description, b.language, b.format,
  b.file_name AS fileName, b.file_size AS fileSize, b.total_pages AS totalPages,
  b.total_words AS totalWords, b.cover_color AS coverColor, b.is_sample AS isSample,
  b.needs_ocr AS needsOcr, (b.file_path IS NOT NULL) AS hasFile, b.created_at AS createdAt,
  COALESCE(p.page, 1) AS lastReadPage, COALESCE(p.sentence, 0) AS lastReadSentence
  FROM books b LEFT JOIN book_progress p ON p.book_id = b.id AND p.user_id = @uid
  WHERE (b.is_sample = 1 OR b.owner_id = @uid)`;

const toBook = (r) => ({ ...r, isSample: !!r.isSample, hasFile: !!r.hasFile, needsOcr: !!r.needsOcr });
const getBook = (id, uid) => db.prepare(`${SELECT_BOOK} AND b.id = @id`).get({ uid, id });
const clip = (v, max) => String(v || '').trim().slice(0, max);

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/formats', (req, res) => res.json({ formats: ACCEPTED, maxMb: MAX_MB }));
app.use('/api/auth', auth.router);

const needUser = auth.requireAuth();

// Search runs in JS because SQLite LIKE is not case-insensitive for Cyrillic.
app.get('/api/books', needUser, (req, res) => {
  const { q, lang } = req.query;
  const rows = LANGS.includes(lang)
    ? db.prepare(`${SELECT_BOOK} AND b.language = @lang ORDER BY b.is_sample, b.created_at DESC`).all({ uid: req.user.id, lang })
    : db.prepare(`${SELECT_BOOK} ORDER BY b.is_sample, b.created_at DESC`).all({ uid: req.user.id });
  const needle = String(q || '').trim().toLocaleLowerCase();
  res.json(rows.map(toBook).filter((b) => !needle || `${b.title} ${b.author}`.toLocaleLowerCase().includes(needle)));
});

app.get('/api/books/:id', needUser, (req, res) => {
  const book = getBook(req.params.id, req.user.id);
  if (!book) return res.status(404).json({ error: 'Book not found' });
  res.json(toBook(book));
});

app.get('/api/books/:id/pages/:n', needUser, (req, res) => {
  const book = getBook(req.params.id, req.user.id);
  if (!book) return res.status(404).json({ error: 'Book not found' });
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 1 || n > book.totalPages) {
    return res.status(404).json({ error: `Page must be between 1 and ${book.totalPages}` });
  }
  const page = db.prepare('SELECT text FROM book_pages WHERE book_id = ? AND page_number = ?').get(book.id, n);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  res.json({
    bookId: book.id, pageNumber: n, totalPages: book.totalPages, language: book.language,
    text: page.text, sentences: splitIntoSentences(page.text, book.language)
  });
});

app.get('/api/books/:id/file', auth.requireAuth({ allowQuery: true }), (req, res) => {
  const book = getBook(req.params.id, req.user.id);
  const row = book && db.prepare('SELECT file_path, file_name, format FROM books WHERE id = ?').get(book.id);
  if (!row || !row.file_path) return res.status(404).json({ error: 'No original file for this book' });
  const full = path.join(uploadsDir, path.basename(row.file_path));
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'File is missing on the server' });
  res.type(MIME[row.format] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.file_name || `book.${row.format}`)}`);
  res.sendFile(full);
});

app.post('/api/books', needUser, upload.single('file'), async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded (form field "file")' });
    // multer decodes file names as latin1; restore UTF-8 (Cyrillic names)
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const format = extension(originalName);
    if (!ACCEPTED.includes(format)) {
      return res.status(400).json({ error: `Unsupported file type. Use: ${ACCEPTED.join(', ').toUpperCase()}` });
    }
    if (format === 'pdf' && !file.buffer.subarray(0, 1024).includes('%PDF-')) {
      return res.status(400).json({ error: 'This file is not a valid PDF' });
    }
    const parsed = await parseDocument(file.buffer, originalName, parsePdf);

    const langIn = String(req.body.language || 'auto');
    const language = LANGS.includes(langIn) ? langIn : parsed.language;
    const id = newId('book');
    const storedName = `${id}.${format}`;
    fs.writeFileSync(path.join(uploadsDir, storedName), file.buffer);

    try {
      db.transaction(() => {
        db.prepare(`INSERT INTO books (id, title, author, description, language, format, file_name, file_path,
          file_size, total_pages, total_words, cover_color, owner_id, needs_ocr)
          VALUES (@id, @title, @author, @description, @language, @format, @fileName, @filePath,
          @fileSize, @totalPages, @totalWords, @coverColor, @ownerId, @needsOcr)`).run({
          id,
          title: clip(req.body.title, 200) || parsed.title,
          author: clip(req.body.author, 200) || parsed.author,
          description: clip(req.body.description, 1000) || null,
          language, format, fileName: originalName, filePath: storedName, fileSize: file.size,
          totalPages: parsed.totalPages, totalWords: parsed.totalWords, coverColor: parsed.coverColor,
          ownerId: req.user.id, needsOcr: parsed.needsOcr ? 1 : 0
        });
        const ins = db.prepare('INSERT INTO book_pages (book_id, page_number, text, word_count) VALUES (?, ?, ?, ?)');
        for (const p of parsed.pages) ins.run(id, p.pageNumber, p.text, p.wordCount);
      })();
    } catch (e) {
      fs.rmSync(path.join(uploadsDir, storedName), { force: true });
      throw e;
    }
    res.status(201).json(toBook(getBook(id, req.user.id)));
  } catch (err) {
    next(err);
  }
});

app.put('/api/books/:id/progress', needUser, (req, res) => {
  const book = getBook(req.params.id, req.user.id);
  if (!book) return res.status(404).json({ error: 'Book not found' });
  const page = Number(req.body.page);
  const sentence = Number(req.body.sentence ?? 0);
  if (!Number.isInteger(page) || page < 1 || page > book.totalPages || !Number.isInteger(sentence) || sentence < 0) {
    return res.status(400).json({ error: 'Invalid page or sentence' });
  }
  db.prepare(`INSERT INTO book_progress (user_id, book_id, page, sentence) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, book_id) DO UPDATE SET page = excluded.page, sentence = excluded.sentence, updated_at = CURRENT_TIMESTAMP`)
    .run(req.user.id, book.id, page, sentence);
  res.json({ ok: true });
});

app.delete('/api/books/:id', needUser, (req, res) => {
  const row = db.prepare('SELECT id, file_path, is_sample, owner_id FROM books WHERE id = ?').get(req.params.id);
  if (!row || (!row.is_sample && row.owner_id !== req.user.id)) return res.status(404).json({ error: 'Book not found' });
  if (row.is_sample) return res.status(403).json({ error: 'Sample books cannot be deleted' });
  db.transaction(() => {
    db.prepare('DELETE FROM book_pages WHERE book_id = ?').run(row.id);
    db.prepare('DELETE FROM book_progress WHERE book_id = ?').run(row.id);
    db.prepare('DELETE FROM books WHERE id = ?').run(row.id);
  })();
  if (row.file_path) fs.rmSync(path.join(uploadsDir, path.basename(row.file_path)), { force: true });
  res.json({ ok: true });
});

require('./tts').register(app, needUser);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app (production) with SPA fallback
const distDir = path.join(__dirname, '../client/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, {
    setHeaders(res, filePath) {
      const name = path.basename(filePath);
      if (name === 'index.html' || name === 'sw.js' || name === 'manifest.json') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    }
  }));
  app.use((req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const msg = err.code === 'LIMIT_FILE_SIZE' ? `File is too large (max ${MAX_MB} MB)` : err.message;
    return res.status(status).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  const added = seedIfEmpty();
  if (added) console.log(`Seeded ${added} sample books`);
  app.listen(PORT, () => console.log(`Library API listening on http://localhost:${PORT}`));
}

module.exports = app;
