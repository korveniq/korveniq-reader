const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const dataDir = path.join(__dirname, '../data');
const uploadsDir = path.join(__dirname, '../uploads');
const ttsCacheDir = path.join(__dirname, '../data/tts-cache');
const ocrCacheDir = path.join(__dirname, '../data/ocr-cache');
for (const d of [dataDir, uploadsDir, ttsCacheDir, ocrCacheDir]) {
  fs.mkdirSync(d, { recursive: true });
}

const db = new Database(path.join(dataDir, 'library.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---- Core tables ----
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT DEFAULT 'Unknown Author',
    description TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    format TEXT NOT NULL DEFAULT 'pdf',
    file_name TEXT,
    file_path TEXT,
    file_size INTEGER DEFAULT 0,
    total_pages INTEGER DEFAULT 1,
    total_words INTEGER DEFAULT 0,
    cover_color TEXT DEFAULT '#4f46e5',
    is_sample INTEGER DEFAULT 0,
    owner_id TEXT,
    needs_ocr INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS book_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id TEXT NOT NULL,
    page_number INTEGER NOT NULL,
    text TEXT NOT NULL,
    word_count INTEGER DEFAULT 0,
    UNIQUE(book_id, page_number)
  );

  CREATE INDEX IF NOT EXISTS idx_pages_book ON book_pages(book_id, page_number);

  CREATE TABLE IF NOT EXISTS book_progress (
    user_id TEXT NOT NULL,
    book_id TEXT NOT NULL,
    page INTEGER NOT NULL DEFAULT 1,
    sentence INTEGER NOT NULL DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(user_id, book_id)
  );

  CREATE TABLE IF NOT EXISTS tts_cache (
    cache_key TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    language TEXT,
    voice TEXT,
    size INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// ---- Non-destructive migrations for databases created by the first version ----
const bookCols = db.prepare('PRAGMA table_info(books)').all().map((c) => c.name);
if (!bookCols.includes('format')) {
  db.exec("ALTER TABLE books ADD COLUMN format TEXT NOT NULL DEFAULT 'pdf'");
}
if (!bookCols.includes('owner_id')) {
  db.exec('ALTER TABLE books ADD COLUMN owner_id TEXT');
}
if (!bookCols.includes('needs_ocr')) {
  db.exec('ALTER TABLE books ADD COLUMN needs_ocr INTEGER DEFAULT 0');
}

function newId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

module.exports = { db, dataDir, uploadsDir, ttsCacheDir, ocrCacheDir, newId };
