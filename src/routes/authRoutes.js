import express from 'express';
import {
    login,
    register,
    getMe,
    updateProfile,
    getStudents,
    getTutors,
    getAllUsers,
    updateUserRole,
    deleteUser
} from '../controllers/authController.js';
import { verifyToken, restrictTo } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/login', login);
router.post('/register', register);
router.get('/me', verifyToken, getMe);
router.put('/profile', verifyToken, updateProfile);
router.get('/students', verifyToken, restrictTo('admin', 'tentor'), getStudents);
router.get('/tutors', verifyToken, restrictTo('admin', 'tentor', 'murid'), getTutors);
router.get('/users', verifyToken, restrictTo('admin'), getAllUsers);
router.patch('/users/:userId/role', verifyToken, restrictTo('admin'), updateUserRole);
router.delete('/users/:userId', verifyToken, restrictTo('admin'), deleteUser);

export default router;
