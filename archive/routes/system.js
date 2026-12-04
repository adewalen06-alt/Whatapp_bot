// routes/system.js
const express = require('express');
const { getStatus } = require('../services/status');
const { sessions } = require('../services/sessionManager');

const router = express.Router();

/**
 * GET /api/ping
 * Ultra-light liveness probe. No auth, no heavy work.
 * Use this from the frontend to poll every N seconds.
 */
router.get('/ping', (req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    uptimeMs: Math.round(process.uptime() * 1000)
  });
});

/**
 * GET /api/time
 * Just the server time in several formats.
 */
router.get('/time', (req, res) => {
  const now = new Date();
  res.json({
    iso: now.toISOString(),
    local: now.toString(),
    epochMs: now.getTime(),
    epochSec: Math.floor(now.getTime() / 1000),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offsetMinutes: now.getTimezoneOffset()
  });
});

/**
 * GET /api/status
 * Full system status: online, uptime, memory, active sessions.
 */
router.get('/status', (req, res) => {
  const status = getStatus();

  // Count sessions by state (safe defaults)
  const sessionCount = sessions.size;
  let connected = 0;
  let pending = 0;
  for (const [, data] of sessions.entries()) {
    if (data.status === 'connected') connected++;
    else if (['awaiting_pair', 'connecting', 'reconnecting'].includes(data.status)) pending++;
  }

  res.json({
    ...status,
    sessions: {
      total: sessionCount,
      connected,
      pending
    }
  });
});

module.exports = { prefix: '/api', router };