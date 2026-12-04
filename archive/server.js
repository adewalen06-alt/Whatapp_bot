/**
 * Topai WhatsApp Bot - Multi-User Server
 * Supports multiple WhatsApp sessions via web UI
 * HuggingFace Spaces compatible (port 7860)
 */

process.env.PUPPETEER_SKIP_DOWNLOAD = 'true';
process.env.PUPPETEER_SKIP_CHROMIUM_DOWNLOAD = 'true';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { connectMongo } = require('./services/mongoStore');

const app = express();
const PORT = process.env.PORT || 7860;

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  const { sessions } = require('./api/services/sessionManager');
  res.json({ ok: true, sessions: sessions.size, uptime: process.uptime() });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
async function startServer() {
  await connectMongo();
  const { loadApiRoutes } = require('./api');
  const { restorePersistedSessions } = require('./api/services/sessionManager');
  loadApiRoutes(app);

  app.use(express.static(path.join(__dirname, 'public')));
  app.get('*', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/') || path.extname(req.path)) {
      return next();
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`\n🚀 Topai WhatsApp Bot Server running on port ${PORT}`);
    console.log(`🌐 Open: http://localhost:${PORT}\n`);
    try {
      await restorePersistedSessions();
    } catch (error) {
      console.error('Could not restore saved WhatsApp sessions:', error);
    }
  });
}

startServer().catch(error => {
  console.error('Could not start backend:', error);
  process.exitCode = 1;
});

process.on('uncaughtException', (err) => {
  if (err.code === 'ENOSPC') { console.error('⚠️ Disk full — cleanup needed'); return; }
  console.error('Uncaught Exception:', err.message);
});

process.on('unhandledRejection', (err) => {
  if (err?.message?.includes('rate-overlimit')) return;
  console.error('Unhandled Rejection:', err?.stack || err);
});
