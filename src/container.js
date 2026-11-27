const path = require('path');
const { loadConfig } = require('./infrastructure/config/env');
const { createDbPool } = require('./infrastructure/database/pool');
const PgPersilRepository = require('./infrastructure/repositories/PgPersilRepository');
const PgPolaRuangRepository = require('./infrastructure/repositories/PgPolaRuangRepository');
const PgUserRepository = require('./infrastructure/repositories/PgUserRepository');
const PgAuditLogRepository = require('./infrastructure/repositories/PgAuditLogRepository');
const JwtBcryptAuthService = require('./infrastructure/security/JwtBcryptAuthService');
const HttpWmsGateway = require('./infrastructure/geoserver/HttpWmsGateway');

const LoginAdminUseCase = require('./application/usecases/auth/LoginAdminUseCase');
const {
  ListUsersUseCase,
  CreateUserUseCase,
  UpdateUserUseCase,
  ResetUserPasswordUseCase,
  GetAuditLogsUseCase
} = require('./application/usecases/admin/AdminManagementUseCases');
const {
  GetMapConfigUseCase,
  GetSystemStatsUseCase,
  GetDashboardSummaryUseCase,
  GetDashboardAggregatesUseCase,
  GetDashboardRecordsUseCase,
  ExportDashboardCsvUseCase,
  ProxyWmsUseCase
} = require('./application/usecases/map/MapUseCases');
const {
  GetPersilDetailUseCase,
  GetPersilLabelsUseCase,
  GetSnapGuidesUseCase,
  SearchPersilByNopUseCase,
  FilterPersilUseCase,
  ExportPersilGeoJsonUseCase,
  UploadPersilGeoJsonUseCase,
  CreatePersilUseCase,
  UpdatePersilAttributesUseCase,
  UpdatePersilGeometryUseCase,
  DeletePersilUseCase
} = require('./application/usecases/persil/PersilUseCases');

const { createAuthMiddlewares } = require('./interfaces/http/middlewares/authMiddleware');
const { createLoginRateLimiter } = require('./interfaces/http/middlewares/rateLimiter');
const AuthController = require('./interfaces/http/controllers/AuthController');
const AdminController = require('./interfaces/http/controllers/AdminController');
const MapController = require('./interfaces/http/controllers/MapController');
const PersilController = require('./interfaces/http/controllers/PersilController');
const { createApiRouter } = require('./interfaces/http/routes/apiRoutes');
const { createExpressApp } = require('./interfaces/http/app');

function buildApplication({ customPool, rootDir = path.resolve(__dirname, '..'), loginRateLimitOptions } = {}) {
  const config = loadConfig();
  const pool = customPool || createDbPool(config.db);

  // Infrastructure
  const persilRepository = new PgPersilRepository(pool);
  const polaRuangRepository = new PgPolaRuangRepository(pool);
  const userRepository = new PgUserRepository(pool);
  const auditLogRepository = new PgAuditLogRepository(pool);
  const authService = new JwtBcryptAuthService({ jwtSecret: config.jwtSecret });
  const wmsGateway = new HttpWmsGateway({
    geoserverUrl: config.geoserver.url,
    workspace: config.geoserver.workspace
  });

  // Use Cases
  const loginAdminUseCase = new LoginAdminUseCase({ userRepository, authService });
  const listUsersUseCase = new ListUsersUseCase({ userRepository });
  const createUserUseCase = new CreateUserUseCase({ userRepository, authService, auditLogRepository });
  const updateUserUseCase = new UpdateUserUseCase({ userRepository, auditLogRepository });
  const resetUserPasswordUseCase = new ResetUserPasswordUseCase({ userRepository, authService, auditLogRepository });
  const getAuditLogsUseCase = new GetAuditLogsUseCase({ auditLogRepository });

  const getMapConfigUseCase = new GetMapConfigUseCase({ geoserverConfig: config.geoserver });
  const getSystemStatsUseCase = new GetSystemStatsUseCase({ persilRepository, polaRuangRepository });
  const getDashboardSummaryUseCase = new GetDashboardSummaryUseCase({ persilRepository });
  const getDashboardAggregatesUseCase = new GetDashboardAggregatesUseCase({ persilRepository });
  const getDashboardRecordsUseCase = new GetDashboardRecordsUseCase({ persilRepository });
  const exportDashboardCsvUseCase = new ExportDashboardCsvUseCase({ persilRepository });
  const proxyWmsUseCase = new ProxyWmsUseCase({ wmsGateway });

  const getPersilDetailUseCase = new GetPersilDetailUseCase({ persilRepository, polaRuangRepository });
  const getPersilLabelsUseCase = new GetPersilLabelsUseCase({ persilRepository });
  const getSnapGuidesUseCase = new GetSnapGuidesUseCase({ persilRepository });
  const searchPersilByNopUseCase = new SearchPersilByNopUseCase({ persilRepository });
  const filterPersilUseCase = new FilterPersilUseCase({ persilRepository });
  const exportPersilGeoJsonUseCase = new ExportPersilGeoJsonUseCase({ persilRepository });
  const uploadPersilGeoJsonUseCase = new UploadPersilGeoJsonUseCase({ persilRepository, auditLogRepository });
  const createPersilUseCase = new CreatePersilUseCase({ persilRepository, auditLogRepository });
  const updatePersilAttributesUseCase = new UpdatePersilAttributesUseCase({ persilRepository, auditLogRepository });
  const updatePersilGeometryUseCase = new UpdatePersilGeometryUseCase({ persilRepository, auditLogRepository });
  const deletePersilUseCase = new DeletePersilUseCase({ persilRepository, auditLogRepository });

  // Interface Layer
  const authMiddlewares = createAuthMiddlewares(authService, { userRepository });
  const loginRateLimiter = createLoginRateLimiter(loginRateLimitOptions);
  const authController = new AuthController({ loginAdminUseCase });
  const adminController = new AdminController({
    listUsersUseCase,
    createUserUseCase,
    updateUserUseCase,
    resetUserPasswordUseCase,
    getAuditLogsUseCase
  });
  const mapController = new MapController({
    getMapConfigUseCase,
    getSystemStatsUseCase,
    getDashboardSummaryUseCase,
    getDashboardAggregatesUseCase,
    getDashboardRecordsUseCase,
    exportDashboardCsvUseCase,
    proxyWmsUseCase
  });
  const persilController = new PersilController({
    getPersilDetailUseCase,
    getPersilLabelsUseCase,
    getSnapGuidesUseCase,
    searchPersilByNopUseCase,
    filterPersilUseCase,
    exportPersilGeoJsonUseCase,
    uploadPersilGeoJsonUseCase,
    createPersilUseCase,
    updatePersilAttributesUseCase,
    updatePersilGeometryUseCase,
    deletePersilUseCase
  });

  const apiRouter = createApiRouter({
    authController,
    adminController,
    mapController,
    persilController,
    authMiddlewares,
    loginRateLimiter
  });

  const app = createExpressApp({ rootDir, apiRouter, mapController });
  app.locals.loginRateLimiter = loginRateLimiter;
  return { app, config, pool };
}

module.exports = { buildApplication };
