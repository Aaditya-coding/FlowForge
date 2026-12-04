const db = require('../config/db');
const { decryptPayload, encryptPayload } = require('../utils/cryptoHelper');
const { UUID_REGEX } = require('./workflowController');

const VALID_AUTH_TYPES = new Set(['bearer', 'api_key', 'basic']);
const CREDENTIAL_META_COLUMNS = 'id, user_id, name, auth_type, created_at';

const toIso = (val) => (val instanceof Date ? val.toISOString() : val ?? null);

/**
 * Maps a credential DB row to public metadata only (never exposes plaintext or encrypted secret payload).
 */
const mapCredentialMetadata = (row) => ({
  id: row.id,
  userId: String(row.user_id),
  name: row.name,
  authType: row.auth_type,
  hasSecret: true,
  createdAt: toIso(row.created_at),
});

function buildCredentialSecretPayload(authType, body) {
  const raw = body.payload && typeof body.payload === 'object' ? body.payload : body;
  if (authType === 'bearer') {
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    if (!token) return { error: 'Bearer credential requires a non-empty token.' };
    return { payload: { type: 'bearer', token } };
  }
  if (authType === 'api_key') {
    const token = typeof (raw.token ?? raw.apiKey) === 'string' ? String(raw.token ?? raw.apiKey).trim() : '';
    if (!token) return { error: 'API key credential requires a non-empty token or apiKey.' };
    return {
      payload: {
        type: 'api_key',
        token,
        apiKeyLocation: raw.apiKeyLocation === 'query' ? 'query' : 'header',
        headerName: typeof raw.headerName === 'string' && raw.headerName.trim() ? raw.headerName.trim() : 'x-api-key',
        queryParamName:
          typeof raw.queryParamName === 'string' && raw.queryParamName.trim()
            ? raw.queryParamName.trim()
            : 'api_key',
      },
    };
  }
  if (authType === 'basic') {
    const username = typeof raw.username === 'string' ? raw.username : '';
    const password = typeof raw.password === 'string' ? raw.password : '';
    if (!username && !password) {
      return { error: 'Basic credential requires a username or password.' };
    }
    return { payload: { type: 'basic', username, password } };
  }
  return { error: "authType must be one of 'bearer', 'api_key', or 'basic'." };
}

// GET /credentials
const listCredentials = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ${CREDENTIAL_META_COLUMNS} FROM credentials WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    return res.status(200).json(result.rows.map(mapCredentialMetadata));
  } catch (error) {
    console.error('ListCredentials error:', error);
    return res.status(500).json({ message: 'Server error while listing credentials.' });
  }
};

// GET /credentials/:id
const getCredentialById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid credential ID format.' });
    }
    const result = await db.query(
      `SELECT ${CREDENTIAL_META_COLUMNS} FROM credentials WHERE id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Credential not found.' });
    }
    const row = result.rows[0];
    if (String(row.user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this credential.' });
    }
    return res.status(200).json(mapCredentialMetadata(row));
  } catch (error) {
    console.error('GetCredentialById error:', error);
    return res.status(500).json({ message: 'Server error while fetching credential.' });
  }
};

// POST /credentials
const createCredential = async (req, res) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const authType = body.authType ?? body.auth_type;

    if (!name) {
      return res.status(400).json({ message: 'Credential name must be a non-empty string.' });
    }
    if (typeof authType !== 'string' || !VALID_AUTH_TYPES.has(authType)) {
      return res.status(400).json({ message: "authType must be one of 'bearer', 'api_key', or 'basic'." });
    }

    const { error, payload } = buildCredentialSecretPayload(authType, body);
    if (error) {
      return res.status(400).json({ message: error });
    }

    const encryptedPayload = encryptPayload(payload);
    const result = await db.query(
      `INSERT INTO credentials (user_id, name, auth_type, encrypted_payload)
       VALUES ($1, $2, $3, $4)
       RETURNING ${CREDENTIAL_META_COLUMNS}`,
      [req.user.id, name, authType, encryptedPayload]
    );

    return res.status(201).json(mapCredentialMetadata(result.rows[0]));
  } catch (error) {
    console.error('CreateCredential error:', error);
    return res.status(500).json({ message: 'Server error while creating credential.' });
  }
};

// PUT /credentials/:id
const updateCredential = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid credential ID format.' });
    }

    const existingRes = await db.query(
      'SELECT id, user_id, name, auth_type, encrypted_payload, created_at FROM credentials WHERE id = $1',
      [id]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'Credential not found.' });
    }
    const existing = existingRes.rows[0];
    if (String(existing.user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this credential.' });
    }

    const body = req.body || {};
    const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!nextName) {
      return res.status(400).json({ message: 'Credential name must be a non-empty string.' });
    }

    const nextAuthType = body.authType ?? body.auth_type ?? existing.auth_type;
    if (!VALID_AUTH_TYPES.has(nextAuthType)) {
      return res.status(400).json({ message: "authType must be one of 'bearer', 'api_key', or 'basic'." });
    }

    let nextEncrypted = existing.encrypted_payload;
    const hasSecretUpdate =
      body.payload !== undefined ||
      body.token !== undefined ||
      body.apiKey !== undefined ||
      body.username !== undefined ||
      body.password !== undefined;

    if (hasSecretUpdate) {
      const { error, payload } = buildCredentialSecretPayload(nextAuthType, body);
      if (error) {
        return res.status(400).json({ message: error });
      }
      nextEncrypted = encryptPayload(payload);
    }

    const updated = await db.query(
      `UPDATE credentials
       SET name = $1, auth_type = $2, encrypted_payload = $3
       WHERE id = $4 AND user_id = $5
       RETURNING ${CREDENTIAL_META_COLUMNS}`,
      [nextName, nextAuthType, nextEncrypted, id, req.user.id]
    );

    return res.status(200).json(mapCredentialMetadata(updated.rows[0]));
  } catch (error) {
    console.error('UpdateCredential error:', error);
    return res.status(500).json({ message: 'Server error while updating credential.' });
  }
};

// DELETE /credentials/:id
const deleteCredential = async (req, res) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(400).json({ message: 'Invalid credential ID format.' });
    }

    const existingRes = await db.query('SELECT id, user_id FROM credentials WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'Credential not found.' });
    }
    if (String(existingRes.rows[0].user_id) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: You do not have access to this credential.' });
    }

    await db.query('DELETE FROM credentials WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    return res.status(200).json({ message: 'Credential deleted successfully' });
  } catch (error) {
    console.error('DeleteCredential error:', error);
    return res.status(500).json({ message: 'Server error while deleting credential.' });
  }
};

/**
 * Resolves and decrypts a credential for runtime execution or user test-connection.
 */
async function resolveCredentialAuth(credentialId, { userId = null } = {}) {
  if (!UUID_REGEX.test(String(credentialId))) {
    const err = new Error('Invalid credentialId format.');
    err.statusCode = 400;
    throw err;
  }

  const result = await db.query(
    'SELECT id, user_id, auth_type, encrypted_payload FROM credentials WHERE id = $1',
    [credentialId]
  );

  if (result.rows.length === 0) {
    const err = new Error('Credential not found.');
    err.statusCode = 404;
    throw err;
  }

  const row = result.rows[0];
  if (userId !== null && userId !== undefined && String(row.user_id) !== String(userId)) {
    const err = new Error('Forbidden: You do not have access to this credential.');
    err.statusCode = 403;
    throw err;
  }

  const decrypted = decryptPayload(row.encrypted_payload);
  return {
    type: row.auth_type,
    ...decrypted,
  };
}

module.exports = {
  listCredentials,
  getCredentialById,
  createCredential,
  updateCredential,
  deleteCredential,
  resolveCredentialAuth,
  mapCredentialMetadata,
};
