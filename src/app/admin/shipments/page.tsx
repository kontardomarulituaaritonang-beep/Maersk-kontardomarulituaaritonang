'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { StatusBadge, RiskBadge, Card } from '@/components/ui';
import type { ShipmentStatus, RiskLevel } from '@/lib/types';
import { riskLevelFromProbability, formatDateShort } from '@/lib/types';

type ShipmentRow = {
  id: number;
  bookingNumber: string;
  status: ShipmentStatus;
  container: { containerNumber: string };
  vessel: { vesselName: string };
  originPort: { portName: string };
  destinationPort: { portName: string };
  route: { routeType: string };
  originalEta: string | null;
  currentEta: string | null;
  currentPrediction: { delay_probability: number; risk_level: RiskLevel } | null;
};

export default function ShipmentsPage() {
  const [rows, setRows] = useState<ShipmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const [predictionMsg, setPredictionMsg] = useState('');
  const [running, setRunning] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (statusFilter) params.set('status', statusFilter);
      if (routeFilter) params.set('route', routeFilter);
      const res = await fetch(`/api/shipments?${params.toString()}`);
      const data = await res.json();
      setRows(data.shipments ?? []);
    } catch {
      setError('Failed to load shipments');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, routeFilter]);

  const filtered = useMemo(() => {
    if (!riskFilter) return rows;
    return rows.filter((r) => r.currentPrediction && riskLevelFromProbability(r.currentPrediction.delay_probability) === riskFilter);
  }, [rows, riskFilter]);

  async function runPredictionAll() {
    setRunning(true);
    setPredictionMsg('Running ML prediction on all shipments…');
    try {
      const ids = rows.map((r) => r.id);
      const res = await fetch('/api/shipments/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok) setPredictionMsg(`Prediction error: ${data.error ?? ''}`);
      else {
        const fb = data.fallback ? ' (AI unavailable, used fallback)' : '';
        setPredictionMsg(`Predicted ${data.predictions?.length ?? 0} shipments · model ${data.model_version || ''}${fb}`);
      }
      load();
    } catch {
      setPredictionMsg('Prediction failed');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy">Shipments</h1>
          <p className="text-sm text-slate-500">Container tracking, ETA &amp; risk (FR-02)</p>
        </div>
        <button
          onClick={runPredictionAll}
          disabled={running}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
        >
          {running ? 'Predicting…' : 'Run Prediction (AI)'}
        </button>
      </div>

      {predictionMsg && (
        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">{predictionMsg}</div>
      )}
      {error && <div className="mb-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>}

      <Card className="mb-4 p-3">
        <div className="grid gap-2 md:grid-cols-4">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); }}
            onKeyDown={(e) => { if (e.key === 'Enter') load(); }}
            placeholder="Search container / booking / vessel…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">All statuses</option>
            <option value="IN_TRANSIT">In Transit</option>
            <option value="ON_TIME">On Time</option>
            <option value="AT_RISK">At Risk</option>
            <option value="DELAYED">Delayed</option>
            <option value="ARRIVED">Arrived</option>
          </select>
          <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">All risk levels</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select value={routeFilter} onChange={(e) => setRouteFilter(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">All routes</option>
            <option value="Suez">Suez</option>
            <option value="Cape of Good Hope">Cape of Good Hope</option>
            <option value="Direct">Direct</option>
          </select>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <button onClick={load} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-navy hover:bg-primary-700">
            Apply
          </button>
          <span className="text-xs text-slate-400">{filtered.length} shipments</span>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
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
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No shipments found</td></tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-navy">{r.container.containerNumber}</div>
                      <div className="text-xs text-slate-400">{r.bookingNumber}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs">{r.originPort.portName} → {r.destinationPort.portName}</div>
                      <div className="text-xs text-slate-400">{r.route.routeType}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs">Orig: {formatDateShort(r.originalEta)}</div>
                      <div className="text-xs text-primary-600">Curr: {formatDateShort(r.currentEta)}</div>
                    </td>
                    <td className="px-4 py-3">
                      {r.currentPrediction ? (
                        <div className="flex flex-col gap-1">
                          <RiskBadge risk={riskLevelFromProbability(r.currentPrediction.delay_probability)} />
                          <span className="text-xs text-slate-400">{(r.currentPrediction.delay_probability * 100).toFixed(0)}%</span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/admin/shipments/${r.id}`} className="text-xs font-semibold text-primary hover:underline">Detail →</Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}