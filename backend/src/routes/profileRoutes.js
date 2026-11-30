import { Router } from 'express';
import { getProfile, updateProfile, setFavorite } from '../controllers/profileController.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.use(requireAuth);
router.get('/', getProfile);
router.patch('/', updateProfile);
router.patch('/favorites/:id', setFavorite);
router.post('/favorite', setFavorite);
export default router;
