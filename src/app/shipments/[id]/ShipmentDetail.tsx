'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { StatusBadge, RiskBadge, Card } from '@/components/ui';
import { riskLevelFromProbability, formatDate, formatDateShort } from '@/lib/types';
import type { RiskLevel, ShipmentStatus } from '@/lib/types';

const RouteMap = dynamic(() => import('@/components/RouteMap'), { ssr: false, loading: () => <div className="h-full w-full animate-pulse bg-slate-100 rounded-xl" /> });

type Prediction = {
  id: number;
  delayProbability: number;
  riskLevel: RiskLevel;
  predictedDelayDays: number | null;
  predictedEta: string | null;
  modelVersion: string;
  factored: string | null;
  predictedAt: string;
};
type History = { id: number; fieldChanged: string; previousValue: string | null; newValue: string | null; reason: string | null; createdAt: string; user: { name: string } | null };
type Event = { id: number; eventType: string; location: string | null; latitude: number | null; longitude: number | null; eventTime: string; description: string | null };

type ShipmentDetail = {
  id: number;
  bookingNumber: string;
  status: ShipmentStatus;
  originalEta: string | null;
  currentEta: string | null;
  routeChangedCount: number;
  scheduleChangeCount: number;
  progress: number;
  container: { containerNumber: string; containerType: string; size: string };
  vessel: { vesselName: string; vesselCode: string; avgSpeed: number };
  originPort: { portName: string; country: string; latitude: number; longitude: number; congestionIndex: number };
  destinationPort: { portName: string; country: string; latitude: number; longitude: number; congestionIndex: number };
  route: { routeType: string; distanceKm: number; baseDurationDays: number };
  customer: { id: number; companyName: string; user: { name: string; email: string } };
  predictions: Prediction[];
  events: Event[];
  history: History[];
};

export default function ShipmentDetail({ id, isAdmin }: { id: number; isAdmin: boolean }) {
  const [s, setS] = useState<ShipmentDetail | null>(null);
  const [error, setError] = useState('');
  const [routeType, setRouteType] = useState('');
  const [reason, setReason] = useState('');
  const [scheduleEta, setScheduleEta] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch(`/api/shipments/${id}`);
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? 'Failed to load'); return; }
    setS(data.shipment);
    setRouteType(data.shipment.route.routeType);
    if (data.shipment.currentEta) setScheduleEta(String(data.shipment.currentEta).slice(0, 16));
  }
  useEffect(() => { load(); }, [id]);

  const latestPred = s?.predictions[0];
  const devDays = s && s.originalEta && s.currentEta
    ? Math.round(((new Date(s.currentEta).getTime() - new Date(s.originalEta).getTime()) / 86400000) * 100) / 100
    : null;

  const lastEvent = s && s.events.length > 0 ? s.events[s.events.length - 1] : null;

  async function updateRoute(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const res = await fetch(`/api/shipments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route_type: routeType,
          reason,
          schedule_eta: scheduleEta ? new Date(scheduleEta).toISOString() : undefined,
          original_eta: s?.originalEta ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) setMsg(`Error: ${data.error ?? ''}`);
      else {
        const fb = data.fallback ? ' (AI down, fallback used)' : '';
        setMsg(`Route/schedule updated. ETA &amp; prediction recalculated · ${data.model_version || ''}${fb}`);
      }
      await load();
    } catch {
      setMsg('Update failed');
    } finally { setBusy(false); }
  }

  if (error) return <div className="rounded-lg bg-red-50 px-4 py-3 text-red-700">{error}</div>;
  if (!s) return <div className="py-20 text-center text-slate-400">Loading shipment…</div>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={isAdmin ? '/admin/shipments' : '/customer'} className="text-sm text-primary hover:underline">← Back</Link>
          <h1 className="mt-1 text-xl font-bold text-navy">{s.container.containerNumber}</h1>
          <p className="text-sm text-slate-500">Booking {s.bookingNumber} · vessel {s.vessel.vesselName}</p>
        </div>
        <div className="flex items-center gap-2">
          <RiskBadge risk={latestPred ? latestPred.riskLevel : 'Low'} />
          <StatusBadge status={s.status} />
        </div>
      </div>

      {msg && <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">{msg}</div>}

      {/* ETA + Risk cards */}
      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-400">Original ETA</div>
          <div className="mt-1 text-lg font-bold text-navy">{formatDate(s.originalEta)}</div>
          <div className="text-xs text-slate-400">reference schedule</div>
        </Card>
        <Card className="p-4 border-blue-100">
          <div className="text-xs font-semibold uppercase text-blue-500">Current / Predicted ETA</div>
          <div className="mt-1 text-lg font-bold text-primary">{formatDate(s.currentEta)}</div>
          <div className="text-xs text-slate-400">
            deviation {devDays === null ? '—' : `${devDays >= 0 ? '+' : ''}${devDays} days`}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-400">Delay Prediction</div>
          {latestPred ? (
            <>
              <div className="mt-1 text-lg font-bold text-navy">
                {(latestPred.delayProbability * 100).toFixed(0)}%
                {latestPred.modelVersion === 'fallback-heuristic' && <span className="ml-1 text-xs font-normal text-amber-500">fallback</span>}
              </div>
              <div className="text-xs text-slate-400">
                est. delay {latestPred.predictedDelayDays === null ? 'n/a' : `${latestPred.predictedDelayDays} days`} · {latestPred.modelVersion}
              </div>
            </>
          ) : (
            <div className="mt-1 text-sm text-slate-400">Run a prediction to see risk.</div>
          )}
        </Card>
      </div>

      {/* Top factors */}
      {latestPred && latestPred.factored && (
        <Card className="mb-4 p-4">
          <div className="mb-2 text-xs font-semibold uppercase text-slate-400">Top contributing factors (model per PRD 8.7 — indicators, not causation)</div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(() => { try { const f = JSON.parse(latestPred.factored); return Array.isArray(f.features) ? f.features : []; } catch { return []; } })()
              .map((feat: string) => (
                <span key={feat} className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">{feat}</span>
              ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Left: map + details */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="overflow-hidden">
            <div className="p-4 pb-2 text-xs font-semibold uppercase text-slate-400">
              Route {s.route.routeType} · {Math.round(s.route.distanceKm).toLocaleString()} km · {s.route.baseDurationDays} days
              <span className="ml-2 normal-case text-slate-400">(DEMO/SIMULATED)</span>
            </div>
            <div className="h-56 sm:h-64 lg:h-72">
              <RouteMap
                origin={s.originPort}
                destination={s.destinationPort}
                ship={lastEvent && lastEvent.latitude ? { latitude: lastEvent.latitude, longitude: lastEvent.longitude } : undefined}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 p-4 text-sm md:grid-cols-4">
              <div><div className="text-xs text-slate-400">Origin</div><div className="font-medium text-sm">{s.originPort.portName}</div><div className="text-xs text-slate-400">{s.originPort.country} · congestion {Math.round(s.originPort.congestionIndex * 100)}%</div></div>
              <div><div className="text-xs text-slate-400">Destination</div><div className="font-medium text-sm">{s.destinationPort.portName}</div><div className="text-xs text-slate-400">{s.destinationPort.country} · congestion {Math.round(s.destinationPort.congestionIndex * 100)}%</div></div>
              <div><div className="text-xs text-slate-400">Progress</div><div className="font-medium text-sm">{Math.round(s.progress * 100)}%</div><div className="text-xs text-slate-400">route changes: {s.routeChangedCount}</div></div>
              <div><div className="text-xs text-slate-400">Customer</div><div className="font-medium text-sm">{s.customer.companyName}</div><div className="text-xs text-slate-400">{s.customer.user.name}</div></div>
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 text-sm font-semibold text-navy">Timeline / Events</h3>
            <div className="space-y-0">
              {s.events.length === 0 ? (
                <div className="text-sm text-slate-400">No recorded events yet.</div>
              ) : (
                s.events.map((ev) => (
                  <div key={ev.id} className="flex gap-3 border-l-2 border-slate-200 pl-4 pb-3 last:border-transparent">
                    <div className="flex h-2 w-2 mt-1.5 shrink-0 rounded-full bg-primary" />
                    <div>
                      <div className="text-sm font-medium text-navy">{ev.eventType.replace(/_/g, ' ')}</div>
                      <div className="text-xs text-slate-500">{formatDate(ev.eventTime)} · {ev.location ?? '—'}</div>
                      {ev.description && <div className="text-xs text-slate-400">{ev.description}</div>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {isAdmin && (
            <Card className="p-4">
              <h3 className="mb-1 text-sm font-semibold text-navy">Change History (audit)</h3>
              <div className="mb-3 text-xs text-slate-400">PRD FR-07 — old/new values, actor, timestamp.</div>
              {s.history.length === 0 ? (
                <div className="text-sm text-slate-400">No changes recorded yet.</div>
              ) : (
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-slate-400"><th className="pb-1 pr-2">Field</th><th className="pb-1 pr-2">From</th><th className="pb-1 pr-2">To</th><th className="pb-1 pr-2">By</th><th className="pb-1">When</th></tr></thead>
                    <tbody>
                      {s.history.map((h) => (
                        <tr key={h.id} className="border-t border-slate-100">
                          <td className="py-1.5 pr-2 font-medium">{h.fieldChanged}</td>
                          <td className="py-1.5 pr-2 text-slate-500">{h.previousValue ?? '—'}</td>
                          <td className="py-1.5 pr-2 text-primary-600">{h.newValue ?? '—'}</td>
                          <td className="py-1.5 pr-2 text-slate-500">{h.user?.name ?? '—'}</td>
                          <td className="py-1.5 text-slate-400">{formatDateShort(h.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Right: admin update form */}
        <div className="space-y-4">
          {isAdmin ? (
            <Card className="p-4">
              <h3 className="mb-1 text-sm font-semibold text-navy">Update Route / Schedule</h3>
              <p className="mb-3 text-xs text-slate-400">PRD 5.1 — triggers ETA &amp; prediction recalculation.</p>
              <form onSubmit={updateRoute} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Route type</label>
                  <select value={routeType} onChange={(e) => setRouteType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                    <option value="Suez">Suez</option>
                    <option value="Cape of Good Hope">Cape of Good Hope</option>
                    <option value="Direct">Direct</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Current ETA</label>
                  <input type="datetime-local" value={scheduleEta} onChange={(e) => setScheduleEta(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Reason for change</label>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. rerouted via Cape of Good Hope due to Red Sea advisory" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <button disabled={busy} className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-navy hover:bg-primary-700 disabled:opacity-60">
                  {busy ? 'Updating &amp; predicting…' : 'Save &amp; Recalculate'}
                </button>
              </form>
            </Card>
          ) : (
            <Card className="p-4">
              <h3 className="mb-1 text-sm font-semibold text-navy">Shipment Status</h3>
              <p className="text-sm text-slate-500">Track your shipment status, ETA and any changes here.</p>
              <div className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-slate-400">Container</span><span className="font-medium">{s.container.containerNumber}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Type</span><span className="font-medium">{s.container.containerType} {s.container.size}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Vessel</span><span className="font-medium">{s.vessel.vesselName}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Route</span><span className="font-medium">{s.route.routeType}</span></div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}