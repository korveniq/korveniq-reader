# Korveniq Reader — Web-Based Read-Aloud Library (Russian & English)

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

### 1. Configuration (Optional)
Copy `.env.example` to `.env` if you wish to configure studio TTS providers or customize ports:
```bash
cp .env.example .env
```
*Note: If no API keys are provided in `.env`, the application defaults seamlessly to native browser speech synthesis with zero configuration needed.*

### 2. Run the Application
To launch the Express server and serve the prebuilt React frontend:
```bash
npm start
```
Then open your browser at: **`http://localhost:5001`**

### 3. Development Mode (Optional)
To run backend and frontend separately with Vite hot-reloading:
```bash
# Terminal 1: Backend API
npm run dev:server

# Terminal 2: Frontend Client
cd client
npm run dev
```
Visit `http://localhost:5173`.
