import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    include: { shipment: { include: { container: true } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const serializable = (n: object) => JSON.parse(JSON.stringify(n, (_k, v) => (v instanceof Date ? v.toISOString() : v)));
  return new Response(JSON.stringify({ notifications: notifications.map(serializable) }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function PATCH(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  const body = await req.json().catch(() => ({}));
  const notificationId = Number(body.id);

  if (!notificationId) {
    // mark all read
    await prisma.notification.updateMany({ where: { userId: user.id }, data: { isRead: true } });
  } else {
    await prisma.notification.updateMany({ where: { id: notificationId, userId: user.id }, data: { isRead: true } });
  }
  return new Response(JSON.stringify({ ok: true }));
}