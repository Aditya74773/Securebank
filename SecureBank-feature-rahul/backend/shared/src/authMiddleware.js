'use strict';

const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.startsWith('replace-with')) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be configured in production');
    }
    return 'securebank-local-dev-jwt-secret-only';
  }
  return secret;
}

function getInternalToken() {
  return process.env.INTERNAL_SERVICE_TOKEN || 'securebank-local-internal-token';
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name || user.fullName || '',
    },
    getJwtSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '1h',
      issuer: 'securebank-auth',
    }
  );
}

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'unauthorized', message: 'Missing Bearer token' });
  }
  try {
    const payload = jwt.verify(token, getJwtSecret(), { issuer: 'securebank-auth' });
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      fullName: payload.fullName || '',
    };
    req.authToken = token;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'invalid_token', message: 'Token invalid or expired' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Insufficient role permissions' });
    }
    return next();
  };
}

function requireInternalOrAuth(req, res, next) {
  const internalHeader = req.headers['x-internal-token'];
  if (internalHeader && internalHeader === getInternalToken()) {
    req.isInternal = true;
    return next();
  }
  return requireAuth(req, res, next);
}

module.exports = {
  getJwtSecret,
  getInternalToken,
  signToken,
  requireAuth,
  requireRole,
  requireInternalOrAuth,
};
