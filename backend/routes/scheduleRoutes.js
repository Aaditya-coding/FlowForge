const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const {
  deleteScheduleById,
  listSchedules,
  updateScheduleById,
} = require('../controllers/scheduleController');

router.use(authMiddleware);

router.get('/', listSchedules);
router.patch('/:id', updateScheduleById);
router.delete('/:id', deleteScheduleById);

module.exports = router;
