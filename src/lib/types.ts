// Shared types for the Intelligent Container Tracking & Delay Prediction System
// Reflecting PRD sections 4, 6, 8.

export type ShipmentStatus =
  | 'IN_TRANSIT'
  | 'ON_TIME'
  | 'AT_RISK'
  | 'DELAYED'
  | 'ARRIVED';

export type RiskLevel = 'Low' | 'Medium' | 'High';

// PRD 8.6 thresholds (prototype defaults, subject to calibration)
export const RISK_THRESHOLDS = {
  lowToMedium: 0.3,
  mediumToHigh: 0.7,
};

// PRD 8.2 + Lampiran B: label threshold for "delayed" classification
export const DELAY_THRESHOLD_DAYS = 1.0;

// PRD 6 FR-03: monetary/days deviation threshold that materially changes ETA
export const ETA_MATERIAL_DEVIATION_DAYS = 0.5;

export function riskLevelFromProbability(p: number): RiskLevel {
  if (p < RISK_THRESHOLDS.lowToMedium) return 'Low';
  if (p < RISK_THRESHOLDS.mediumToHigh) return 'Medium';
  return 'High';
}

export type EtaComparison = {
  deviationDays: number | null; // current - original
  status: ShipmentStatus;
  isOnTime: boolean;
};

function daysBetween(a: Date, b: Date): number {
  return (a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24);
}

export function etaDeviationDays(originalEta: Date | null, currentEta: Date | null): number | null {
  if (!originalEta || !currentEta) return null;
  return Math.round(daysBetween(currentEta, originalEta) * 100) / 100;
}

// Determines display status from ETA comparison and arrival facts.
export function deriveShipmentStatus(params: {
  originalEta: Date | null;
  currentEta: Date | null;
  arrived: boolean;
  arrivedAtEtaDiffDays?: number; // signed: positive = late vs current ETA
  delayProbability?: number;
}): ShipmentStatus {
  if (params.arrived) return 'ARRIVED';

  // Use risk when available
  if (typeof params.delayProbability === 'number') {
    const risk = riskLevelFromProbability(params.delayProbability);
    if (risk === 'High') return 'DELAYED';
    if (risk === 'Medium') return 'AT_RISK';
  }

  // Fallback by ETA deviation
  if (params.originalEta && params.currentEta) {
    const dev = etaDeviationDays(params.originalEta, params.currentEta);
    if (dev !== null) {
      if (dev >= ETA_MATERIAL_DEVIATION_DAYS) return 'DELAYED';
      if (dev > 0) return 'AT_RISK';
    }
  }
  return 'IN_TRANSIT';
}

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export const STATUS_META: Record<ShipmentStatus, { label: string; color: string; bg: string }> = {
  ON_TIME: { label: 'On Time', color: 'text-emerald-700', bg: 'bg-emerald-100' },
  IN_TRANSIT: { label: 'In Transit', color: 'text-blue-700', bg: 'bg-blue-100' },
  AT_RISK: { label: 'At Risk', color: 'text-amber-700', bg: 'bg-amber-100' },
  DELAYED: { label: 'Delayed', color: 'text-red-700', bg: 'bg-red-100' },
  ARRIVED: { label: 'Arrived', color: 'text-slate-700', bg: 'bg-slate-200' },
};

export const RISK_META: Record<RiskLevel, { label: string; color: string; bg: string }> = {
  Low: { label: 'Low', color: 'text-emerald-700', bg: 'bg-emerald-100' },
  Medium: { label: 'Medium', color: 'text-amber-700', bg: 'bg-amber-100' },
  High: { label: 'High', color: 'text-red-700', bg: 'bg-red-100' },
};