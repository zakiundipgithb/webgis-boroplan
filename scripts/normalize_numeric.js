#!/usr/bin/env node
'use strict';

/**
 * Backfill kolom numerik persil menggunakan parser auto-detect.
 *
 * Pemakaian:
 *   node scripts/normalize_numeric.js            # dry-run (default)
 *   node scripts/normalize_numeric.js --apply    # tulis perubahan
 *   npm run backfill:numeric -- --apply
 */

require('dotenv').config();
const { loadConfig } = require('../src/infrastructure/config/env');
const { createDbPool } = require('../src/infrastructure/database/pool');
const { parseLuasNumber, parseNjopNumber } = require('../src/domain/entities/persil');

const APPLY = process.argv.includes('--apply');

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

async function run() {
  const config = loadConfig();
  const pool = createDbPool(config.db);
  const client = await pool.connect();

  try {
    const res = await client.query(`
      SELECT gid, info_luas_m2, luas_m2_num, info_njop_total, njop_total_num
      FROM persil
      ORDER BY gid ASC
    `);

    const changes = [];

    for (const row of res.rows) {
      const nextLuas = parseLuasNumber(row.info_luas_m2);
      const nextNjop = parseNjopNumber(row.info_njop_total);
      const currentLuas = toNumberOrNull(row.luas_m2_num);
      const currentNjop = toNumberOrNull(row.njop_total_num);

      if (nextLuas !== currentLuas || nextNjop !== currentNjop) {
        changes.push({ gid: row.gid, currentLuas, nextLuas, currentNjop, nextNjop });
      }
    }

    console.log(`Total baris diperiksa: ${res.rows.length}`);
    console.log(`Baris yang perlu diperbarui: ${changes.length}`);

    if (changes.length > 0) {
      console.log('\nContoh perubahan (maks 10):');
      changes.slice(0, 10).forEach((change) => {
        console.log(
          `  gid ${change.gid}: luas ${change.currentLuas} -> ${change.nextLuas}, ` +
          `njop ${change.currentNjop} -> ${change.nextNjop}`
        );
      });
    }

    if (!APPLY) {
      console.log('\nMode DRY-RUN. Jalankan dengan --apply untuk menulis perubahan.');
      return;
    }

    if (changes.length === 0) {
      console.log('\nTidak ada perubahan yang perlu ditulis.');
      return;
    }

    await client.query('BEGIN');
    try {
      for (const change of changes) {
        await client.query(
          `UPDATE persil SET luas_m2_num = $1, njop_total_num = $2 WHERE gid = $3`,
          [change.nextLuas, change.nextNjop, change.gid]
        );
      }
      await client.query('COMMIT');
      console.log(`\n✅ ${changes.length} baris berhasil diperbarui.`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(`❌ Gagal memproses data numerik: ${err.message}`);
  process.exitCode = 1;
});
