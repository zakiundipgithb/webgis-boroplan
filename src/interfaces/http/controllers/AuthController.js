const { AppError } = require('../../../domain/errors/AppError');

class AuthController {
  constructor({ loginAdminUseCase }) {
    this.loginAdminUseCase = loginAdminUseCase;
  }

  login = async (req, res, next) => {
    try {
      const result = await this.loginAdminUseCase.execute(req.body);
      // Login berhasil: bersihkan counter percobaan gagal untuk IP ini.
      req.loginRateLimit?.reset();
      res.json(result);
    } catch (err) {
      if (err instanceof AppError) {
        // Hanya respons kegagalan (400/401/403) yang dihitung sebagai percobaan.
        req.loginRateLimit?.registerFailure();
        return res.status(err.statusCode).json({ success: false, error: err.message });
      }
      next(err);
    }
  };
}

module.exports = AuthController;
