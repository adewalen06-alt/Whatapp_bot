const express = require('express');
const { sessions, startSession } = require('../services/sessionManager');

const router = express.Router();

router.get('/sessions', (req, res) => {
  const list = [];
  for (const [phone, data] of sessions.entries()) {
    list.push({
      phone,
      status: data.status,
      verified: data.verified || false,
      hasPairCode: !!data.pairCode
    });
  }
  res.json({ sessions: list });
});

router.post('/connect', async (req, res) => {
  console.log('🔥 [BACKEND] /api/connect hit');
  const { phone, method } = req.body;
  if (!phone) return res.status(400).json({ error: 'Phone number required' });
  const cleanPhone = phone.replace(/\D/g, '');
  if (cleanPhone.length < 7) return res.status(400).json({ error: 'Invalid phone number' });
  try {
    const result = await startSession(cleanPhone, method || 'pair');
    res.json(result);
  } catch (err) {
    console.error('💥 [BACKEND] startSession CRASHED:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

router.get('/status/:phone', (req, res) => {
  const phone = req.params.phone.replace(/\D/g, '');
  const data = sessions.get(phone);
  if (!data) return res.json({ status: 'not_found' });
  res.json({
    status: data.status,
    verified: data.verified || false,
    pairCode: data.pairCode || null
  });
});

router.post('/disconnect/:phone', async (req, res) => {
  const phone = req.params.phone.replace(/\D/g, '');
  const data = sessions.get(phone);
  if (!data) return res.json({ success: false, error: 'Session not found' });
  try { clearTimeout(data.reconnectTimer); data.sock?.end?.(); } catch (_) {}
  sessions.delete(phone);
  const { broadcastToPhone } = require('../services/sse');
  broadcastToPhone(phone, { status: 'disconnected' });
  res.json({ success: true });
});

module.exports = { prefix: '/api', router };