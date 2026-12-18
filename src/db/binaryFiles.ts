import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { binaryFiles } from './schema.ts';

export interface StoredBinaryFileMetadata {
  id: string;
  ownerId: string;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredBinaryFileContent {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  content: Buffer;
}

export interface InsertBinaryFileInput {
  id: string;
  ownerId: string;
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  tags: string[];
  content: Buffer;
}

export interface UpdateBinaryFileMetadataInput {
  name: string;
  description: string;
  tags: string[];
}

export interface UpdateBinaryFileContentInput {
  name: string;
  filename: string;
  description: string;
  mimeType: string;
  sizeBytes: number;
  tags: string[];
  content: Buffer;
}

export async function listBinaryFiles(): Promise<StoredBinaryFileMetadata[]> {
  try {
    const rows = await db
      .select({
        id: binaryFiles.id,
        ownerId: binaryFiles.ownerId,
        name: binaryFiles.name,
        filename: binaryFiles.filename,
        description: binaryFiles.description,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        tags: binaryFiles.tags,
        createdAt: binaryFiles.createdAt,
        updatedAt: binaryFiles.updatedAt,
      })
      .from(binaryFiles)
      .orderBy(desc(binaryFiles.updatedAt));

    return rows.map((row) => ({
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    }));
  } catch (error) {
    console.error('Database query failed in listBinaryFiles:', error);
    throw new Error('Failed to load binary files. Please try again later.', { cause: error });
  }
}

export async function getBinaryFileMetadataById(
  fileId: string,
): Promise<StoredBinaryFileMetadata | null> {
  try {
    const rows = await db
      .select({
        id: binaryFiles.id,
        ownerId: binaryFiles.ownerId,
        name: binaryFiles.name,
        filename: binaryFiles.filename,
        description: binaryFiles.description,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        tags: binaryFiles.tags,
        createdAt: binaryFiles.createdAt,
        updatedAt: binaryFiles.updatedAt,
      })
      .from(binaryFiles)
      .where(eq(binaryFiles.id, fileId))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    };
  } catch (error) {
    console.error('Database query failed in getBinaryFileMetadataById:', error);
    throw new Error('Failed to look up binary file. Please try again later.', { cause: error });
  }
}

export async function getBinaryFileContentById(
  fileId: string,
): Promise<StoredBinaryFileContent | null> {
  try {
    const rows = await db
      .select({
        id: binaryFiles.id,
        filename: binaryFiles.filename,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        content: binaryFiles.content,
      })
      .from(binaryFiles)
      .where(eq(binaryFiles.id, fileId))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...row,
      content: Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content),
    };
  } catch (error) {
    console.error('Database query failed in getBinaryFileContentById:', error);
    throw new Error('Failed to download binary file. Please try again later.', { cause: error });
  }
}

export async function createBinaryFile(
  input: InsertBinaryFileInput,
): Promise<StoredBinaryFileMetadata> {
  try {
    const now = new Date();
    const rows = await db
      .insert(binaryFiles)
      .values({
        id: input.id,
        ownerId: input.ownerId,
        name: input.name,
        filename: input.filename,
        description: input.description,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        tags: input.tags,
        content: input.content,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: binaryFiles.id,
        ownerId: binaryFiles.ownerId,
        name: binaryFiles.name,
        filename: binaryFiles.filename,
        description: binaryFiles.description,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        tags: binaryFiles.tags,
        createdAt: binaryFiles.createdAt,
        updatedAt: binaryFiles.updatedAt,
      });

    const row = rows[0];
    return {
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    };
  } catch (error) {
    console.error('Database insert failed in createBinaryFile:', error);
    throw new Error('Failed to store binary file. Please try again later.', { cause: error });
  }
}

export async function updateBinaryFileMetadata(
  fileId: string,
  input: UpdateBinaryFileMetadataInput,
): Promise<StoredBinaryFileMetadata | null> {
  try {
    const rows = await db
      .update(binaryFiles)
      .set({
        name: input.name,
        description: input.description,
        tags: input.tags,
        updatedAt: new Date(),
      })
      .where(eq(binaryFiles.id, fileId))
      .returning({
        id: binaryFiles.id,
        ownerId: binaryFiles.ownerId,
        name: binaryFiles.name,
        filename: binaryFiles.filename,
        description: binaryFiles.description,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        tags: binaryFiles.tags,
        createdAt: binaryFiles.createdAt,
        updatedAt: binaryFiles.updatedAt,
      });

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    };
  } catch (error) {
    console.error('Database update failed in updateBinaryFileMetadata:', error);
    throw new Error('Failed to update file details. Please try again later.', { cause: error });
  }
}

export async function updateBinaryFileContent(
  fileId: string,
  input: UpdateBinaryFileContentInput,
): Promise<StoredBinaryFileMetadata | null> {
  try {
    const rows = await db
      .update(binaryFiles)
      .set({
        name: input.name,
        filename: input.filename,
        description: input.description,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        tags: input.tags,
        content: input.content,
        updatedAt: new Date(),
      })
      .where(eq(binaryFiles.id, fileId))
      .returning({
        id: binaryFiles.id,
        ownerId: binaryFiles.ownerId,
        name: binaryFiles.name,
        filename: binaryFiles.filename,
        description: binaryFiles.description,
        mimeType: binaryFiles.mimeType,
        sizeBytes: binaryFiles.sizeBytes,
        tags: binaryFiles.tags,
        createdAt: binaryFiles.createdAt,
        updatedAt: binaryFiles.updatedAt,
      });

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : [],
    };
  } catch (error) {
    console.error('Database update failed in updateBinaryFileContent:', error);
    throw new Error('Failed to replace binary file. Please try again later.', { cause: error });
  }
}

export async function deleteBinaryFileById(fileId: string): Promise<boolean> {
  try {
    const rows = await db
      .delete(binaryFiles)
      .where(eq(binaryFiles.id, fileId))
      .returning({ id: binaryFiles.id });

    return rows.length > 0;
  } catch (error) {
    console.error('Database delete failed in deleteBinaryFileById:', error);
    throw new Error('Failed to delete binary file. Please try again later.', { cause: error });
  }
}
