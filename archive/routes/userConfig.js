const express = require('express');
const fs = require('fs');
const { userConfigPath, loadUserConfig, saveUserConfig } = require('../services/userConfig');

const router = express.Router();

router.get('/user-config/:phone', (req, res) => {
  const phone = req.params.phone.replace(/\D/g, '');
  const { password } = req.query;

  if (!fs.existsSync(userConfigPath(phone))) {
    return res.status(404).json({ error: 'User config not found. Please pair the bot first.' });
  }

  const userConfig = loadUserConfig(phone);
  if (!password || password !== userConfig.password) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  const safeConfig = { ...userConfig };
  delete safeConfig.password;
  res.json(safeConfig);
});

router.post('/user-config/:phone', (req, res) => {
  const phone = req.params.phone.replace(/\D/g, '');
  const { password, updates } = req.body;

  if (!fs.existsSync(userConfigPath(phone))) {
    return res.status(404).json({ error: 'User config not found' });
  }

  const currentConfig = loadUserConfig(phone);
  if (!password || password !== currentConfig.password) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  delete updates.password;
  delete updates.phone;

  const newConfig = { ...currentConfig, ...updates };
  saveUserConfig(phone, newConfig);
  res.json({ success: true, message: 'Settings updated' });
});

module.exports = { prefix: '/api', router };