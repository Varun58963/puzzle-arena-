import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { repo } from '../repository.ts';

const JWT_SECRET =
  process.env.JWT_SECRET?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? crypto.randomBytes(32).toString('hex')
    : 'puzzle-arena-dev-jwt-secret-key-2026');

export interface AdminJwtPayload {
  adminId: string;
  email: string;
  name: string;
  role: 'organizer' | 'superadmin';
}

export interface ParticipantJwtPayload {
  participantId: string;
  gameId: string;
  gameCode: string;
  participantCode: string;
  name: string;
}

export function signAdminToken(payload: AdminJwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' });
}

export function verifyAdminToken(token: string): AdminJwtPayload {
  return jwt.verify(token, JWT_SECRET) as AdminJwtPayload;
}

export function signParticipantToken(payload: ParticipantJwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
}

export function verifyParticipantToken(token: string): ParticipantJwtPayload {
  return jwt.verify(token, JWT_SECRET) as ParticipantJwtPayload;
}

export interface AuthenticatedAdminRequest extends Request {
  admin?: AdminJwtPayload;
}

export async function requireAdminAuth(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    res.status(401).json({ error: 'Organizer authentication required.' });
    return;
  }

  try {
    const decoded = verifyAdminToken(token) as AdminJwtPayload & { participantId?: string };
    if (decoded.participantId || !decoded.adminId) {
      res.status(403).json({ error: 'Forbidden: Administrator role required.' });
      return;
    }

    const admin = await repo.findAdminById(decoded.adminId);
    if (!admin || !admin.isActive) {
      res.status(403).json({ error: 'Organizer account is inactive or no longer exists.' });
      return;
    }
    if (admin.role !== 'organizer' && admin.role !== 'superadmin') {
      res.status(403).json({ error: 'Insufficient role permissions.' });
      return;
    }
    req.admin = {
      adminId: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token. Please log in again.' });
  }
}

export function requireAdminRole(...allowedRoles: Array<'organizer' | 'superadmin'>) {
  return (req: AuthenticatedAdminRequest, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({ error: 'Organizer authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.admin.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient administrator privileges.' });
      return;
    }
    next();
  };
}
