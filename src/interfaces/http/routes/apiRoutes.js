const express = require('express');
const {
  validateCreatePersil,
  validateUpdatePersilAttr,
  validateUpdatePersilGeom,
  validatePersilFilterQuery,
  validateUploadGeoJson,
  validateCreateUser,
  validateUpdateUser,
  validateResetPassword
} = require('../middlewares/validateRequest');

function createApiRouter({
  authController,
  adminController,
  mapController,
  persilController,
  authMiddlewares,
  loginRateLimiter
}) {
  const router = express.Router();
  const { cekTokenOpsional, wajibRole } = authMiddlewares;
  const allowAdminOrSuper = wajibRole('admin', 'super_admin');
  const allowSuperAdminOnly = wajibRole('super_admin');

  // Konfigurasi & statistik publik
  router.get('/config', cekTokenOpsional, mapController.getConfig);
  router.get('/stats', mapController.getStats);
  router.get('/dashboard/summary', cekTokenOpsional, mapController.getDashboardSummary);
  router.get('/dashboard/aggregates', cekTokenOpsional, mapController.getDashboardAggregates);
  router.get('/dashboard/records', cekTokenOpsional, mapController.getDashboardRecords);
  router.get('/dashboard/export.csv', allowAdminOrSuper, mapController.exportDashboardCsv);

  // Autentikasi (rate-limited maks 5 percobaan / 15 menit per IP)
  router.post('/login', loginRateLimiter, authController.login);

  // Query spasial, filter multi-variabel & ekspor GeoJSON
  router.get('/persil/detail/:gid', cekTokenOpsional, persilController.getDetail);
  router.get('/persil/labels', persilController.getLabels);
  router.get('/persil/snap-guides', persilController.getSnapGuides);
  router.get('/persil/cari', persilController.searchByNop);
  router.get('/persil/filter', cekTokenOpsional, validatePersilFilterQuery, persilController.filter);
  router.get('/persil/export', allowAdminOrSuper, validatePersilFilterQuery, persilController.exportGeoJson);

  // CRUD Admin & Super Admin
  router.post('/persil', allowAdminOrSuper, validateCreatePersil, persilController.create);
  router.put('/persil/:gid', allowAdminOrSuper, validateUpdatePersilAttr, persilController.updateAttributes);
  router.put('/persil/:gid/geometry', allowAdminOrSuper, validateUpdatePersilGeom, persilController.updateGeometry);

  // Khusus Super Admin: Hapus permanen & Upload GeoJSON
  router.delete('/persil/:gid', allowSuperAdminOnly, persilController.delete);
  router.post('/persil/upload', allowSuperAdminOnly, validateUploadGeoJson, persilController.uploadGeoJson);

  // Khusus Super Admin: Manajemen User & Audit Log
  router.get('/users', allowSuperAdminOnly, adminController.listUsers);
  router.post('/users', allowSuperAdminOnly, validateCreateUser, adminController.createUser);
  router.patch('/users/:id', allowSuperAdminOnly, validateUpdateUser, adminController.updateUser);
  router.patch('/users/:id/password', allowSuperAdminOnly, validateResetPassword, adminController.resetPassword);
  router.get('/audit-logs', allowSuperAdminOnly, adminController.getAuditLogs);

  return router;
}

module.exports = { createApiRouter };
