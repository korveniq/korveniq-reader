import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import LibraryView from './components/LibraryView';
import ReaderView from './components/ReaderView';
import UploadModal from './components/UploadModal';
import AuthModal from './components/AuthModal';
import { api, authStorage } from './api';

export default function App() {
  const [user, setUser] = useState(null);
  const [books, setBooks] = useState([]);
  const [selectedBook, setSelectedBook] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [langFilter, setLangFilter] = useState('');
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bannerNotice, setBannerNotice] = useState('');

  // Check authenticated user on boot
  useEffect(() => {
    const token = authStorage.getToken();
    if (token) {
      api.getMe()
        .then((res) => {
          if (res && res.user) setUser(res.user);
        })
        .catch(() => {
          authStorage.clearToken();
          setUser(null);
        });
    }
  }, []);

  const fetchBooks = useCallback(async () => {
    try {
      const data = await api.listBooks({ q: searchQuery, lang: langFilter });
      setBooks(data);
    } catch (err) {
      // 401: user not logged in yet, books will be loaded upon login or sample view
      if (err.status !== 401) {
        console.error('Failed to load books:', err);
      }
    } finally {
      setLoading(false);
    }
  }, [searchQuery, langFilter]);

  useEffect(() => {
    if (user) {
      fetchBooks();
    } else {
      // If not logged in, prompt user or clear library list
      setBooks([]);
      setLoading(false);
    }
  }, [user, fetchBooks]);

  const handleAuthSuccess = (authUser) => {
    setUser(authUser);
    setBannerNotice(`Welcome, ${authUser.name}!`);
    setTimeout(() => setBannerNotice(''), 4000);
  };

  const handleLogout = () => {
    api.logout();
    setUser(null);
    setSelectedBook(null);
    setBooks([]);
    setBannerNotice('Signed out successfully.');
    setTimeout(() => setBannerNotice(''), 3000);
  };

  const handleUploaded = (newBook) => {
    fetchBooks();
    setSelectedBook(newBook);
    setBannerNotice(`"${newBook.title}" has been added to your library.`);
    setTimeout(() => setBannerNotice(''), 4000);
  };

  const handleDeleteBook = async (id) => {
    try {
      await api.deleteBook(id);
      setBooks((prev) => prev.filter((b) => b.id !== id));
      if (selectedBook && selectedBook.id === id) {
        setSelectedBook(null);
      }
    } catch (err) {
      alert(err.message || 'Failed to delete book');
    }
  };

  const handleProgressUpdate = (bookId, page, sentence) => {
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId ? { ...b, lastReadPage: page, lastReadSentence: sentence } : b
      )
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-800">
      {/* Toast Notification Banner */}
      {bannerNotice && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200">
          <span>✓</span>
          <span>{bannerNotice}</span>
        </div>
      )}

      {selectedBook ? (
        <ReaderView
          book={selectedBook}
          onBack={() => {
            setSelectedBook(null);
            fetchBooks();
          }}
          onProgressUpdate={handleProgressUpdate}
        />
      ) : (
        <>
          <Navbar
            user={user}
            onOpenUpload={() => (user ? setIsUploadOpen(true) : setIsAuthOpen(true))}
            onOpenAuth={() => setIsAuthOpen(true)}
            onLogout={handleLogout}
          />
          <LibraryView
            books={books}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            langFilter={langFilter}
            onLangFilterChange={setLangFilter}
            onSelectBook={setSelectedBook}
            onDeleteBook={handleDeleteBook}
            onOpenUpload={() => (user ? setIsUploadOpen(true) : setIsAuthOpen(true))}
            loading={loading}
            user={user}
            onOpenAuth={() => setIsAuthOpen(true)}
          />
        </>
      )}

      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onUploaded={handleUploaded}
      />

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
