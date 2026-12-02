# Korveniq Reader — Web-Based Read-Aloud Library (Russian & English)

> Built end-to-end with **[Korveniq CLI](https://ai.korveniq.com/en/cli)**. The first working version came from **a single prompt in 28 minutes**; the rest of the features were added in follow-up prompts.

A modern, full-featured web application built with **React**, **Node.js (Express)**, **SQLite**, native **Web Speech API**, and optional **Studio Neural TTS** (OpenAI, ElevenLabs, Yandex SpeechKit). It supports uploading and reading books in **PDF, EPUB, FB2, TXT, and DOCX** formats on desktop and mobile, with real-time text synchronization and sentence highlighting.

---

## ✨ Features

- **Multi-User Authentication & Personal Libraries**:
  - Secure registration and login using **bcryptjs** (password hashing) and **jsonwebtoken** (JWT Bearer tokens).
  - Per-user private digital libraries and individual reading progress / bookmarks (page and sentence).
  - Rate-limited auth endpoints via **express-rate-limit**.

- **Multi-Format Document Upload (RU & EN)**:
  - Supports **PDF**, **EPUB**, **FB2**, **TXT**, and **DOCX** up to 50 MB.
  - Automatic language detection (English or Russian).
  - Metadata extraction (title, author, total pages, total word count).
  - Intelligent page reflow, hyphenation cleanup, and sentence segmentation (`Intl.Segmenter`).

- **OCR Fallback for Scanned PDFs**:
  - Integrated **tesseract.js** OCR for scanned / image-only PDFs that lack a native digital text layer.

- **Text-to-Speech (TTS) Narration Engine**:
  - **Native Browser Voice (Default)**: Uses the browser Web Speech API. Completely free, works offline on Desktop and Mobile (iOS Safari, Android Chrome, macOS, Windows) without requiring any external API keys.
  - **Studio Neural Voice Providers (Optional)**:
    - **OpenAI TTS** (`alloy`, `nova`, `onyx`, `shimmer`, `echo`, `fable`).
    - **ElevenLabs Multilingual** (`eleven_multilingual_v2`).
    - **Yandex SpeechKit** (`alena`, `filipp`, `ermil`, `jane`, `omazh`, `zahar`).
    - Server-side audio caching (`data/tts-cache/`) and per-user rate limiting.
  - Real-time sentence highlighting (golden accent) with auto-scroll into view.
  - Interactive reading: click on any sentence on the page to start reading aloud from that exact spot.
  - Controls: Play, Pause, Stop, Skip sentence forward/backward, and page navigation.
  - Reading speeds (`0.8x`, `1.0x`, `1.2x`, `1.5x`).

- **Reading Comfort & Themes**:
  - Paper, White, and Dark themes.
  - Adjustable font sizes (`A-`, `A`, `A+`, `A++`).

- **Progressive Web App (PWA)**:
  - Web app manifest (`manifest.json`), responsive SVG app icons, and Service Worker registration using `workbox-window` for offline shell caching and mobile installation (Add to Home Screen).

- **Preloaded Classics**:
  - Comes preloaded with public-domain classics: *The Happy Prince* by Oscar Wilde (EN) and *Пиковая дама* by A. S. Pushkin (RU).

---

## 🚀 Getting Started

Requirements: **Node.js 20+**.

### 1. Install and build
```bash
git clone <this-repo-url> korveniq-reader
cd korveniq-reader
npm run setup        # installs server + client dependencies and builds the React app
```

### 2. Configure (optional)
```bash
cp .env.example .env
```
- `JWT_SECRET` — set any long random string (`openssl rand -hex 32`). If empty, a secret is generated and stored in `data/.jwt-secret` on first run.
- TTS keys (OpenAI, ElevenLabs, Yandex) are optional. Without them the app uses free native browser voices.

### 3. Run
```bash
npm start
```
Open **http://localhost:5001**, create an account and upload a book.

### Development mode
```bash
npm run dev:server        # terminal 1: API with auto-reload
cd client && npm run dev  # terminal 2: Vite dev server on http://localhost:5173
```

### Tests
```bash
npm test
```

---

## 🗂 Project structure

```
server/            Express API
  index.js         routes, uploads, static client
  auth.js          registration, login, JWT
  db.js            SQLite schema (better-sqlite3)
  documentService.js  PDF / EPUB / FB2 / TXT / DOCX parsing
  pdfService.js    PDF text, language detection, sentence split, OCR
  tts.js           studio TTS providers, caching, rate limits
  seed.js          public-domain sample books
client/            React + Vite + Tailwind front end (PWA)
data/, uploads/    created at runtime, not committed
```

---

## ⚠️ Known limitations

- `epub2` depends on `adm-zip`, which has open security advisories with no fix yet. Only upload EPUB files you trust, or replace the EPUB parser before running this publicly.
- Text translation can fall back to an unofficial Google Translate client (`@vitalets/google-translate-api`). It may break or be rate-limited; use the OpenAI option for anything serious.
- OCR language files (`eng`, `rus`) are downloaded by tesseract.js on first use (~5 MB each).
- This is a demo project: it has not been security-audited for production use.

---

## 🤖 About Korveniq CLI

This project was written by **Korveniq CLI**, an AI coding agent, from plain-language prompts.

### The original prompt

This is the exact first prompt, unedited — typos included:

```text
create an application web based, which will have upload of pdf in russian and english,
get a library of boooks for users  will be available for mobile desktop and will read
aloud the given pdf(or anything from library), ask as many questions as you wish to
complete the tasks
```

### What came out of it


1. **One prompt, 28 minutes** — the first working version: React + Express + SQLite app, PDF upload, read-aloud with sentence highlighting, library with progress.
2. **Follow-up prompts** — accounts and personal libraries, EPUB / FB2 / TXT / DOCX, OCR for scanned PDFs, studio TTS voices, PWA, tests and docs.

The developer described the goals and reviewed the result; the agent planned the work, wrote the code, ran the build and tests, and reported what was and wasn’t done. Learn more: https://ai.korveniq.com/en/cli

---

## 📄 License

[MIT](LICENSE)
