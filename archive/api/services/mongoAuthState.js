const {
  BufferJSON,
  proto,
  useMultiFileAuthState
} = require('@whiskeysockets/baileys');
const {
  getWhatsAppAuthCollection,
  isMongoAvailable,
  markMongoUnavailable,
  deleteWhatsAppAuth
} = require('../../services/mongoStore');

function encode(value) {
  return JSON.stringify(value, BufferJSON.replacer);
}

function decode(value) {
  return JSON.parse(value, BufferJSON.reviver);
}

async function usePersistentAuthState(phone, directory) {
  const local = await useMultiFileAuthState(directory);
  if (!isMongoAvailable()) return local;

  const collection = getWhatsAppAuthCollection();
  try {
    const savedCreds = await collection.findOne({ phone, type: 'creds', id: 'creds' });
    if (savedCreds) {
      Object.assign(local.state.creds, decode(savedCreds.value));
    } else {
      await collection.updateOne(
        { phone, type: 'creds', id: 'creds' },
        { $set: { phone, type: 'creds', id: 'creds', value: encode(local.state.creds) } },
        { upsert: true }
      );
    }
  } catch (error) {
    markMongoUnavailable(error);
    return local;
  }

  const localGet = local.state.keys.get.bind(local.state.keys);
  const localSet = local.state.keys.set.bind(local.state.keys);
  const keys = {
    async get(type, ids) {
      const values = await localGet(type, ids);
      if (!isMongoAvailable() || !ids.length) return values;
      try {
        const records = await collection.find({
          phone,
          type,
          id: { $in: ids }
        }).toArray();
        const foundIds = new Set(records.map(record => record.id));
        for (const record of records) {
          let value = decode(record.value);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value);
          }
          values[record.id] = value;
        }
        const missing = ids.filter(id => !foundIds.has(id) && values[id] != null);
        if (missing.length && isMongoAvailable()) {
          await collection.bulkWrite(missing.map(id => ({
            updateOne: {
              filter: { phone, type, id },
              update: { $set: { phone, type, id, value: encode(values[id]) } },
              upsert: true
            }
          })), { ordered: false });
        }
      } catch (error) {
        markMongoUnavailable(error);
      }
      return values;
    },
    async set(data) {
      await localSet(data);
      if (!isMongoAvailable()) return;

      const operations = [];
      for (const [type, values] of Object.entries(data)) {
        for (const [id, value] of Object.entries(values)) {
          if (value) {
            operations.push({
              updateOne: {
                filter: { phone, type, id },
                update: { $set: { phone, type, id, value: encode(value) } },
                upsert: true
              }
            });
          } else {
            operations.push({ deleteOne: { filter: { phone, type, id } } });
          }
        }
      }
      if (!operations.length) return;
      try {
        await collection.bulkWrite(operations, { ordered: false });
      } catch (error) {
        markMongoUnavailable(error);
      }
    }
  };

  return {
    state: { creds: local.state.creds, keys },
    async saveCreds() {
      await local.saveCreds();
      if (!isMongoAvailable()) return;
      try {
        await collection.updateOne(
          { phone, type: 'creds', id: 'creds' },
          { $set: { phone, type: 'creds', id: 'creds', value: encode(local.state.creds) } },
          { upsert: true }
        );
      } catch (error) {
        markMongoUnavailable(error);
      }
    }
  };
}

async function hasSavedAuthState(phone, directory) {
  if (isMongoAvailable()) {
    try {
      const saved = await getWhatsAppAuthCollection().findOne({
        phone,
        type: 'creds',
        id: 'creds'
      });
      if (saved) return true;
    } catch (error) {
      markMongoUnavailable(error);
    }
  }
  const fs = require('fs');
  const path = require('path');
  return fs.existsSync(path.join(directory, 'creds.json'));
}

async function clearSavedAuthState(phone) {
  await deleteWhatsAppAuth(phone);
}

module.exports = { usePersistentAuthState, hasSavedAuthState, clearSavedAuthState };
