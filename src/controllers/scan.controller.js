import fs from 'fs';
import { analyzeEquipmentImage } from '../services/scan.service.js';
import { getMimeTypeFromFile } from '../utils/getMimeTypeFromFile.js';
import { HttpError } from '../utils/httpError.js';

export async function scanEquipment(req, res, next) {
  let filePath = null;

  try {
    const uploadedFile = req.file;

    if (!uploadedFile) {
      throw new HttpError(400, 'No image uploaded. Use form-data key "file".');
    }

    filePath = uploadedFile.path;

    const result = await analyzeEquipmentImage({
      filePath,
      mimeType: getMimeTypeFromFile(uploadedFile),
    });

    return res.json(result);
  } catch (error) {
    return next(error);
  } finally {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}