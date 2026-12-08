import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in with Google to upload or modify binary files.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing token.' });
    return;
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired sign-in token.' });
    return;
  }

  if (decodedToken.email_verified !== true) {
    res.status(403).json({
      error: 'A verified Google account email is required to upload or modify files.',
    });
    return;
  }

  try {
    await getOrCreateUser(decodedToken.uid, decodedToken.email || '');
  } catch (error) {
    console.error('Failed to sync authenticated user to Cloud SQL:', error);
    res.status(500).json({ error: 'Unable to prepare your account in the database right now.' });
    return;
  }

  req.user = decodedToken;
  next();
};
