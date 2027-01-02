import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import jwt from 'jsonwebtoken';
import { prisma } from '../utils/prisma';
import logger from '../utils/logger';
import { findLiveSessions } from './session.service';

const SESSION_CHECK_MS = 15 * 1000;
const ADMINS = 'admins'; // They follow every project, also ones created after they connected

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
  token?: string;
  startRooms?: string[];
}

export class WebSocketService {
  private io: SocketIOServer;

  constructor(httpServer: HTTPServer) {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: process.env.FRONTEND_URL || 'http://localhost:5173',
        methods: ['GET', 'POST'],
        credentials: true,
      },
      allowEIO3: true,
    });

    this.setupMiddleware();
    this.setupEventHandlers();
    setInterval(() => this.dropStaleSockets(), SESSION_CHECK_MS);
  }

  private setupMiddleware() {
    // Authentication middleware
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const token =
          socket.handshake.auth.token ||
          socket.handshake.headers.authorization?.replace('Bearer ', '');

        if (!token) {
          return next(new Error('Authentication error: No token provided'));
        }

        jwt.verify(token, process.env.JWT_SECRET!);

        // Same rule as the HTTP API: a signed token is not enough, its session must be live
        const user = (await findLiveSessions([token])).get(token);
        if (!user) {
          return next(new Error('Authentication error: Session expired'));
        }

        socket.token = token;
        socket.userId = user.id;
        socket.userRole = user.role;
        socket.startRooms = await this.roomsOf(user);

        next();
      } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) {
          return next(new Error('Authentication error: Invalid token'));
        }
        // The database did not answer. A refused client never tries again; one that is cut off does
        logger.error('Error checking a new socket:', error);
        socket.conn.close();
      }
    });
  }

  // Close connections whose session ended (logout, timeout, deactivation...) or whose role changed.
  // Closing the transport makes clients reconnect, so a still valid user re-enters with the right rooms.
  private async dropStaleSockets() {
    try {
      const sockets = [...this.io.sockets.sockets.values()] as AuthenticatedSocket[];
      if (sockets.length === 0) return;
      const live = await findLiveSessions([...new Set(sockets.map((socket) => socket.token!))]);
      for (const socket of sockets) {
        if (live.get(socket.token!)?.role !== socket.userRole) socket.conn.close();
      }
    } catch (error) {
      logger.error('Error checking socket sessions:', error);
    }
  }

  private setupEventHandlers() {
    this.io.on('connection', (socket: AuthenticatedSocket) => {
      console.log(`User ${socket.userId} connected (${socket.id})`);

      // Looked up before the client hears it is connected, so it misses nothing from then on
      socket.join(socket.startRooms!);

      socket.on('disconnect', (reason) => {
        console.log(`User ${socket.userId} disconnected (${socket.id}), reason: ${reason}`);
      });
    });
  }

  private async roomsOf({ id, role }: { id: string; role: string }): Promise<string[]> {
    if (role === 'ADMIN') return [`user:${id}`, ADMINS];
    const projects = await prisma.project.findMany({
      where: { OR: [{ lecturerId: id }, { students: { some: { studentId: id } } }] },
      select: { id: true },
    });
    return [`user:${id}`, ...projects.map((project) => `project:${project.id}`)];
  }

  // Move open connections when membership changes, so removed users stop receiving events at once
  public updateProjectRoom(projectId: string, joinedIds: string[], removedIds: string[]) {
    const userRooms = (ids: string[]) => ids.map((id) => `user:${id}`);
    // in([]) would address every socket
    if (removedIds.length > 0)
      this.io.in(userRooms(removedIds)).socketsLeave(`project:${projectId}`);
    if (joinedIds.length > 0) this.io.in(userRooms(joinedIds)).socketsJoin(`project:${projectId}`);
  }

  /**
   * `from` is the socket id of the tab that made the change (X-Socket-Id): it refreshes itself.
   * Only ids of open sockets count, as except() would take the name of a whole room too.
   */
  private emit(rooms: string[], event: string, data: object, from?: string) {
    const isSocket = from !== undefined && this.io.sockets.sockets.has(from);
    this.io
      .to(rooms)
      .except(isSocket ? from : [])
      .emit(event, data);
  }

  // Events only say what to load again: who may read it is up to the API
  public emitTaskCreated(projectId: string, from?: string) {
    this.emit([`project:${projectId}`, ADMINS], 'task-created', {}, from);
  }

  public emitTaskUpdated(taskId: string, projectId: string, changed: string[], from?: string) {
    this.emit([`project:${projectId}`, ADMINS], 'task-updated', { taskId, changed }, from);
  }

  public emitTaskDeleted(taskId: string, projectId: string, from?: string) {
    this.emit([`project:${projectId}`, ADMINS], 'task-deleted', { taskId }, from);
  }

  public emitCommentsChanged(taskId: string, projectId: string, from?: string) {
    this.emit([`project:${projectId}`, ADMINS], 'comments-changed', { taskId }, from);
  }

  public emitNotificationCount(userId: string, count: number, from?: string) {
    this.emit([`user:${userId}`], 'notification-count', { count }, from);
  }

  /** Cuts every connection, and waits until the HTTP server has answered the requests it is working on */
  public close(): Promise<void> {
    return this.io.close();
  }

  public getConnectedUsersCount(): number {
    const sockets = [...this.io.sockets.sockets.values()] as AuthenticatedSocket[];
    return new Set(sockets.map((socket) => socket.userId)).size;
  }
}

export default WebSocketService;
