const { ValidationError, UnauthorizedError, ForbiddenError } = require('../../../domain/errors/AppError');

class LoginAdminUseCase {
  constructor({ userRepository, authService }) {
    this.userRepository = userRepository;
    this.authService = authService;
  }

  async execute({ username, password } = {}) {
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      throw new ValidationError('Username dan password wajib diisi.');
    }

    const user = await this.userRepository.findByUsername(username.trim());
    if (!user) {
      throw new UnauthorizedError('Username atau password salah!');
    }

    if (!user.is_active) {
      throw new ForbiddenError('Akun Anda telah dinonaktifkan. Hubungi Super Admin.');
    }

    const isValid = await this.authService.verifyPassword(password, {
      passwordHash: user.password_hash
    });

    if (!isValid) {
      throw new UnauthorizedError('Username atau password salah!');
    }

    await this.userRepository.updateLastLogin(user.id);

    const tokenPayload = {
      id: user.id,
      username: user.username,
      role: user.role
    };
    const token = this.authService.signToken(tokenPayload);

    return {
      success: true,
      message: 'Login berhasil',
      token,
      username: user.username,
      role: user.role,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role
      }
    };
  }
}

module.exports = LoginAdminUseCase;
