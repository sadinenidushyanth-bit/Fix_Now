const { RateLimiterMemory } = require('rate-limit-flexible');

const limiter = new RateLimiterMemory({
  points: 120,
  duration: 60
});

const requestLogger = (req, res, next) => {
  const { method, originalUrl, ip } = req;
  console.info(`${method} ${originalUrl} - ${ip}`);
  next();
};

const rateLimiter = async (req, res, next) => {
  try {
    await limiter.consume(req.ip);
    next();
  } catch (rejRes) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
};

module.exports = { requestLogger, rateLimiter };
