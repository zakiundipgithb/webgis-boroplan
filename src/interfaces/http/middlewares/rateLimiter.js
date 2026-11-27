function createLoginRateLimiter({ maxAttempts = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();

  function getClientKey(req) {
    return String(req.ip || req.socket?.remoteAddress || 'unknown');
  }

  function cleanupExpired(now) {
    if (attempts.size < 1000) return;
    for (const [key, entry] of attempts.entries()) {
      if (now >= entry.resetAt) {
        attempts.delete(key);
      }
    }
  }

  function registerFailure(key) {
    const now = Date.now();
    const entry = attempts.get(key);

    if (!entry || now >= entry.resetAt) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }

    entry.count += 1;
  }

  function middleware(req, res, next) {
    const now = Date.now();
    cleanupExpired(now);

    const key = getClientKey(req);
    const entry = attempts.get(key);

    // Hanya percobaan GAGAL yang dihitung. Login sukses akan mereset counter.
    if (entry && now < entry.resetAt && entry.count >= maxAttempts) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: `Terlalu banyak percobaan login. Silakan coba lagi dalam ${Math.ceil(retryAfterSec / 60)} menit.`
      });
    }

    req.loginRateLimit = {
      registerFailure: () => registerFailure(key),
      reset: () => attempts.delete(key)
    };

    return next();
  }

  middleware.reset = () => attempts.clear();
  middleware.getClientKey = getClientKey;
  return middleware;
}

module.exports = { createLoginRateLimiter };
