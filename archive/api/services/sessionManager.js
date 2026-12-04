const fs = require('fs');
const path = require('path');
const pino = require('pino');
const {
  default: makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} = require('@whiskeysockets/baileys');
const {
  usePersistentAuthState,
  hasSavedAuthState,
  clearSavedAuthState
} = require('./mongoAuthState');

const handler = require('../../handler');
const {
  dataRoot,
  loadUserConfig,
  sessionDataDir,
  normalizePhone
} = require('../../services/userConfig');
const { broadcastToPhone } = require('./sse');

const sessions = new Map();
const silentLogger = pino({ level: 'silent' });
const legacySessionsDir = path.join(__dirname, '..', '..', 'sessions');
let restorePromise = null;

function sessionDir(phone) {
  return sessionDataDir(phone);
}

function classifyDisconnect(code, reason) {
  const conflict = code === DisconnectReason.connectionReplaced || /conflict/i.test(reason);
  return {
    conflict,
    loggedOut: code === DisconnectReason.loggedOut && !conflict
  };
}

async function startSession(phone, method = 'qr', reconnectAttempts = 0) {
  const cleanPhone = phone.replace(/\D/g, '');

  if (sessions.has(cleanPhone)) {
    const existing = sessions.get(cleanPhone);
    if (existing.status === 'connected') {
      return { success: false, error: 'Already connected' };
    }
    if (existing.disconnectCode === 405 && existing.status === 'error') {
      return {
        success: false,
        error: existing.error || 'WhatsApp rejected this saved session (405). Reset pairing before connecting again.'
      };
    }
    if (['connecting', 'awaiting_pair', 'reconnecting'].includes(existing.status)) {
      return { success: true, alreadyRunning: true, status: existing.status };
    }
    try {
      existing.stopping = true;
      clearTimeout(existing.reconnectTimer);
      existing.sock?.end?.();
    } catch (error) {
      console.error(`[${cleanPhone}] Could not close previous socket before retry:`, error.message);
    }
    sessions.delete(cleanPhone);
  }

  const sessionData = {
    status: 'connecting',
    verified: false,
    pairCode: null,
    sock: null,
    reconnectTimer: null,
    config: null,
    stopping: false,
    pairingCodeRequested: false,
    reconnectAttempts,
    error: null,
    disconnectCode: null
  };
  sessions.set(cleanPhone, sessionData);

  try {
    const dir = sessionDir(cleanPhone);
    const { state, saveCreds } = await usePersistentAuthState(cleanPhone, dir);
    const { version } = await fetchLatestBaileysVersion();
    if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) {
      return { success: false, error: 'Connection was cancelled' };
    }

    const userConfig = loadUserConfig(cleanPhone);
    sessionData.config = userConfig;

    const usePairCode = method === 'pair';

    const sock = makeWASocket({
      version,
      logger: silentLogger,
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      auth: state,
      syncFullHistory: false,
      downloadHistory: false,
      markOnlineOnConnect: false,
      getMessage: async () => undefined
    });

    sock.ev.on('connection.update', (update) => {
      console.log(`[${cleanPhone}] 🔍 Connection Update:`, JSON.stringify({
        connection: update.connection,
        lastDisconnect: update.lastDisconnect ? {
          error: update.lastDisconnect.error?.message,
          code: update.lastDisconnect.error?.output?.statusCode || update.lastDisconnect.error?.statusCode,
          isBoom: update.lastDisconnect.isBoom
        } : null,
        receivedPendingNotifications: update.receivedPendingNotifications,
        isNewLogin: update.isNewLogin
      }, null, 2));
    });

    sessionData.sock = sock;
    sock.topaiPhone = cleanPhone;

    sock.ev.on('creds.update', async () => {
      if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;
      try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await saveCreds();
      } catch (err) {
        console.error(`[${cleanPhone}] Could not save WhatsApp credentials:`, err.message);
      }
    });

    const handleConnectionUpdate = async (update) => {
      if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;
      const { connection, lastDisconnect, qr } = update;
      console.log(`🔄 [${cleanPhone}] Update: ${connection || (qr ? 'QR Generated' : 'unknown')}`);

      if (qr && usePairCode && !state.creds.registered && !sessionData.pairCode && !sessionData.pairingCodeRequested) {
        sessionData.pairingCodeRequested = true;
        try {
          console.log(`⏳ [${cleanPhone}] Socket ready, requesting pairing code...`);
          const code = await sock.requestPairingCode(cleanPhone);
          if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;
          const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
          console.log(`🔑 [${cleanPhone}] Pair code generated: ${formatted}`);
          sessionData.pairCode = formatted;
          sessionData.status = 'awaiting_pair';
          broadcastToPhone(cleanPhone, { status: 'pair_code', pairCode: formatted });
        } catch (err) {
          console.error(`❌ [${cleanPhone}] Pair code error:`, err.message);
          sessionData.status = 'error';
          broadcastToPhone(cleanPhone, { status: 'error', error: err.message });
        }
      }

      if (connection === 'open') {
        sessionData.reconnectAttempts = 0;
        sessionData.error = null;
        const botNumber = sock.user?.id?.split(':')[0] || cleanPhone;
        const currentConfig = loadUserConfig(cleanPhone);
        sessionData.config = currentConfig;

        console.log(`✅ [${cleanPhone}] Socket open as ${botNumber}. Verifying with DM...`);

        await new Promise(resolve => setTimeout(resolve, 3000));
        if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;

        const welcomeText = `👋 *Welcome to ${currentConfig.botName || 'TopaiBot'}!*\n\nYour bot is now connected and verified.\n\n📱 *Phone:* ${cleanPhone}\n\n> Manage your account with the password you chose during signup.`;

        let dmSuccess = false;
        try {
          await sock.sendMessage(sock.user.id, { text: welcomeText });
          dmSuccess = true;
          console.log(`📩 Welcome DM sent successfully to ${cleanPhone}`);
        } catch (err) {
          console.error(`❌ [${cleanPhone}] Welcome DM failed:`, err.message);
        }

        if (dmSuccess) {
          sessionData.status = 'connected';
          sessionData.verified = true;
          sessionData.pairCode = null;
          broadcastToPhone(cleanPhone, { status: 'connected', verified: true, botNumber });
          console.log(`🎉 [${cleanPhone}] Bot verified and ready.`);
        } else {
          sessionData.status = 'error';
          sessionData.verified = false;
          broadcastToPhone(cleanPhone, { status: 'error', error: 'Connected but failed to send verification DM. Please try disconnecting and reconnecting.' });
          console.log(`⚠️ [${cleanPhone}] Bot not verified. DM failed.`);
        }

        try { await handler.initializeAntiCall(sock); } catch (_) {}
      }

      if (connection === 'close') {
        if (sessions.get(cleanPhone) !== sessionData) return;
        if (sessionData.stopping) {
          sessions.delete(cleanPhone);
          return;
        }
        const code = lastDisconnect?.error?.output?.statusCode;
        const reason = lastDisconnect?.error?.message || 'Unknown disconnect reason';
        const { conflict, loggedOut } = classifyDisconnect(code, reason);
        console.log(`❌ [${cleanPhone}] Closed. Code: ${code} | Logged Out: ${loggedOut} | Reason: ${reason}`);

        if (conflict) {
          clearTimeout(sessionData.reconnectTimer);
          sessionData.status = 'error';
          sessionData.verified = false;
          sessionData.disconnectCode = code;
          sessionData.error = 'WhatsApp closed this connection because of a session conflict. Saved credentials were preserved. Stop any other bot process using this account, then reconnect.';
          broadcastToPhone(cleanPhone, { status: 'error', error: sessionData.error });
          console.warn(`[${cleanPhone}] Connection conflict; automatic reconnect paused and saved credentials preserved.`);
          return;
        }

        if (loggedOut) {
          clearTimeout(sessionData.reconnectTimer);
          sessionData.status = 'logged_out';
          sessionData.verified = false;
          broadcastToPhone(cleanPhone, { status: 'logged_out' });
          try {
            fs.rmSync(sessionDir(cleanPhone), { recursive: true, force: true });
          } catch (error) {
            console.error(`[${cleanPhone}] Could not clear logged-out auth files:`, error.message);
          }
          await clearSavedAuthState(cleanPhone);
          sessions.delete(cleanPhone);
        } else {
          let currentConfig;
          try {
            currentConfig = loadUserConfig(cleanPhone);
          } catch (error) {
            console.error(`[${cleanPhone}] Could not load config after disconnect:`, error.message);
          }
          if (currentConfig?.autoConnect === false) {
            sessionData.status = 'disconnected';
            sessionData.verified = false;
            sessions.delete(cleanPhone);
            broadcastToPhone(cleanPhone, { status: 'disconnected', reason: 'auto_connect_disabled' });
            return;
          }
          if (code === 405) {
            sessionData.status = 'error';
            sessionData.verified = false;
            sessionData.disconnectCode = code;
            sessionData.error = 'WhatsApp rejected the connection (405). Automatic retries are paused. Check server network/version; if it persists, reset saved pairing and link again.';
            broadcastToPhone(cleanPhone, { status: 'error', error: sessionData.error });
            console.error(`[${cleanPhone}] ❌ 405 Error Details:`, {
              code,
              disconnectCode: sessionData.disconnectCode,
              lastDisconnect: lastDisconnect ? {
                error: lastDisconnect.error?.message,
                code: lastDisconnect.error?.output?.statusCode || lastDisconnect.error?.statusCode,
                isBoom: lastDisconnect.isBoom,
                data: lastDisconnect.error?.data,
                output: lastDisconnect.error?.output
              } : 'N/A',
              sockState: sock.user ? 'has_user' : 'no_user',
              timestamp: new Date().toISOString()
            });
            return;
          }
          sessionData.status = 'reconnecting';
          sessionData.verified = false;
          broadcastToPhone(cleanPhone, { status: 'reconnecting' });
          clearTimeout(sessionData.reconnectTimer);
          const nextAttempt = sessionData.reconnectAttempts + 1;
          const delay = Math.min(4000 * (2 ** sessionData.reconnectAttempts), 60000);
          sessionData.reconnectTimer = setTimeout(() => {
            if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;
            sessions.delete(cleanPhone);
            startSession(cleanPhone, method, nextAttempt).catch(error => {
              console.error(`[${cleanPhone}] Reconnect failed:`, error.message);
            });
          }, delay);
        }
      }
    };

    sock.ev.on('connection.update', update => {
      handleConnectionUpdate(update).catch(error => {
        console.error(`[${cleanPhone}] Connection update handler failed:`, error);
        if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) return;
        sessionData.status = 'error';
        sessionData.verified = false;
        sessionData.error = 'Could not process the WhatsApp connection update. Check backend logs and try reconnecting.';
        broadcastToPhone(cleanPhone, {
          status: 'error',
          error: sessionData.error
        });
      });
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify' && type !== 'append') return;

      for (const msg of messages) {
        if (!msg.message || !msg.key?.id) continue;
        const from = msg.key.remoteJid;
        if (!from || from.includes('@broadcast') || from.includes('@newsletter')) continue;

        const msgAge = msg.messageTimestamp ? Date.now() - msg.messageTimestamp * 1000 : 0;
        if (msgAge > 5 * 60 * 1000) continue;

        console.log(`📨 [MESSAGE] Type: ${type} | From: ${from} | fromMe: ${msg.key.fromMe} | Text: ${msg.message?.conversation || msg.message?.extendedTextMessage?.text || 'Media'}`);

        handler.handleMessage(sock, msg).catch(err => {
          if (!err.message?.includes('rate-overlimit')) {
            console.error(`[${cleanPhone}] Handler error:`, err.message);
          }
        });
      }
    });

    sock.ev.on('group-participants.update', async (update) => {
      try { await handler.handleGroupUpdate(sock, update); } catch (_) {}
    });

    return { success: true };
  } catch (err) {
    if (sessions.get(cleanPhone) !== sessionData || sessionData.stopping) {
      return { success: false, error: 'Connection was cancelled' };
    }
    sessionData.status = 'error';
    sessionData.error = err.message;
    broadcastToPhone(cleanPhone, { status: 'error', error: err.message });
    return { success: false, error: err.message };
  }
}

function getSessionsCount() {
  return sessions.size;
}

function stopSession(phone) {
  const cleanPhone = phone.replace(/\D/g, '');
  const sessionData = sessions.get(cleanPhone);
  if (!sessionData) return false;

  sessionData.stopping = true;
  clearTimeout(sessionData.reconnectTimer);
  try {
    sessionData.sock?.end?.();
  } catch (error) {
    sessionData.stopping = false;
    throw error;
  }
  sessions.delete(cleanPhone);
  broadcastToPhone(cleanPhone, { status: 'disconnected' });
  return true;
}

async function resetSession(phone) {
  const cleanPhone = phone.replace(/\D/g, '');
  const sessionData = sessions.get(cleanPhone);
  if (sessionData) {
    sessionData.stopping = true;
    clearTimeout(sessionData.reconnectTimer);
    try {
      sessionData.sock?.end?.();
    } catch (error) {
      sessionData.stopping = false;
      throw error;
    }
    sessions.delete(cleanPhone);
  }
  fs.rmSync(sessionDir(cleanPhone), { recursive: true, force: true });
  await clearSavedAuthState(cleanPhone);
  broadcastToPhone(cleanPhone, { status: 'reset' });
  return true;
}

async function restorePersistedSessions() {
  if (restorePromise) return restorePromise;

  restorePromise = (async () => {
    const phones = new Set();
    for (const root of [dataRoot, legacySessionsDir]) {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !/^\d{7,20}$/.test(entry.name)) continue;
        try {
          phones.add(normalizePhone(entry.name));
        } catch (error) {
          console.warn(`Skipping invalid saved session directory ${entry.name}:`, error.message);
        }
      }
    }

    let restored = 0;
    for (const phone of phones) {
      try {
        const config = loadUserConfig(phone);
        if (config.autoConnect === false) continue;

        const dir = sessionDir(phone);
        if (!await hasSavedAuthState(phone, dir)) {
          console.log(`⏭️  No saved WhatsApp credentials for ${phone}; pair the account to enable auto-connect`);
          continue;
        }

        const result = await startSession(phone, 'qr');
        if (result.success) {
          restored++;
          console.log(`♻️  Restoring WhatsApp session for ${phone}`);
        } else {
          console.error(`[${phone}] Could not restore WhatsApp session:`, result.error);
        }
      } catch (error) {
        console.error(`[${phone}] Could not restore saved WhatsApp session:`, error.message);
      }
    }

    if (restored) console.log(`✅ Started ${restored} saved WhatsApp session(s)`);
    return restored;
  })();

  try {
    return await restorePromise;
  } finally {
    restorePromise = null;
  }
}

module.exports = {
  sessions,
  startSession,
  stopSession,
  resetSession,
  restorePersistedSessions,
  getSessionsCount,
  sessionDir,
  classifyDisconnect
};