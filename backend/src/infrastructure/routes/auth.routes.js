import { Router } from 'express';
import { register, login, getProfile, updateProfile } from '../../adapters/controllers/AuthController.js';
import { verifyToken } from '../middlewares/auth.middleware.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);

router.get('/profile', verifyToken, getProfile);
router.put('/profile', verifyToken, updateProfile);

router.get('/perfil', verifyToken, getProfile);
router.put('/perfil', verifyToken, updateProfile);

export default router;