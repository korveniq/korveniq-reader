import React from 'react';
import { BookOpen, Search, Trash2, FileText, Sparkles } from 'lucide-react';

export default function LibraryView({
  books,
  searchQuery,
  onSearchChange,
  langFilter,
  onLangFilterChange,
  onSelectBook,
  onDeleteBook,
  onOpenUpload,
  loading,
  user,
  onOpenAuth
}) {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Hero / Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-8">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {user ? `${user.name}'s Library` : 'Digital Library'}
          </h2>
          <p className="text-slate-500 text-sm mt-1">
            Read or listen to any book with synchronized voice narration in Russian or English.
          </p>
        </div>

        {/* Search & Filter Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search title or author..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 bg-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent shadow-2xs"
            />
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-slate-200/60 rounded-xl">
            <button
              onClick={() => onLangFilterChange('')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                langFilter === ''
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({books.length})
            </button>
            <button
              onClick={() => onLangFilterChange('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                langFilter === 'en'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🇬🇧 English
            </button>
            <button
              onClick={() => onLangFilterChange('ru')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                langFilter === 'ru'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🇷🇺 Русский
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Books */}
      {loading ? (
        <div className="py-24 text-center text-slate-400 animate-pulse">
          <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-40 animate-bounce" />
          <p className="font-medium text-sm">Loading library collection...</p>
        </div>
      ) : books.length === 0 ? (
        <div className="py-16 px-6 text-center bg-white rounded-3xl border border-dashed border-slate-200 shadow-2xs max-w-lg mx-auto">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <BookOpen className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">No books found</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            {searchQuery
              ? `No books match "${searchQuery}".`
              : user
              ? 'Upload your first book in PDF, EPUB, FB2, DOCX, or TXT format.'
              : 'Sign in to access your library and read aloud.'}
          </p>
          <button
            onClick={user ? onOpenUpload : onOpenAuth}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm shadow-indigo-600/25 transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> {user ? 'Upload Book' : 'Sign In'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {books.map((book) => {
            const isRu = book.language === 'ru';
            const readPercent = Math.min(
              100,
              Math.round(((book.lastReadPage || 1) / (book.totalPages || 1)) * 100)
            );
            const formatBadge = (book.format || 'pdf').toUpperCase();

            return (
              <div
                key={book.id}
                onClick={() => onSelectBook(book)}
                className="group relative bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-xl hover:border-indigo-300 transition-all duration-200 flex flex-col overflow-hidden cursor-pointer"
              >
                {/* Top Book Header Banner */}
                <div
                  className="h-28 relative p-4 flex flex-col justify-between text-white overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${book.coverColor || '#4f46e5'} 0%, #1e1b4b 100%)`
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-medium z-10">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-white border border-white/20">
                        {isRu ? '🇷🇺 RU' : '🇬🇧 EN'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] font-mono uppercase tracking-wider text-white/90">
                        {formatBadge}
                      </span>
                    </div>
                    {book.isSample ? (
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80 bg-black/20 px-2 py-0.5 rounded-md">
                        Sample
                      </span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Remove "${book.title}" from your library?`)) {
                            onDeleteBook(book.id);
                          }
                        }}
                        title="Delete book"
                        className="p-1 text-white/70 hover:text-white hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="z-10">
                    <h3 className="font-bold text-base line-clamp-1 text-white drop-shadow-xs">
                      {book.title}
                    </h3>
                    <p className="text-xs text-white/80 truncate mt-0.5">
                      {book.author || 'Unknown'}
                    </p>
                  </div>

                  <BookOpen className="w-24 h-24 absolute -right-4 -bottom-4 text-white/10 group-hover:scale-110 transition-transform duration-300 pointer-events-none" />
                </div>

                {/* Body Details */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <p className="text-xs text-slate-500 line-clamp-2 min-h-[2rem]">
                    {book.description || (isRu ? 'Книга в цифровой библиотеке' : 'Digital library book')}
                  </p>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="flex items-center gap-1 font-medium">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        {book.totalPages} {book.totalPages === 1 ? 'page' : 'pages'}
                      </span>
                      <span className="text-slate-400 font-mono text-[11px]">
                        {book.totalWords ? `${book.totalWords.toLocaleString()} words` : ''}
                      </span>
                    </div>

                    {/* Reading progress */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Page {book.lastReadPage || 1} of {book.totalPages}</span>
                        <span className="font-medium text-indigo-600">{readPercent}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                          style={{ width: `${readPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
