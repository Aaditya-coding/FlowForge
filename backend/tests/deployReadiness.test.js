const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const db = require('../config/db');
const app = require('../server');
const { parseRedisConnection } = require('../config/queue');
const { ensureSchema } = require('../db/ensureSchema');

async function startServer() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

test('Deploy readiness: /health reports Postgres status and parseRedisConnection enables TLS on rediss://', async () => {
  const originalQuery = db.query;
  const { server, baseUrl } = await startServer();

  try {
    let shouldFail = false;
    db.query = async () => {
      if (shouldFail) throw new Error('Connection refused');
      return { rows: [{ '?column?': 1 }] };
    };

    const okRes = await fetch(`${baseUrl}/health`);
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.ok, true);
    assert.equal(okBody.status, 'healthy');
    assert.equal(okBody.db, 'connected');

    shouldFail = true;
    const errRes = await fetch(`${baseUrl}/health`);
    const errBody = await errRes.json();
    assert.equal(errRes.status, 503);
    assert.equal(errBody.ok, false);
    assert.equal(errBody.db, 'disconnected');

    // Redis TLS check
    const plainConn = parseRedisConnection('redis://localhost:6379');
    assert.equal(plainConn.tls, undefined);

    const tlsConn = parseRedisConnection('rediss://default:secret@redis.cloud.test:6380/2');
    assert.equal(tlsConn.host, 'redis.cloud.test');
    assert.equal(tlsConn.port, 6380);
    assert.equal(tlsConn.password, 'secret');
    assert.equal(tlsConn.db, 2);
    assert.deepEqual(tlsConn.tls, { rejectUnauthorized: false });

    // Postgres SSL auto-detection check
    assert.deepEqual(db.resolveSslConfig('postgresql://u:p@dpg-123.oregon-postgres.render.com/db'), {
      rejectUnauthorized: false,
    });

    // Idempotent ensureSchema check
    let executedSql = '';
    db.query = async (sql) => {
      executedSql = sql;
      return { rows: [] };
    };
    const initRes = await ensureSchema({ force: true });
    assert.equal(initRes.initialized, true);
    assert.ok(executedSql.includes('CREATE TABLE IF NOT EXISTS workflows'));
    assert.ok(executedSql.includes('CREATE TABLE IF NOT EXISTS templates'));
  } finally {
    db.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});
