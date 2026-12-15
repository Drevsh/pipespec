import { and, eq, gt, lte } from 'drizzle-orm';
import { db } from './index.ts';
import { authSessions, users } from './schema.ts';
import { ADMIN_UID, hashSessionToken } from '../server/adminAuthHelpers.ts';

export async function findAdminPasswordHash(): Promise<string | null> {
  const [admin] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.uid, ADMIN_UID));
  return admin?.hash ?? null;
}

export async function storeSession(token: string, expiresAt: Date): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(authSessions).where(lte(authSessions.expiresAt, new Date()));
    await tx.insert(authSessions).values({ tokenHash: hashSessionToken(token), ownerId: ADMIN_UID, expiresAt });
  });
}

export async function isSessionActive(token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const [session] = await db.select({ ownerId: authSessions.ownerId }).from(authSessions).where(and(
    eq(authSessions.tokenHash, hashSessionToken(token)),
    eq(authSessions.ownerId, ADMIN_UID),
    gt(authSessions.expiresAt, new Date()),
  ));
  return Boolean(session);
}

export async function deleteSession(token: string): Promise<void> {
  await db.delete(authSessions).where(eq(authSessions.tokenHash, hashSessionToken(token)));
}
