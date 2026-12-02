const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, dataDir, newId } = require('./db');

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(dataDir, '.jwt-secret');
  if (!fs.existsSync(file)) {
    const generated = require('crypto').randomBytes(48).toString('hex');
    fs.writeFileSync(file, generated, { mode: 0o600 });
    return generated;
  }
  return fs.readFileSync(file, 'utf8').trim();
}

const SECRET = loadSecret();
const TOKEN_EXPIRY = '30d';

function signToken(userId) {
  return jwt.sign({ sub: userId }, SECRET, { expiresIn: TOKEN_EXPIRY });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function checkPassword(password, stored) {
  if (!stored) return false;
  // Support legacy scrypt hashes if any were created, else bcrypt
  if (stored.startsWith('scrypt$')) {
    const crypto = require('crypto');
    const [, salt, hash] = stored.split('$');
    const test = crypto.scryptSync(password, salt, 64);
    const real = Buffer.from(hash, 'hex');
    return real.length === test.length && crypto.timingSafeEqual(real, test);
  }
  return bcrypt.compareSync(password, stored);
}

const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  plan: u.plan
});

function requireAuth({ allowQuery = false } = {}) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ')
      ? header.slice(7)
      : (allowQuery ? req.query.token : '');

    const payload = verifyToken(token);
    if (!payload || !payload.sub) {
      return res.status(401).json({ error: 'Please sign in to continue' });
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      return res.status(401).json({ error: 'User account not found' });
    }

    req.user = user;
    next();
  };
}

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many authentication attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.post('/register', authLimiter, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const name = String(req.body.name || '').trim().slice(0, 80);
  const password = String(req.body.password || '');

  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (!name) {
    return res.status(400).json({ error: 'Enter your name' });
  }
  if (password.length < 6 || password.length > 200) {
    return res.status(400).json({ error: 'Password must be between 6 and 200 characters' });
  }

  const existing = db.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const id = newId('usr');
  const hashed = hashPassword(password);
  db.prepare('INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)').run(
    id,
    email,
    name,
    hashed
  );

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.status(201).json({
    token: signToken(id),
    user: publicUser(user)
  });
});

router.post('/login', authLimiter, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !checkPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  res.json({
    token: signToken(user.id),
    user: publicUser(user)
  });
});

router.get('/me', requireAuth(), (req, res) => {
  res.json({ user: publicUser(req.user) });
});

module.exports = {
  router,
  requireAuth,
  signToken,
  verifyToken,
  hashPassword,
  checkPassword
};
