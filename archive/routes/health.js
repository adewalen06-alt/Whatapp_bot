const express = require('express');
const { sessions } = require('../services/sessionManager');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({ ok: true, sessions: sessions.size, uptime: process.uptime() });
});

module.exports = { prefix: '', router };  // no prefix → mounted at /health