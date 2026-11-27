require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./src/infrastructure/config/env');
const { createDbPool } = require('./src/infrastructure/database/pool');
const { parseLuasNumber, parseNjopNumber } = require('./src/domain/entities/persil');

const config = loadConfig();
const pool = createDbPool(config.db);
const CHUNK_SIZE = 250;

function toNullOrStr(val) {
  if (val === undefined || val === null || val === '') return null;
  return String(val);
}

function toNullOrNum(val) {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

async function jalankanImport() {
  const client = await pool.connect();
  try {
    console.log('⏳ Menghubungkan ke database PostGIS...');

    // Pastikan ekstensi PostGIS aktif (termasuk di Supabase)
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS postgis;');
    } catch (extErr) {
      console.warn('⚠️  Lewati CREATE EXTENSION postgis (aktifkan manual dari Dashboard Supabase jika belum):', extErr.message);
    }

    await client.query('BEGIN');

    // 1. Buat Tabel Persil (Menyimpan atribut publik + sensitif + kolom numerik & zona terindeks)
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
        luas_m2_num NUMERIC,
        info_jpt VARCHAR(100),
        info_kode_znt VARCHAR(100),
        info_njop_total VARCHAR(100),
        njop_total_num BIGINT,
        zona_kode VARCHAR(30),
        zona_nama VARCHAR(150),
        geom GEOMETRY(MultiPolygon, 4326)
      );
      CREATE INDEX idx_persil_geom ON persil USING GIST (geom);
      CREATE INDEX idx_persil_nop ON persil (nop);
      CREATE INDEX idx_persil_status ON persil (info_status);
      CREATE INDEX idx_persil_luas_num ON persil (luas_m2_num);
      CREATE INDEX idx_persil_njop_num ON persil (njop_total_num);
      CREATE INDEX idx_persil_jpt ON persil (info_jpt);
      CREATE INDEX idx_persil_zona_kode ON persil (zona_kode);
    `);

    // 2. Buat Tabel Pola Ruang (Disesuaikan dengan struktur polaruang.geojson)
    await client.query(`
      DROP TABLE IF EXISTS pola_ruang;
      CREATE TABLE pola_ruang (
        gid SERIAL PRIMARY KEY,
        obj_id INTEGER,
        jns_peng VARCHAR(100),
        kecamatan VARCHAR(100),
        desa VARCHAR(100),
        luas_ha NUMERIC,
        kode_blok VARCHAR(50),
        kode_sblk VARCHAR(50),
        kode_zon VARCHAR(30),
        nama_zon VARCHAR(150),
        kode_subz VARCHAR(30),
        nama_subz VARCHAR(200),
        fungsi VARCHAR(50),
        catatan TEXT,
        status VARCHAR(150),
        geom GEOMETRY(MultiPolygon, 4326)
      );
      CREATE INDEX idx_pola_ruang_geom ON pola_ruang USING GIST (geom);
      CREATE INDEX idx_pola_ruang_kode_zon ON pola_ruang (kode_zon);
    `);

    // 3. Impor Data persil.geojson (Batch per 250 fitur agar cepat ke Supabase/Cloud)
    const persilPath = path.join(__dirname, 'data', 'persil.geojson');
    const persilData = JSON.parse(fs.readFileSync(persilPath, 'utf8'));

    console.log(`📦 Mengimpor ${persilData.features.length} bidang tanah ke tabel 'persil' (batch ${CHUNK_SIZE})...`);
    for (let start = 0; start < persilData.features.length; start += CHUNK_SIZE) {
      const chunk = persilData.features.slice(start, start + CHUNK_SIZE).map((f) => {
        const p = f.properties || {};
        const luasRaw = String(p.infoLuasTa || '');
        const njopRaw = p.infoNJOPTo || null;
        return {
          nop: toNullOrStr(p.nop),
          info_tahun: toNullOrStr(p.infoTahunP),
          info_letak: toNullOrStr(p.infoLetakO),
          info_subjek: toNullOrStr(p.infoSubjek),
          info_status: toNullOrStr(p.infoStatus),
          info_pekerjaan: toNullOrStr(p.infoPekerj),
          info_luas_m2: luasRaw,
          luas_m2_num: parseLuasNumber(luasRaw),
          info_jpt: toNullOrStr(p.infoJPT),
          info_kode_znt: toNullOrStr(p.infoKodeZN),
          info_njop_total: toNullOrStr(njopRaw),
          njop_total_num: parseNjopNumber(njopRaw),
          geom: f.geometry
        };
      });

      await client.query(
        `INSERT INTO persil (
          nop, info_tahun, info_letak, info_subjek, info_status,
          info_pekerjaan, info_luas_m2, luas_m2_num, info_jpt, info_kode_znt,
          info_njop_total, njop_total_num, geom
        )
        SELECT
          nop, info_tahun, info_letak, info_subjek, info_status,
          info_pekerjaan, info_luas_m2, luas_m2_num, info_jpt, info_kode_znt,
          info_njop_total, njop_total_num,
          ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(geom), 4326))), 3))
        FROM jsonb_to_recordset($1::jsonb) AS x(
          nop text,
          info_tahun text,
          info_letak text,
          info_subjek text,
          info_status text,
          info_pekerjaan text,
          info_luas_m2 text,
          luas_m2_num numeric,
          info_jpt text,
          info_kode_znt text,
          info_njop_total text,
          njop_total_num bigint,
          geom jsonb
        )`,
        [JSON.stringify(chunk)]
      );
    }

    // 4. Impor Data polaruang.geojson (Batch per 250 fitur)
    const polaPathBaru = path.join(__dirname, 'data', 'polaruang.geojson');
    const polaPathLama = path.join(__dirname, 'data', 'pola_ruang.geojson');
    const polaPath = fs.existsSync(polaPathBaru) ? polaPathBaru : polaPathLama;
    const polaData = JSON.parse(fs.readFileSync(polaPath, 'utf8'));

    console.log(`🗺️  Mengimpor ${polaData.features.length} zona ke tabel 'pola_ruang' (batch ${CHUNK_SIZE})...`);
    for (let start = 0; start < polaData.features.length; start += CHUNK_SIZE) {
      const chunk = polaData.features.slice(start, start + CHUNK_SIZE).map((f) => {
        const p = f.properties || {};
        return {
          obj_id: toNullOrNum(p.OBJ_ID),
          jns_peng: toNullOrStr(p.JNS_PENG),
          kecamatan: toNullOrStr(p.KECAMATAN),
          desa: toNullOrStr(p.DESA),
          luas_ha: toNullOrNum(p.LUAS_HA),
          kode_blok: toNullOrStr(p.KODE_BLOK),
          kode_sblk: toNullOrStr(p.KODE_SBLK),
          kode_zon: toNullOrStr(p.KODE_ZON || p.KODE_ZONA),
          nama_zon: toNullOrStr(p.NAMA_ZON || p.NAMA_ZONA),
          kode_subz: toNullOrStr(p.KODE_SUBZ || p.KODE_SUBZONA),
          nama_subz: toNullOrStr(p.NAMA_SUBZ || p.NAMA_SUBZONA),
          fungsi: toNullOrStr(p.FUNGSI),
          catatan: toNullOrStr(p.CATATAN),
          status: toNullOrStr(p.STATUS),
          geom: f.geometry
        };
      });

      await client.query(
        `INSERT INTO pola_ruang (
          obj_id, jns_peng, kecamatan, desa, luas_ha,
          kode_blok, kode_sblk, kode_zon, nama_zon,
          kode_subz, nama_subz, fungsi, catatan, status, geom
        )
        SELECT
          obj_id, jns_peng, kecamatan, desa, luas_ha,
          kode_blok, kode_sblk, kode_zon, nama_zon,
          kode_subz, nama_subz, fungsi, catatan, status,
          ST_Multi(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(geom), 4326))))
        FROM jsonb_to_recordset($1::jsonb) AS x(
          obj_id integer,
          jns_peng text,
          kecamatan text,
          desa text,
          luas_ha numeric,
          kode_blok text,
          kode_sblk text,
          kode_zon text,
          nama_zon text,
          kode_subz text,
          nama_subz text,
          fungsi text,
          catatan text,
          status text,
          geom jsonb
        )`,
        [JSON.stringify(chunk)]
      );
    }

    console.log('🧮 Menghitung tumpang susun zona pola ruang awal...');
    await client.query(`
      WITH matched AS (
        SELECT DISTINCT ON (p.gid)
          p.gid,
          pr.kode_zon,
          CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona')) AS label
        FROM persil p
        JOIN pola_ruang pr ON p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
        ORDER BY p.gid, ST_Area(ST_Intersection(p.geom, pr.geom)) DESC
      )
      UPDATE persil p
      SET
        zona_kode = m.kode_zon,
        zona_nama = COALESCE(m.label, 'Di luar cakupan pola ruang')
      FROM (
        SELECT p2.gid, matched.kode_zon, matched.label
        FROM persil p2
        LEFT JOIN matched ON matched.gid = p2.gid
      ) AS m
      WHERE p.gid = m.gid;
    `);

    await client.query('COMMIT');
    await client.query('ANALYZE persil; ANALYZE pola_ruang;');
    console.log('✅ SUKSES! Seluruh data persil & pola ruang berhasil masuk ke PostGIS!');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Gagal mengimpor data:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    pool.end();
  }
}

jalankanImport();
