import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
};

const SESSION_COOKIE = 'ictdps_session';

export function createSession(user: SessionUser): NextResponse {
  const payload = Buffer.from(JSON.stringify(user)).toString('base64url');
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
  const res = NextResponse.json({ ok: true, user });
  res.cookies.set(SESSION_COOKIE, payload, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires,
  });
  return res;
}

export function destroySession(): NextResponse {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(0),
  });
  return res;
}

export function getSessionUser(req: NextRequest): SessionUser | null {
  const raw = req.cookies.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const user = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as SessionUser;
    if (user && typeof user.id === 'number' && (user.role === 'ADMIN' || user.role === 'CUSTOMER')) {
      return user;
    }
    return null;
  } catch {
    return null;
  }
}

// For use inside Server Components / server actions
import { cookies } from 'next/headers';

export function currentSession(): SessionUser | null {
  try {
    const raw = cookies().get(SESSION_COOKIE)?.value;
    if (!raw) return null;
    const user = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as SessionUser;
    if (user && typeof user.id === 'number' && (user.role === 'ADMIN' || user.role === 'CUSTOMER')) {
      return user;
    }
    return null;
  } catch {
    return null;
  }
}