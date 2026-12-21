import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { createSession, getSessionUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!email || !password) {
      return new Response(JSON.stringify({ error: 'Email and password are required' }), { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 });
    }

    return createSession({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as 'ADMIN' | 'CUSTOMER',
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Login failed' }), { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ user: null }));
  return new Response(JSON.stringify({ user }));
}

export function OPTIONS() {
  return new Response(null, { status: 204 });
}