const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const baseConfig = require('../config');
const { getCachedUserConfig, cacheUserConfig, persistUserConfig } = require('./mongoStore');
const dataRoot = path.join(__dirname, '..', 'data');
const legacyRoot = path.join(__dirname, '..', 'sessions');

function normalizePhone(phone) {
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  if (cleanPhone.length < 7 || cleanPhone.length > 20) {
    throw new Error('Invalid phone number');
  }
  return cleanPhone;
}

function userDataDir(phone) {
  return path.join(dataRoot, normalizePhone(phone));
}

function userConfigPath(phone) {
  return path.join(userDataDir(phone), 'config.json');
}

function sessionDataDir(phone) {
  const cleanPhone = normalizePhone(phone);
  const dir = path.join(userDataDir(cleanPhone), 'session');
  const legacyDir = path.join(legacyRoot, cleanPhone);

  fs.mkdirSync(path.dirname(dir), { recursive: true, mode: 0o700 });
  if (!fs.existsSync(dir) && fs.existsSync(legacyDir)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.cpSync(legacyDir, dir, {
      recursive: true,
      filter: source => path.basename(source) !== 'config.json'
    });
  }

  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function generatePassword() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function writeConfig(phone, config) {
  const configPath = userConfigPath(phone);
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${configPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, configPath);
}

function loadUserConfig(phone) {
  const cleanPhone = normalizePhone(phone);
  const cachedConfig = getCachedUserConfig(cleanPhone);
  if (cachedConfig) return cachedConfig;

  const configPath = userConfigPath(cleanPhone);

  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    cacheUserConfig(cleanPhone, config);
    return config;
  }

  const legacyConfigPath = path.join(legacyRoot, cleanPhone, 'config.json');
  if (fs.existsSync(legacyConfigPath)) {
    const migratedConfig = JSON.parse(fs.readFileSync(legacyConfigPath, 'utf8'));
    migratedConfig.phone = cleanPhone;
    writeConfig(cleanPhone, migratedConfig);
    cacheUserConfig(cleanPhone, migratedConfig);
    persistUserConfig(cleanPhone, migratedConfig);
    return migratedConfig;
  }

  const newConfig = {
    ...baseConfig,
    password: generatePassword(),
    phone: cleanPhone,
    selfMode: false,
    autoConnect: true,
    disabledCommands: [],
    createdAt: new Date().toISOString()
  };
  writeConfig(cleanPhone, newConfig);
  cacheUserConfig(cleanPhone, newConfig);
  persistUserConfig(cleanPhone, newConfig);
  return newConfig;
}

function saveUserConfig(phone, newConfig) {
  const cleanPhone = normalizePhone(phone);
  const config = { ...newConfig, phone: cleanPhone };
  writeConfig(cleanPhone, config);
  persistUserConfig(cleanPhone, config);
}

module.exports = {
  dataRoot,
  userDataDir,
  userConfigPath,
  sessionDataDir,
  normalizePhone,
  generatePassword,
  loadUserConfig,
  saveUserConfig
};
