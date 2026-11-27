require('dotenv').config();
const { buildApplication } = require('./src/container');
const { loadConfig } = require('./src/infrastructure/config/env');
const { parsePositiveInt, isValidPolygonGeometry } = require('./src/domain/entities/persil');

function collectSecurityWarnings(config) {
  const warnings = [];

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === config.defaults.DEFAULT_JWT_SECRET) {
    warnings.push('JWT_SECRET belum disetel khusus di .env (masih default).');
  }

  if (
    !process.env.ADMIN_PASSWORD_HASH &&
    (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === config.defaults.DEFAULT_ADMIN_PASS)
  ) {
    warnings.push('ADMIN_PASSWORD / ADMIN_PASSWORD_HASH masih menggunakan nilai default.');
  }

  if (!process.env.SUPER_ADMIN_PASSWORD_HASH && !process.env.SUPER_ADMIN_PASSWORD) {
    warnings.push('SUPER_ADMIN_PASSWORD / SUPER_ADMIN_PASSWORD_HASH belum disetel (berpotensi memakai password admin).');
  } else if (
    !process.env.SUPER_ADMIN_PASSWORD_HASH &&
    process.env.SUPER_ADMIN_PASSWORD === config.defaults.DEFAULT_SUPER_ADMIN_PASS
  ) {
    warnings.push('SUPER_ADMIN_PASSWORD masih menggunakan nilai default.');
  }

  return warnings;
}

function validateSecurityConfig(config) {
  const warnings = collectSecurityWarnings(config);

  if (warnings.length > 0 && process.env.NODE_ENV === 'production') {
    throw new Error(
      `Konfigurasi keamanan belum aman untuk produksi:\n- ${warnings.join('\n- ')}\n` +
      'Gunakan "npm run hash" untuk membuat password hash, lalu setel variabel di .env.'
    );
  }

  warnings.forEach((warning) => console.warn(`⚠️  Peringatan: ${warning}`));
  return warnings;
}

function createApp(customPool) {
  const { app } = buildApplication({ customPool, rootDir: __dirname });
  return app;
}

if (require.main === module) {
  const config = loadConfig();

  try {
    validateSecurityConfig(config);
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`🚀 Server BOROPLAN berjalan aman di http://localhost:${config.port}`);
  });
}

module.exports = {
  createApp,
  parsePositiveInt,
  isValidPolygonGeometry,
  collectSecurityWarnings,
  validateSecurityConfig
};
