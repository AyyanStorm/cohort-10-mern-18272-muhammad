import multer from 'multer';

import { AppError } from '../utils/AppError.js';

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export const jsonUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
});

export default jsonUpload;

// Note images: JPEG, PNG or WebP, at most 5 MB, one file per request. Anything
// else is rejected before it reaches the controller.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter(req, file, callback) {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      callback(new AppError('Only JPEG, PNG and WebP images are allowed', 415, 'UNSUPPORTED_MEDIA_TYPE'));
      return;
    }
    callback(null, true);
  },
});
