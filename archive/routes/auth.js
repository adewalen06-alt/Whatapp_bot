// routes/auth.js
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { userConfigPath, loadUserConfig, saveUserConfig } = require('../services/userConfig');

const router = express.Router();

// ── In-memory token store (fine for single-instance dev/HF Spaces) ──
// For production, persist this in a file or use JWT.
const tokens = new Map(); // token -> { phone, createdAt }
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24h

function issueToken(phone) {
  const token = crypto.randomBytes(24).toString('hex');
  tokens.set(token, { phone, createdAt: Date.now() });
  return token;
}

function pruneTokens() {
  const now = Date.now();
  for (const [t, v] of tokens) {
    if (now - v.createdAt > TOKEN_TTL_MS) tokens.delete(t);
  }
}

// ── Signup: create session folder + config with a user-chosen password ──
router.post('/auth/signup', (req, res) => {
  const { phone, password } = req.body || {};
  const cleanPhone = String(phone || '').replace(/\D/g, '');

  if (!cleanPhone || cleanPhone.length < 7) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  if (!password || String(password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters' });
  }

  const cfgPath = userConfigPath(cleanPhone);
  if (fs.existsSync(cfgPath)) {
    return res.status(409).json({ error: 'Account already exists for this number' });
  }

  // Create the folder + config using the user's chosen password
  const dir = path.dirname(cfgPath);
  fs.mkdirSync(dir, { recursive: true });

  const newConfig = {
    ...require('../config'),
    password,                 // ⚠️ stored plaintext (same as existing design)
    phone: cleanPhone,
    selfMode: false,
    autoConnect: true,
    createdAt: new Date().toISOString()
  };
  fs.writeFileSync(cfgPath, JSON.stringify(newConfig, null, 2));
  console.log(`🆕 Signup: ${cleanPhone}`);

  const token = issueToken(cleanPhone);
  res.json({
    success: true,
    token,
    user: { phone: cleanPhone }
  });
});

// ── Login: validate against stored config.json password ──
router.post('/auth/login', (req, res) => {
  const { phone, password } = req.body || {};
  const cleanPhone = String(phone || '').replace(/\D/g, '');

  if (!cleanPhone) return res.status(400).json({ error: 'Phone required' });
  if (!password) return res.status(400).json({ error: 'Password required' });

  const cfgPath = userConfigPath(cleanPhone);
  if (!fs.existsSync(cfgPath)) {
    return res.status(404).json({ error: 'No account found for this number' });
  }

  let cfg;
  try {
    cfg = loadUserConfig(cleanPhone);
  } catch {
    return res.status(500).json({ error: 'Failed to load account' });
  }

  if (cfg.password !== password) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  const token = issueToken(cleanPhone);
  console.log(`🔓 Login: ${cleanPhone}`);
  res.json({
    success: true,
    token,
    user: { phone: cleanPhone, botName: cfg.botName || 'TopaiBot' }
  });
});

// ── Token check (used by frontend to know if session is still valid) ──
router.get('/auth/me', (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token' });

  pruneTokens();
  const entry = tokens.get(token);
  if (!entry) return res.status(401).json({ error: 'Invalid or expired token' });

  res.json({ success: true, user: { phone: entry.phone } });
});

// ── Logout ──
router.post('/auth/logout', (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (token) tokens.delete(token);
  res.json({ success: true });
});

// ── Export the token store so other routes can require auth later ──
router.tokens = tokens;
module.exports = { prefix: '/api', router, tokens };