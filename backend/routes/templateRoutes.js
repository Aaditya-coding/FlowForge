const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  cloneTemplate,
  createTemplate,
  getRecommendedTemplates,
  listTemplates,
} = require('../controllers/templateController');

router.use(authMiddleware);

router.get('/recommended', getRecommendedTemplates);
router.get('/', listTemplates);
router.post('/', createTemplate);
router.post('/:id/clone', cloneTemplate);

module.exports = router;
