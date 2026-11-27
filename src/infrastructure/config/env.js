const DEFAULT_JWT_SECRET = 'boroplan_secret_key';
const DEFAULT_ADMIN_PASS = 'boroplan_admin';
const DEFAULT_SUPER_ADMIN_PASS = 'boroplan_superadmin';

function resolveDbSsl(connectionString, host) {
  if (process.env.DB_SSL !== undefined && String(process.env.DB_SSL).trim() !== '') {
    const val = String(process.env.DB_SSL).trim().toLowerCase();
    if (val === 'true' || val === '1') return { rejectUnauthorized: false };
    if (val === 'false' || val === '0') return false;
  }

  const target = `${connectionString || ''} ${host || ''}`.toLowerCase();
  if (target.includes('supabase.co') || target.includes('supabase.com') || target.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  return false;
}

function loadConfig() {
  const connectionString = process.env.DATABASE_URL ? String(process.env.DATABASE_URL).trim() : '';
  const dbHost = process.env.DB_HOST;

  return {
    port: process.env.PORT || 3000,
    db: {
      connectionString: connectionString || undefined,
      user: process.env.DB_USER,
      host: dbHost,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: process.env.DB_PORT,
      ssl: resolveDbSsl(connectionString, dbHost)
    },
    jwtSecret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
    admin: {
      username: process.env.ADMIN_USERNAME || 'admin',
      password: process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASS,
      passwordHash: process.env.ADMIN_PASSWORD_HASH || null
    },
    superAdmin: {
      username: process.env.SUPER_ADMIN_USERNAME || 'superadmin',
      password: process.env.SUPER_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || DEFAULT_SUPER_ADMIN_PASS,
      passwordHash: process.env.SUPER_ADMIN_PASSWORD_HASH || null
    },
    geoserver: {
      url: (process.env.GEOSERVER_URL || 'http://localhost:8080/geoserver').replace(/\/$/, ''),
      workspace: process.env.GEOSERVER_WORKSPACE || 'pertanahan',
      layerPersil: process.env.GEOSERVER_LAYER_PERSIL || 'persil',
      layerPolaRuang: process.env.GEOSERVER_LAYER_POLARUANG || 'pola_ruang'
    },
    defaults: {
      DEFAULT_JWT_SECRET,
      DEFAULT_ADMIN_PASS,
      DEFAULT_SUPER_ADMIN_PASS
    }
  };
}

module.exports = {
  loadConfig,
  resolveDbSsl,
  DEFAULT_JWT_SECRET,
  DEFAULT_ADMIN_PASS,
  DEFAULT_SUPER_ADMIN_PASS
};
