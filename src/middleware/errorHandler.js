export function errorHandler(err, _req, res, _next) {
  console.error('Unhandled server error:', err);

  return res.status(err.statusCode || 500).json({
    error: err.message || 'Internal server error',
  });
}