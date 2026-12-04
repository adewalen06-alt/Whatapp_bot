const path = require('path');
const fs = require('fs');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} = require('@whiskeysockets/baileys');

const handler = require('../handler');
const { loadUserConfig } = require('./userConfig');
const { broadcastToPhone } = require('./sse');

const sessions = new Map();
const silentLogger = pino({ level: 'silent' });

function sessionDir(phone) {
  const dir = path.join(__dirname, '..', 'sessions', phone);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function startSession(phone, method = 'pair') {
  const cleanPhone = phone.replace(/\D/g, '');

  if (sessions.has(cleanPhone)) {
    const existing = sessions.get(cleanPhone);
    if (existing.status === 'connected') {
      return { success: false, error: 'Already connected' };
    }
    try {
      existing.sock?.end?.();
      await new Promise(r => setTimeout(r, 1000));
    } catch (_) {}
    sessions.delete(cleanPhone);
  }

  const sessionData = {
    status: 'connecting',
    verified: false,
    pairCode: null,
    sock: null,
    reconnectTimer: null,
    config: null
  };
  sessions.set(cleanPhone, sessionData);

  try {
    const dir = sessionDir(cleanPhone);
    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const { version } = await fetchLatestBaileysVersion();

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

    sessionData.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await saveCreds();
      } catch (err) {
        if (err.code !== 'ENOENT') console.error('Save creds error:', err.message);
      }
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;
      console.log(`🔄 [${cleanPhone}] Update: ${connection || (qr ? 'QR Generated' : 'unknown')}`);

      if (qr && usePairCode && !state.creds.registered && !sessionData.pairCode) {
        try {
          console.log(`⏳ [${cleanPhone}] Socket ready, requesting pairing code...`);
          const code = await sock.requestPairingCode(cleanPhone);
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
        const botNumber = sock.user?.id?.split(':')[0] || cleanPhone;
        const currentConfig = loadUserConfig(cleanPhone);
        sessionData.config = currentConfig;

        console.log(`✅ [${cleanPhone}] Socket open as ${botNumber}. Verifying with DM...`);
        await new Promise(r => setTimeout(r, 3000));

        const welcomeText = `👋 *Welcome to ${currentConfig.botName || 'TopaiBot'}!*\n\nYour bot is now connected and verified.\n\n📱 *Phone:* ${cleanPhone}\n🔑 *Password:* ${currentConfig.password}\n\n> Keep this password safe. You will need it to log into the Bot Settings dashboard.`;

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
          broadcastToPhone(cleanPhone, {
            status: 'error',
            error: 'Connected but failed to send verification DM. Please try disconnecting and reconnecting.'
          });
          console.log(`⚠️ [${cleanPhone}] Bot not verified. DM failed.`);
        }

        try { await handler.initializeAntiCall(sock); } catch (_) {}
      }

      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        console.log(`❌ [${cleanPhone}] Closed. Code: ${code} | Logged Out: ${loggedOut}`);

        if (loggedOut) {
          sessionData.status = 'logged_out';
          sessionData.verified = false;
          broadcastToPhone(cleanPhone, { status: 'logged_out' });
          try { fs.rmSync(sessionDir(cleanPhone), { recursive: true, force: true }); } catch (_) {}
          sessions.delete(cleanPhone);
        } else {
          sessionData.status = 'reconnecting';
          sessionData.verified = false;
          broadcastToPhone(cleanPhone, { status: 'reconnecting' });
          sessionData.reconnectTimer = setTimeout(() => startSession(cleanPhone, method), 4000);
        }
      }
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
    sessionData.status = 'error';
    broadcastToPhone(cleanPhone, { status: 'error', error: err.message });
    return { success: false, error: err.message };
  }
}

async function restorePersistedSessions() {
  const sessionsDir = path.join(__dirname, '..', 'sessions');
  if (!fs.existsSync(sessionsDir)) return;

  const folders = fs.readdirSync(sessionsDir);
  let restored = 0;

  for (const phone of folders) {
    const phoneDir = path.join(sessionsDir, phone);
    if (!fs.statSync(phoneDir).isDirectory()) continue;

    const credsPath = path.join(phoneDir, 'creds.json');
    if (!fs.existsSync(credsPath)) continue;

    let userConfig = null;
    try {
      const cfgPath = path.join(phoneDir, 'config.json');
      if (fs.existsSync(cfgPath)) {
        userConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      }
    } catch (_) {}

    if (userConfig && userConfig.autoConnect === false) {
      console.log(`⏸️  Skipping ${phone} (autoConnect disabled)`);
      continue;
    }

    console.log(`♻️  Restoring session for ${phone}...`);
    await startSession(phone, 'pair');
    restored++;
  }

  if (restored > 0) console.log(`✅ Restored ${restored} session(s)`);
}

module.exports = { sessions, startSession, restorePersistedSessions, sessionDir };