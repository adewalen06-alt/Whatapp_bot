const express = require('express');
const router = express.Router();

router.get('/health', (req, res) => {
  const { sessions } = require('../services/sessionManager');
  res.json({ ok: true, sessions: sessions.size, uptime: process.uptime() });
});

module.exports = { prefix: '/api', router };