const crypto = require('crypto');

const tokens = new Map();
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;

  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

function issueToken(phone, role = 'user') {
  const token = crypto.randomBytes(32).toString('hex');
  tokens.set(token, { phone, role, createdAt: Date.now() });
  return token;
}

function readToken(req, allowQuery = false) {
  const authorization = req.headers.authorization || '';
  const bearer = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  return bearer || (allowQuery ? String(req.query.token || '') : '');
}

function getUser(req, allowQuery = false) {
  const token = readToken(req, allowQuery);
  const entry = tokens.get(token);
  if (!entry || Date.now() - entry.createdAt > TOKEN_TTL_MS) {
    if (entry) tokens.delete(token);
    return null;
  }
  return entry;
}

function requireAuth(req, res, next) {
  const user = getUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.authUser = user;
  next();
}

function requireEventAuth(req, res, next) {
  const user = getUser(req, true);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.authUser = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.authUser || req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

function revokeToken(req) {
  tokens.delete(readToken(req));
}

function revokeUserTokens(phone) {
  for (const [token, entry] of tokens) {
    if (entry.phone === phone) tokens.delete(token);
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  issueToken,
  getUser,
  requireAuth,
  requireEventAuth,
  requireAdmin,
  revokeToken,
  revokeUserTokens
};
