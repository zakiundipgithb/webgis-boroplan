function escapeLikePattern(value) {
  return String(value ?? '').replace(/[!%_]/g, '!$&');
}

class PgPersilRepository {
  constructor(pool, { cacheTtlMs } = {}) {
    this.pool = pool;
    const defaultTtl = process.env.NODE_TEST_CONTEXT ? 0 : 60 * 1000;
    this.cacheTtlMs = Number.isFinite(cacheTtlMs) ? cacheTtlMs : defaultTtl;
    this._aggregatesCache = {
      public: { value: null, expiresAt: 0 },
      admin: { value: null, expiresAt: 0 }
    };
  }

  invalidateAggregatesCache() {
    this._aggregatesCache.public = { value: null, expiresAt: 0 };
    this._aggregatesCache.admin = { value: null, expiresAt: 0 };
  }

  async getStats() {
    // luas_m2_num selalu diisi oleh impor/create/backfill (auto-detect parser).
    const res = await this.pool.query(`
      SELECT
        COUNT(*)::int AS "totalPersil",
        COALESCE(SUM(luas_m2_num), 0)::float8 AS "totalLuasM2"
      FROM persil
    `);
    return res.rows[0] || { totalPersil: 0, totalLuasM2: 0 };
  }

  async findById(gid, { isAdmin }) {
    const querySql = isAdmin
      ? `SELECT gid, nop, info_luas_m2 AS "infoLuasTa", luas_m2_num AS "luasM2Num",
                info_status AS "infoStatus", info_jpt AS "infoJPT", info_kode_znt AS "infoKodeZN",
                info_subjek AS "infoSubjek", info_letak AS "infoLetakO",
                info_njop_total AS "infoNJOPTo", njop_total_num AS "njopTotalNum",
                info_tahun AS "infoTahunP", info_pekerjaan AS "infoPekerj",
                ST_AsGeoJSON(geom)::json AS geometry
         FROM persil WHERE gid = $1`
      : `SELECT gid, nop, info_luas_m2 AS "infoLuasTa", luas_m2_num AS "luasM2Num",
                info_status AS "infoStatus", info_jpt AS "infoJPT", info_kode_znt AS "infoKodeZN",
                info_tahun AS "infoTahunP", info_pekerjaan AS "infoPekerj",
                ST_AsGeoJSON(geom)::json AS geometry
         FROM persil WHERE gid = $1`;

    const res = await this.pool.query(querySql, [gid]);
    return res.rows[0] || null;
  }

  async findLabelsInBbox(bbox, { hak }) {
    const params = [bbox.minx, bbox.miny, bbox.maxx, bbox.maxy];
    let filterSql = '';
    if (hak && hak !== 'ALL') {
      params.push(`%${hak}%`);
      filterSql = ` AND UPPER(COALESCE(info_status, '')) LIKE UPPER($5)`;
    }

    const res = await this.pool.query(
      `SELECT gid, nop,
              ST_Y(ST_PointOnSurface(geom)) AS lat,
              ST_X(ST_PointOnSurface(geom)) AS lng
       FROM persil
       WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
         AND nop IS NOT NULL AND TRIM(nop) <> ''${filterSql}
       ORDER BY gid ASC
       LIMIT 500`,
      params
    );
    return res.rows;
  }

  async findGeometriesInBbox(bbox, { limit = 120 } = {}) {
    const res = await this.pool.query(
      `SELECT ST_AsGeoJSON(geom)::json AS geometry
       FROM persil
       WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
       LIMIT $5`,
      [bbox.minx, bbox.miny, bbox.maxx, bbox.maxy, limit]
    );
    return res.rows.map(r => r.geometry);
  }

  async findFirstByNop(keyword) {
    const res = await this.pool.query(
      `SELECT gid, nop,
              ST_XMin(geom) AS minx, ST_YMin(geom) AS miny,
              ST_XMax(geom) AS maxx, ST_YMax(geom) AS maxy
       FROM persil
       WHERE LOWER(nop) LIKE LOWER($1) ESCAPE '!'
       ORDER BY gid ASC LIMIT 1`,
      [`%${escapeLikePattern(keyword)}%`]
    );
    return res.rows[0] || null;
  }

  async getDashboardSummary({ isAdmin }) {
    const res = await this.pool.query(`
      SELECT
        p.gid, p.nop,
        p.info_luas_m2 AS "infoLuasTa",
        p.luas_m2_num AS "luasM2Num",
        p.info_status AS "infoStatus",
        p.info_jpt AS "infoJPT",
        p.info_kode_znt AS "infoKodeZN",
        p.info_tahun AS "infoTahunP",
        p.info_pekerjaan AS "infoPekerj",
        ${isAdmin ? 'p.info_subjek AS "infoSubjek", p.info_letak AS "infoLetakO", p.info_njop_total AS "infoNJOPTo", p.njop_total_num AS "njopTotalNum",' : ''}
        COALESCE(
          (SELECT CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona'))
           FROM pola_ruang pr
           WHERE p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
           ORDER BY ST_Area(ST_Intersection(p.geom, pr.geom)) DESC
           LIMIT 1),
          'Di luar cakupan pola ruang'
        ) AS "zonaPolaRuang"
      FROM persil p
      ORDER BY p.gid ASC
    `);
    return res.rows;
  }

  _incompleteConditionExpr(alias = 'p') {
    const prefix = alias ? `${alias}.` : '';
    return `(
      NULLIF(TRIM(COALESCE(${prefix}nop, '')), '') IS NULL OR TRIM(${prefix}nop) = '-'
      OR NULLIF(TRIM(COALESCE(${prefix}info_subjek, '')), '') IS NULL OR TRIM(${prefix}info_subjek) = '-'
      OR NULLIF(TRIM(COALESCE(${prefix}info_luas_m2, '')), '') IS NULL OR TRIM(${prefix}info_luas_m2) = '-'
      OR ${prefix}luas_m2_num IS NULL OR ${prefix}luas_m2_num <= 0
    )`;
  }

  _zonaLabelExpr(alias = 'p') {
    return `COALESCE(
      NULLIF(${alias}.zona_nama, ''),
      (SELECT CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona'))
       FROM pola_ruang pr
       WHERE ${alias}.geom && pr.geom AND ST_Intersects(${alias}.geom, pr.geom)
       ORDER BY ST_Area(ST_Intersection(${alias}.geom, pr.geom)) DESC
       LIMIT 1),
      'Di luar cakupan pola ruang'
    )`;
  }

  async getDashboardAggregates({ isAdmin = false } = {}) {
    const cacheKey = isAdmin ? 'admin' : 'public';
    const cached = this._aggregatesCache[cacheKey];
    if (this.cacheTtlMs > 0 && cached && cached.value && Date.now() < cached.expiresAt) {
      return cached.value;
    }

    const zonaExpr = this._zonaLabelExpr('p');
    const adminKpiSelect = isAdmin
      ? `, COALESCE(SUM(njop_total_num), 0)::float8 AS "totalNjop",
         COUNT(*) FILTER (WHERE ${this._incompleteConditionExpr('')})::int AS "dataBelumLengkap"`
      : '';

    const [kpiRes, statusRes, jptRes, zntRes, zonaRes] = await Promise.all([
      this.pool.query(`
        SELECT COUNT(*)::int AS "totalBidang",
               COALESCE(SUM(luas_m2_num), 0)::float8 AS "totalLuasM2"${adminKpiSelect}
        FROM persil
      `),
      this.pool.query(`
        SELECT COALESCE(NULLIF(TRIM(info_status), ''), 'Tidak Diketahui') AS kategori,
               COUNT(*)::int AS jumlah
        FROM persil
        GROUP BY 1
        ORDER BY 2 DESC, 1 ASC
      `),
      this.pool.query(`
        SELECT COALESCE(NULLIF(TRIM(info_jpt), ''), 'Lainnya') AS kategori,
               COUNT(*)::int AS jumlah
        FROM persil
        GROUP BY 1
        ORDER BY 2 DESC, 1 ASC
      `),
      this.pool.query(`
        SELECT COALESCE(NULLIF(SPLIT_PART(TRIM(info_kode_znt), ' ', 1), ''), 'Tidak Ada') AS kategori,
               COUNT(*)::int AS jumlah
        FROM persil
        GROUP BY 1
        ORDER BY 2 DESC, 1 ASC
      `),
      this.pool.query(`
        SELECT ${zonaExpr} AS kategori, COUNT(*)::int AS jumlah
        FROM persil p
        GROUP BY 1
        ORDER BY 2 DESC, 1 ASC
      `)
    ]);

    const toMap = (rows) => Object.fromEntries(
      rows.map((row) => [row.kategori, Number(row.jumlah)])
    );

    const kpi = kpiRes.rows[0] || { totalBidang: 0, totalLuasM2: 0 };
    const hak = toMap(statusRes.rows);
    const jpt = toMap(jptRes.rows);
    const znt = toMap(zntRes.rows);
    const zona = toMap(zonaRes.rows);

    const firstEntry = (obj) => {
      const entry = Object.entries(obj)[0];
      return entry ? { kategori: entry[0], jumlah: entry[1] } : null;
    };

    const kpiPayload = {
      totalBidang: Number(kpi.totalBidang || 0),
      totalLuasM2: Number(kpi.totalLuasM2 || 0),
      dominasiHak: firstEntry(hak),
      dominasiJpt: firstEntry(jpt)
    };
    if (isAdmin) {
      kpiPayload.totalNjop = Number(kpi.totalNjop || 0);
      kpiPayload.dataBelumLengkap = Number(kpi.dataBelumLengkap || 0);
    }

    const result = {
      kpi: kpiPayload,
      charts: { hak, jpt, znt, zona },
      options: {
        hak: Object.keys(hak),
        zona: Object.keys(zona)
      }
    };

    if (this.cacheTtlMs > 0) {
      this._aggregatesCache[cacheKey] = {
        value: result,
        expiresAt: Date.now() + this.cacheTtlMs
      };
    }

    return result;
  }

  _buildDashboardWhere({ search, jenisHak, zonaPolaRuang, onlyIncomplete = false, isAdmin = false }) {
    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${escapeLikePattern(search)}%`);
      const searchColumns = isAdmin
        ? `(COALESCE(p.nop, '') || ' ' || COALESCE(p.info_jpt, '') || ' ' || COALESCE(p.info_subjek, ''))`
        : `(COALESCE(p.nop, '') || ' ' || COALESCE(p.info_jpt, ''))`;
      conditions.push(`${searchColumns} ILIKE $${params.length} ESCAPE '!'`);
    }

    if (jenisHak && jenisHak !== 'ALL') {
      params.push(jenisHak);
      conditions.push(`UPPER(COALESCE(p.info_status, '')) = UPPER($${params.length})`);
    }

    if (zonaPolaRuang && zonaPolaRuang !== 'ALL') {
      params.push(zonaPolaRuang);
      conditions.push(`${this._zonaLabelExpr('p')} = $${params.length}`);
    }

    if (onlyIncomplete && isAdmin) {
      conditions.push(this._incompleteConditionExpr('p'));
    }

    return {
      whereClause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
      params
    };
  }

  _dashboardSelect(isAdmin) {
    return `
      p.gid, p.nop,
      p.info_luas_m2 AS "infoLuasTa",
      p.luas_m2_num AS "luasM2Num",
      p.info_status AS "infoStatus",
      p.info_jpt AS "infoJPT",
      p.info_kode_znt AS "infoKodeZN",
      p.info_tahun AS "infoTahunP",
      p.info_pekerjaan AS "infoPekerj",
      ${isAdmin ? 'p.info_subjek AS "infoSubjek", p.info_letak AS "infoLetakO", p.info_njop_total AS "infoNJOPTo", p.njop_total_num AS "njopTotalNum",' : ''}
      ${this._zonaLabelExpr('p')} AS "zonaPolaRuang"
    `;
  }

  async getDashboardRecords({ page = 1, limit = 50, search, jenisHak, zonaPolaRuang, onlyIncomplete = false, isAdmin = false }) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
    const offset = (safePage - 1) * safeLimit;

    const { whereClause, params } = this._buildDashboardWhere({
      search, jenisHak, zonaPolaRuang, onlyIncomplete, isAdmin
    });

    const limitParam = params.length + 1;
    const offsetParam = params.length + 2;

    const res = await this.pool.query(`
      SELECT
        ${this._dashboardSelect(isAdmin)},
        COUNT(*) OVER() AS "_total"
      FROM persil p
      ${whereClause}
      ORDER BY p.gid ASC
      LIMIT $${limitParam} OFFSET $${offsetParam}
    `, [...params, safeLimit, offset]);

    const total = res.rows.length > 0 ? Number(res.rows[0]._total) || 0 : 0;
    const records = res.rows.map(({ _total, ...row }) => row);

    return {
      records,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: total > 0 ? Math.ceil(total / safeLimit) : 0
    };
  }

  async getDashboardExportRows({ search, jenisHak, zonaPolaRuang, onlyIncomplete = false, isAdmin = false }) {
    const { whereClause, params } = this._buildDashboardWhere({
      search, jenisHak, zonaPolaRuang, onlyIncomplete, isAdmin
    });

    const res = await this.pool.query(`
      SELECT
        ${this._dashboardSelect(isAdmin)}
      FROM persil p
      ${whereClause}
      ORDER BY p.gid ASC
    `, params);

    return res.rows;
  }

  async refreshZonaForGid(gid) {
    await this.pool.query(`
      WITH z AS (
        SELECT pr.kode_zon, CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona')) AS label
        FROM persil p
        JOIN pola_ruang pr ON p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
        WHERE p.gid = $1
        ORDER BY ST_Area(ST_Intersection(p.geom, pr.geom)) DESC
        LIMIT 1
      )
      UPDATE persil p SET
        zona_kode = (SELECT kode_zon FROM z),
        zona_nama = COALESCE((SELECT label FROM z), 'Di luar cakupan pola ruang')
      WHERE p.gid = $1
    `, [gid]);
    this.invalidateAggregatesCache();
  }

  _buildFilterWhere(criteria = {}, { isAdmin = false } = {}) {
    const conditions = [];
    const params = [];

    if (criteria.search) {
      params.push(`%${escapeLikePattern(criteria.search)}%`);
      const searchColumns = isAdmin
        ? `(COALESCE(p.nop, '') || ' ' || COALESCE(p.info_jpt, '') || ' ' || COALESCE(p.info_subjek, ''))`
        : `(COALESCE(p.nop, '') || ' ' || COALESCE(p.info_jpt, ''))`;
      conditions.push(`${searchColumns} ILIKE $${params.length} ESCAPE '!'`);
    }
    if (criteria.onlyIncomplete && isAdmin) {
      conditions.push(this._incompleteConditionExpr('p'));
    }
    if (criteria.minLuas !== null && criteria.minLuas !== undefined) {
      params.push(criteria.minLuas);
      conditions.push(`p.luas_m2_num IS NOT NULL AND p.luas_m2_num >= $${params.length}`);
    }
    if (criteria.maxLuas !== null && criteria.maxLuas !== undefined) {
      params.push(criteria.maxLuas);
      conditions.push(`p.luas_m2_num IS NOT NULL AND p.luas_m2_num <= $${params.length}`);
    }
    if (criteria.minNjop !== null && criteria.minNjop !== undefined) {
      params.push(criteria.minNjop);
      conditions.push(`p.njop_total_num IS NOT NULL AND p.njop_total_num >= $${params.length}`);
    }
    if (criteria.maxNjop !== null && criteria.maxNjop !== undefined) {
      params.push(criteria.maxNjop);
      conditions.push(`p.njop_total_num IS NOT NULL AND p.njop_total_num <= $${params.length}`);
    }
    if (criteria.jenisHak && criteria.jenisHak !== 'ALL') {
      params.push(`%${criteria.jenisHak}%`);
      conditions.push(`UPPER(COALESCE(p.info_status, '')) LIKE UPPER($${params.length})`);
    }
    if (criteria.penggunaan) {
      params.push(`%${criteria.penggunaan}%`);
      conditions.push(`UPPER(COALESCE(p.info_jpt, '')) LIKE UPPER($${params.length})`);
    }
    if (criteria.zonaPolaRuang && criteria.zonaPolaRuang !== 'ALL') {
      params.push(`%${criteria.zonaPolaRuang}%`);
      conditions.push(`EXISTS (
        SELECT 1 FROM pola_ruang pr
        WHERE p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
          AND (COALESCE(pr.kode_zon, '') || ' - ' || COALESCE(pr.nama_zon, '')) ILIKE $${params.length}
      )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return { whereClause, params };
  }

  async filterPersil(criteria = {}, { isAdmin = false, limit = 500 } = {}) {
    const { whereClause, params } = this._buildFilterWhere(criteria, { isAdmin });
    const limitClause = limit ? `LIMIT $${params.length + 1}` : '';
    const queryParams = limit ? [...params, limit] : params;

    const sql = `
      SELECT
        p.gid, p.nop,
        p.info_luas_m2 AS "infoLuasTa",
        p.luas_m2_num AS "luasM2Num",
        p.info_status AS "infoStatus",
        p.info_jpt AS "infoJPT",
        p.info_kode_znt AS "infoKodeZN",
        p.info_tahun AS "infoTahunP",
        p.info_pekerjaan AS "infoPekerj",
        ${isAdmin ? 'p.info_subjek AS "infoSubjek", p.info_letak AS "infoLetakO", p.info_njop_total AS "infoNJOPTo", p.njop_total_num AS "njopTotalNum",' : ''}
        COALESCE(
          (SELECT CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona'))
           FROM pola_ruang pr
           WHERE p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
           ORDER BY ST_Area(ST_Intersection(p.geom, pr.geom)) DESC
           LIMIT 1),
          'Di luar cakupan pola ruang'
        ) AS "zonaPolaRuang",
        COUNT(*) OVER() AS "_totalMatched",
        ST_AsGeoJSON(p.geom)::json AS geometry
      FROM persil p
      ${whereClause}
      ORDER BY p.gid ASC
      ${limitClause}
    `;

    const res = await this.pool.query(sql, queryParams);
    return res.rows;
  }

  async create({ properties, geometry }) {
    const res = await this.pool.query(
      `INSERT INTO persil (
        nop, info_luas_m2, luas_m2_num, info_status, info_jpt, info_kode_znt,
        info_subjek, info_letak, info_njop_total, njop_total_num,
        info_tahun, info_pekerjaan, geom
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON($13), 4326))), 3))
      ) RETURNING gid`,
      [
        properties.nop,
        properties.infoLuasTa,
        properties.luasM2Num,
        properties.infoStatus,
        properties.infoJPT,
        properties.infoKodeZN,
        properties.infoSubjek,
        properties.infoLetakO,
        properties.infoNJOPTo,
        properties.njopTotalNum,
        properties.infoTahunP,
        properties.infoPekerj,
        JSON.stringify(geometry)
      ]
    );

    const gid = res.rows[0].gid;
    await this.refreshZonaForGid(gid);
    return gid;
  }

  async updateAttributes(gid, properties) {
    const res = await this.pool.query(
      `UPDATE persil SET
        nop = $1, info_luas_m2 = $2, luas_m2_num = $3, info_status = $4, info_jpt = $5,
        info_kode_znt = $6, info_subjek = $7, info_letak = $8, info_njop_total = $9, njop_total_num = $10,
        info_tahun = $11, info_pekerjaan = $12
       WHERE gid = $13`,
      [
        properties.nop,
        properties.infoLuasTa,
        properties.luasM2Num,
        properties.infoStatus,
        properties.infoJPT,
        properties.infoKodeZN,
        properties.infoSubjek,
        properties.infoLetakO,
        properties.infoNJOPTo,
        properties.njopTotalNum,
        properties.infoTahunP,
        properties.infoPekerj,
        gid
      ]
    );
    if (res.rowCount > 0) this.invalidateAggregatesCache();
    return res.rowCount > 0;
  }

  async updateGeometry(gid, { geometry, infoLuasTa, luasM2Num = null }) {
    const geomJson = JSON.stringify(geometry);
    const res = infoLuasTa !== null
      ? await this.pool.query(
          `UPDATE persil SET
            geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))), 3)),
            info_luas_m2 = $2,
            luas_m2_num = $3
           WHERE gid = $4`,
          [geomJson, infoLuasTa, luasM2Num, gid]
        )
      : await this.pool.query(
          `UPDATE persil SET
            geom = ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))), 3))
           WHERE gid = $2`,
          [geomJson, gid]
        );

    if (res.rowCount > 0) {
      await this.refreshZonaForGid(gid);
    }
    return res.rowCount > 0;
  }

  async deleteById(gid) {
    const res = await this.pool.query('DELETE FROM persil WHERE gid = $1', [gid]);
    if (res.rowCount > 0) this.invalidateAggregatesCache();
    return res.rowCount > 0;
  }

  async validateAndInsertFeature({ properties, geometry }) {
    const geomJson = JSON.stringify(geometry);
    const validRes = await this.pool.query(
      `SELECT ST_IsValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON($1), 4326))) AS is_valid`,
      [geomJson]
    );
    const wasValid = Boolean(validRes.rows[0]?.is_valid);

    const gid = await this.create({ properties, geometry });
    return { gid, repaired: !wasValid };
  }

  async bulkInsertFeatures(features, { chunkSize = 250 } = {}) {
    let inserted = 0;
    let repaired = 0;
    const gids = [];
    const errors = [];

    for (let start = 0; start < features.length; start += chunkSize) {
      const chunk = features.slice(start, start + chunkSize);
      const rows = chunk.map(({ properties, geometry }) => ({
        nop: properties.nop,
        info_luas_m2: properties.infoLuasTa,
        luas_m2_num: properties.luasM2Num,
        info_status: properties.infoStatus,
        info_jpt: properties.infoJPT,
        info_kode_znt: properties.infoKodeZN,
        info_subjek: properties.infoSubjek,
        info_letak: properties.infoLetakO,
        info_njop_total: properties.infoNJOPTo,
        njop_total_num: properties.njopTotalNum,
        info_tahun: properties.infoTahunP,
        info_pekerjaan: properties.infoPekerj,
        geom: geometry
      }));
      const payload = JSON.stringify(rows);
      const client = await this.pool.connect();

      try {
        await client.query('BEGIN');

        const repairedRes = await client.query(
          `SELECT COUNT(*)::int AS repaired
           FROM jsonb_to_recordset($1::jsonb) AS x(geom jsonb)
           WHERE NOT ST_IsValid(ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(x.geom), 4326)))`,
          [payload]
        );

        const insertRes = await client.query(
          `WITH input AS (
             SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
               nop text,
               info_luas_m2 text,
               luas_m2_num numeric,
               info_status text,
               info_jpt text,
               info_kode_znt text,
               info_subjek text,
               info_letak text,
               info_njop_total text,
               njop_total_num bigint,
               info_tahun text,
               info_pekerjaan text,
               geom jsonb
             )
           ), prepared AS (
             SELECT *,
               ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(geom), 4326)) AS raw_geom
             FROM input
           )
           INSERT INTO persil (
             nop, info_luas_m2, luas_m2_num, info_status, info_jpt, info_kode_znt,
             info_subjek, info_letak, info_njop_total, njop_total_num,
             info_tahun, info_pekerjaan, geom
           )
           SELECT
             nop, info_luas_m2, luas_m2_num, info_status, info_jpt, info_kode_znt,
             info_subjek, info_letak, info_njop_total, njop_total_num,
             info_tahun, info_pekerjaan,
             ST_Multi(ST_CollectionExtract(ST_MakeValid(raw_geom), 3))
           FROM prepared
           RETURNING gid`,
          [payload]
        );

        await client.query('COMMIT');

        inserted += insertRes.rowCount;
        repaired += Number(repairedRes.rows[0]?.repaired || 0);
        insertRes.rows.forEach((row) => gids.push(row.gid));
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        // Fallback: proses per fitur agar satu fitur bermasalah tidak menggagalkan batch.
        for (let i = 0; i < chunk.length; i++) {
          try {
            const feature = chunk[i];
            const result = await this.validateAndInsertFeature(feature);
            inserted++;
            if (result.repaired) repaired++;
            gids.push(result.gid);
          } catch (featureErr) {
            const globalIndex = chunk[i].sourceIndex || (start + i + 1);
            errors.push(`Fitur #${globalIndex}: ${featureErr.message}`);
          }
        }
      } finally {
        client.release();
      }
    }

    if (gids.length > 0) {
      await this.refreshZonaForGids(gids);
    }

    return { inserted, repaired, failed: errors.length, errors, gids };
  }

  async refreshZonaForGids(gids) {
    if (!Array.isArray(gids) || gids.length === 0) return;

    await this.pool.query(`
      WITH z AS (
        SELECT DISTINCT ON (p.gid)
          p.gid,
          pr.kode_zon,
          CONCAT(COALESCE(pr.kode_zon, '-'), ' - ', COALESCE(pr.nama_zon, 'Zona')) AS label
        FROM persil p
        JOIN pola_ruang pr ON p.geom && pr.geom AND ST_Intersects(p.geom, pr.geom)
        WHERE p.gid = ANY($1::int[])
        ORDER BY p.gid, ST_Area(ST_Intersection(p.geom, pr.geom)) DESC
      )
      UPDATE persil p
      SET
        zona_kode = target.kode_zon,
        zona_nama = COALESCE(target.label, 'Di luar cakupan pola ruang')
      FROM (
        SELECT u.gid, z.kode_zon, z.label
        FROM UNNEST($1::int[]) AS u(gid)
        LEFT JOIN z ON z.gid = u.gid
      ) AS target
      WHERE p.gid = target.gid
    `, [gids]);
    this.invalidateAggregatesCache();
  }
}

module.exports = PgPersilRepository;
