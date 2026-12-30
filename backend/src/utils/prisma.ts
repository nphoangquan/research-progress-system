import { PrismaClient } from '@prisma/client';

// The server's only client: each one opens its own pool, and PostgreSQL allows 100 connections in all
export const prisma = new PrismaClient();
