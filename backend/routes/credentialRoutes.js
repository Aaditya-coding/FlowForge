const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  createCredential,
  deleteCredential,
  getCredentialById,
  listCredentials,
  updateCredential,
} = require('../controllers/credentialController');

router.use(authMiddleware);

router.get('/', listCredentials);
router.get('/:id', getCredentialById);
router.post('/', createCredential);
router.put('/:id', updateCredential);
router.delete('/:id', deleteCredential);

module.exports = router;
