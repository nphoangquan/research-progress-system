import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { setTimeout as wait } from 'timers/promises';
import { apiLimiter } from './middleware/rateLimit.middleware';
import { errorHandler } from './middleware/errorHandler.middleware';
import logger from './utils/logger';
import authRoutes from './routes/auth.routes';
import projectRoutes from './routes/project.routes';
import taskRoutes from './routes/task.routes';
import documentRoutes from './routes/document.routes';
import userRoutes from './routes/user.routes';
import commentRoutes from './routes/comment.routes';
import analyticsRoutes from './routes/analytics.routes';
import searchRoutes from './routes/search.routes';
import filterRoutes from './routes/filter.routes';
import taskAttachmentRoutes from './routes/taskAttachment.routes';
import labelRoutes from './routes/label.routes';
import settingsRoutes from './routes/settings.routes';
import adminRoutes from './routes/admin.routes';
import notificationRoutes from './routes/notification.routes';
import helpRoutes from './routes/help.routes';
import clientErrorRoutes from './routes/clientError.routes';
import WebSocketService from './services/websocket.service';
import { checkMaintenanceMode } from './middleware/maintenance.middleware';
import { setupPeriodicCleanup } from './services/cleanup.service';
import { startIndexer } from './services/searchIndexer.service';
import { startDailyEmails, stopDailyEmails } from './services/dailyEmail.service';
import { isDatabaseUp, prisma } from './utils/prisma';
import { AVATARS_DIR } from './utils/storage';
import { flushErrors, startErrorTracking } from './utils/errorTracking';

// Load environment variables
dotenv.config();
startErrorTracking();

// The process may be in any state now: note what happened and let Docker start a new one.
// Promises nobody waits for end up here too.
process.once('uncaughtException', async (error) => {
  logger.error('Crash:', error);
  await Promise.all([flushErrors(), wait(500)]); // The log file is written in the background
  process.exit(1);
});

// Validate required environment variables
const requiredEnvVars = ['JWT_SECRET', 'DATABASE_URL'];
const missingEnvVars = requiredEnvVars.filter((varName) => !process.env[varName]);

if (missingEnvVars.length > 0) {
  logger.error(`ERROR: Thiếu các biến môi trường bắt buộc: ${missingEnvVars.join(', ')}`);
  logger.error('Vui lòng đặt các biến này trong file .env trước khi khởi động server.');
  logger.error('Xem file .env.example để biết cấu hình mẫu.');
  process.exit(1);
}

// Validate JWT_SECRET strength in production
if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET) {
  if (process.env.JWT_SECRET.length < 32) {
    logger.warn(
      'WARNING: JWT_SECRET quá ngắn. Nên sử dụng ít nhất 32 ký tự trong môi trường production.',
    );
  }
  if (process.env.JWT_SECRET === 'your-super-secret-jwt-key-change-this-in-production') {
    logger.error(
      'ERROR: JWT_SECRET vẫn là giá trị mặc định. Vui lòng thay đổi trong môi trường production!',
    );
    process.exit(1);
  }
}

// Log configuration status
logger.info('Cấu hình môi trường:');
logger.info(`   - NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
logger.info(`   - PORT: ${process.env.PORT || 3000}`);
logger.info(`   - FRONTEND_URL: ${process.env.FRONTEND_URL || 'http://localhost:5173'}`);
logger.info(
  `   - Email Service: ${process.env.SMTP_USER && process.env.SMTP_PASS ? 'OK - Đã cấu hình' : 'MISSING - Chưa cấu hình'}`,
);

const app = express();
app.disable('x-powered-by');
const server = createServer(app);
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST ?? '0.0.0.0';

// How many of our own proxies sit in front (nginx = 1); req.ip then skips exactly those.
// Too high and clients can fake their IP; too low and every user shares the proxy's.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || 0);

// Initialize WebSocket service
const wsService = new WebSocketService(server);

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Socket-Id'],
    maxAge: 86400, // 24 hours
  }),
);

// Security headers of the API; the web pages get theirs from frontend/nginx.conf
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// File names are random and never reused
app.use('/api/avatars', express.static(AVATARS_DIR, { maxAge: '1y', immutable: true }));

// Check maintenance mode (before rate limiting)
app.use(checkMaintenanceMode);

// Apply general API rate limiting (except auth routes - they have their own limiters)
app.use('/api', (req, res, next) => {
  // Skip rate limiting for auth routes (they have specific limiters)
  if (req.path.startsWith('/auth')) {
    return next();
  }
  apiLimiter(req, res, next);
});

// /health for Docker, /api/health for a monitor outside: nginx only passes /api on
app.get(['/health', '/api/health'], async (req, res) => {
  const isUp = await isDatabaseUp();
  res.status(isUp ? 200 : 503).json({
    status: isUp ? 'OK' : 'DATABASE_DOWN',
    timestamp: new Date().toISOString(),
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/help', helpRoutes);
app.use('/api/client-errors', clientErrorRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/filters', filterRoutes);
app.use('/api/task-attachments', taskAttachmentRoutes);
app.use('/api/labels', labelRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/admin', adminRoutes);

// 404 handler (must be before error handler)
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found',
    },
  });
});

// Global error handler (must be last, after all routes)
app.use(errorHandler);

// Bind HOST (mặc định 0.0.0.0) để container/host khác gọi được API
server.listen(PORT, HOST, () => {
  logger.info(`Server running on http://${HOST}:${PORT}`);
  logger.info(`Health check: http://${HOST}:${PORT}/health`);
  logger.info(`WebSocket server initialized`);

  // Setup periodic cleanup tasks (sessions, login attempts)
  setupPeriodicCleanup();
  logger.info('Periodic cleanup tasks initialized (cleanup: every hour)');

  startIndexer();
  startDailyEmails();
});

const STOP_WITHIN_MS = 25_000; // Shorter than stop_grace_period in the compose files

// An update or a restart: no new requests, but the ones being worked on get their answer
const stop = async (signal: string) => {
  logger.info(`${signal}: stopping`);
  setTimeout(() => process.exit(1), STOP_WITHIN_MS).unref();
  await Promise.all([wsService.close(), stopDailyEmails()]);
  await Promise.all([prisma.$disconnect(), flushErrors()]);
  process.exit(0);
};
// Once: a second Ctrl+C stops at once
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

// Export WebSocket service for use in controllers
export { wsService };
export default app;
