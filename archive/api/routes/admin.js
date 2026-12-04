const express = require('express');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const {
  dataRoot,
  userDataDir,
  userConfigPath,
  normalizePhone,
  loadUserConfig,
  saveUserConfig
} = require('../../services/userConfig');
const { sessions, stopSession } = require('../services/sessionManager');
const { requireAuth, requireAdmin, revokeUserTokens } = require('../services/auth');
const {
  readGlobalControl,
  setGlobalCommandEnabled,
  setUserCommandEnabled
} = require('../services/commandControl');
const { commands } = require('../../handler');
const globalConfig = require('../../config');
const { deleteUserData, persistAppSetting } = require('../../services/mongoStore');

const router = express.Router();
const legacyRoot = path.join(__dirname, '..', '..', 'sessions');
const commandNames = [...new Set([...commands.values()].map(command => command.name).filter(Boolean))].sort();

router.use(requireAuth, requireAdmin);

function assertCommand(name) {
  if (!commandNames.includes(name)) {
    const error = new Error('Unknown command');
    error.status = 404;
    throw error;
  }
}

function safeUserConfig(config) {
  const safeConfig = { ...config };
  delete safeConfig.password;
  delete safeConfig.passwordHash;
  return safeConfig;
}

function listKnownPhones() {
  const phones = new Set();
  for (const root of [dataRoot, legacyRoot]) {
    if (!fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root)) {
      if (/^\d{7,20}$/.test(name)) phones.add(name);
    }
  }
  return [...phones].sort();
}

function mergeInheritedConfig(userConfig, previousGlobal, nextGlobal) {
  const merged = { ...userConfig };
  for (const [key, nextValue] of Object.entries(nextGlobal)) {
    const previousValue = previousGlobal[key];
    if (!Object.prototype.hasOwnProperty.call(userConfig, key)) {
      merged[key] = nextValue;
    } else if (isDeepStrictEqual(userConfig[key], previousValue)) {
      merged[key] = nextValue;
    } else if (
      userConfig[key] && typeof userConfig[key] === 'object' && !Array.isArray(userConfig[key]) &&
      previousValue && typeof previousValue === 'object' && !Array.isArray(previousValue) &&
      nextValue && typeof nextValue === 'object' && !Array.isArray(nextValue)
    ) {
      merged[key] = mergeInheritedConfig(userConfig[key], previousValue, nextValue);
    }
  }
  return merged;
}

router.get('/users', (req, res) => {
  const users = [];
  const errors = [];
  for (const phone of listKnownPhones()) {
    const currentPath = userConfigPath(phone);
    const legacyPath = path.join(legacyRoot, phone, 'config.json');
    if (!fs.existsSync(currentPath) && !fs.existsSync(legacyPath)) continue;

    try {
      const config = loadUserConfig(phone);
      users.push({
        phone,
        status: sessions.get(phone)?.status || 'stopped',
        botNumber: sessions.get(phone)?.sock?.user?.id?.split(':')[0] || null,
        botName: config.botName || 'TopaiBot',
        config: safeUserConfig(config)
      });
    } catch (error) {
      console.error(`Admin could not load user config ${phone}:`, error);
      errors.push(phone);
    }
  }
  if (errors.length) {
    return res.status(500).json({
      error: 'Could not load one or more user configs',
      phones: errors
    });
  }
  res.json({ users });
});

router.get('/commands', (req, res) => {
  res.json({
    commands: commandNames,
    disabledCommands: readGlobalControl().disabledCommands
  });
});

router.get('/global-config', (req, res) => {
  res.json({ config: globalConfig });
});

router.get('/setup', (req, res) => {
  res.json({
    adminPhone: process.env.ADMIN_PHONE || process.env.BOT_NUMBER || '',
    adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD)
  });
});

router.put('/global-config', (req, res) => {
  const updates = req.body?.config;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return res.status(400).json({ error: 'config must be a JSON object' });
  }
  if ('password' in updates || 'passwordHash' in updates) {
    return res.status(400).json({ error: 'Authentication credentials are not bot configuration' });
  }

  try {
    const configPath = path.join(dataRoot, 'global-config.json');
    const nextConfig = {
      ...globalConfig,
      ...updates,
      defaultGroupSettings: { ...globalConfig.defaultGroupSettings, ...updates.defaultGroupSettings },
      apiKeys: { ...globalConfig.apiKeys, ...updates.apiKeys },
      messages: { ...globalConfig.messages, ...updates.messages },
      social: { ...globalConfig.social, ...updates.social }
    };
    fs.mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
    const tempPath = `${configPath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(updates, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, configPath);
    persistAppSetting('global-config', updates);
    const failedPhones = [];
    for (const phone of listKnownPhones()) {
      if (!fs.existsSync(userConfigPath(phone)) && !fs.existsSync(path.join(legacyRoot, phone, 'config.json'))) continue;
      try {
        const userConfig = loadUserConfig(phone);
        saveUserConfig(phone, mergeInheritedConfig(userConfig, globalConfig, nextConfig));
      } catch (error) {
        console.error(`Admin could not apply global config to ${phone}:`, error);
        failedPhones.push(phone);
      }
    }
    for (const key of Object.keys(globalConfig)) delete globalConfig[key];
    Object.assign(globalConfig, nextConfig);
    if (failedPhones.length) {
      return res.status(500).json({
        error: `Global config was saved, but could not be applied to: ${failedPhones.join(', ')}`
      });
    }
    res.json({ success: true, config: globalConfig });
  } catch (error) {
    console.error('Admin could not update global config:', error);
    res.status(500).json({ error: 'Could not save global config' });
  }
});

router.put('/commands/:command', (req, res) => {
  try {
    assertCommand(req.params.command);
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ error: 'enabled must be a boolean' });
    }
    const control = setGlobalCommandEnabled(req.params.command, req.body.enabled);
    res.json({ success: true, disabledCommands: control.disabledCommands });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Could not update command' });
  }
});

router.put('/users/:phone/config', (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
  } catch {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  const updates = req.body?.config;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return res.status(400).json({ error: 'config must be a JSON object' });
  }
  if (!fs.existsSync(userConfigPath(phone)) && !fs.existsSync(path.join(legacyRoot, phone, 'config.json'))) {
    return res.status(404).json({ error: 'User config not found' });
  }

  try {
    const current = loadUserConfig(phone);
    const safeUpdates = { ...updates };
    delete safeUpdates.password;
    delete safeUpdates.passwordHash;
    delete safeUpdates.role;
    const next = { ...current, ...safeUpdates, phone };
    saveUserConfig(phone, next);
    res.json({ success: true });
  } catch (error) {
    console.error(`Admin could not update config ${phone}:`, error);
    res.status(500).json({ error: 'Could not update user config' });
  }
});

router.put('/users/:phone/commands/:command', (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
    assertCommand(req.params.command);
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  if (typeof req.body?.enabled !== 'boolean') {
    return res.status(400).json({ error: 'enabled must be a boolean' });
  }
  if (!fs.existsSync(userConfigPath(phone)) && !fs.existsSync(path.join(legacyRoot, phone, 'config.json'))) {
    return res.status(404).json({ error: 'User config not found' });
  }

  try {
    const config = setUserCommandEnabled(phone, req.params.command, req.body.enabled);
    res.json({ success: true, disabledCommands: config.disabledCommands });
  } catch (error) {
    console.error(`Admin could not change command setting for ${phone}:`, error);
    res.status(500).json({ error: 'Could not update user command settings' });
  }
});

router.post('/users/:phone/stop', (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
  } catch {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  try {
    res.json({ success: true, stopped: stopSession(phone) });
  } catch (error) {
    console.error(`Admin could not stop bot ${phone}:`, error);
    res.status(500).json({ error: 'Could not stop bot' });
  }
});

router.delete('/users/:phone', async (req, res) => {
  let phone;
  try {
    phone = normalizePhone(req.params.phone);
  } catch {
    return res.status(400).json({ error: 'Invalid phone number' });
  }
  let configuredAdminPhone = '';
  try {
    configuredAdminPhone = normalizePhone(process.env.ADMIN_PHONE || process.env.BOT_NUMBER);
  } catch {}
  if (phone === configuredAdminPhone || phone === req.authUser.phone) {
    return res.status(403).json({ error: 'The admin account cannot be deleted here' });
  }

  try {
    stopSession(phone);
    revokeUserTokens(phone);
    await deleteUserData(phone);
    fs.rmSync(userDataDir(phone), { recursive: true, force: true });
    fs.rmSync(path.join(legacyRoot, phone), { recursive: true, force: true });
    res.json({ success: true });
  } catch (error) {
    console.error(`Admin could not delete user ${phone}:`, error);
    res.status(500).json({ error: 'Could not delete user data' });
  }
});

module.exports = { prefix: '/api/admin', router };
