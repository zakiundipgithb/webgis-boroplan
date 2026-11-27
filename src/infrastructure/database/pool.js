const { Pool } = require('pg');

function createDbPool(dbConfig = {}) {
  const poolOptions = dbConfig.connectionString
    ? { connectionString: dbConfig.connectionString }
    : {
        user: dbConfig.user,
        host: dbConfig.host,
        database: dbConfig.database,
        password: dbConfig.password,
        port: dbConfig.port
      };

  if (dbConfig.ssl) {
    poolOptions.ssl = dbConfig.ssl;
  }

  return new Pool(poolOptions);
}

module.exports = { createDbPool };
