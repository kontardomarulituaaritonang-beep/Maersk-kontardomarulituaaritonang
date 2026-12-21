import { prisma } from '@/lib/prisma';
import { riskLevelFromProbability, RISK_THRESHOLDS } from '@/lib/types';

const AI_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001';

export type PredictionInput = {
  id: number;
  route_type: string;
  distance_km: number;
  remaining_distance_km: number;
  origin_port_congestion: number;
  destination_port_congestion: number;
  progress_percent: number;
  avg_speed_knots: number;
  actual_duration_ratio: number;
  route_changed_count: number;
  schedule_change_count: number;
  days_since_departure: number;
  planned_duration_days: number;
};

export type AIResponse = {
  predictions: Array<{
    shipment_id: number;
    delay_probability: number;
    risk_level: 'Low' | 'Medium' | 'High';
    predicted_delay_days: number | null;
    model_version: string;
    features: string[];
    feature_importance: Record<string, number>;
  }>;
};

export class AIPredictionError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
  }
}

// Build the feature vector for a shipment. Uses the route's stored distance /
// planned duration, the port congestion indexes, and shipment fields that are
// all "known" at prediction time (PRD 8.4 - no target leakage).
export async function buildPredictionInputs(
  shipmentIds: number[],
): Promise<PredictionInput[]> {
  const shipments = await prisma.shipment.findMany({
    where: { id: { in: shipmentIds } },
    include: {
      route: true,
      originPort: true,
      destinationPort: true,
      vessel: true,
    },
  });

  const now = Date.now();
  return shipments.map((s) => {
    const departure = s.departureTime ? new Date(s.departureTime).getTime() : now;
    const daysSinceDeparture = Math.max(0, (now - departure) / (1000 * 60 * 60 * 24));
    const plannedDays = s.route.baseDurationDays || 20;
    const actualDurationRatio = plannedDays > 0 ? (daysSinceDeparture / plannedDays) * 1.0 + 0.05 : 1;
    return {
      id: s.id,
      route_type: s.route.routeType,
      distance_km: s.route.distanceKm,
      remaining_distance_km: Number((s.route.distanceKm * (1 - (s.progress || 0))).toFixed(2)),
      origin_port_congestion: s.originPort.congestionIndex,
      destination_port_congestion: s.destinationPort.congestionIndex,
      progress_percent: s.progress || 0,
      avg_speed_knots: s.avgSpeed ?? s.vessel.avgSpeed ?? 18,
      actual_duration_ratio: Number(actualDurationRatio.toFixed(3)),
      route_changed_count: Math.round(s.routeChangedCount || 0),
      schedule_change_count: Math.round(s.scheduleChangeCount || 0),
      days_since_departure: Math.round(daysSinceDeparture),
      planned_duration_days: Math.round(plannedDays),
    };
  });
}

function inputToRequest(inputs: PredictionInput[]) {
  return {
    shipments: inputs.map(({ id, ...f }) => ({ id, ...f })),
  };
}

// Calls the Python AI service. If unavailable, throws AIPredictionError so the
// caller can fall back to last valid prediction (PRD NFR Reliability).
export async function runPrediction(inputs: PredictionInput[]): Promise<AIResponse> {
  if (inputs.length === 0) return { predictions: [] };
  let res: Response;
  try {
    res = await fetch(`${AI_URL}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inputToRequest(inputs)),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new AIPredictionError(
      `Cannot reach AI service at ${AI_URL}: ${e instanceof Error ? e.message : e}`,
      503,
    );
  }
  if (!res.ok) {
    throw new AIPredictionError(`AI service returned ${res.status}`, res.status);
  }
  const data: AIResponse = await res.json();
  if (!data.predictions) {
    throw new AIPredictionError('Malformed AI response', 502);
  }
  return data;
}

// Compute predicted ETA from reference ETA and predicted delay days.
export function computePredictedEta(referenceEta: Date | null, predictedDelayDays: number | null): Date | null {
  if (!referenceEta) return null;
  const days = predictedDelayDays ?? 0;
  return new Date(referenceEta.getTime() + days * 24 * 60 * 60 * 1000);
}

// Simple fallback scoring used ONLY when AI service is down, so the app keeps
// working (FR / NFR Reliability) while clearly marking it non-model.
export function localFallbackScore(input: PredictionInput): {
  delay_probability: number;
  risk_level: 'Low' | 'Medium' | 'High';
} {
  let score = 0;
  if (input.route_type === 'Cape of Good Hope') score += 0.22;
  score += input.destination_port_congestion * 0.25;
  if (input.actual_duration_ratio > 1.05) score += 0.2;
  if (input.actual_duration_ratio > 1.2) score += 0.15;
  score += Math.min(0.15, input.route_changed_count * 0.07);
  score += Math.min(0.1, input.schedule_change_count * 0.05);
  if (input.progress_percent < 0.15 && input.destination_port_congestion > 0.6) score += 0.1;
  const p = Math.max(0.02, Math.min(0.98, score));
  return { delay_probability: p, risk_level: riskLevelFromProbability(p) };
}

export { RISK_THRESHOLDS };