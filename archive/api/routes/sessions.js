const express = require('express');
const { sessions, startSession, stopSession, resetSession } = require('../services/sessionManager');
const { sseClients } = require('../services/sse');
const { normalizePhone } = require('../../services/userConfig');
const { requireAuth, requireEventAuth } = require('../services/auth');

const router = express.Router();

function getPhone(value, req, res) {
  try {
    const phone = normalizePhone(value);
    if (req.authUser.role !== 'admin' && phone !== req.authUser.phone) {
      res.status(403).json({ error: 'Cannot access another user’s session' });
      return null;
    }
    return phone;
  } catch {
    res.status(400).json({ error: 'Invalid phone number' });
    return null;
  }
}

router.get('/sessions', requireAuth, (req, res) => {
  const list = [];
  for (const [phone, data] of sessions.entries()) {
    if (req.authUser.role !== 'admin' && phone !== req.authUser.phone) continue;
    list.push({
      phone,
      status: data.status,
      verified: data.verified || false,
      hasPairCode: !!data.pairCode
    });
  }
  res.json({ sessions: list });
});

router.post('/connect', requireAuth, async (req, res) => {
  console.log('🔥 [BACKEND] /api/connect hit');
  const cleanPhone = getPhone(req.body?.phone, req, res);
  if (!cleanPhone) return;
  try {
    const result = await startSession(cleanPhone, req.body?.method || 'pair');
    res.json(result);
  } catch (err) {
    console.error('💥 [BACKEND] startSession CRASHED:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

router.get('/status/:phone', requireAuth, (req, res) => {
  const phone = getPhone(req.params.phone, req, res);
  if (!phone) return;
  const data = sessions.get(phone);
  if (!data) return res.json({ status: 'not_found' });
  res.json({
    status: data.status,
    verified: data.verified || false,
    pairCode: data.pairCode || null,
    botNumber: data.sock?.user?.id?.split(':')[0] || null,
    error: data.error || null
  });
});

router.post('/disconnect/:phone', requireAuth, async (req, res) => {
  const phone = getPhone(req.params.phone, req, res);
  if (!phone) return;
  try {
    res.json({ success: stopSession(phone) });
  } catch (error) {
    console.error(`[${phone}] Could not disconnect session:`, error.message);
    res.status(500).json({ error: 'Could not disconnect session' });
  }
});

router.post('/session/reset/:phone', requireAuth, async (req, res) => {
  const phone = getPhone(req.params.phone, req, res);
  if (!phone) return;
  try {
    await resetSession(phone);
    res.json({ success: true });
  } catch (error) {
    console.error(`[${phone}] Could not reset session:`, error.message);
    res.status(500).json({ error: 'Could not reset WhatsApp session' });
  }
});

router.get('/events/:phone', requireEventAuth, (req, res) => {
  const phone = getPhone(req.params.phone, req, res);
  if (!phone) return;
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
      pairCode: data.pairCode || null,
      botNumber: data.sock?.user?.id?.split(':')[0] || null,
      error: data.error || null
    })}\n\n`);
  }

  req.on('close', () => { sseClients.get(phone)?.delete(res); });
});

module.exports = { prefix: '/api', router };