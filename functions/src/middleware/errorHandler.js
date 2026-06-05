const errorHandler = (err, req, res, next) => {
  console.error('Error:', err);

  const status = err.statusCode || 500;
  const message = err.message || 'Internal server error';

  res.status(status).json({
    error: message,
    details: process.env.NODE_ENV === 'production' ? undefined : err.details
  });
};

module.exports = { errorHandler };
