import { setTimeout as wait } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

// The server's only client: each one opens its own pool, and PostgreSQL allows 100 connections in all
export const prisma = new PrismaClient();

const PING_TIMEOUT_MS = 3000; // Shorter than the 5 seconds the Docker health check waits

export const isDatabaseUp = (): Promise<boolean> =>
  Promise.race([
    prisma.$queryRaw`SELECT 1`.then(
      () => true,
      () => false,
    ),
    wait(PING_TIMEOUT_MS, false, { ref: false }),
  ]);
