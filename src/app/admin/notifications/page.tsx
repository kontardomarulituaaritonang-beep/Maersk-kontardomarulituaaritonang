'use client';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui';
import { formatDate } from '@/lib/types';

type Notification = {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  shipment: { id: number; container: { containerNumber: string } } | null;
};

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const res = await fetch('/api/notifications');
    const data = await res.json();
    setItems(data.notifications ?? []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function markRead(id?: number) {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    });
    load();
  }

  const unread = items.filter((n) => !n.isRead).length;

  const badge: Record<string, string> = {
    RISK_INCREASED: 'bg-red-100 text-red-700',
    ETA_CHANGED: 'bg-primary-100 text-primary-700',
    DELAYED: 'bg-amber-100 text-amber-700',
    INFO: 'bg-slate-100 text-slate-600',
  };

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-navy">Notification Center</h1>
          <p className="text-sm text-slate-500">{unread} unread · {(items.filter((n) => n.type === 'RISK_INCREASED').length)} risk alerts</p>
        </div>
        <button onClick={() => markRead()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
          Mark all read
        </button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-slate-400">Loading…</div>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center text-slate-400">No notifications yet.</Card>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <Card key={n.id} className={`flex items-start gap-3 p-4 ${n.isRead ? '' : 'border-blue-200 bg-blue-50/40'}`}>
              <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${(badge[n.type] ?? badge.INFO)}`}>
                {n.type.replace('_', ' ')}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-navy">{n.message}</div>
                <div className="mt-0.5 text-xs text-slate-400">
                  {n.shipment ? n.shipment.container.containerNumber : 'General'} · {formatDate(n.createdAt)}
                </div>
              </div>
              {!n.isRead && (
                <button onClick={() => markRead(n.id)} className="shrink-0 text-xs font-medium text-primary hover:underline">
                  Mark read
                </button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}