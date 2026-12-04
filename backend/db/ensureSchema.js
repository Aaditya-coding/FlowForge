const fs = require('fs');
const path = require('path');
const db = require('../config/db');

let schemaPromise = null;

/**
 * Ensures idempotent database tables and seed data exist on clean managed Postgres instances.
 */
async function ensureSchema({
  sqlPath = path.join(__dirname, 'init.sql'),
  force = false,
} = {}) {
  if (process.env.AUTO_INIT_DB === 'false') {
    return { skipped: true };
  }
  if (schemaPromise && !force) {
    return schemaPromise;
  }

  schemaPromise = (async () => {
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await db.query(sql);
    return { initialized: true };
  })();

  try {
    return await schemaPromise;
  } catch (err) {
    schemaPromise = null;
    throw err;
  }
}

module.exports = { ensureSchema };
