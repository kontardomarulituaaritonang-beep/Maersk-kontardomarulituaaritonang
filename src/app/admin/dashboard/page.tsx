import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { currentSession } from '@/lib/auth';
import { Kpi, StatusBadge, RiskBadge } from '@/components/ui';
import { riskLevelFromProbability } from '@/lib/types';
import { formatDateShort } from '@/lib/types';

export default async function AdminDashboard() {
  await currentSession();

  const shipments = await prisma.shipment.findMany({
    include: {
      container: true,
      route: true,
      predictions: { orderBy: { predictedAt: 'desc' }, take: 1 },
      customer: { include: { user: true } },
      originPort: true,
      destinationPort: true,
    },
  });

  const total = shipments.length;
  const byStatus: Record<string, number> = {};
  let high = 0;
  for (const s of shipments) {
    byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
    const p = s.predictions[0];
    if (p && riskLevelFromProbability(p.delayProbability) === 'High') high++;
  }

  const priority = shipments
    .map((s) => ({ s, p: s.predictions[0] }))
    .filter((x) => x.p && riskLevelFromProbability(x.p!.delayProbability) !== 'Low')
    .sort((a, b) => (b.p?.delayProbability ?? 0) - (a.p?.delayProbability ?? 0))
    .slice(0, 8);

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-navy">Shipment Dashboard</h1>
      <p className="mb-5 text-sm text-slate-500">Operational summary and priority shipments (FR-06)</p>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Kpi label="Total Shipments" value={total} tone="default" />
        <Kpi label="On Time" value={byStatus.ON_TIME ?? 0} tone="green" />
        <Kpi label="At Risk" value={byStatus.AT_RISK ?? 0} tone="amber" />
        <Kpi label="Delayed" value={byStatus.DELAYED ?? 0} tone="red" />
        <Kpi label="In Transit" value={byStatus.IN_TRANSIT ?? 0} tone="blue" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy">Priority — High / At Risk shipments</h2>
            <span className="text-xs text-slate-400">{high} high risk</span>
          </div>
          {priority.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No high-risk shipments. Run predictions on the Shipments page.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {priority.map(({ s, p }) => (
                <Link href={`/admin/shipments/${s.id}`} key={s.id} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-navy">{s.container.containerNumber}</div>
                    <div className="truncate text-xs text-slate-500">
                      {s.originPort.portName} → {s.destinationPort.portName} · {s.route.routeType}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <RiskBadge risk={p ? riskLevelFromProbability(p.delayProbability) : 'Low'} />
                    <StatusBadge status={s.status as import('@/lib/types').ShipmentStatus} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-navy">Distribution</h2>
          <div className="space-y-2 text-sm">
            {['IN_TRANSIT', 'ON_TIME', 'AT_RISK', 'DELAYED', 'ARRIVED'].map((st) => (
              <div key={st} className="flex items-center gap-2">
                <div className="w-24 text-xs text-slate-500">{st.replace('_', ' ')}</div>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${total ? ((byStatus[st] ?? 0) / total) * 100 : 0}%`, background: statusColor(st) }}
                  />
                </div>
                <div className="w-8 text-right text-xs font-semibold">{byStatus[st] ?? 0}</div>
              </div>
            ))}
          </div>
          <Link href="/admin/shipments" className="mt-4 block rounded-lg bg-primary px-3 py-2 text-center text-sm font-semibold text-navy hover:bg-primary-700">
            View all shipments
          </Link>
        </div>
      </div>
    </div>
  );

  function statusColor(st: string): string {
    const map: Record<string, string> = {
      ON_TIME: '#059669', IN_TRANSIT: '#42B0D5', AT_RISK: '#d97706', DELAYED: '#dc2626', ARRIVED: '#475569',
    };
    return map[st] ?? '#94a3b8';
  }
}

export const dynamic = 'force-dynamic';