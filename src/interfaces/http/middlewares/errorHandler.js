const { AppError } = require('../../../domain/errors/AppError');

function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    const payload = { error: err.message };
    if (err.details) payload.details = err.details;
    return res.status(err.statusCode).json(payload);
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format JSON pada request tidak valid.' });
  }

  console.error(`Error ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
}

module.exports = { errorHandler };
