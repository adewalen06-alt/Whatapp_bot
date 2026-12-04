const express = require('express');
const { sessions } = require('../services/sessionManager');
const { sseClients } = require('../services/sse');

const router = express.Router();

router.get('/events/:phone', (req, res) => {
  const phone = req.params.phone.replace(/\D/g, '');
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (!sseClients.has(phone)) sseClients.set(phone, new Set());
  sseClients.get(phone).add(res);

  const data = sessions.get(phone);
  if (data) {
    res.write(`data: ${JSON.stringify({
      status: data.status,
      verified: data.verified || false,
      pairCode: data.pairCode || null
    })}\n\n`);
  }

  req.on('close', () => { sseClients.get(phone)?.delete(res); });
});

module.exports = { prefix: '/api', router };