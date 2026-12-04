const express = require('express');
const fs = require('fs');
const path = require('path');
const {
  userConfigPath,
  userDataDir,
  sessionDataDir,
  normalizePhone,
  loadUserConfig,
  saveUserConfig
} = require('../../services/userConfig');
const {
  hashPassword,
  verifyPassword,
  issueToken,
  requireAuth,
  revokeToken
} = require('../services/auth');

const router = express.Router();
const legacyRoot = path.join(__dirname, '..', '..', 'sessions');

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return leftBuffer.length === rightBuffer.length && require('crypto').timingSafeEqual(leftBuffer, rightBuffer);
}

function adminPhone() {
  try {
    return normalizePhone(process.env.ADMIN_PHONE || process.env.BOT_NUMBER);
  } catch {
    return '';
  }
}

function publicConfig(phone) {
  const safeConfig = { ...loadUserConfig(phone) };
  delete safeConfig.password;
  delete safeConfig.passwordHash;
  return safeConfig;
}

router.post('/auth/signup', (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.body?.phone);
  } catch {
    return res.status(400).json({ error: 'Enter a valid phone number' });
  }

  const password = String(req.body?.password || '');
  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ error: 'Password must be between 8 and 256 characters' });
  }
  if (phone === adminPhone()) {
    return res.status(409).json({ error: 'This phone number is reserved for the admin account' });
  }

  const configPath = userConfigPath(phone);
  const legacyConfigPath = path.join(legacyRoot, phone, 'config.json');
  if (fs.existsSync(configPath) || fs.existsSync(legacyConfigPath)) {
    return res.status(409).json({ error: 'An account already exists for this number' });
  }

  try {
    fs.mkdirSync(userDataDir(phone), { recursive: true, mode: 0o700 });
    sessionDataDir(phone);
    const config = JSON.parse(JSON.stringify(require('../../config')));
    config.phone = phone;
    config.ownerNumber = [phone];
    config.passwordHash = hashPassword(password);
    config.selfMode = false;
    config.autoConnect = true;
    config.disabledCommands = [];
    config.createdAt = new Date().toISOString();
    saveUserConfig(phone, config);
  } catch (error) {
    console.error('Account signup failed:', error);
    return res.status(500).json({ error: 'Could not create account' });
  }

  const token = issueToken(phone);
  res.status(201).json({
    success: true,
    token,
    user: { phone, role: 'user', botName: 'TopaiBot' }
  });
});

router.post('/auth/login', (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.body?.phone);
  } catch {
    return res.status(400).json({ error: 'Enter a valid phone number' });
  }

  const password = String(req.body?.password || '');
  if (!password) return res.status(400).json({ error: 'Password is required' });

  if (phone === adminPhone() && process.env.ADMIN_PASSWORD && safeEqual(password, process.env.ADMIN_PASSWORD)) {
    const token = issueToken(phone, 'admin');
    return res.json({ success: true, token, user: { phone, role: 'admin' } });
  }

  const configPath = userConfigPath(phone);
  const legacyConfigPath = path.join(legacyRoot, phone, 'config.json');
  if (!fs.existsSync(configPath) && !fs.existsSync(legacyConfigPath)) {
    return res.status(401).json({ error: 'Invalid phone number or password' });
  }

  try {
    const config = loadUserConfig(phone);
    const valid = config.passwordHash
      ? verifyPassword(password, config.passwordHash)
      : safeEqual(password, config.password || '');
    if (!valid) return res.status(401).json({ error: 'Invalid phone number or password' });

    if (!config.passwordHash) {
      delete config.password;
      config.passwordHash = hashPassword(password);
      saveUserConfig(phone, config);
    }

    const token = issueToken(phone);
    return res.json({
      success: true,
      token,
      user: { phone, role: 'user', botName: config.botName || 'TopaiBot' }
    });
  } catch (error) {
    console.error('Account login failed:', error);
    return res.status(500).json({ error: 'Could not load account' });
  }
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ success: true, user: { phone: req.authUser.phone, role: req.authUser.role } });
});

router.post('/auth/logout', (req, res) => {
  revokeToken(req);
  res.json({ success: true });
});

router.get('/user-config/:phone', requireAuth, (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
  } catch {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  if (req.authUser.role !== 'admin' && phone !== req.authUser.phone) {
    return res.status(403).json({ error: 'Cannot access another user’s config' });
  }
  if (!fs.existsSync(userConfigPath(phone)) && !fs.existsSync(path.join(legacyRoot, phone, 'config.json'))) {
    return res.status(404).json({ error: 'User config not found' });
  }

  try {
    res.json(publicConfig(phone));
  } catch (error) {
    console.error('User config read failed:', error);
    res.status(404).json({ error: 'User config not found' });
  }
});

router.post('/user-config/:phone', requireAuth, (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
  } catch {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  if (req.authUser.role !== 'admin' && phone !== req.authUser.phone) {
    return res.status(403).json({ error: 'Cannot edit another user’s config' });
  }
  if (!fs.existsSync(userConfigPath(phone)) && !fs.existsSync(path.join(legacyRoot, phone, 'config.json'))) {
    return res.status(404).json({ error: 'User config not found' });
  }

  try {
    const currentConfig = loadUserConfig(phone);
    const requestUpdates = req.body?.updates;
    if (!requestUpdates || typeof requestUpdates !== 'object' || Array.isArray(requestUpdates)) {
      return res.status(400).json({ error: 'Config updates must be an object' });
    }
    const updates = { ...requestUpdates };
    delete updates.phone;
    delete updates.password;
    delete updates.passwordHash;
    delete updates.role;
    saveUserConfig(phone, { ...currentConfig, ...updates });
    res.json({ success: true });
  } catch (error) {
    console.error('User config update failed:', error);
    res.status(500).json({ error: 'Could not update config' });
  }
});

module.exports = { prefix: '/api', router };
