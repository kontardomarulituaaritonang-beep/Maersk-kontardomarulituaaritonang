import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

// Force this route to run at request-time only, never during `next build`,
// otherwise the DB call would execute at build time (with a placeholder URL).
export const dynamic = 'force-dynamic';

// Diagnostic endpoint: reports whether the DB is reachable and surfaces the real
// error, so we can stop guessing. Never returns secrets.
export async function GET(req: NextRequest) {
  const dbUrlConfigured = Boolean(process.env.DATABASE_URL);
  // show only a sanitized form of DATABASE_URL so we can verify it is the
  // internal/private link and not something wrong
  const url = process.env.DATABASE_URL || '';
  const sanitized = url.replace(/(:\/\/[^:]+:)[^@]+@/, '$1****@');

  let dbStatus = 'not-tested';
  let dbError = null;
  let userCount = null;
  let usingEnvOverride = 'no';

  try {
    const count = await prisma.user.count();
    dbStatus = 'ok';
    userCount = count;
    const admin = await prisma.user.findUnique({
      where: { email: 'admin@maersk-demo.id' },
      select: { id: true, role: true },
    });
    if (!admin) {
      dbStatus = 'ok-but-no-admin-seed';
    }
  } catch (e) {
    dbStatus = 'error';
    dbError = e instanceof Error ? e.message : String(e);
  }

  return new Response(
    JSON.stringify(
      {
        ok: dbStatus === 'ok',
        timestamp: new Date().toISOString(),
        dbUrlConfigured,
        dbUrlSanitized: sanitized || '(empty)',
        dbHost: (() => {
          try {
            return new URL(url).host || '(none)';
          } catch {
            return '(unparseable)';
          }
        })(),
        dbStatus,
        dbError,
        userCount,
        usingEnvOverride,
      },
      null,
      2,
    ),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}