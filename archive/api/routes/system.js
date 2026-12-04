const express = require('express');
const { getStatus } = require('../../services/status');
const { getMongoStatus } = require('../../services/mongoStore');
const { sessions } = require('../services/sessionManager');

const router = express.Router();

router.get('/ping', (req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    uptimeMs: Math.round(process.uptime() * 1000),
    mongodb: getMongoStatus()
  });
});

router.get('/status', (req, res) => {
  const sessionCount = sessions.size;
  let connected = 0;
  let pending = 0;

  for (const data of sessions.values()) {
    if (data.status === 'connected') connected++;
    else if (['awaiting_pair', 'connecting', 'reconnecting'].includes(data.status)) pending++;
  }

  res.json({
    ...getStatus(),
    mongodb: getMongoStatus(),
    sessions: {
      total: sessionCount,
      connected,
      pending
    }
  });
});

module.exports = { prefix: '/api', router };
