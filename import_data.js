require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

async function jalankanImport() {
  const client = await pool.connect();
  try {
    console.log('⏳ Menghubungkan ke database PostGIS...');
    await client.query('BEGIN');

    // 1. Buat Tabel Persil (Menyimpan atribut publik + sensitif seperti infoSubjek & infoLetakO)
    await client.query(`
      DROP TABLE IF EXISTS persil;
      CREATE TABLE persil (
        gid SERIAL PRIMARY KEY,
        nop VARCHAR(50),
        info_tahun VARCHAR(10),
        info_letak TEXT,
        info_subjek VARCHAR(150),
        info_status VARCHAR(50),
        info_pekerjaan VARCHAR(100),
        info_luas_m2 VARCHAR(30),
        info_jpt VARCHAR(100),
        info_kode_znt VARCHAR(100),
        info_njop_total VARCHAR(100),
        geom GEOMETRY(MultiPolygon, 4326)
      );
      CREATE INDEX idx_persil_geom ON persil USING GIST (geom);
    `);

    // 2. Buat Tabel Pola Ruang
    await client.query(`
      DROP TABLE IF EXISTS pola_ruang;
      CREATE TABLE pola_ruang (
        gid SERIAL PRIMARY KEY,
        kode_zona VARCHAR(30),
        nama_zona VARCHAR(150),
        kode_subzona VARCHAR(30),
        nama_subzona VARCHAR(200),
        geom GEOMETRY(MultiPolygon, 4326)
      );
      CREATE INDEX idx_pola_ruang_geom ON pola_ruang USING GIST (geom);
    `);

    // 3. Baca dan Masukkan Data persil.geojson
    const persilPath = path.join(__dirname, 'data', 'persil.geojson');
    const persilData = JSON.parse(fs.readFileSync(persilPath, 'utf8'));

    console.log(`📦 Mengimpor ${persilData.features.length} bidang tanah ke tabel 'persil'...`);
    for (const f of persilData.features) {
      const p = f.properties || {};
      const geomJson = JSON.stringify(f.geometry);

      await client.query(
        `INSERT INTO persil (
          nop, info_tahun, info_letak, info_subjek, info_status,
          info_pekerjaan, info_luas_m2, info_jpt, info_kode_znt, info_njop_total, geom
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($11), 4326))
        )`,
        [
          p.nop || null,
          p.infoTahunP || null,
          p.infoLetakO || null,
          p.infoSubjek || null,
          p.infoStatus || null,
          p.infoPekerj || null,
          String(p.infoLuasTa || ''),
          p.infoJPT || null,
          p.infoKodeZN || null,
          p.infoNJOPTo || null,
          geomJson
        ]
      );
    }

    // 4. Baca dan Masukkan Data pola_ruang.geojson
    const polaPath = path.join(__dirname, 'data', 'pola_ruang.geojson');
    const polaData = JSON.parse(fs.readFileSync(polaPath, 'utf8'));

    console.log(`🗺️  Mengimpor ${polaData.features.length} zona ke tabel 'pola_ruang'...`);
    for (const f of polaData.features) {
      const p = f.properties || {};
      const geomJson = JSON.stringify(f.geometry);

      await client.query(
        `INSERT INTO pola_ruang (kode_zona, nama_zona, kode_subzona, nama_subzona, geom)
         VALUES ($1, $2, $3, $4, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($5), 4326)))`,
        [
          p.KODE_ZONA || null,
          p.NAMA_ZONA || null,
          p.KODE_SUBZONA || null,
          p.NAMA_SUBZONA || null,
          geomJson
        ]
      );
    }

    await client.query('COMMIT');
    console.log('✅ SUKSES! Seluruh data spasial berhasil masuk ke database PostGIS boroplan_db!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Gagal mengimpor data:', err.message);
  } finally {
    client.release();
    pool.end();
  }
}

jalankanImport();