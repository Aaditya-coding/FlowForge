const crypto = require('crypto');

const getExpectedInternalSecret = () =>
  process.env.ENGINE_INTERNAL_SECRET || 'flowforge_dev_internal_secret';

const internalAuthMiddleware = (req, res, next) => {
  const provided = req.headers['x-engine-secret'];
  const expected = getExpectedInternalSecret();

  if (typeof provided !== 'string' || provided.length !== expected.length) {
    return res.status(401).json({ message: 'Unauthorized: Invalid internal engine secret.' });
  }

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return res.status(401).json({ message: 'Unauthorized: Invalid internal engine secret.' });
  }

  next();
};

module.exports = internalAuthMiddleware;
