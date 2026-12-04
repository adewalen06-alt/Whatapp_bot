const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const dataRoot = path.join(__dirname, '..', 'data');
const legacyRoot = path.join(__dirname, '..', 'sessions');
const deletedUsersPath = path.join(dataRoot, '.mongo-deleted-users.json');
const deletedAuthPath = path.join(dataRoot, '.mongo-deleted-auth.json');
const configCache = new Map();
let client;
let database;
let available = false;

function mongoErrorDetails(error) {
  const message = error?.message || String(error);
  return message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[MongoDB URI]');
}

function isMongoAvailable() {
  return available;
}

function getMongoStatus() {
  const key = process.env.MONGODB_KEY?.trim();
  const configured = Boolean(
    (key?.startsWith('mongodb://') || key?.startsWith('mongodb+srv://')) ||
    process.env.MONGO_URI?.trim()
  );
  return {
    configured,
    connected: available,
    storage: available ? 'mongodb' : 'local-files',
    database: available ? database.databaseName : null
  };
}

function getUserConfigsCollection() {
  if (!available) throw new Error('MongoDB is not available');
  return database.collection('user_configs');
}

function getWhatsAppAuthCollection() {
  if (!available) throw new Error('MongoDB is not available');
  return database.collection('whatsapp_auth');
}

function getAppSettingsCollection() {
  if (!available) throw new Error('MongoDB is not available');
  return database.collection('app_settings');
}

function markMongoUnavailable(error) {
  if (!available) return;
  available = false;
  console.error('MongoDB became unavailable; continuing with local files:', mongoErrorDetails(error));
}

function writeLocalConfig(phone, config) {
  const dir = path.join(dataRoot, phone);
  const configPath = path.join(dir, 'config.json');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${configPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, configPath);
}

function writeLocalJSON(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, filePath);
}

function readDeletedUsers() {
  if (!fs.existsSync(deletedUsersPath)) return [];
  const deletedUsers = JSON.parse(fs.readFileSync(deletedUsersPath, 'utf8'));
  return Array.isArray(deletedUsers) ? deletedUsers : [];
}

function writeDeletedUsers(phones) {
  fs.mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
  const tempPath = `${deletedUsersPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify([...new Set(phones)], null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, deletedUsersPath);
}

function readDeletedAuth() {
  if (!fs.existsSync(deletedAuthPath)) return [];
  const deletedPhones = JSON.parse(fs.readFileSync(deletedAuthPath, 'utf8'));
  return Array.isArray(deletedPhones) ? deletedPhones : [];
}

function writeDeletedAuth(phones) {
  fs.mkdirSync(dataRoot, { recursive: true, mode: 0o700 });
  const tempPath = `${deletedAuthPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify([...new Set(phones)], null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, deletedAuthPath);
}

async function migrateLocalConfigs(collection) {
  const phones = new Set();
  const deletedUsers = new Set(readDeletedUsers());
  for (const root of [dataRoot, legacyRoot]) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && /^\d{7,20}$/.test(entry.name)) phones.add(entry.name);
    }
  }

  for (const phone of phones) {
    if (deletedUsers.has(phone)) continue;
    const configPaths = [
      path.join(dataRoot, phone, 'config.json'),
      path.join(legacyRoot, phone, 'config.json')
    ];
    for (const configPath of configPaths) {
      if (!fs.existsSync(configPath)) continue;
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        config.phone = phone;
        await collection.updateOne(
          { phone },
          { $setOnInsert: { phone, config, updatedAt: new Date() } },
          { upsert: true }
        );
        break;
      } catch (error) {
        console.error(`Could not migrate local config for ${phone}:`, error.message);
        throw error;
      }
    }
  }
}

async function hydrateLocalConfigs(collection) {
  const deletedUsers = new Set(readDeletedUsers());
  const configs = await collection.find({}, { projection: { _id: 0, phone: 1, config: 1 } }).toArray();
  for (const entry of configs) {
    if (deletedUsers.has(entry.phone) || !/^\d{7,20}$/.test(entry.phone) ||
      !entry.config || typeof entry.config !== 'object') continue;
    const config = { ...entry.config, phone: entry.phone };
    configCache.set(entry.phone, config);
    writeLocalConfig(entry.phone, config);
  }
}

async function migrateLocalSettings(collection) {
  const localSettings = [
    ['global-config', path.join(dataRoot, 'global-config.json')],
    ['command-control', path.join(dataRoot, 'command-control.json')]
  ];
  for (const [key, filePath] of localSettings) {
    if (!fs.existsSync(filePath)) continue;
    const value = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    await collection.updateOne(
      { _id: key },
      { $setOnInsert: { value, updatedAt: new Date() } },
      { upsert: true }
    );
  }
}

async function hydrateLocalSettings(collection) {
  const localPaths = {
    'global-config': path.join(dataRoot, 'global-config.json'),
    'command-control': path.join(dataRoot, 'command-control.json')
  };
  const settings = await collection.find({
    _id: { $in: Object.keys(localPaths) }
  }).toArray();
  for (const setting of settings) {
    const filePath = localPaths[setting._id];
    if (filePath && setting.value && typeof setting.value === 'object') {
      writeLocalJSON(filePath, setting.value);
    }
  }
}

async function connectMongo() {
  const mongoKey = process.env.MONGODB_KEY?.trim();
  const uri = mongoKey?.startsWith('mongodb://') || mongoKey?.startsWith('mongodb+srv://')
    ? mongoKey
    : process.env.MONGO_URI?.trim();
  if (mongoKey && uri !== mongoKey) {
    console.warn('MONGODB_KEY must be a complete mongodb:// or mongodb+srv:// URI; falling back to MONGO_URI.');
  }
  if (!uri) {
    console.warn('MONGO_URI is not configured; using local JSON and WhatsApp session files.');
    return false;
  }

  const mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  try {
    await mongoClient.connect();
    const db = mongoClient.db(process.env.MONGO_DB_NAME || undefined);
    const users = db.collection('user_configs');
    await users.createIndex({ phone: 1 }, { unique: true });
    await db.collection('whatsapp_auth').createIndex(
      { phone: 1, type: 1, id: 1 },
      { unique: true }
    );
    const settings = db.collection('app_settings');
    client = mongoClient;
    database = db;
    available = true;
    const deletedUsers = readDeletedUsers();
    for (const phone of deletedUsers) {
      await Promise.all([
        users.deleteOne({ phone }),
        db.collection('whatsapp_auth').deleteMany({ phone })
      ]);
    }
    if (deletedUsers.length) writeDeletedUsers([]);
    const deletedAuth = readDeletedAuth();
    for (const phone of deletedAuth) {
      await db.collection('whatsapp_auth').deleteMany({ phone });
    }
    if (deletedAuth.length) writeDeletedAuth([]);
    await migrateLocalSettings(settings);
    await hydrateLocalSettings(settings);
    await migrateLocalConfigs(users);
    await hydrateLocalConfigs(users);
    console.log(`✅ MongoDB connected (${db.databaseName}); existing local accounts were synchronized`);
    return true;
  } catch (error) {
    available = false;
    await mongoClient.close().catch(() => {});
    console.error(`MongoDB connection or migration failed; using local files: ${mongoErrorDetails(error)}`);
    return false;
  }
}

function getCachedUserConfig(phone) {
  return configCache.get(phone);
}

function cacheUserConfig(phone, config) {
  configCache.set(phone, config);
}

function persistUserConfig(phone, config) {
  configCache.set(phone, config);
  if (!available) return;

  getUserConfigsCollection().updateOne(
    { phone },
    { $set: { phone, config, updatedAt: new Date() } },
    { upsert: true }
  ).catch(error => markMongoUnavailable(error));
}

function persistAppSetting(key, value) {
  if (!available) return;
  getAppSettingsCollection().updateOne(
    { _id: key },
    { $set: { value, updatedAt: new Date() } },
    { upsert: true }
  ).catch(error => markMongoUnavailable(error));
}

async function deleteUserData(phone) {
  configCache.delete(phone);
  if (!available) {
    writeDeletedUsers([...readDeletedUsers(), phone]);
    return;
  }
  try {
    await Promise.all([
      getUserConfigsCollection().deleteOne({ phone }),
      deleteWhatsAppAuth(phone)
    ]);
  } catch (error) {
    markMongoUnavailable(error);
    writeDeletedUsers([...readDeletedUsers(), phone]);
  }
}

async function deleteWhatsAppAuth(phone) {
  if (!available) {
    writeDeletedAuth([...readDeletedAuth(), phone]);
    return;
  }
  try {
    await getWhatsAppAuthCollection().deleteMany({ phone });
  } catch (error) {
    markMongoUnavailable(error);
    writeDeletedAuth([...readDeletedAuth(), phone]);
  }
}

async function closeMongo() {
  available = false;
  if (client) await client.close();
}

module.exports = {
  connectMongo,
  closeMongo,
  isMongoAvailable,
  getMongoStatus,
  getUserConfigsCollection,
  getWhatsAppAuthCollection,
  getAppSettingsCollection,
  getCachedUserConfig,
  cacheUserConfig,
  persistUserConfig,
  persistAppSetting,
  deleteUserData,
  deleteWhatsAppAuth,
  markMongoUnavailable
};
