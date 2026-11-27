class PgAuditLogRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async record({ userId = null, username, action, targetGid = null, details = {}, ipAddress = null }) {
    const res = await this.pool.query(
      `INSERT INTO audit_logs (user_id, username, action, target_gid, details, ip_address)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       RETURNING id, created_at AS "createdAt"`,
      [userId, username, action, targetGid, JSON.stringify(details || {}), ipAddress]
    );
    return res.rows[0] || null;
  }

  async findRecent({ limit = 50, action = null } = {}) {
    const params = [];
    let whereSql = '';
    if (action && action !== 'ALL') {
      params.push(action);
      whereSql = `WHERE action = $${params.length}`;
    }
    params.push(limit);

    const res = await this.pool.query(
      `SELECT id, user_id AS "userId", username, action, target_gid AS "targetGid",
              details, ip_address AS "ipAddress", created_at AS "createdAt",
              COUNT(*) OVER()::int AS "_total"
       FROM audit_logs
       ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length}`,
      params
    );
    const total = res.rows.length > 0 && res.rows[0]._total !== undefined
      ? Number(res.rows[0]._total)
      : res.rows.length;
    const logs = res.rows.map(({ _total, ...row }) => row);
    return { logs, total };
  }
}

module.exports = PgAuditLogRepository;
