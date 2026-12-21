'use client';
import { useEffect, useState } from 'react';
import { Card, RiskBadge } from '@/components/ui';
import { formatDate } from '@/lib/types';
import type { RiskLevel } from '@/lib/types';

type Example = {
  id: number;
  container: string;
  probability: number;
  risk: RiskLevel;
  predicted_delay_days: number | null;
  model_version: string;
  predicted_at: string;
};

type EvalData = {
  model_version: string;
  total_predictions: number;
  distribution: { high: number; medium: number; low: number };
  fallback_used: number;
  note: string;
  examples: Example[];
};

export default function ModelEvaluation() {
  const [data, setData] = useState<EvalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/model/evaluation')
      .then((r) => r.json())
      .then((d) => { setData(d); setLoading(false); })
      .catch(() => { setError('Failed to load evaluation'); setLoading(false); });
  }, []);

  if (error) return <div className="rounded-lg bg-red-50 px-4 py-3 text-red-700">{error}</div>;

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-navy">Model Evaluation</h1>
      <p className="mb-5 text-sm text-slate-500">AI prediction model monitoring &amp; example outputs (FR-12).</p>

      {loading ? (
        <div className="py-10 text-center text-slate-400">Loading…</div>
      ) : data ? (
        <>
          <div className="mb-4 grid gap-4 md:grid-cols-4">
            <Card className="p-4">
              <div className="text-xs uppercase text-slate-400">Model Version</div>
              <div className="mt-1 text-lg font-bold text-navy">{data.model_version}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase text-slate-400">Stored Predictions</div>
              <div className="mt-1 text-lg font-bold text-navy">{data.total_predictions}</div>
              <div className="text-xs text-slate-400">{data.fallback_used} from fallback</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase text-slate-400">High Risk</div>
              <div className="mt-1 text-lg font-bold text-red-600">{data.distribution.high}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase text-slate-400">Medium / Low</div>
              <div className="mt-1 text-lg font-bold text-amber-600">{data.distribution.medium}</div>
              <div className="text-lg font-bold text-emerald-600 -mt-1">/ {data.distribution.low}</div>
            </Card>
          </div>

          <Card className="mb-4 border-amber-100 bg-amber-50/50 p-4 text-sm text-amber-800">
            <span className="font-semibold">About metrics:</span> {data.note}
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-navy">Recent prediction results</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <th className="px-4 py-3">Container</th>
                  <th className="px-4 py-3">Probability</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Delay (days)</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Predicted at</th>
                </tr></thead>
                <tbody>
                  {data.examples.map((e) => (
                    <tr key={e.id} className="border-b border-slate-100">
                      <td className="px-4 py-3 font-medium text-navy">{e.container}</td>
                      <td className="px-4 py-3">{Math.round(e.probability * 100)}%</td>
                      <td className="px-4 py-3"><RiskBadge risk={e.risk} /></td>
                      <td className="px-4 py-3">{e.predicted_delay_days === null ? '—' : `${e.predicted_delay_days} days`}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{e.model_version}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{formatDate(e.predicted_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}