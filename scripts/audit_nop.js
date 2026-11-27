#!/usr/bin/env node
'use strict';

/**
 * Audit duplikat NOP sebelum memutuskan pemasangan unique index.
 *
 * Pemakaian:
 *   node scripts/audit_nop.js
 *   npm run audit:nop
 */

require('dotenv').config();
const { loadConfig } = require('../src/infrastructure/config/env');
const { createDbPool } = require('../src/infrastructure/database/pool');

async function run() {
  const config = loadConfig();
  const pool = createDbPool(config.db);

  try {
    const summary = await pool.query(`
      SELECT
        COUNT(*)::int AS "totalBaris",
        COUNT(DISTINCT nop)::int AS "nopUnik",
        COUNT(*) FILTER (WHERE nop IS NULL OR TRIM(nop) = '')::int AS "nopKosong"
      FROM persil
    `);

    const duplicates = await pool.query(`
      SELECT nop, COUNT(*)::int AS jumlah, MIN(gid) AS "gidPertama", MAX(gid) AS "gidTerakhir"
      FROM persil
      WHERE nop IS NOT NULL AND TRIM(nop) <> ''
      GROUP BY nop
      HAVING COUNT(*) > 1
      ORDER BY jumlah DESC, nop ASC
    `);

    const stats = summary.rows[0] || {};
    console.log(`Total baris: ${stats.totalBaris ?? 0}`);
    console.log(`NOP unik: ${stats.nopUnik ?? 0}`);
    console.log(`NOP kosong: ${stats.nopKosong ?? 0}`);
    console.log(`NOP duplikat: ${duplicates.rows.length} nilai`);

    if (duplicates.rows.length > 0) {
      console.log('\nDaftar duplikat (maks 50):');
      duplicates.rows.slice(0, 50).forEach((row) => {
        console.log(`  ${row.nop} -> ${row.jumlah} baris (gid ${row.gidPertama}-${row.gidTerakhir})`);
      });
      console.log('\nRekomendasi: JANGAN pasang unique index sebelum duplikat dibersihkan.');
      return;
    }

    console.log('\n✅ Tidak ada duplikat. Aman untuk memasang unique index:');
    console.log('   CREATE UNIQUE INDEX idx_persil_nop_unique ON persil (nop) WHERE nop IS NOT NULL;');
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error(`❌ Gagal mengaudit NOP: ${err.message}`);
  process.exitCode = 1;
});
