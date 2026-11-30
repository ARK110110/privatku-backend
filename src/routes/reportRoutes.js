import express from 'express';
import {
    createProgressReport,
    getProgressReports
} from '../controllers/reportController.js';
import { verifyToken, restrictTo } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', verifyToken, getProgressReports);
router.post('/', verifyToken, restrictTo('tentor'), createProgressReport);

export default router;
