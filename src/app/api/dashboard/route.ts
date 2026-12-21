import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { riskLevelFromProbability } from '@/lib/types';

// FR-06 Shipment Dashboard summary for Admin.
export async function GET(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user || user.role !== 'ADMIN') {
    return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403 });
  }

  const shipments = await prisma.shipment.findMany({
    include: {
      customer: { include: { user: true } },
      container: true,
      route: true,
      predictions: { orderBy: { predictedAt: 'desc' }, take: 1 },
    },
  });

  const total = shipments.length;
  const byStatus = {
    IN_TRANSIT: 0, ON_TIME: 0, AT_RISK: 0, DELAYED: 0, ARRIVED: 0,
  };
  let riskHigh = 0, riskMedium = 0, riskLow = 0;
  let etaChanges = 0;

  const withRisk = shipments.map((s) => {
    const p = s.predictions[0];
    const prob = p?.delayProbability ?? null;
    const risk = prob === null ? null : riskLevelFromProbability(prob);
    if (risk === 'High') riskHigh++;
    if (risk === 'Medium') riskMedium++;
    if (risk === 'Low') riskLow++;
    if (s.originalEta && s.currentEta) {
      const dev = (new Date(s.currentEta).getTime() - new Date(s.originalEta).getTime()) / 86400000;
      if (Math.abs(dev) >= 0.5) etaChanges++;
    }
    if (s.status in byStatus) byStatus[s.status as keyof typeof byStatus]++;
    return { ...s, currentRisk: risk, currentProbability: prob };
  });

  const priority = withRisk
    .filter((s) => ['High', 'Medium'].includes(s.currentRisk as string) || s.status === 'DELAYED' || s.status === 'AT_RISK')
    .sort((a, b) => (b.currentProbability ?? 0) - (a.currentProbability ?? 0))
    .slice(0, 8);

  const serializable = (x: unknown) => JSON.parse(JSON.stringify(x, (_k, v) => (v instanceof Date ? v.toISOString() : v)));

  return new Response(
    JSON.stringify(
      serializable({
        total,
        byStatus,
        risk: { high: riskHigh, medium: riskMedium, low: riskLow, none: total - riskHigh - riskMedium - riskLow },
        etaChanges,
        priority: priority.map((s) => ({
          id: s.id,
          bookingNumber: s.bookingNumber,
          containerNumber: s.container.containerNumber,
          status: s.status,
          currentRisk: s.currentRisk,
          currentProbability: s.currentProbability,
          originalEta: s.originalEta,
          currentEta: s.currentEta,
        })),
      }),
    ),
    { headers: { 'Content-Type': 'application/json' } },
  );
}