'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { StatusBadge, RiskBadge, Card } from '@/components/ui';
import type { ShipmentStatus, RiskLevel } from '@/lib/types';
import { formatDateShort } from '@/lib/types';

type Row = {
  id: number;
  bookingNumber: string;
  status: ShipmentStatus;
  container: { containerNumber: string };
  originPort: { portName: string };
  destinationPort: { portName: string };
  route: { routeType: string };
  originalEta: string | null;
  currentEta: string | null;
  currentPrediction: { delay_probability: number; risk_level: RiskLevel } | null;
};

export default function CustomerDashboard() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  async function load() {
    try {
      const res = await fetch('/api/shipments');
      const data = await res.json();
      setRows(data.shipments ?? []);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const inTransit = rows.filter((r) => r.status === 'IN_TRANSIT' || r.status === 'ON_TIME').length;
  const atRisk = rows.filter((r) => r.status === 'AT_RISK').length + rows.filter((r) => r.currentPrediction?.risk_level === 'High').length;
  const arrived = rows.filter((r) => r.status === 'ARRIVED').length;

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    if (!ql) return rows;
    return rows.filter((r) => r.container.containerNumber.toLowerCase().includes(ql) || r.bookingNumber.toLowerCase().includes(ql));
  }, [rows, q]);

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-navy">Welcome back</h1>
      <p className="mb-5 text-sm text-slate-500">Your shipments, ETA and notifications at a glance (FR-10).</p>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4"><div className="text-xs uppercase text-slate-400">Total</div><div className="text-2xl font-bold text-navy">{rows.length}</div></Card>
        <Card className="p-4"><div className="text-xs uppercase text-slate-400">In Transit / On Time</div><div className="text-2xl font-bold text-emerald-600">{inTransit}</div></Card>
        <Card className="p-4"><div className="text-xs uppercase text-slate-400">At Risk</div><div className="text-2xl font-bold text-red-600">{atRisk}</div></Card>
      </div>

      <Card className="mb-4 p-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your container number / booking…"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary focus:outline-none"
        />
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="py-10 text-center text-slate-400">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-slate-400">No shipments found.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3">Container</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">ETA</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3"><span className="font-semibold text-navy">{r.container.containerNumber}</span></td>
                  <td className="px-4 py-3 text-xs">{r.originPort.portName} → {r.destinationPort.portName}</td>
                  <td className="px-4 py-3">
                    <div className="text-xs">Orig {formatDateShort(r.originalEta)}</div>
                    <div className="text-xs text-primary-600">Curr {formatDateShort(r.currentEta)}</div>
                  </td>
                  <td className="px-4 py-3">{r.currentPrediction ? <RiskBadge risk={r.currentPrediction.risk_level} /> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/customer/shipments/${r.id}`} className="text-xs font-semibold text-primary hover:underline">View →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}