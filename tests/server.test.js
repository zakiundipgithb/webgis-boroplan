const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createApp, parsePositiveInt, isValidPolygonGeometry } = require('../server');

function startTestServer(mockQuery) {
  const mockPool = {
    query: mockQuery,
    connect: async () => ({ query: mockQuery, release: () => { } })
  };
  const app = createApp(mockPool);
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ app, server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('Helper validasi server.js', () => {
  it('parsePositiveInt memvalidasi bilangan bulat positif', () => {
    assert.equal(parsePositiveInt('42'), 42);
    assert.equal(parsePositiveInt(7), 7);
    assert.equal(parsePositiveInt('0'), null);
    assert.equal(parsePositiveInt('-5'), null);
    assert.equal(parsePositiveInt('12abc'), null);
    assert.equal(parsePositiveInt(''), null);
  });

  it('isValidPolygonGeometry memvalidasi GeoJSON Polygon/MultiPolygon', () => {
    assert.equal(isValidPolygonGeometry({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }), true);
    assert.equal(isValidPolygonGeometry({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] }), true);
    assert.equal(isValidPolygonGeometry({ type: 'Point', coordinates: [110, -7] }), false);
    assert.equal(isValidPolygonGeometry({ type: 'Polygon', coordinates: [] }), false);
    assert.equal(isValidPolygonGeometry(null), false);
  });
});

describe('REST API BOROPLAN & RBAC 3 Role', () => {
  let app;
  let server;
  let baseUrl;
  let queryCalls;
  let nextQueryHandler;
  const savedEnv = { ...process.env };
  const adminHash = bcrypt.hashSync('rahasia_admin', 4);
  const superAdminHash = bcrypt.hashSync('rahasia_super', 4);

  before(async () => {
    process.env.JWT_SECRET = 'test_secret_boroplan_123';

    queryCalls = [];
    nextQueryHandler = async () => ({ rows: [], rowCount: 0 });

    const started = await startTestServer(async (sql, params) => {
      queryCalls.push({ sql, params });
      // Middleware auth sekarang selalu membaca user aktif dari database.
      const authLookup = mockUserLookup(sql, params);
      if (authLookup) return authLookup;
      return nextQueryHandler(sql, params);
    });
    app = started.app;
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(() => {
    Object.assign(process.env, savedEnv);
    return new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    queryCalls.length = 0;
    app.locals.loginRateLimiter.reset();
  });

  afterEach(() => {
    nextQueryHandler = async () => ({ rows: [], rowCount: 0 });
  });

  function mockUserLookup(sql, params) {
    if (sql.includes('FROM users') && sql.includes('WHERE id =')) {
      const byId = {
        1: { id: 1, username: 'super_test', full_name: 'Super Admin Uji', role: 'super_admin', is_active: true },
        2: { id: 2, username: 'admin_test', full_name: 'Admin Uji', role: 'admin', is_active: true },
        3: { id: 3, username: 'nonaktif_test', full_name: 'Admin Nonaktif', role: 'admin', is_active: false }
      };
      const found = byId[Number(params?.[0])];
      return { rows: found ? [found] : [] };
    }
    if (sql.includes('FROM users') && sql.includes('LOWER(username)')) {
      const uname = String(params?.[0] || '').toLowerCase();
      if (uname === 'admin_test') {
        return {
          rows: [{
            id: 2,
            username: 'admin_test',
            password_hash: adminHash,
            full_name: 'Admin Uji',
            role: 'admin',
            is_active: true
          }]
        };
      }
      if (uname === 'super_test') {
        return {
          rows: [{
            id: 1,
            username: 'super_test',
            password_hash: superAdminHash,
            full_name: 'Super Admin Uji',
            role: 'super_admin',
            is_active: true
          }]
        };
      }
      if (uname === 'nonaktif_test') {
        return {
          rows: [{
            id: 3,
            username: 'nonaktif_test',
            password_hash: adminHash,
            full_name: 'Admin Nonaktif',
            role: 'admin',
            is_active: false
          }]
        };
      }
      return { rows: [] };
    }
    if (sql.includes('UPDATE users SET last_login_at')) {
      return { rows: [], rowCount: 1 };
    }
    return null;
  }

  async function loginAs(role = 'admin') {
    const prevHandler = nextQueryHandler;
    nextQueryHandler = async (sql, params) => {
      const userMock = mockUserLookup(sql, params);
      if (userMock) return userMock;
      return prevHandler(sql, params);
    };

    const creds = role === 'super_admin'
      ? { username: 'super_test', password: 'rahasia_super' }
      : { username: 'admin_test', password: 'rahasia_admin' };

    const res = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds)
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.role, role);
    assert.ok(body.token);
    nextQueryHandler = prevHandler;
    return body.token;
  }

  it('POST /api/login memverifikasi tabel users, cek is_active, & menerapkan rate limit 5x/15m', async () => {
    nextQueryHandler = async (sql, params) => mockUserLookup(sql, params) || { rows: [] };

    const badMissing = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin_test' })
    });
    assert.equal(badMissing.status, 400);

    const inactiveRes = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'nonaktif_test', password: 'rahasia_admin' })
    });
    assert.equal(inactiveRes.status, 403);

    // 3 lagi untuk mencapai batas 5 percobaan (2 di atas + 3 = 5)
    for (let i = 0; i < 3; i++) {
      const failRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin_test', password: 'salah' })
      });
      assert.equal(failRes.status, 401);
    }

    // Percobaan ke-6 diblokir rate limiter (429 Too Many Requests)
    const rateLimited = await fetch(`${baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin_test', password: 'rahasia_admin' })
    });
    assert.equal(rateLimited.status, 429);

    app.locals.loginRateLimiter.reset();
    const token = await loginAs('super_admin');
    const cfgRes = await fetch(`${baseUrl}/api/config`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const cfg = await cfgRes.json();
    assert.equal(cfg.isAdminView, true);
    assert.equal(cfg.role, 'super_admin');
  });

  it('menolak token user nonaktif dan mengambil role terbaru dari database', async () => {
    const secret = 'test_secret_boroplan_123';
    const inactiveToken = jwt.sign(
      { id: 3, username: 'nonaktif_test', role: 'admin' },
      secret,
      { expiresIn: '1h' }
    );

    const forbidden = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${inactiveToken}` }
    });
    assert.equal(forbidden.status, 403);

    const cfgRes = await fetch(`${baseUrl}/api/config`, {
      headers: { Authorization: `Bearer ${inactiveToken}` }
    });
    const cfg = await cfgRes.json();
    assert.equal(cfg.role, 'guest');
    assert.equal(cfg.isAdminView, false);

    // Token mengklaim super_admin, tetapi role di database adalah admin.
    const downgradedToken = jwt.sign(
      { id: 2, username: 'admin_test', role: 'super_admin' },
      secret,
      { expiresIn: '1h' }
    );
    const downgraded = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${downgradedToken}` }
    });
    assert.equal(downgraded.status, 403);
  });

  it('login sukses mereset counter rate limiter', async () => {
    app.locals.loginRateLimiter.reset();

    for (let i = 0; i < 4; i++) {
      const failRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin_test', password: 'salah' })
      });
      assert.equal(failRes.status, 401);
    }

    const okToken = await loginAs('admin');
    assert.ok(okToken);

    // Setelah sukses, 4 percobaan gagal berikutnya tidak boleh langsung diblokir.
    for (let i = 0; i < 4; i++) {
      const failRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin_test', password: 'salah' })
      });
      assert.equal(failRes.status, 401);
    }

    assert.ok(await loginAs('admin'));
  });

  it('GET /api/stats mengembalikan agregasi beranda dari PostGIS', async () => {
    nextQueryHandler = async (sql) => {
      if (sql.includes('FROM persil')) {
        return { rows: [{ totalPersil: 4936, totalLuasM2: 123456.75 }] };
      }
      return { rows: [{ totalPoligonZona: 4243, totalKategoriZona: 9 }] };
    };

    const res = await fetch(`${baseUrl}/api/stats`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data, {
      totalPersil: 4936,
      totalLuasM2: 123456.75,
      totalKategoriZona: 9,
      totalPoligonZona: 4243
    });
  });

  it('GET /api/persil/cari mengembalikan 404 saat NOP tidak ditemukan', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/persil/cari?q=`);
    assert.equal(emptyRes.status, 400);

    nextQueryHandler = async () => ({ rows: [] });
    const notFoundRes = await fetch(`${baseUrl}/api/persil/cari?q=999999`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = await notFoundRes.json();
    assert.match(notFoundJson.error, /tidak ditemukan/i);

    nextQueryHandler = async () => ({
      rows: [{ gid: 12, nop: '33.08.020.010.002.0042.0', minx: 110.2, miny: -7.6, maxx: 110.21, maxy: -7.59 }]
    });
    const foundRes = await fetch(`${baseUrl}/api/persil/cari?q=0042`);
    assert.equal(foundRes.status, 200);
    const foundJson = await foundRes.json();
    assert.equal(foundJson.gid, 12);
  });

  it('GET /api/persil/labels memfilter viewport & hak serta membatasi area luas', async () => {
    const tooWideRes = await fetch(`${baseUrl}/api/persil/labels?minx=110.0&miny=-7.7&maxx=110.5&maxy=-7.5`);
    assert.equal(tooWideRes.status, 200);
    assert.deepEqual(await tooWideRes.json(), []);
    assert.equal(queryCalls.length, 0);

    nextQueryHandler = async () => ({
      rows: [{ gid: 1, nop: '33.08.020.010.002.0042.0', lat: -7.6036, lng: 110.2163 }]
    });
    const okRes = await fetch(`${baseUrl}/api/persil/labels?minx=110.21&miny=-7.61&maxx=110.22&maxy=-7.60&hak=HAK%20MILIK`);
    assert.equal(okRes.status, 200);
    const labels = await okRes.json();
    assert.equal(labels.length, 1);
    assert.equal(queryCalls[0].params[4], '%HAK MILIK%');
  });

  it('GET /api/persil/snap-guides mendukung bbox dan fallback lat/lng', async () => {
    nextQueryHandler = async () => ({
      rows: [{ geometry: { type: 'MultiPolygon', coordinates: [] } }]
    });

    const bboxRes = await fetch(`${baseUrl}/api/persil/snap-guides?bbox=110.21,-7.61,110.22,-7.60`);
    assert.equal(bboxRes.status, 200);
    const bboxJson = await bboxRes.json();
    assert.equal(bboxJson.type, 'FeatureCollection');
    assert.equal(bboxJson.features.length, 1);

    const latLngRes = await fetch(`${baseUrl}/api/persil/snap-guides?lat=-7.605&lng=110.215`);
    assert.equal(latLngRes.status, 200);
    const latLngJson = await latLngRes.json();
    assert.equal(latLngJson.features.length, 1);
  });

  it('GET /api/persil/filter memvalidasi query multi-variabel dan mengembalikan FeatureCollection + total luas', async () => {
    const badRange = await fetch(`${baseUrl}/api/persil/filter?minLuas=1000&maxLuas=200`);
    assert.equal(badRange.status, 400);

    nextQueryHandler = async () => ({
      rows: [{
        gid: 1,
        nop: '33.08.020.010.002.0042.0',
        infoLuasTa: '550',
        luasM2Num: 550,
        infoStatus: 'HAK MILIK',
        infoJPT: 'TANAH + BANGUNAN',
        infoKodeZN: 'AC ( Rp. 1.862.000 )',
        zonaPolaRuang: 'R-3 - Zona Perumahan',
        geometry: { type: 'MultiPolygon', coordinates: [] }
      }]
    });

    const res = await fetch(`${baseUrl}/api/persil/filter?minLuas=300&maxLuas=1000&jenisHak=HAK%20MILIK`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.type, 'FeatureCollection');
    assert.equal(json.totalCount, 1);
    assert.equal(json.totalLuasM2, 550);
    assert.match(queryCalls[0].sql, /p\.luas_m2_num IS NOT NULL/);
  });

  it('GET /api/dashboard/aggregates mengembalikan KPI, chart, dan opsi filter sesuai role', async () => {
    nextQueryHandler = async (sql) => {
      if (sql.includes('AS "totalBidang"')) {
        return {
          rows: [
            sql.includes('AS "totalNjop"')
              ? { totalBidang: 12, totalLuasM2: 1500.5, totalNjop: 2500000000, dataBelumLengkap: 3 }
              : { totalBidang: 12, totalLuasM2: 1500.5 }
          ]
        };
      }
      if (sql.includes('SPLIT_PART')) {
        return { rows: [{ kategori: 'AC', jumlah: 7 }] };
      }
      if (sql.includes('info_status')) {
        return { rows: [{ kategori: 'HAK MILIK', jumlah: 10 }] };
      }
      if (sql.includes('info_jpt')) {
        return { rows: [{ kategori: 'TANAH + BANGUNAN', jumlah: 9 }] };
      }
      if (sql.includes('zona_nama')) {
        return { rows: [{ kategori: 'R-3 - Zona Perumahan', jumlah: 8 }] };
      }
      return { rows: [] };
    };

    const res = await fetch(`${baseUrl}/api/dashboard/aggregates`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.isAdminView, false);
    assert.equal(json.kpi.totalBidang, 12);
    assert.equal(json.kpi.totalLuasM2, 1500.5);
    assert.equal(json.kpi.totalNjop, undefined);
    assert.equal(json.kpi.dataBelumLengkap, undefined);
    assert.deepEqual(json.kpi.dominasiHak, { kategori: 'HAK MILIK', jumlah: 10 });
    assert.deepEqual(json.charts.znt, { AC: 7 });
    assert.deepEqual(json.options.zona, ['R-3 - Zona Perumahan']);

    const adminToken = await loginAs('admin');
    const adminRes = await fetch(`${baseUrl}/api/dashboard/aggregates`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRes.status, 200);
    const adminJson = await adminRes.json();
    assert.equal(adminJson.isAdminView, true);
    assert.equal(adminJson.kpi.totalNjop, 2500000000);
    assert.equal(adminJson.kpi.dataBelumLengkap, 3);
  });

  it('GET /api/dashboard/records memaginasi hasil, mendukung filter onlyIncomplete untuk admin, dan mengembalikan metadata halaman', async () => {
    nextQueryHandler = async (sql) => {
      if (sql.includes('COUNT(*) OVER()')) {
        return {
          rows: [{
            gid: 6,
            nop: '33.08.020.010.002.0042.0',
            infoLuasTa: '550',
            luasM2Num: 550,
            infoStatus: 'HAK MILIK',
            infoJPT: 'TANAH + BANGUNAN',
            infoKodeZN: 'AC',
            infoTahunP: '2021',
            infoPekerj: 'KARYAWAN',
            zonaPolaRuang: 'R-3 - Zona Perumahan',
            _total: 12
          }]
        };
      }
      return { rows: [] };
    };

    const res = await fetch(`${baseUrl}/api/dashboard/records?page=3&limit=5&onlyIncomplete=true`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.page, 3);
    assert.equal(json.limit, 5);
    assert.equal(json.total, 12);
    assert.equal(json.totalPages, 3);
    assert.equal(json.records.length, 1);
    assert.equal(json.records[0].nop, '33.08.020.010.002.0042.0');

    const guestQuery = queryCalls.find(c => c.sql.includes('COUNT(*) OVER()'));
    assert.equal(guestQuery.params[guestQuery.params.length - 2], 5);
    assert.equal(guestQuery.params[guestQuery.params.length - 1], 10);
    // Tamu tidak memicu kondisi dataBelumLengkap (info_subjek privat)
    assert.doesNotMatch(guestQuery.sql, /info_subjek/);

    queryCalls.length = 0;
    const adminToken = await loginAs('admin');
    const adminRes = await fetch(`${baseUrl}/api/dashboard/records?page=1&limit=25&onlyIncomplete=true`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRes.status, 200);
    const adminRecordQuery = queryCalls.find(c => c.sql.includes('COUNT(*) OVER()'));
    assert.match(adminRecordQuery.sql, /info_subjek/);
    assert.match(adminRecordQuery.sql, /luas_m2_num IS NULL OR p\.luas_m2_num <= 0/);
  });

  it('GET /api/dashboard/export.csv hanya untuk admin dan menghasilkan CSV ber-BOM', async () => {
    const guestRes = await fetch(`${baseUrl}/api/dashboard/export.csv`);
    assert.equal(guestRes.status, 401);

    const adminToken = await loginAs('admin');
    nextQueryHandler = async (sql) => {
      if (sql.includes('FROM persil p') && !sql.includes('GROUP BY') && sql.includes('zona_nama')) {
        return {
          rows: [{
            gid: 1,
            nop: '33.08.020.010.002.0042.0',
            infoLuasTa: '550',
            luasM2Num: 550,
            infoStatus: 'HAK MILIK',
            infoJPT: 'TANAH + BANGUNAN',
            infoKodeZN: 'AC',
            infoSubjek: 'Budi',
            infoLetakO: 'Borobudur',
            infoNJOPTo: 'Rp. 500.000.000',
            njopTotalNum: 500000000,
            infoTahunP: '2021',
            infoPekerj: 'KARYAWAN',
            zonaPolaRuang: 'R-3 - Zona Perumahan'
          }]
        };
      }
      return { rows: [] };
    };

    const res = await fetch(`${baseUrl}/api/dashboard/export.csv`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/csv/);
    assert.match(res.headers.get('content-disposition') || '', /attachment/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
    const csv = buf.toString('utf8');
    assert.match(csv, /Nama Wajib Pajak/);
    assert.match(csv, /Budi/);
    assert.match(csv, /33\.08\.020\.010\.002\.0042\.0/);
  });

  it('GET /api/persil/export terproteksi admin/super_admin dan menghasilkan file GeoJSON', async () => {
    const guestRes = await fetch(`${baseUrl}/api/persil/export`);
    assert.equal(guestRes.status, 401);

    const adminToken = await loginAs('admin');
    nextQueryHandler = async () => ({
      rows: [{
        gid: 1,
        nop: '33.08.020.010.002.0042.0',
        infoLuasTa: '550',
        geometry: { type: 'MultiPolygon', coordinates: [] }
      }]
    });

    const exportRes = await fetch(`${baseUrl}/api/persil/export?jenisHak=HAK%20MILIK`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type') || '', /geo\+json/);
    const geojson = await exportRes.json();
    assert.equal(geojson.type, 'FeatureCollection');
    assert.equal(geojson.features.length, 1);
  });

  it('CRUD Persil, validasi input, audit log, & pembatasan Super Admin untuk DELETE / Upload GeoJSON', async () => {
    const adminToken = await loginAs('admin');
    const superToken = await loginAs('super_admin');

    // Validasi middleware pada POST /api/persil
    const badGeom = await fetch(`${baseUrl}/api/persil`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ properties: { nop: '123' }, geometry: { type: 'Point', coordinates: [0, 0] } })
    });
    assert.equal(badGeom.status, 400);
    const badGeomJson = await badGeom.json();
    assert.ok(Array.isArray(badGeomJson.details));

    // Admin boleh create & mencatat audit_logs
    nextQueryHandler = async (sql) => {
      if (sql.includes('INSERT INTO persil')) return { rows: [{ gid: 101 }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 1, createdAt: new Date() }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    };
    const created = await fetch(`${baseUrl}/api/persil`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        properties: { nop: '33.08.020.010.002.9999.0', infoLuasTa: '450', infoNJOPTo: 'Rp. 500.000.000' },
        geometry: { type: 'Polygon', coordinates: [[[110.21, -7.6], [110.211, -7.6], [110.211, -7.601], [110.21, -7.6]]] }
      })
    });
    assert.equal(created.status, 201);
    assert.ok(queryCalls.some(c => c.sql.includes('INSERT INTO audit_logs') && c.params[2] === 'CREATE_PERSIL'));

    // Admin DILARANG DELETE /api/persil/:gid (403)
    const adminDelete = await fetch(`${baseUrl}/api/persil/101`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminDelete.status, 403);

    // Super Admin BOLEH DELETE /api/persil/:gid + catat DELETE_PERSIL
    nextQueryHandler = async (sql) => {
      if (sql.includes('DELETE FROM persil')) return { rows: [], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 2, createdAt: new Date() }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    };
    const superDelete = await fetch(`${baseUrl}/api/persil/101`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` }
    });
    assert.equal(superDelete.status, 200);
    assert.ok(queryCalls.some(c => c.sql.includes('INSERT INTO audit_logs') && c.params[2] === 'DELETE_PERSIL'));

    // Admin DILARANG POST /api/persil/upload (403)
    const adminUpload = await fetch(`${baseUrl}/api/persil/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: { nop: '33.08.1' }, geometry: { type: 'Polygon', coordinates: [[[110.21, -7.6], [110.211, -7.6], [110.211, -7.601], [110.21, -7.6]]] } }]
      })
    });
    assert.equal(adminUpload.status, 403);

    // Super Admin BOLEH POST /api/persil/upload
    nextQueryHandler = async (sql) => {
      if (sql.includes('ST_IsValid')) return { rows: [{ is_valid: true }] };
      if (sql.includes('INSERT INTO persil')) return { rows: [{ gid: 202 }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 3, createdAt: new Date() }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    };
    const superUpload = await fetch(`${baseUrl}/api/persil/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { nop: '33.08.1' }, geometry: { type: 'Polygon', coordinates: [[[110.21, -7.6], [110.211, -7.6], [110.211, -7.601], [110.21, -7.6]]] } },
          { type: 'Feature', properties: { nop: '33.08.2' }, geometry: { type: 'Point', coordinates: [110.21, -7.6] } }
        ]
      })
    });
    assert.equal(superUpload.status, 201);
    const uploadJson = await superUpload.json();
    assert.equal(uploadJson.inserted, 1);
    assert.equal(uploadJson.failed, 1);
  });

  it('Manajemen User & Audit Log hanya bisa diakses Super Admin', async () => {
    const adminToken = await loginAs('admin');
    const superToken = await loginAs('super_admin');

    const forbiddenUsers = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(forbiddenUsers.status, 403);

    nextQueryHandler = async (sql) => {
      if (sql.includes('FROM users')) {
        return { rows: [{ id: 1, username: 'super_test', fullName: 'Super', role: 'super_admin', isActive: true }] };
      }
      if (sql.includes('FROM audit_logs')) {
        return { rows: [{ id: 10, username: 'super_test', action: 'DELETE_PERSIL', targetGid: 101, details: {} }] };
      }
      return { rows: [] };
    };

    const okUsers = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${superToken}` }
    });
    assert.equal(okUsers.status, 200);
    const usersJson = await okUsers.json();
    assert.equal(usersJson.users.length, 1);

    const okLogs = await fetch(`${baseUrl}/api/audit-logs?action=DELETE_PERSIL`, {
      headers: { Authorization: `Bearer ${superToken}` }
    });
    assert.equal(okLogs.status, 200);
    const logsJson = await okLogs.json();
    assert.equal(logsJson.logs.length, 1);
    assert.equal(logsJson.logs[0].action, 'DELETE_PERSIL');
  });

  it('Melayani file statis, CSS Tailwind self-host, vendor offline, & menyembunyikan data/ dan src/', async () => {
    const publicPaths = [
      '/',
      '/index.html',
      '/dashboard.html',
      '/peta.html',
      '/assets/css/tailwind.css',
      '/assets/foto_borobudur.webp',
      '/assets/js/core/ui.js',
      '/assets/js/core/dashboardCharts.js',
      '/assets/js/pages/dashboardPage.js',
      '/assets/js/peta/mapCore.js',
      '/assets/js/peta/queryFilter.js',
      '/vendor/lucide/lucide.min.js',
      '/vendor/chartjs/chart.umd.min.js',
      '/vendor/leaflet/leaflet.js',
      '/vendor/leaflet/leaflet.css',
      '/vendor/leaflet-geoman/leaflet-geoman.min.js',
      '/vendor/turf/turf.min.js',
      '/vendor/html2canvas/html2canvas.min.js'
    ];
    for (const p of publicPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200, `Harusnya 200 untuk ${p}`);
      if (p === '/') {
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
        assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      }
    }

    const privatePaths = ['/data/persil.geojson', '/src/container.js', '/.env', '/scripts/migrate_auth.js'];
    for (const p of privatePaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 404, `Harusnya 404 untuk ${p}`);
    }
  });
});
