import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HTTPServer } from 'http';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { findLiveSessions } from './session.service';

const prisma = new PrismaClient();

const SESSION_CHECK_MS = 15 * 1000;

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: string;
  token?: string;
}

export class WebSocketService {
  private io: SocketIOServer;
  private connectedUsers: Map<string, Set<string>> = new Map(); // userId -> Set of socketIds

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

        next();
      } catch (error) {
        next(new Error('Authentication error: Invalid token'));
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
      console.error('Error checking socket sessions:', error);
    }
  }

  private setupEventHandlers() {
    this.io.on('connection', (socket: AuthenticatedSocket) => {
      console.log(`User ${socket.userId} connected (${socket.id})`);

      // Track connected user (support multiple sockets per user for multiple tabs)
      if (socket.userId) {
        if (!this.connectedUsers.has(socket.userId)) {
          this.connectedUsers.set(socket.userId, new Set());
        }
        this.connectedUsers.get(socket.userId)!.add(socket.id);

        // Join user to their personal room
        socket.join(`user:${socket.userId}`);

        // Join user to project rooms based on their role
        this.joinProjectRooms(socket);
      }

      // Handle disconnection
      socket.on('disconnect', (reason) => {
        console.log(`User ${socket.userId} disconnected (${socket.id}), reason: ${reason}`);
        if (socket.userId) {
          const userSockets = this.connectedUsers.get(socket.userId);
          if (userSockets) {
            userSockets.delete(socket.id);
            // Only remove user from map if no more sockets
            if (userSockets.size === 0) {
              this.connectedUsers.delete(socket.userId);
            }
          }
        }
      });

      // Handle joining specific project room
      socket.on('join-project', async (projectId: string) => {
        try {
          if (typeof projectId !== 'string' || !(await this.canAccessProject(socket, projectId)))
            return;
          socket.join(`project:${projectId}`);
          console.log(`User ${socket.userId} joined project room: ${projectId}`);
        } catch (error) {
          console.error('Error joining project room:', error);
        }
      });

      // Handle leaving specific project room
      socket.on('leave-project', (projectId: string) => {
        socket.leave(`project:${projectId}`);
        console.log(`User ${socket.userId} left project room: ${projectId}`);
      });
    });
  }

  private async canAccessProject(socket: AuthenticatedSocket, projectId: string): Promise<boolean> {
    if (socket.userRole === 'ADMIN') return true;
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [{ lecturerId: socket.userId! }, { students: { some: { studentId: socket.userId! } } }],
      },
      select: { id: true },
    });
    return project !== null;
  }

  private async joinProjectRooms(socket: AuthenticatedSocket) {
    if (!socket.userId) return;

    try {
      if (socket.userRole === 'ADMIN') {
        // Admin joins all project rooms
        const projects = await prisma.project.findMany({
          select: { id: true },
        });
        projects.forEach((project) => {
          socket.join(`project:${project.id}`);
        });
      } else if (socket.userRole === 'LECTURER') {
        // Lecturer joins their managed projects
        const projects = await prisma.project.findMany({
          where: { lecturerId: socket.userId },
          select: { id: true },
        });
        projects.forEach((project) => {
          socket.join(`project:${project.id}`);
        });
      } else if (socket.userRole === 'STUDENT') {
        // Student joins their assigned projects
        const projectStudents = await prisma.projectStudent.findMany({
          where: { studentId: socket.userId },
          select: { projectId: true },
        });
        projectStudents.forEach((ps) => {
          socket.join(`project:${ps.projectId}`);
        });
      }
    } catch (error) {
      console.error('Error joining project rooms:', error);
    }
  }

  // Move open connections when membership changes, so removed users stop receiving events at once
  public updateProjectRoom(projectId: string, joinedIds: string[], removedIds: string[]) {
    const userRooms = (ids: string[]) => ids.map((id) => `user:${id}`);
    // in([]) would address every socket
    if (removedIds.length > 0)
      this.io.in(userRooms(removedIds)).socketsLeave(`project:${projectId}`);
    if (joinedIds.length > 0) this.io.in(userRooms(joinedIds)).socketsJoin(`project:${projectId}`);
  }

  // Task Events
  public emitTaskCreated(task: any, projectId: string) {
    this.io.to(`project:${projectId}`).emit('task-created', {
      task,
      timestamp: new Date().toISOString(),
    });
    console.log(`Task created event sent to project ${projectId}`);
  }

  public emitTaskUpdated(task: any, projectId: string, changes: any) {
    this.io.to(`project:${projectId}`).emit('task-updated', {
      task,
      changes,
      timestamp: new Date().toISOString(),
    });
    console.log(`Task updated event sent to project ${projectId}`);
  }

  public emitTaskDeleted(taskId: string, projectId: string) {
    this.io.to(`project:${projectId}`).emit('task-deleted', {
      taskId,
      timestamp: new Date().toISOString(),
    });
    console.log(`Task deleted event sent to project ${projectId}`);
  }

  public emitTaskStatusChanged(task: any, projectId: string, oldStatus: string, newStatus: string) {
    this.io.to(`project:${projectId}`).emit('task-status-changed', {
      task,
      oldStatus,
      newStatus,
      timestamp: new Date().toISOString(),
    });
    console.log(
      `Task status changed event sent to project ${projectId}: ${oldStatus} → ${newStatus}`,
    );
  }

  // Comment Events
  public emitCommentAdded(comment: any, taskId: string, projectId: string) {
    this.io.to(`project:${projectId}`).emit('comment-added', {
      comment,
      taskId,
      timestamp: new Date().toISOString(),
    });
    console.log(`Comment added event sent to project ${projectId}`);
  }

  public emitCommentUpdated(comment: any, taskId: string, projectId: string) {
    this.io.to(`project:${projectId}`).emit('comment-updated', {
      comment,
      taskId,
      timestamp: new Date().toISOString(),
    });
    console.log(`Comment updated event sent to project ${projectId}`);
  }

  public emitCommentDeleted(commentId: string, taskId: string, projectId: string) {
    this.io.to(`project:${projectId}`).emit('comment-deleted', {
      commentId,
      taskId,
      timestamp: new Date().toISOString(),
    });
    console.log(`Comment deleted event sent to project ${projectId}`);
  }

  // User Presence
  public emitUserOnline(userId: string) {
    this.io.emit('user-online', {
      userId,
      timestamp: new Date().toISOString(),
    });
  }

  public emitUserOffline(userId: string) {
    this.io.emit('user-offline', {
      userId,
      timestamp: new Date().toISOString(),
    });
  }

  // Get connected users count
  public getConnectedUsersCount(): number {
    return this.connectedUsers.size;
  }

  // Get user's socket IDs (user may have multiple sockets from multiple tabs)
  public getUserSocketIds(userId: string): string[] {
    const socketSet = this.connectedUsers.get(userId);
    return socketSet ? Array.from(socketSet) : [];
  }

  // Get user's first socket ID (for backward compatibility)
  public getUserSocketId(userId: string): string | undefined {
    const socketIds = this.getUserSocketIds(userId);
    return socketIds.length > 0 ? socketIds[0] : undefined;
  }

  // Notification Events
  public emitNotification(userId: string, notification: any) {
    const userSockets = this.connectedUsers.get(userId);
    if (userSockets) {
      userSockets.forEach((socketId) => {
        this.io.to(socketId).emit('notification', {
          notification,
          timestamp: new Date().toISOString(),
        });
      });
    }
  }

  public emitNotificationCount(userId: string, count: number) {
    const userSockets = this.connectedUsers.get(userId);
    if (userSockets) {
      userSockets.forEach((socketId) => {
        this.io.to(socketId).emit('notification-count', {
          count,
          timestamp: new Date().toISOString(),
        });
      });
    }
  }
}

export default WebSocketService;
