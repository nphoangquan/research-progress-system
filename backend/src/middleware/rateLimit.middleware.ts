import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { JWTPayload } from './auth.middleware';

const WINDOW_MS = 15 * 60 * 1000;

/** A whole school can share one IP, so people who are logged in are counted one by one. */
const byUser = (req: Request) => {
  try {
    const token = req.headers.authorization?.split(' ')[1] ?? '';
    return (jwt.verify(token, process.env.JWT_SECRET!) as JWTPayload).userId;
  } catch {
    return ipKeyGenerator(req.ip ?? '');
  }
};

/** Counts only in production. */
const limiter = (options: Parameters<typeof rateLimit>[0] & { message: string }) =>
  process.env.NODE_ENV === 'production'
    ? rateLimit({
        windowMs: WINDOW_MS,
        standardHeaders: true,
        legacyHeaders: false,
        ...options,
        message: { error: options.message },
      })
    : (req: Request, res: Response, next: NextFunction) => next();

/**
 * Login and sign-up: failed attempts per IP. Guessing one account's password is stopped earlier,
 * by locking that account; this one is for trying many accounts, and must not lock out a school.
 */
export const authLimiter = limiter({
  limit: 100,
  skipSuccessfulRequests: true,
  message: 'Quá nhiều lần thử đăng nhập từ mạng này, vui lòng thử lại sau 15 phút.',
});

/** Forgotten passwords, per IP */
export const passwordResetLimiter = limiter({
  limit: 50,
  message: 'Quá nhiều yêu cầu đặt lại mật khẩu từ mạng này, vui lòng thử lại sau 15 phút.',
});

/** Sending the verification email again */
export const emailVerificationLimiter = limiter({
  limit: 5,
  keyGenerator: byUser,
  message: 'Quá nhiều yêu cầu gửi lại email xác minh, vui lòng thử lại sau 15 phút.',
});

/** Errors browsers report: each one is a line in our log */
export const clientErrorLimiter = limiter({
  limit: 20,
  keyGenerator: byUser,
  message: 'Quá nhiều báo lỗi.',
});

/** Everything else */
export const apiLimiter = limiter({
  windowMs: 5 * 60 * 1000,
  limit: 1000,
  keyGenerator: byUser,
  message: 'Quá nhiều yêu cầu, vui lòng thử lại sau vài phút.',
});
