class PgPolaRuangRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async getStats() {
    const res = await this.pool.query(`
      SELECT
        COUNT(*)::int AS "totalPoligonZona",
        COUNT(DISTINCT NULLIF(TRIM(kode_zon), ''))::int AS "totalKategoriZona"
      FROM pola_ruang
    `);
    return res.rows[0] || { totalPoligonZona: 0, totalKategoriZona: 0 };
  }

  async findIntersectingByPersilGid(gid) {
    const res = await this.pool.query(
      `WITH target AS (
         SELECT geom, NULLIF(ST_Area(geom::geography), 0) AS total_area_m2
         FROM persil
         WHERE gid = $1
       )
       SELECT
         COALESCE(pr.kode_zon, '-') AS "KODE_ZONA",
         COALESCE(pr.nama_zon, 'Zona Tidak Terdefinisi') AS "NAMA_ZONA",
         COALESCE(pr.kode_subz, '-') AS "KODE_SUBZONA",
         COALESCE(pr.nama_subz, '-') AS "NAMA_SUBZONA",
         COALESCE(pr.kode_blok, '-') AS "KODE_BLOK",
         COALESCE(pr.fungsi, '-') AS "FUNGSI",
         COALESCE(pr.status, '-') AS "STATUS",
         ROUND(SUM(ST_Area(ST_Intersection(t.geom, pr.geom)::geography))::numeric, 2)::float8 AS "luasIrisanM2",
         ROUND(
           LEAST(
             100,
             COALESCE((SUM(ST_Area(ST_Intersection(t.geom, pr.geom)::geography)) / MAX(t.total_area_m2)) * 100, 0)
           )::numeric,
           1
         )::float8 AS "persenOverlap"
       FROM pola_ruang pr
       CROSS JOIN target t
       WHERE t.geom && pr.geom AND ST_Intersects(t.geom, pr.geom)
       GROUP BY pr.kode_zon, pr.nama_zon, pr.kode_subz, pr.nama_subz, pr.kode_blok, pr.fungsi, pr.status
       ORDER BY "luasIrisanM2" DESC NULLS LAST`,
      [gid]
    );
    return res.rows;
  }
}

module.exports = PgPolaRuangRepository;
