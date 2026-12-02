const TOKEN_KEY = 'korveniq_reader_token';

export const authStorage = {
  getToken: () => (typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null),
  setToken: (token) => {
    if (typeof window !== 'undefined') {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    }
  },
  clearToken: () => {
    if (typeof window !== 'undefined') localStorage.removeItem(TOKEN_KEY);
  }
};

async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = authStorage.getToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  let data = null;
  try {
    data = await res.json();
  } catch { /* empty body */ }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  register: async ({ email, password, name }) => {
    const data = await request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, name })
    });
    if (data.token) authStorage.setToken(data.token);
    return data;
  },
  login: async ({ email, password }) => {
    const data = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (data.token) authStorage.setToken(data.token);
    return data;
  },
  getMe: () => request('/api/auth/me'),
  logout: () => authStorage.clearToken(),

  // Formats
  getFormats: () => request('/api/formats'),

  // Library
  listBooks: ({ q = '', lang = '' } = {}) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (lang) p.set('lang', lang);
    return request(`/api/books?${p}`);
  },
  getBook: (id) => request(`/api/books/${encodeURIComponent(id)}`),
  getPage: (id, n) => request(`/api/books/${encodeURIComponent(id)}/pages/${n}`),
  deleteBook: (id) => request(`/api/books/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  saveProgress: (id, page, sentence) =>
    request(`/api/books/${encodeURIComponent(id)}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page, sentence })
    }),

  // Multi-format upload with progress
  uploadBook: (file, fields = {}, onProgress) =>
    new Promise((resolve, reject) => {
      const form = new FormData();
      Object.entries(fields).forEach(([k, v]) => v && form.append(k, v));
      form.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/books');
      const token = authStorage.getToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (e) =>
        e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error((data && data.error) || `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(form);
    }),

  // Translation and TTS
  translateSentences: ({ sentences, source, target }) =>
    request('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sentences, source, target })
    }),
  getTtsProviders: () => request('/api/tts/providers'),
  synthesizeTts: async ({ provider, text, lang, voice, speed }) => {
    const token = authStorage.getToken();
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ provider, text, lang, voice, speed })
    });
    if (!res.ok) {
      let data;
      try { data = await res.json(); } catch { /* ignore */ }
      throw new Error((data && data.error) || `TTS request failed (${res.status})`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }
};
