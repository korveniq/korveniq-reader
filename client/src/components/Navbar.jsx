import React from 'react';
import { BookOpen, Upload, Globe, LogIn, LogOut, User } from 'lucide-react';

export default function Navbar({ onOpenUpload, user, onOpenAuth, onLogout }) {
  return (
    <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/80 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-sky-400 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-lg sm:text-xl text-slate-900 tracking-tight leading-none">
                Korveniq <span className="text-indigo-600 font-extrabold">Reader</span>
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                <Globe className="w-3 h-3" /> RU / EN
              </span>
            </div>
            <p className="text-xs text-slate-500 hidden sm:block mt-0.5">
              Bilingual Library • PDF, EPUB, FB2, DOCX, TXT • Audio TTS
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {user ? (
            <>
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-700">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-medium truncate max-w-[140px]">{user.name}</span>
              </div>
              <button
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-3.5 py-2 sm:px-4 sm:py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl shadow-sm hover:shadow shadow-indigo-600/25 transition-all duration-150 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Book</span>
              </button>
              <button
                onClick={onLogout}
                title="Sign Out"
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
