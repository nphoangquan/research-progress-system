import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import logger from './logger';

// Every uploaded file goes through here, so moving to S3 or R2 later changes only this file.

/** Uploads land here first. UPLOAD_DIR is relative to process.cwd() and is a volume in Docker. */
export const UPLOAD_DIR = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
/** Private: only sent after a permission check. */
const FILES_DIR = path.join(UPLOAD_DIR, 'files');
/** Public under /api/avatars, because <img> cannot send a token. */
export const AVATARS_DIR = path.join(UPLOAD_DIR, 'avatars');
mkdirSync(FILES_DIR, { recursive: true });
mkdirSync(AVATARS_DIR, { recursive: true });

/** Avatars are served as they are, so only formats that cannot carry scripts. */
const AVATAR_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};
export const isAvatarType = (mimeType: string) => mimeType in AVATAR_EXTENSIONS;

/** Keeps an uploaded file. The returned name goes into the file_url column. */
export async function storeFile(uploadPath: string): Promise<string> {
  const name = randomUUID();
  await fs.rename(uploadPath, path.join(FILES_DIR, name));
  return name;
}

/** Keeps an avatar. The returned path, relative to the API, goes into the avatar_url column. */
export async function storeAvatar(uploadPath: string, mimeType: string): Promise<string> {
  const name = randomUUID() + AVATAR_EXTENSIONS[mimeType];
  await fs.rename(uploadPath, path.join(AVATARS_DIR, name));
  return `/avatars/${name}`;
}

export async function storedFilePath(name: string): Promise<string> {
  const file = path.join(FILES_DIR, path.basename(name));
  try {
    await fs.access(file);
  } catch (error) {
    throw new Error('Không tìm thấy tệp trên máy chủ', { cause: error });
  }
  return file;
}

/** Sends a private file. Check first that the user may open it. */
export function sendStoredFile(
  res: Response,
  file: { fileUrl: string; fileName: string; mimeType: string },
): void {
  res.download(
    path.basename(file.fileUrl),
    file.fileName,
    {
      root: FILES_DIR,
      cacheControl: false,
      headers: { 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-cache' },
    },
    (error) => {
      if (error && !res.headersSent) {
        res.removeHeader('Content-Disposition');
        res.status(404).json({ error: 'Không tìm thấy tệp trên máy chủ' });
      }
    },
  );
}

const remove = (dir: string, names: string[]) =>
  Promise.all(
    names.map((name) =>
      fs
        .rm(path.join(dir, path.basename(name)), { force: true })
        .catch((error) => logger.error(`Could not remove file ${name}:`, error)),
    ),
  );
export const removeFiles = (names: string[]) => remove(FILES_DIR, names);
export const removeAvatar = (avatarUrl: string | null) =>
  remove(AVATARS_DIR, avatarUrl ? [avatarUrl] : []);

/**
 * Files that go away when a project or task is deleted: the database removes the rows
 * by itself, so ask before deleting and call removeFiles after.
 */
export async function findStoredFiles(where: {
  documents?: Prisma.DocumentWhereInput;
  attachments: Prisma.TaskAttachmentWhereInput;
}): Promise<string[]> {
  const select = { fileUrl: true };
  const [documents, attachments] = await Promise.all([
    where.documents ? prisma.document.findMany({ where: where.documents, select }) : [],
    prisma.taskAttachment.findMany({ where: where.attachments, select }),
  ]);
  return [...documents, ...attachments].map((file) => file.fileUrl);
}
