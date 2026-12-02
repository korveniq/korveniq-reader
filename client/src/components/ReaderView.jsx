import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  Square,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Sliders,
  FileDown,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import { api } from '../api';
import { useSpeech, useVoices, speechSupported } from '../useSpeech';

export default function ReaderView({ book, onBack, onProgressUpdate }) {
  const [currentPage, setCurrentPage] = useState(book.lastReadPage || 1);
  const [pageData, setPageData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Audio Settings
  const [speechLang, setSpeechLang] = useState(book.language || 'en'); // 'en' | 'ru'
  const [rate, setRate] = useState(1.0);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [theme, setTheme] = useState('paper'); // 'paper' | 'white' | 'dark'
  const [fontSize, setFontSize] = useState('base'); // 'sm' | 'base' | 'lg' | 'xl'
  const [showSettings, setShowSettings] = useState(false);

  // External TTS Providers state
  const [ttsProvider, setTtsProvider] = useState('browser'); // 'browser' | 'openai' | 'elevenlabs' | 'yandex'
  const [availableProviders, setAvailableProviders] = useState([]);
  const [serverVoice, setServerVoice] = useState('');
  const [translatedSentences, setTranslatedSentences] = useState(null);
  const [translationError, setTranslationError] = useState('');
  const [translating, setTranslating] = useState(false);
  const [translationNonce, setTranslationNonce] = useState(0);
  const [displayMode, setDisplayMode] = useState('original'); // original | translated

  const browserVoices = useVoices();
  const sentenceRefs = useRef([]);

  const isDictationRu = speechLang === 'ru';
  const langBrowserVoices = browserVoices.filter((v) =>
    isDictationRu ? v.lang.toLowerCase().startsWith('ru') : v.lang.toLowerCase().startsWith('en')
  );

  // Load configured TTS providers from server on mount
  useEffect(() => {
    api.getTtsProviders()
      .then((data) => {
        if (data && Array.isArray(data.providers)) {
          setAvailableProviders(data.providers);
        }
      })
      .catch(() => {});
  }, []);

  // Auto pick browser voice when dictation language changes
  useEffect(() => {
    if (langBrowserVoices.length > 0) {
      const defaultVoice = langBrowserVoices.find((v) => v.default) || langBrowserVoices[0];
      setSelectedVoice(defaultVoice.voiceURI);
    } else {
      setSelectedVoice('');
    }
  }, [browserVoices, speechLang]);

  // Update serverVoice when provider changes
  useEffect(() => {
    if (ttsProvider !== 'browser') {
      const p = availableProviders.find((x) => x.id === ttsProvider);
      if (p) setServerVoice(p.defaultVoice || (p.voices && p.voices[0]) || '');
    }
  }, [ttsProvider, availableProviders]);

  // Fetch current page content from backend
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setFetchError('');

    api.getPage(book.id, currentPage)
      .then((data) => {
        if (isMounted) {
          setPageData(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setFetchError(err.message || 'Failed to load page content.');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [book.id, currentPage]);

  // TRANSLATION: when Voice Language differs from the book language,
  // translate the current page sentence-by-sentence before narration.
  const translationNeeded = book.language !== speechLang;

  useEffect(() => {
    if (!pageData?.sentences?.length) {
      setTranslatedSentences(null);
      setTranslationError('');
      setTranslating(false);
      return;
    }

    if (!translationNeeded) {
      setTranslatedSentences(null);
      setTranslationError('');
      setTranslating(false);
      return;
    }

    let cancelled = false;
    setTranslating(true);
    setTranslationError('');
    setTranslatedSentences(null);

    api.translateSentences({
      sentences: pageData.sentences,
      source: book.language,
      target: speechLang
    })
      .then((res) => {
        if (!cancelled) {
          setTranslatedSentences(Array.isArray(res.translations) ? res.translations : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTranslationError(err.message || 'Translation failed');
        }
      })
      .finally(() => {
        if (!cancelled) setTranslating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pageData, currentPage, speechLang, translationNeeded, translationNonce]);

  // The speech engine reads translated sentences, but the highlighting
  // remains aligned with the original rendered sentences (same index).
  const spokenSentences = translationNeeded
    ? (translatedSentences || [])
    : (pageData?.sentences || []);

  // Speech synthesis controller
  const { index, playing, error: ttsError, playFrom, pause, stop, seek } = useSpeech({
    sentences: spokenSentences,
    lang: speechLang,
    rate,
    voiceURI: selectedVoice,
    provider: ttsProvider,
    serverVoice,
    onFinished: () => {
      if (currentPage < book.totalPages) {
        handlePageChange(currentPage + 1, true);
      }
    }
  });

  // Save reading progress debounced
  useEffect(() => {
    if (pageData && !loading) {
      onProgressUpdate(book.id, currentPage, index);
      api.saveProgress(book.id, currentPage, index).catch(() => {});
    }
  }, [currentPage, index, pageData, loading]);

  // Auto scroll active sentence into view
  useEffect(() => {
    if (playing && sentenceRefs.current[index]) {
      sentenceRefs.current[index].scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
    }
  }, [index, playing]);

  const handlePageChange = (newPage, startReading = false) => {
    if (newPage < 1 || newPage > book.totalPages || newPage === currentPage) return;
    stop();
    setCurrentPage(newPage);
    if (startReading) {
      setTimeout(() => {
        playFrom(0);
      }, 350);
    }
  };

  const themeStyles = {
    paper: 'bg-[#faf8f5] text-[#2c2b29] border-[#e7e2d9]',
    white: 'bg-white text-slate-800 border-slate-200',
    dark: 'bg-[#18181b] text-zinc-100 border-zinc-800'
  };

  const fontSizes = {
    sm: 'text-sm sm:text-base leading-relaxed sm:leading-loose',
    base: 'text-base sm:text-lg leading-relaxed sm:leading-loose',
    lg: 'text-lg sm:text-xl leading-relaxed sm:leading-loose',
    xl: 'text-xl sm:text-2xl leading-relaxed sm:leading-loose'
  };

  const activeServerProvider = availableProviders.find((p) => p.id === ttsProvider);
  const displayedSentences = displayMode === 'translated' && translatedSentences?.length === pageData?.sentences?.length
    ? translatedSentences
    : (pageData?.sentences || []);
  const translationTarget = book.language === 'en' ? 'ru' : 'en';

  const enableTranslation = () => {
    stop();
    setSpeechLang(translationTarget);
    setDisplayMode('translated');
  };

  const showOriginal = () => {
    stop();
    setSpeechLang(book.language);
    setDisplayMode('original');
  };

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-200 ${themeStyles[theme].split(' ')[0]}`}>
      {/* Top sticky navigation bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => {
                stop();
                onBack();
              }}
              className="p-2 -ml-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200 transition-colors cursor-pointer shrink-0"
              title="Back to Library"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900 text-sm sm:text-base truncate leading-snug">
                {book.title}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {book.author} • {book.language === 'ru' ? 'Русский' : 'English'} • {(book.format || 'pdf').toUpperCase()}
              </p>
            </div>
          </div>

          {/* Top Quick Tools */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {book.hasFile && (
              <a
                href={`/api/books/${book.id}/file`}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                title="Open original file in browser"
              >
                <FileDown className="w-3.5 h-3.5" /> {(book.format || 'pdf').toUpperCase()}
              </a>
            )}

            <button
              onClick={enableTranslation}
              disabled={translating}
              title={`Перевести книгу на ${translationTarget === 'ru' ? 'русский' : 'английский'}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                displayMode === 'translated'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <span>🌐 {displayMode === 'translated' ? 'Перевод включён' : 'Перевести'}</span>
            </button>

            {displayMode === 'translated' && (
              <button
                onClick={showOriginal}
                title="Вернуться к оригинальному тексту"
                className="inline-flex items-center px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Оригинал
              </button>
            )}

            <button
              onClick={() => {
                stop();
                setSpeechLang(speechLang === 'ru' ? 'en' : 'ru');
              }}
              title="Язык озвучки: переключить English / Русский"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer"
            >
              <span>{speechLang === 'ru' ? '🇷🇺 RU' : '🇬🇧 EN'}</span>
              <span className="hidden sm:inline text-indigo-400">озвучка</span>
            </button>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                showSettings ? 'bg-indigo-50 text-indigo-600' : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Appearance & Audio Settings"
            >
              <Sliders className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Settings Drawer */}
        {showSettings && (
          <div className="border-t border-slate-200 bg-white shadow-lg px-4 sm:px-6 py-4 animate-in slide-in-from-top-2 duration-150">
            <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4 text-xs">
              {/* Dictation Language Selector */}
              <div>
                <span className="font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                  Voice Language
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    key="en"
                    onClick={() => {
                      stop();
                      setSpeechLang('en');
                      setDisplayMode(book.language === 'en' ? 'original' : 'translated');
                    }}
                    className={`py-1.5 px-2 rounded-lg font-medium border cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                      speechLang === 'en'
                        ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 font-semibold shadow-2xs'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <span>🇬🇧</span> EN
                  </button>
                  <button
                    key="ru"
                    onClick={() => {
                      stop();
                      setSpeechLang('ru');
                      setDisplayMode(book.language === 'ru' ? 'original' : 'translated');
                    }}
                    className={`py-1.5 px-2 rounded-lg font-medium border cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                      speechLang === 'ru'
                        ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 font-semibold shadow-2xs'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <span>🇷🇺</span> RU
                  </button>
                </div>
              </div>

              {/* Theme Selector */}
              <div>
                <span className="font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                  Theme
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {['paper', 'white', 'dark'].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTheme(t)}
                      className={`py-1.5 px-2 rounded-lg font-medium border capitalize cursor-pointer transition-all ${
                        theme === t
                          ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 font-semibold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Size Selector */}
              <div>
                <span className="font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                  Font Size
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: 'sm', label: 'A-' },
                    { id: 'base', label: 'A' },
                    { id: 'lg', label: 'A+' },
                    { id: 'xl', label: 'A++' }
                  ].map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setFontSize(s.id)}
                      className={`py-1.5 rounded-lg font-medium border cursor-pointer transition-all ${
                        fontSize === s.id
                          ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 font-semibold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reading Speed */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="font-semibold text-slate-500 uppercase tracking-wider">
                    Reading Speed
                  </span>
                  <span className="font-mono font-bold text-indigo-600">{rate.toFixed(1)}x</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0.8, 1.0, 1.2, 1.5].map((r) => (
                    <button
                      key={r}
                      onClick={() => setRate(r)}
                      className={`py-1.5 rounded-lg font-medium border cursor-pointer transition-all ${
                        rate === r
                          ? 'border-indigo-600 bg-indigo-50/50 text-indigo-700 font-semibold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>

              {/* TTS Voice & Provider Selector */}
              <div>
                <span className="font-semibold text-slate-500 uppercase tracking-wider block mb-2">
                  Voice Engine
                </span>
                <select
                  value={ttsProvider}
                  onChange={(e) => setTtsProvider(e.target.value)}
                  className="w-full py-1.5 px-2 mb-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="browser">🌐 Native Browser Voice (Default)</option>
                  {availableProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      ✨ {p.label}
                    </option>
                  ))}
                </select>

                {ttsProvider === 'browser' ? (
                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    className="w-full py-1.5 px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer truncate"
                  >
                    {langBrowserVoices.length > 0 ? (
                      langBrowserVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))
                    ) : (
                      <option value="">Default browser synthesizer</option>
                    )}
                  </select>
                ) : activeServerProvider?.voices?.length > 0 ? (
                  <select
                    value={serverVoice}
                    onChange={(e) => setServerVoice(e.target.value)}
                    className="w-full py-1.5 px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                  >
                    {activeServerProvider.voices.map((v) => (
                      <option key={v} value={v}>
                        Voice: {v}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-[11px] text-slate-500 italic">
                    Default voice configured in .env
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-8 py-8 flex flex-col justify-start">
        {/* Always-visible translation controls */}
        <div className="mb-6 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-bold text-slate-900">Язык чтения и озвучки</p>
              <p className="mt-1 text-xs text-slate-500">
                {displayMode === 'translated'
                  ? `Сейчас отображается и озвучивается перевод на ${speechLang === 'ru' ? 'русском' : 'английском'}.`
                  : `Оригинал: ${book.language === 'ru' ? 'русский' : 'английский'}.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={enableTranslation}
                disabled={translating || loading}
                className={`inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  displayMode === 'translated'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                {translating
                  ? 'Переводим…'
                  : book.language === 'en'
                    ? '🌐 Перевести на русский'
                    : '🌐 Перевести на английский'}
              </button>
              {displayMode === 'translated' && (
                <button
                  type="button"
                  onClick={showOriginal}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Показать оригинал
                </button>
              )}
            </div>
          </div>
        </div>

        {translationNeeded && translating && (
          <div className="mb-6 p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs flex items-center justify-between animate-pulse">
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <span>Translating page to {speechLang === 'ru' ? 'Russian' : 'English'} for dictation...</span>
            </div>
            <span className="font-mono text-[11px] text-indigo-600">RU/EN Voice Sync</span>
          </div>
        )}

        {translationNeeded && !translating && translatedSentences && (
          <div className="mb-4 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] flex items-center justify-between">
            <span>✓ Voice narration translated to {speechLang === 'ru' ? 'Russian' : 'English'}. Text on page stays in original language.</span>
            <span className="text-emerald-700 font-semibold">Active</span>
          </div>
        )}

        {translationError && (
          <div className="mb-6 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{translationError}</span>
            </div>
            <button
              onClick={() => setTranslationNonce((n) => n + 1)}
              className="underline font-semibold text-amber-800 hover:text-amber-950 cursor-pointer ml-3 shrink-0"
            >
              Retry translation
            </button>
          </div>
        )}

        {ttsProvider === 'browser' && !speechSupported && (
          <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              Web Speech API is not natively supported in this browser. You can still read the document normally.
            </p>
          </div>
        )}

        {ttsError && (
          <div className="mb-6 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between">
            <span>{ttsError}</span>
            <button
              onClick={() => playFrom(index)}
              className="underline font-semibold hover:text-rose-900 cursor-pointer ml-2"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-28 text-center text-slate-400">
            <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="font-medium text-sm">Loading page {currentPage}...</p>
          </div>
        ) : fetchError ? (
          <div className="py-20 text-center">
            <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
            <p className="text-slate-800 font-semibold mb-2">{fetchError}</p>
            <button
              onClick={() => handlePageChange(currentPage)}
              className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-xl cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : pageData?.sentences?.length === 0 ? (
          <div className="py-20 text-center text-slate-400">
            <p>This page appears to have no readable text.</p>
          </div>
        ) : (
          <div className={`space-y-4 font-serif selection:bg-indigo-300 ${fontSizes[fontSize]}`}>
            {displayedSentences.map((sentence, idx) => {
              const isCurrent = idx === index && playing;
              const isSelected = idx === index && !playing;

              return (
                <span
                  key={idx}
                  ref={(el) => (sentenceRefs.current[idx] = el)}
                  onClick={() => {
                    if (playing && idx === index) {
                      pause();
                    } else {
                      playFrom(idx);
                    }
                  }}
                  className={`inline cursor-pointer transition-all duration-150 rounded px-1 py-0.5 mr-1 ${
                    isCurrent
                      ? 'bg-amber-300/80 text-black font-medium shadow-2xs ring-2 ring-amber-400/50'
                      : isSelected
                      ? 'bg-indigo-100/70 text-indigo-950 underline decoration-indigo-400 decoration-2 underline-offset-4'
                      : 'hover:bg-slate-200/50'
                  }`}
                  title="Click to start reading from here"
                >
                  {sentence}{' '}
                </span>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Sticky Player & Pagination Controls */}
      <footer className="sticky bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-lg py-3 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Page Turners */}
          <div className="flex items-center gap-2 order-2 sm:order-1">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage <= 1}
              className="p-2 rounded-xl text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Previous Page"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <span className="text-xs font-semibold text-slate-600 font-mono px-2 select-none">
              Page {currentPage} / {book.totalPages}
            </span>

            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage >= book.totalPages}
              className="p-2 rounded-xl text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Next Page"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Speech Player Controls */}
          <div className="flex items-center gap-2 sm:gap-3 order-1 sm:order-2">
            {/* Prev Sentence */}
            <button
              onClick={() => {
                const prevIdx = Math.max(0, index - 1);
                if (playing) playFrom(prevIdx);
                else seek(prevIdx);
              }}
              disabled={!pageData || index <= 0}
              className="p-2.5 rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Previous Sentence"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            {/* Play / Pause Toggle Button */}
            <button
              onClick={() => {
                if (playing) {
                  pause();
                } else {
                  playFrom(index);
                }
              }}
              disabled={!pageData || !pageData.sentences || pageData.sentences.length === 0 || (translationNeeded && (translating || !translatedSentences))}
              className="w-12 h-12 rounded-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white flex items-center justify-center shadow-md shadow-indigo-600/30 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title={translating ? 'Translating page...' : playing ? 'Pause' : 'Play Narration'}
            >
              {translating ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : playing ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            {/* Stop Button */}
            <button
              onClick={stop}
              disabled={!playing && index === 0}
              className="p-2.5 rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Stop Narration"
            >
              <Square className="w-4 h-4" />
            </button>

            {/* Next Sentence */}
            <button
              onClick={() => {
                const nextIdx = index + 1;
                if (pageData && nextIdx < pageData.sentences.length) {
                  if (playing) playFrom(nextIdx);
                  else seek(nextIdx);
                }
              }}
              disabled={!pageData || !pageData.sentences || index >= pageData.sentences.length - 1}
              className="p-2.5 rounded-full text-slate-700 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Next Sentence"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Sentence counter badge */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 font-mono order-3">
            <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              {pageData?.sentences?.length
                ? `${Math.min(index + 1, pageData.sentences.length)} / ${pageData.sentences.length}`
                : '0 / 0'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
