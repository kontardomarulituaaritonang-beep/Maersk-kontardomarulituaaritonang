import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { riskLevelFromProbability } from '@/lib/types';

export async function GET(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const url = new URL(req.url);
  const q = url.searchParams.get('q') ?? '';
  const status = url.searchParams.get('status');
  const risk = url.searchParams.get('risk');
  const routeType = url.searchParams.get('route');
  const customerIdParam = url.searchParams.get('customerId');

  // If not admin we could still allow admins to pass customerId; service returns
  // whatever is authorized. Customer-scoped filtering is enforced server-side here.
  let where: Record<string, unknown> = {};

  if (user.role === 'CUSTOMER') {
    const cust = await prisma.customer.findUnique({ where: { userId: user.id } });
    if (!cust) return new Response(JSON.stringify({ shipments: [] }));
    where.customerId = cust.id;
  } else if (customerIdParam) {
    where.customerId = Number(customerIdParam);
  }

  if (status) where.status = status;

  const shipments = await prisma.shipment.findMany({
    where,
    include: {
      customer: { include: { user: true } },
      container: true,
      vessel: true,
      route: true,
      originPort: true,
      destinationPort: true,
      predictions: { orderBy: { predictedAt: 'desc' }, take: 3 },
    },
    orderBy: { updatedAt: 'desc' },
  });

  let filtered = shipments;

  if (q) {
    const ql = q.toLowerCase();
    filtered = filtered.filter(
      (s) =>
        s.container.containerNumber.toLowerCase().includes(ql) ||
        s.bookingNumber.toLowerCase().includes(ql) ||
        s.vessel.vesselName.toLowerCase().includes(ql),
    );
  }

  if (routeType) filtered = filtered.filter((s) => s.route.routeType === routeType);

  let riskFiltered = filtered;
  if (risk && risk !== 'All') {
    riskFiltered = filtered.filter((s) => {
      const p = s.predictions[0];
      return p && riskLevelFromProbability(p.delayProbability) === risk;
    });
  }

  const payload = riskFiltered.map((s) => {
    const pred = s.predictions[0];
    return {
      ...s,
      currentPrediction: pred
        ? {
            delay_probability: pred.delayProbability,
            risk_level: pred.riskLevel,
            predicted_delay_days: pred.predictedDelayDays,
            predicted_eta: pred.predictedEta,
            model_version: pred.modelVersion,
            predicted_at: pred.predictedAt,
          }
        : null,
    };
  });

  return new Response(JSON.stringify({ shipments: payload }), {
    headers: { 'Content-Type': 'application/json' },
  });
}