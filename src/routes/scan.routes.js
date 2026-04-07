import { Router } from 'express';
import { upload } from '../middleware/upload.js';
import { scanEquipment } from '../controllers/scan.controller.js';

const router = Router();

router.post('/', upload.single('file'), scanEquipment);

export default router;