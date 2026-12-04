// services/status.js
const START_TIME = Date.now();

function getStatus() {
  const now = Date.now();
  const uptimeMs = now - START_TIME;

  return {
    online: true,                     // if this code runs, we're online
    serverTime: new Date(now).toISOString(),
    serverTimeLocal: new Date(now).toString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    startedAt: new Date(START_TIME).toISOString(),
    uptimeMs,
    uptimeSeconds: Math.floor(uptimeMs / 1000),
    uptimeHuman: formatUptime(uptimeMs),
    nodeVersion: process.version,
    platform: process.platform,
    pid: process.pid,
    memory: {
      rssMb: +(process.memoryUsage().rss / 1024 / 1024).toFixed(1),
      heapUsedMb: +(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1)
    }
  };
}

function formatUptime(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
}

module.exports = { getStatus, START_TIME };