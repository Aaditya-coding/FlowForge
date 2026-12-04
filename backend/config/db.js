const { Pool } = require('pg');
require('dotenv').config();

function resolveSslConfig(databaseUrl = process.env.DATABASE_URL || '') {
  if (process.env.DB_SSL === 'false') return false;
  if (
    process.env.DB_SSL === 'true' ||
    process.env.NODE_ENV === 'production' ||
    /sslmode=(require|verify-full|verify-ca|no-verify)|\.render\.com|\.neon\.tech|\.supabase\./i.test(
      databaseUrl
    )
  ) {
    return { rejectUnauthorized: false };
  }
  return false;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: resolveSslConfig(),
});

pool.on('connect', () => {
  console.log('Connected to PostgreSQL');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

module.exports = pool;
module.exports.resolveSslConfig = resolveSslConfig;
