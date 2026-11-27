require('dotenv').config();
const bcrypt = require('bcryptjs');
const { loadConfig } = require('../src/infrastructure/config/env');
const { createDbPool } = require('../src/infrastructure/database/pool');

async function resolvePasswordHash(plainPassword, existingHash = null) {
  if (existingHash && /^\$2[aby]\$/.test(existingHash)) {
    return existingHash;
  }
  return bcrypt.hash(plainPassword, 10);
}

async function runMigration(pool, config = loadConfig()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Tabel users (RBAC: super_admin & admin)
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(80) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name VARCHAR(150) NOT NULL DEFAULT '',
        role VARCHAR(20) NOT NULL CHECK (role IN ('super_admin', 'admin')),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // 2. Tabel audit_logs + indeks
    await client.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        username VARCHAR(80) NOT NULL,
        action VARCHAR(50) NOT NULL,
        target_gid INTEGER,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        ip_address VARCHAR(64),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_desc ON audit_logs (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);
    `);

    // 3. Pastikan kolom numerik & indeks B-Tree pada tabel persil (jika tabel persil sudah ada)
    const persilCheck = await client.query(`SELECT to_regclass('public.persil') AS tbl`);
    if (persilCheck.rows[0]?.tbl) {
      // Backfill nilai numerik dilakukan oleh scripts/normalize_numeric.js
      // agar konsisten dengan parser auto-detect (JS), bukan regex SQL yang ambigu.
      await client.query(`
        ALTER TABLE persil ADD COLUMN IF NOT EXISTS luas_m2_num NUMERIC;
        ALTER TABLE persil ADD COLUMN IF NOT EXISTS njop_total_num BIGINT;
        ALTER TABLE persil ADD COLUMN IF NOT EXISTS zona_kode VARCHAR(30);
        ALTER TABLE persil ADD COLUMN IF NOT EXISTS zona_nama VARCHAR(150);

        CREATE INDEX IF NOT EXISTS idx_persil_nop ON persil (nop);
        CREATE INDEX IF NOT EXISTS idx_persil_status ON persil (info_status);
        CREATE INDEX IF NOT EXISTS idx_persil_luas_num ON persil (luas_m2_num);
        CREATE INDEX IF NOT EXISTS idx_persil_njop_num ON persil (njop_total_num);
        CREATE INDEX IF NOT EXISTS idx_persil_jpt ON persil (info_jpt);
        CREATE INDEX IF NOT EXISTS idx_persil_zona_kode ON persil (zona_kode);
      `);
    }

    const polaCheck = await client.query(`SELECT to_regclass('public.pola_ruang') AS tbl`);
    if (polaCheck.rows[0]?.tbl) {
      await client.query(`CREATE INDEX IF NOT EXISTS idx_pola_ruang_kode_zon ON pola_ruang (kode_zon);`);
    }

    // 4. Seed akun super_admin & admin default (idempotent)
    const superAdminUsername = config.superAdmin.username;
    const superAdminHash = await resolvePasswordHash(
      config.superAdmin.password,
      config.superAdmin.passwordHash
    );
    await client.query(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'super_admin', TRUE)
       ON CONFLICT (username) DO NOTHING`,
      [superAdminUsername, superAdminHash, 'Super Administrator BOROPLAN']
    );

    const adminUsername = config.admin.username;
    const adminHash = await resolvePasswordHash(config.admin.password, config.admin.passwordHash);
    await client.query(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)
       ON CONFLICT (username) DO NOTHING`,
      [adminUsername, adminHash, 'Administrator Pertanahan']
    );

    await client.query('COMMIT');
    console.log('✅ Migrasi tabel users, audit_logs, & seed RBAC berhasil!');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  const config = loadConfig();
  const pool = createDbPool(config.db);
  runMigration(pool, config)
    .catch((err) => {
      console.error('❌ Gagal menjalankan migrasi:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { runMigration };
