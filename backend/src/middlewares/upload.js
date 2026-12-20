import multer from 'multer';

import { ALLOWED_FILE_MIMES, MAX_GENERAL_FILE_BYTES } from '../services/attachmentService.js';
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

// General note files: PDF, Office/zip, text/CSV/Markdown/JSON, MP3/M4A/MP4 and
// the existing images, at most 15 MB, one file per request.
export const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_GENERAL_FILE_BYTES, files: 1 },
  fileFilter(req, file, callback) {
    if (!ALLOWED_FILE_MIMES.has(file.mimetype)) {
      callback(new AppError('This file type is not supported', 415, 'UNSUPPORTED_MEDIA_TYPE'));
      return;
    }
    callback(null, true);
  },
});

export const transferUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
});
