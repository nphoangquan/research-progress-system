import { Router } from 'express';
import {
  uploadDocument,
  getDocuments,
  getDocumentById,
  downloadDocument,
  updateDocument,
  deleteDocument,
  updateIndexStatus,
  getDocumentStats,
} from '../controllers/document.controller';
import { verifyToken, requireAdmin, requireLecturer } from '../middleware/auth.middleware';
import {
  upload,
  handleUploadError,
  cleanupFilesAfterResponse,
} from '../middleware/upload.middleware';
import { validate, documentSchemas } from '../middleware/validation.middleware';

const router = Router();

// All document routes require authentication
router.use(verifyToken);

router.post(
  '/upload',
  upload.single('file'),
  handleUploadError,
  cleanupFilesAfterResponse,
  uploadDocument,
);
router.get('/', getDocuments);
router.get('/stats', getDocumentStats);
router.get('/:id', getDocumentById);
router.get('/:id/file', downloadDocument);
router.put('/:id', requireLecturer, validate(documentSchemas.update), updateDocument);
router.delete('/:id', requireLecturer, deleteDocument);
router.put('/:id/index-status', requireAdmin, updateIndexStatus);

export default router;
