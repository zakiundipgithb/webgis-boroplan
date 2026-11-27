const { ValidationError, NotFoundError, ConflictError } = require('../../../domain/errors/AppError');
const { parsePositiveInt } = require('../../../domain/entities/persil');

class ListUsersUseCase {
  constructor({ userRepository }) {
    this.userRepository = userRepository;
  }

  async execute() {
    return this.userRepository.findAll();
  }
}

class CreateUserUseCase {
  constructor({ userRepository, authService, auditLogRepository }) {
    this.userRepository = userRepository;
    this.authService = authService;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ username, password, fullName, role = 'admin', actor, ipAddress }) {
    const cleanUsername = String(username || '').trim();
    if (!cleanUsername || cleanUsername.length < 3) {
      throw new ValidationError('Username minimal 3 karakter.');
    }
    if (!password || String(password).length < 6) {
      throw new ValidationError('Password minimal 6 karakter.');
    }
    if (!['admin', 'super_admin'].includes(role)) {
      throw new ValidationError('Role harus admin atau super_admin.');
    }

    const existing = await this.userRepository.findByUsername(cleanUsername);
    if (existing) {
      throw new ConflictError(`Username "${cleanUsername}" sudah digunakan.`);
    }

    const passwordHash = await this.authService.hashPassword(String(password));
    const created = await this.userRepository.create({
      username: cleanUsername,
      passwordHash,
      fullName: String(fullName || '').trim(),
      role,
      isActive: true
    });

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'system',
        action: 'CREATE_USER',
        details: { createdUserId: created.id, createdUsername: created.username, role },
        ipAddress
      });
    }

    return created;
  }
}

class UpdateUserUseCase {
  constructor({ userRepository, auditLogRepository }) {
    this.userRepository = userRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ id, fullName, role, isActive, actor, ipAddress }) {
    const userId = parsePositiveInt(id);
    if (!userId) throw new ValidationError('ID user tidak valid.');

    if (role !== undefined && !['admin', 'super_admin'].includes(role)) {
      throw new ValidationError('Role harus admin atau super_admin.');
    }

    if (actor && actor.id === userId && isActive === false) {
      throw new ValidationError('Tidak dapat menonaktifkan akun Anda sendiri.');
    }

    const updated = await this.userRepository.update(userId, { fullName, role, isActive });
    if (!updated) throw new NotFoundError('User tidak ditemukan.');

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'system',
        action: 'UPDATE_USER',
        details: { targetUserId: userId, role: updated.role, isActive: updated.isActive },
        ipAddress
      });
    }

    return updated;
  }
}

class ResetUserPasswordUseCase {
  constructor({ userRepository, authService, auditLogRepository }) {
    this.userRepository = userRepository;
    this.authService = authService;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ id, newPassword, actor, ipAddress }) {
    const userId = parsePositiveInt(id);
    if (!userId) throw new ValidationError('ID user tidak valid.');
    if (!newPassword || String(newPassword).length < 6) {
      throw new ValidationError('Password baru minimal 6 karakter.');
    }

    const passwordHash = await this.authService.hashPassword(String(newPassword));
    const ok = await this.userRepository.updatePassword(userId, passwordHash);
    if (!ok) throw new NotFoundError('User tidak ditemukan.');

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'system',
        action: 'RESET_PASSWORD',
        details: { targetUserId: userId },
        ipAddress
      });
    }

    return { success: true, message: 'Password user berhasil direset.' };
  }
}

class GetAuditLogsUseCase {
  constructor({ auditLogRepository }) {
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ limit = 100, action = 'ALL' } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return this.auditLogRepository.findRecent({ limit: safeLimit, action });
  }
}

module.exports = {
  ListUsersUseCase,
  CreateUserUseCase,
  UpdateUserUseCase,
  ResetUserPasswordUseCase,
  GetAuditLogsUseCase
};
