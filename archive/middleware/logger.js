module.exports = function requestLogger(req, res, next) {
  if (req.url.startsWith('/api/events/')) return next();
  const start = Date.now();
  console.log(`\n📥 [API] Incoming: ${req.method} ${req.url}`);
  if (req.method === 'POST' && req.body && Object.keys(req.body).length > 0) {
    console.log(`📦 [API] Body:`, JSON.stringify(req.body).substring(0, 300));
  }
  const originalJson = res.json;
  res.json = function (body) {
    const duration = Date.now() - start;
    console.log(`📤 [API] Response [${res.statusCode}] (${duration}ms): ${req.method} ${req.url}`);
    return originalJson.call(this, body);
  };
  next();
};