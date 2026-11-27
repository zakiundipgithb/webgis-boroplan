const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  parseViewportBbox,
  parseLuasNumber,
  parseNjopNumber,
  normalizePersilAttributes,
  evaluateKesesuaianRuang
} = require('../src/domain/entities/persil');
const { ValidationError, NotFoundError, UnauthorizedError, ForbiddenError } = require('../src/domain/errors/AppError');
const LoginAdminUseCase = require('../src/application/usecases/auth/LoginAdminUseCase');
const { GetSystemStatsUseCase } = require('../src/application/usecases/map/MapUseCases');
const {
  GetPersilDetailUseCase,
  SearchPersilByNopUseCase,
  UpdatePersilGeometryUseCase,
  FilterPersilUseCase,
  UploadPersilGeoJsonUseCase
} = require('../src/application/usecases/persil/PersilUseCases');
const { CreateUserUseCase, UpdateUserUseCase } = require('../src/application/usecases/admin/AdminManagementUseCases');
const { loadConfig, resolveDbSsl } = require('../src/infrastructure/config/env');

describe('Clean Architecture — Domain Entities & Validators', () => {
  it('parseViewportBbox menolak koordinat invalid atau rentang melebihi batas', () => {
    assert.equal(parseViewportBbox({ minx: 110.22, miny: -7.61, maxx: 110.21, maxy: -7.60 }, 0.05), null);
    assert.equal(parseViewportBbox({ minx: 110.0, miny: -7.7, maxx: 110.5, maxy: -7.5 }, 0.05), null);
    assert.deepEqual(
      parseViewportBbox({ minx: '110.21', miny: '-7.61', maxx: '110.22', maxy: '-7.60' }, 0.05),
      { minx: 110.21, miny: -7.61, maxx: 110.22, maxy: -7.6 }
    );
  });

  it('parseLuasNumber & parseNjopNumber memparsing format angka Indonesia & internasional', () => {
    assert.equal(parseLuasNumber('1.255'), 1255);
    assert.equal(parseLuasNumber('12.345.678'), 12345678);
    assert.equal(parseLuasNumber('550,5 m²'), 550.5);
    assert.equal(parseLuasNumber('1.234,56'), 1234.56);
    assert.equal(parseLuasNumber('1,234.56'), 1234.56);
    assert.equal(parseLuasNumber('12.5'), 12.5);
    assert.equal(parseLuasNumber('0.75'), 0.75);
    assert.equal(parseLuasNumber('0,5'), 0.5);
    assert.equal(parseLuasNumber('-'), null);
    assert.equal(parseLuasNumber('-12'), null);
    assert.equal(parseLuasNumber('abc'), null);
    assert.equal(parseNjopNumber('Rp. 1.085.876.000'), 1085876000);
    assert.equal(parseNjopNumber('1,085,876,000'), 1085876000);
    assert.equal(parseNjopNumber('-'), null);
  });

  it('normalizePersilAttributes mewajibkan NOP dan menghitung luasM2Num & njopTotalNum', () => {
    assert.throws(() => normalizePersilAttributes({ nop: '   ' }), ValidationError);
    assert.deepEqual(normalizePersilAttributes({ nop: ' 33.08.001 ', infoLuasTa: '1.250', infoNJOPTo: 'Rp 250.000.000' }), {
      nop: '33.08.001',
      infoLuasTa: '1.250',
      luasM2Num: 1250,
      infoStatus: 'HAK MILIK',
      infoJPT: '-',
      infoKodeZN: '-',
      infoSubjek: '-',
      infoLetakO: '-',
      infoNJOPTo: 'Rp 250.000.000',
      njopTotalNum: 250000000,
      infoTahunP: '-',
      infoPekerj: '-'
    });
  });

  it('evaluateKesesuaianRuang menilai kesesuaian pemanfaatan lahan terhadap zona pola ruang', () => {
    const sesuai = evaluateKesesuaianRuang({
      infoJPT: 'TANAH + BANGUNAN',
      kodeZona: 'R-3',
      namaZona: 'Zona Perumahan',
      fungsi: 'Budidaya'
    });
    assert.equal(sesuai.status, 'Sesuai');
    assert.equal(sesuai.level, 'success');

    const tidakSesuai = evaluateKesesuaianRuang({
      infoJPT: 'TANAH + BANGUNAN',
      kodeZona: 'BA',
      namaZona: 'Zona Badan Air',
      fungsi: 'Lindung'
    });
    assert.equal(tidakSesuai.status, 'Tidak Sesuai');
    assert.equal(tidakSesuai.level, 'danger');

    const kajian = evaluateKesesuaianRuang({
      infoJPT: 'TANAH + BANGUNAN',
      kodeZona: 'P-1',
      namaZona: 'Zona Pertanian Tanaman Pangan',
      fungsi: 'Budidaya'
    });
    assert.equal(kajian.status, 'Perlu Kajian');
    assert.equal(kajian.level, 'warning');
  });
});

describe('Clean Architecture — Application Use Cases (Isolated from DB & HTTP)', () => {
  it('GetSystemStatsUseCase menggabungkan statistik dari kedua repository', async () => {
    const useCase = new GetSystemStatsUseCase({
      persilRepository: { getStats: async () => ({ totalPersil: 100, totalLuasM2: 5000 }) },
      polaRuangRepository: { getStats: async () => ({ totalKategoriZona: 6, totalPoligonZona: 250 }) }
    });

    const stats = await useCase.execute();
    assert.deepEqual(stats, {
      totalPersil: 100,
      totalLuasM2: 5000,
      totalKategoriZona: 6,
      totalPoligonZona: 250
    });
  });

  it('GetPersilDetailUseCase melempar ValidationError/NotFoundError dan mengembalikan overlay + evaluasi kesesuaian', async () => {
    const useCase = new GetPersilDetailUseCase({
      persilRepository: {
        findById: async (gid) => (gid === 9 ? { gid: 9, nop: '33.08', infoJPT: 'TANAH + BANGUNAN', geometry: { type: 'Polygon', coordinates: [] } } : null)
      },
      polaRuangRepository: {
        findIntersectingByPersilGid: async () => [{ KODE_ZONA: 'R-3', NAMA_ZONA: 'Zona Perumahan', FUNGSI: 'Budidaya', luasIrisanM2: 450, persenOverlap: 100 }]
      }
    });

    await assert.rejects(() => useCase.execute({ gid: 'abc', isAdmin: false }), ValidationError);
    await assert.rejects(() => useCase.execute({ gid: 99, isAdmin: false }), NotFoundError);

    const detail = await useCase.execute({ gid: 9, isAdmin: true });
    assert.equal(detail.isAdminView, true);
    assert.equal(detail.properties.nop, '33.08');
    assert.equal(detail.daftarZona.length, 1);
    assert.equal(detail.daftarZona[0].kesesuaian.status, 'Sesuai');
    assert.equal(detail.daftarZona[0].persenOverlap, 100);
  });

  it('SearchPersilByNopUseCase dan UpdatePersilGeometryUseCase memvalidasi domain rule', async () => {
    const searchUc = new SearchPersilByNopUseCase({
      persilRepository: { findFirstByNop: async () => null }
    });
    await assert.rejects(() => searchUc.execute({ q: '' }), ValidationError);
    await assert.rejects(() => searchUc.execute({ q: '0000' }), NotFoundError);

    const updateGeomUc = new UpdatePersilGeometryUseCase({
      persilRepository: { updateGeometry: async () => true }
    });
    await assert.rejects(
      () => updateGeomUc.execute({ gid: 1, geometry: { type: 'Point', coordinates: [110, -7] } }),
      ValidationError
    );

    const ok = await updateGeomUc.execute({
      gid: 1,
      geometry: { type: 'Polygon', coordinates: [[[110, -7], [110.1, -7], [110.1, -7.1], [110, -7]]] },
      infoLuasTa: '320'
    });
    assert.equal(ok.success, true);
    assert.equal(ok.gid, 1);
  });

  it('FilterPersilUseCase & UploadPersilGeoJsonUseCase menghitung total luas & mencatat audit log', async () => {
    const filterUc = new FilterPersilUseCase({
      persilRepository: {
        filterPersil: async () => [
          { gid: 1, nop: 'A', luasM2Num: 200, geometry: { type: 'Polygon', coordinates: [] } },
          { gid: 2, nop: 'B', infoLuasTa: '300', geometry: { type: 'Polygon', coordinates: [] } }
        ]
      }
    });
    const fc = await filterUc.execute({ criteria: {}, isAdmin: false });
    assert.equal(fc.totalCount, 2);
    assert.equal(fc.totalLuasM2, 500);

    const logs = [];
    const uploadUc = new UploadPersilGeoJsonUseCase({
      persilRepository: {
        bulkInsertFeatures: async (features) => ({
          inserted: features.length,
          repaired: 1,
          failed: 0,
          errors: []
        })
      },
      auditLogRepository: {
        record: async (entry) => logs.push(entry)
      }
    });
    const upRes = await uploadUc.execute({
      featureCollection: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { nop: '33.08' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } },
          { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }
        ]
      },
      actor: { id: 1, username: 'superadmin' },
      ipAddress: '127.0.0.1'
    });
    assert.equal(upRes.inserted, 1);
    assert.equal(upRes.repaired, 1);
    assert.equal(upRes.failed, 1);
    assert.equal(logs[0].action, 'UPLOAD_GEOJSON');
  });

  it('LoginAdminUseCase & UserManagementUseCases memvalidasi role, status aktif, dan self-deactivation', async () => {
    const loginUc = new LoginAdminUseCase({
      userRepository: {
        findByUsername: async (u) => {
          if (u === 'nonaktif') return { id: 2, username: 'nonaktif', password_hash: 'h', role: 'admin', is_active: false };
          if (u === 'super') return { id: 1, username: 'super', password_hash: 'h', full_name: 'SA', role: 'super_admin', is_active: true };
          return null;
        },
        updateLastLogin: async () => {}
      },
      authService: {
        verifyPassword: async (input) => input === 'benar',
        signToken: (p) => `jwt:${p.role}`
      }
    });

    await assert.rejects(() => loginUc.execute({ username: 'none', password: 'benar' }), UnauthorizedError);
    await assert.rejects(() => loginUc.execute({ username: 'nonaktif', password: 'benar' }), ForbiddenError);
    await assert.rejects(() => loginUc.execute({ username: 'super', password: 'salah' }), UnauthorizedError);

    const ok = await loginUc.execute({ username: 'super', password: 'benar' });
    assert.equal(ok.token, 'jwt:super_admin');
    assert.equal(ok.role, 'super_admin');

    const updateUserUc = new UpdateUserUseCase({
      userRepository: { update: async () => ({ id: 1 }) },
      auditLogRepository: null
    });
    await assert.rejects(
      () => updateUserUc.execute({ id: 1, isActive: false, actor: { id: 1 } }),
      ValidationError
    );

    const createUserUc = new CreateUserUseCase({
      userRepository: {
        findByUsername: async () => null,
        create: async (u) => ({ id: 5, ...u })
      },
      authService: { hashPassword: async (p) => `hash:${p}` },
      auditLogRepository: null
    });
    const newUser = await createUserUc.execute({ username: 'baru', password: 'password123', role: 'admin' });
    assert.equal(newUser.username, 'baru');
  });

  it('loadConfig & resolveDbSsl mendukung DATABASE_URL Supabase dan pengaturan DB_SSL', () => {
    const saved = {
      DATABASE_URL: process.env.DATABASE_URL,
      DB_SSL: process.env.DB_SSL,
      DB_HOST: process.env.DB_HOST
    };
    try {
      delete process.env.DB_SSL;
      process.env.DATABASE_URL = 'postgresql://postgres.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';
      const supaCfg = loadConfig();
      assert.equal(supaCfg.db.connectionString, process.env.DATABASE_URL);
      assert.deepEqual(supaCfg.db.ssl, { rejectUnauthorized: false });

      process.env.DB_SSL = 'false';
      assert.equal(resolveDbSsl(process.env.DATABASE_URL, ''), false);

      process.env.DB_SSL = 'true';
      assert.deepEqual(resolveDbSsl('', 'localhost'), { rejectUnauthorized: false });
    } finally {
      Object.entries(saved).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      });
    }
  });
});
