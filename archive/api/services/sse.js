const sseClients = new Map();

function broadcastToPhone(phone, data) {
  const clients = sseClients.get(phone);
  if (!clients) return;
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try { res.write(payload); } catch (_) {}
  }
}

module.exports = {
  sseClients,
  broadcastToPhone
};