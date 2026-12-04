const { verifyToken } = require('../utils/tokenHelper');

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }
  return null;
}

const authMiddleware = (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: No token provided.' });
    }

    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Unauthorized: Invalid or expired token.' });
  }
};

/**
 * Auth middleware for SSE/EventSource streams supporting Bearer header or `?token=` query parameter.
 */
const streamAuthMiddleware = (req, res, next) => {
  try {
    const headerToken = extractBearerToken(req);
    const queryToken = typeof req.query?.token === 'string' && req.query.token.trim()
      ? req.query.token.trim()
      : null;
    const token = headerToken || queryToken;

    if (!token) {
      return res.status(401).json({ message: 'Unauthorized: No token provided.' });
    }

    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Unauthorized: Invalid or expired token.' });
  }
};

authMiddleware.streamAuthMiddleware = streamAuthMiddleware;

module.exports = authMiddleware;
