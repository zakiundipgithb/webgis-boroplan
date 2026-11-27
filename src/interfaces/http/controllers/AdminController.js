class AdminController {
  constructor({
    listUsersUseCase,
    createUserUseCase,
    updateUserUseCase,
    resetUserPasswordUseCase,
    getAuditLogsUseCase
  }) {
    this.listUsersUseCase = listUsersUseCase;
    this.createUserUseCase = createUserUseCase;
    this.updateUserUseCase = updateUserUseCase;
    this.resetUserPasswordUseCase = resetUserPasswordUseCase;
    this.getAuditLogsUseCase = getAuditLogsUseCase;
  }

  listUsers = async (req, res, next) => {
    try {
      const users = await this.listUsersUseCase.execute();
      res.json({ users });
    } catch (err) {
      next(err);
    }
  };

  createUser = async (req, res, next) => {
    try {
      const user = await this.createUserUseCase.execute({
        ...req.body,
        actor: req.user,
        ipAddress: req.ip
      });
      res.status(201).json({ success: true, message: 'User berhasil ditambahkan.', user });
    } catch (err) {
      next(err);
    }
  };

  updateUser = async (req, res, next) => {
    try {
      const user = await this.updateUserUseCase.execute({
        id: req.params.id,
        ...req.body,
        actor: req.user,
        ipAddress: req.ip
      });
      res.json({ success: true, message: 'Data user berhasil diperbarui.', user });
    } catch (err) {
      next(err);
    }
  };

  resetPassword = async (req, res, next) => {
    try {
      const result = await this.resetUserPasswordUseCase.execute({
        id: req.params.id,
        newPassword: req.body.newPassword,
        actor: req.user,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  getAuditLogs = async (req, res, next) => {
    try {
      const result = await this.getAuditLogsUseCase.execute({
        limit: req.query.limit,
        action: req.query.action
      });
      if (Array.isArray(result)) {
        res.json({ logs: result, total: result.length });
      } else {
        res.json({ logs: result.logs || [], total: Number(result.total ?? (result.logs?.length || 0)) });
      }
    } catch (err) {
      next(err);
    }
  };
}

module.exports = AdminController;
