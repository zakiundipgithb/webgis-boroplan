class PgUserRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByUsername(username) {
    const res = await this.pool.query(
      `SELECT id, username, password_hash, full_name, role, is_active, last_login_at, created_at, updated_at
       FROM users
       WHERE LOWER(username) = LOWER($1)
       LIMIT 1`,
      [username]
    );
    return res.rows[0] || null;
  }

  async findById(id) {
    const res = await this.pool.query(
      `SELECT id, username, full_name, role, is_active, last_login_at, created_at, updated_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [id]
    );
    return res.rows[0] || null;
  }

  async findAll() {
    const res = await this.pool.query(
      `SELECT id, username, full_name AS "fullName", role, is_active AS "isActive",
              last_login_at AS "lastLoginAt", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       ORDER BY id ASC`
    );
    return res.rows;
  }

  async create({ username, passwordHash, fullName, role, isActive = true }) {
    const res = await this.pool.query(
      `INSERT INTO users (username, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, username, full_name AS "fullName", role, is_active AS "isActive", created_at AS "createdAt"`,
      [username, passwordHash, fullName, role, isActive]
    );
    return res.rows[0];
  }

  async update(id, { fullName, role, isActive }) {
    const res = await this.pool.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active),
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, username, full_name AS "fullName", role, is_active AS "isActive",
                 last_login_at AS "lastLoginAt", updated_at AS "updatedAt"`,
      [fullName ?? null, role ?? null, isActive ?? null, id]
    );
    return res.rows[0] || null;
  }

  async updatePassword(id, passwordHash) {
    const res = await this.pool.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [passwordHash, id]
    );
    return res.rowCount > 0;
  }

  async updateLastLogin(id) {
    await this.pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [id]);
  }
}

module.exports = PgUserRepository;
