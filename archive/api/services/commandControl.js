const fs = require('fs');
const path = require('path');
const { loadUserConfig, saveUserConfig } = require('../../services/userConfig');
const { persistAppSetting } = require('../../services/mongoStore');

const controlPath = path.join(__dirname, '..', '..', 'data', 'command-control.json');

function readGlobalControl() {
  if (!fs.existsSync(controlPath)) return { disabledCommands: [] };
  const control = JSON.parse(fs.readFileSync(controlPath, 'utf8'));
  return {
    disabledCommands: Array.isArray(control.disabledCommands) ? control.disabledCommands : []
  };
}

function writeGlobalControl(control) {
  fs.mkdirSync(path.dirname(controlPath), { recursive: true });
  const tempPath = `${controlPath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(control, null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, controlPath);
  persistAppSetting('command-control', control);
}

function setGlobalCommandEnabled(command, enabled) {
  const control = readGlobalControl();
  const disabled = new Set(control.disabledCommands);
  if (enabled) disabled.delete(command);
  else disabled.add(command);
  control.disabledCommands = [...disabled].sort();
  writeGlobalControl(control);
  return control;
}

function setUserCommandEnabled(phone, command, enabled) {
  const config = loadUserConfig(phone);
  const disabled = new Set(Array.isArray(config.disabledCommands) ? config.disabledCommands : []);
  if (enabled) disabled.delete(command);
  else disabled.add(command);
  config.disabledCommands = [...disabled].sort();
  saveUserConfig(phone, config);
  return config;
}

function isCommandEnabled(phone, command) {
  if (readGlobalControl().disabledCommands.includes(command)) return false;
  if (!phone) return true;
  const config = loadUserConfig(phone);
  return !Array.isArray(config.disabledCommands) || !config.disabledCommands.includes(command);
}

module.exports = {
  readGlobalControl,
  setGlobalCommandEnabled,
  setUserCommandEnabled,
  isCommandEnabled
};
