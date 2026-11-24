require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'boroplan_secret_key';

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Melayani file frontend (index.html, peta.html, dashboard.html) secara aman
// Catatan: Folder 'data/' mentah tidak diekspos langsung agar file geojson asli terlindungi
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/peta.html', (req, res) => res.sendFile(path.join(__dirname, 'peta.html')));
app.get('/dashboard.html', (req, res) => res.sendFile(path.join(__dirname, 'dashboard.html')));

// Koneksi ke PostgreSQL + PostGIS
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

// ==========================================
// 1. HELPER MIDDLEWARE KEAMANAN (JWT AUTH)
// ==========================================
// Mengecek apakah request membawa token Admin (Opsional untuk GET, Wajib untuk CRUD)
function cekTokenOpsional(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    req.isAdmin = false;
    return next();
  }
  jwt.verify(token, JWT_SECRET, (err, user) => {
    req.isAdmin = !err;
    req.user = user || null;
    next();
  });
}

function wajibAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Akses ditolak. Silakan login sebagai Admin.' });
  }
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Sesi login tidak valid atau kedaluwarsa.' });
    req.user = user;
    next();
  });
}

// ==========================================
// 2. ENDPOINT LOGIN ADMIN
// ==========================================
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const validUser = process.env.ADMIN_USERNAME || 'admin';
  const validPass = process.env.ADMIN_PASSWORD || 'boroplan_admin';

  if (username === validUser && password === validPass) {
    const token = jwt.sign({ username, role: 'admin' }, JWT_SECRET, { expiresIn: '8h' });
    return res.json({
      success: true,
      message: 'Login Admin berhasil',
      token,
      username
    });
  }
  return res.status(401).json({ success: false, error: 'Username atau password salah!' });
});

// ==========================================
// 3. ENDPOINT DATA PERSIL (TERFILTER PUBLIK VS ADMIN)
// ==========================================
app.get('/api/persil', cekTokenOpsional, async (req, res) => {
  try {
    // Jika Admin -> sertakan kolom sensitif (info_subjek, info_letak, info_njop_total)
    // Jika Publik -> hanya kirim kolom publik yang diizinkan PRD
    const querySql = req.isAdmin
      ? `SELECT gid, nop, info_luas_m2 AS "infoLuasTa", info_status AS "infoStatus",
                info_jpt AS "infoJPT", info_kode_znt AS "infoKodeZN",
                info_subjek AS "infoSubjek", info_letak AS "infoLetakO",
                info_njop_total AS "infoNJOPTo", info_tahun AS "infoTahunP",
                ST_AsGeoJSON(geom)::json AS geometry
         FROM persil ORDER BY gid ASC`
      : `SELECT gid, nop, info_luas_m2 AS "infoLuasTa", info_status AS "infoStatus",
                info_jpt AS "infoJPT", info_kode_znt AS "infoKodeZN",
                ST_AsGeoJSON(geom)::json AS geometry
         FROM persil ORDER BY gid ASC`;

    const result = await pool.query(querySql);

    // Susun format GeoJSON FeatureCollection standar
    const featureCollection = {
      type: 'FeatureCollection',
      isAdminView: req.isAdmin,
      features: result.rows.map(row => {
        const { geometry, ...properties } = row;
        return {
          type: 'Feature',
          properties,
          geometry
        };
      })
    };

    res.json(featureCollection);
  } catch (err) {
    console.error('Error GET /api/persil:', err);
    res.status(500).json({ error: 'Gagal mengambil data persil dari database.' });
  }
});

// ==========================================
// 4. ENDPOINT DATA POLA RUANG
// ==========================================
app.get('/api/pola-ruang', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT gid, kode_zona AS "KODE_ZONA", nama_zona AS "NAMA_ZONA",
             kode_subzona AS "KODE_SUBZONA", nama_subzona AS "NAMA_SUBZONA",
             ST_AsGeoJSON(geom)::json AS geometry
      FROM pola_ruang ORDER BY gid ASC
    `);

    const featureCollection = {
      type: 'FeatureCollection',
      features: result.rows.map(row => {
        const { geometry, ...properties } = row;
        return {
          type: 'Feature',
          properties,
          geometry
        };
      })
    };

    res.json(featureCollection);
  } catch (err) {
    console.error('Error GET /api/pola-ruang:', err);
    res.status(500).json({ error: 'Gagal mengambil data pola ruang.' });
  }
});

// ==========================================
// 5. CRUD ADMIN: TAMBAH, EDIT & HAPUS PERSIL
// ==========================================
// Tambah bidang tanah baru ke PostGIS
app.post('/api/persil', wajibAdmin, async (req, res) => {
  try {
    const { properties, geometry } = req.body;
    const p = properties || {};
    const geomJson = JSON.stringify(geometry);

    const result = await pool.query(
      `INSERT INTO persil (
        nop, info_luas_m2, info_status, info_jpt, info_kode_znt,
        info_subjek, info_letak, info_njop_total, geom
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($9), 4326))
      ) RETURNING gid`,
      [
        p.nop || '-',
        String(p.infoLuasTa || '0'),
        p.infoStatus || 'HAK MILIK',
        p.infoJPT || '-',
        p.infoKodeZN || '-',
        p.infoSubjek || '-',
        p.infoLetakO || '-',
        p.infoNJOPTo || '-',
        geomJson
      ]
    );

    res.json({ success: true, message: 'Bidang tanah berhasil disimpan ke database!', gid: result.rows[0].gid });
  } catch (err) {
    console.error('Error POST /api/persil:', err);
    res.status(500).json({ error: 'Gagal menyimpan bidang tanah baru.' });
  }
});

// Update atribut bidang tanah (termasuk Nama Wajib Pajak)
app.put('/api/persil/:gid', wajibAdmin, async (req, res) => {
  try {
    const { gid } = req.params;
    const p = req.body;

    await pool.query(
      `UPDATE persil SET
        nop = $1, info_luas_m2 = $2, info_status = $3, info_jpt = $4,
        info_kode_znt = $5, info_subjek = $6, info_letak = $7, info_njop_total = $8
       WHERE gid = $9`,
      [
        p.nop, p.infoLuasTa, p.infoStatus, p.infoJPT,
        p.infoKodeZN, p.infoSubjek, p.infoLetakO, p.infoNJOPTo,
        gid
      ]
    );

    res.json({ success: true, message: 'Data bidang tanah berhasil diperbarui!' });
  } catch (err) {
    console.error('Error PUT /api/persil:', err);
    res.status(500).json({ error: 'Gagal memperbarui data bidang tanah.' });
  }
});

// Hapus bidang tanah dari PostGIS
app.delete('/api/persil/:gid', wajibAdmin, async (req, res) => {
  try {
    const { gid } = req.params;
    await pool.query('DELETE FROM persil WHERE gid = $1', [gid]);
    res.json({ success: true, message: 'Bidang tanah berhasil dihapus dari database.' });
  } catch (err) {
    console.error('Error DELETE /api/persil:', err);
    res.status(500).json({ error: 'Gagal menghapus bidang tanah.' });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server BOROPLAN berjalan aman di http://localhost:${PORT}`);
});