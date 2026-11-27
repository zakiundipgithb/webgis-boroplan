const { UnauthorizedError, ForbiddenError } = require('../../../domain/errors/AppError');

function extractBearerToken(req) {
  const authHeader = req.headers['authorization'];
  return authHeader && authHeader.split(' ')[1];
}

function createAuthMiddlewares(authService, { userRepository } = {}) {
  async function resolveActiveUser(decoded) {
    if (!userRepository || !decoded || !decoded.id) {
      return {
        ...decoded,
        role: decoded?.role || 'guest'
      };
    }

    // Selalu ambil role & status terbaru dari database agar penonaktifan akun
    // dan perubahan role langsung berlaku tanpa menunggu JWT kedaluwarsa.
    const dbUser = await userRepository.findById(decoded.id);
    if (!dbUser || !dbUser.is_active) {
      return null;
    }

    return {
      id: dbUser.id,
      username: dbUser.username,
      role: dbUser.role
    };
  }

  async function cekTokenOpsional(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      req.user = null;
      req.role = 'guest';
      req.isAdmin = false;
      return next();
    }

    try {
      const decoded = await authService.verifyToken(token);
      const activeUser = await resolveActiveUser(decoded);
      if (!activeUser) {
        req.user = null;
        req.role = 'guest';
        req.isAdmin = false;
        return next();
      }
      req.user = activeUser;
      req.role = activeUser.role;
      req.isAdmin = activeUser.role === 'admin' || activeUser.role === 'super_admin';
    } catch (_) {
      // Token invalid/expired atau database tidak dapat diakses:
      // endpoint opsional tetap dilayani sebagai guest.
      req.user = null;
      req.role = 'guest';
      req.isAdmin = false;
    }
    next();
  }

  function wajibRole(...allowedRoles) {
    return async function roleGuard(req, res, next) {
      const token = extractBearerToken(req);
      if (!token) {
        return next(new UnauthorizedError('Akses ditolak. Silakan login terlebih dahulu.'));
      }

      let decoded;
      try {
        decoded = await authService.verifyToken(token);
      } catch (_) {
        return next(new UnauthorizedError('Sesi login tidak valid atau kedaluwarsa.'));
      }

      try {
        const activeUser = await resolveActiveUser(decoded);
        if (!activeUser) {
          return next(new ForbiddenError('Akun Anda telah dinonaktifkan atau tidak ditemukan.'));
        }
        if (!allowedRoles.includes(activeUser.role)) {
          return next(new ForbiddenError('Akses ditolak. Role Anda tidak memiliki izin untuk aksi ini.'));
        }
        req.user = activeUser;
        req.role = activeUser.role;
        req.isAdmin = activeUser.role === 'admin' || activeUser.role === 'super_admin';
        next();
      } catch (err) {
        // Error database/infrastruktur tidak boleh disamarkan menjadi 403.
        next(err);
      }
    };
  }

  const wajibAdmin = wajibRole('admin', 'super_admin');

  return { cekTokenOpsional, wajibRole, wajibAdmin };
}

module.exports = { createAuthMiddlewares, extractBearerToken };
