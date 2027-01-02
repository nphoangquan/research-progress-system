import { Router } from 'express';
import { verifyToken } from '../middleware/auth.middleware';
import { clientErrorLimiter } from '../middleware/rateLimit.middleware';
import { clientErrorSchema, validate } from '../middleware/validation.middleware';
import logger from '../utils/logger';

const router = Router();

/**
 * @route   POST /api/client-errors
 * @desc    Put an error that happened in someone's browser in our log
 */
router.post('/', clientErrorLimiter, verifyToken, validate(clientErrorSchema), (req, res) => {
  const { name, message, stack, path } = req.body;
  const error = Object.assign(new Error(message), { name: `Browser ${name}`, stack });
  logger.error('Browser error:', {
    error,
    path,
    userId: req.user!.userId,
    userAgent: req.headers['user-agent'],
  });
  res.status(204).end();
});

export default router;
