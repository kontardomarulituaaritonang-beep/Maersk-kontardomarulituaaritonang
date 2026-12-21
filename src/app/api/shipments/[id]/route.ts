import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { deriveShipmentStatus } from '@/lib/types';
import { localFallbackScore, computePredictedEta } from '@/lib/prediction';
import { evaluateAndNotify } from '@/lib/notifications';

// GET a shipment detail (FR-02 / FR-10)
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const id = Number(params.id);
  const shipment = await prisma.shipment.findUnique({
    where: { id },
    include: {
      customer: { include: { user: true } },
      container: true,
      vessel: true,
      route: { include: { originPort: true, destinationPort: true } },
      originPort: true,
      destinationPort: true,
      events: { orderBy: { eventTime: 'asc' } },
      predictions: { orderBy: { predictedAt: 'desc' } },
      history: { orderBy: { createdAt: 'desc' }, include: { user: true } },
    },
  });

  if (!shipment) return new Response(JSON.stringify({ error: 'Shipment not found' }), { status: 404 });

  // Authorization: a customer can only view their own shipment (FR-10)
  if (user.role === 'CUSTOMER' && shipment.customer.userId !== user.id) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
  }

  const serializable = (s: object) => JSON.parse(JSON.stringify(s, (_k, v) => (v instanceof Date ? v.toISOString() : v)));
  return new Response(JSON.stringify({ shipment: serializable(shipment) }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

// PRD 5.1 + FR-09: Admin updates route/schedule. System saves old + new values
// to ShipmentHistory, recalculates ETA/distance, re-runs prediction, notifies.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = getSessionUser(req);
  if (!user || user.role !== 'ADMIN') {
    return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403 });
  }

  const id = Number(params.id);
  const body = await req.json().catch(() => ({}));
  const reason = String(body.reason ?? '').trim();
  const newRouteType = body.route_type ? String(body.route_type) : undefined;
  const newScheduleEta = body.schedule_eta ? new Date(String(body.schedule_eta)) : undefined;
  const newOriginalEta = body.original_eta ? new Date(String(body.original_eta)) : undefined;

  const shipment = await prisma.shipment.findUnique({
    where: { id },
    include: { route: true, customer: true },
  });
  if (!shipment) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });

  const changes: Array<{ field: string; prev: string | null; next: string | null }> = [];

  // ---- Route update ----
  let route = shipment.route;
  if (newRouteType && newRouteType !== shipment.route.routeType) {
    // find or create a route of the new type between same ports
    let existing = await prisma.route.findFirst({
      where: { originPortId: shipment.route.originPortId, destinationPortId: shipment.route.destinationPortId, routeType: newRouteType },
    });
    if (!existing) {
      const base = shipment.route;
      // heuristic distance/duration for the alternate route
      const altDistance = newRouteType === 'Cape of Good Hope' ? base.distanceKm * 1.25 : base.distanceKm * 0.85;
      existing = await prisma.route.create({
        data: {
          originPortId: base.originPortId,
          destinationPortId: base.destinationPortId,
          routeType: newRouteType,
          distanceKm: altDistance,
          baseDurationDays: ((altDistance / (base.baseDurationDays / base.distanceKm)) || base.baseDurationDays).toFixed(1).length
            ? Number((altDistance / (base.distanceKm / base.baseDurationDays)).toFixed(2))
            : base.baseDurationDays,
        },
      });
    }
    route = existing;
    changes.push({ field: 'route', prev: shipment.route.routeType, next: newRouteType });
  }

  // ---- Schedule update ----
  if (newOriginalEta && shipment.originalEta && newOriginalEta.getTime() !== shipment.originalEta.getTime()) {
    changes.push({ field: 'original eta', prev: shipment.originalEta.toISOString(), next: newOriginalEta.toISOString() });
  }
  if (newScheduleEta && shipment.currentEta && newScheduleEta.getTime() !== shipment.currentEta.getTime()) {
    changes.push({ field: 'current eta', prev: shipment.currentEta.toISOString(), next: newScheduleEta.toISOString() });
  }

  // Update shipments internal counters + fields
  const update: Record<string, unknown> = {
    currentEta: newScheduleEta ?? shipment.currentEta,
    originalEta: newOriginalEta ?? shipment.originalEta,
    routeChangedCount: newRouteType ? shipment.routeChangedCount + 1 : shipment.routeChangedCount,
    scheduleChangeCount: newScheduleEta ? shipment.scheduleChangeCount + 1 : shipment.scheduleChangeCount,
    routeId: route.id,
  };
  const updated = await prisma.shipment.update({ where: { id }, data: update });

  // ---- History audit (PRD 6 FR-07) ----
  for (const c of changes) {
    await prisma.shipmentHistory.create({
      data: {
        shipmentId: id,
        userId: user.id,
        fieldChanged: c.field,
        previousValue: c.prev,
        newValue: c.next,
        reason: reason || 'Admin updated route/schedule',
      },
    });
  }

  // ---- Re-run prediction (PRD 12.2). Try AI; fall back to heuristic clearly marked. ----
  let pred;
  let modelVersion = 'unknown';
  let fallback = false;
  try {
    // Reconstruct fresh prediction inputs by re-reading the shipment.
    const fresh = await prisma.shipment.findUnique({
      where: { id },
      include: { route: true, originPort: true, destinationPort: true, vessel: true },
    });
    if (!fresh) throw new Error('shipment vanished');
    const departure = fresh.departureTime ? new Date(fresh.departureTime).getTime() : Date.now();
    const daysSince = Math.max(0, (Date.now() - departure) / 86400000);
    const planned = fresh.route.baseDurationDays;
    const input = {
      id: fresh.id,
      route_type: fresh.route.routeType,
      distance_km: fresh.route.distanceKm,
      remaining_distance_km: fresh.route.distanceKm * (1 - fresh.progress),
      origin_port_congestion: fresh.originPort.congestionIndex,
      destination_port_congestion: fresh.destinationPort.congestionIndex,
      progress_percent: fresh.progress,
      avg_speed_knots: fresh.avgSpeed ?? fresh.vessel.avgSpeed,
      actual_duration_ratio: planned > 0 ? daysSince / planned + 0.05 : 1,
      route_changed_count: Math.round(fresh.routeChangedCount),
      schedule_change_count: Math.round(fresh.scheduleChangeCount),
      days_since_departure: Math.round(daysSince),
      planned_duration_days: Math.round(planned),
    };
    const { buildPredictionInputs, runPrediction } = await import('@/lib/prediction');
    const aiRes = await runPrediction([input]);
    const p = aiRes.predictions[0];
    pred = p;
    modelVersion = p.model_version;
    const predictedEta = computePredictedEta(updated.currentEta ?? updated.originalEta, p.predicted_delay_days);
    await prisma.prediction.create({
      data: {
        shipmentId: id,
        delayProbability: p.delay_probability,
        riskLevel: p.risk_level,
        predictedDelayDays: p.predicted_delay_days,
        predictedEta,
        modelVersion: p.model_version,
        factored: JSON.stringify({ features: p.features, importance: p.feature_importance }),
      },
    });
    await prisma.shipment.update({
      where: { id },
      data: { currentEta: predictedEta ?? updated.currentEta, status: deriveShipmentStatus({
        originalEta: updated.originalEta, currentEta: predictedEta ?? updated.currentEta, arrived: updated.status==='ARRIVED', delayProbability: p.delay_probability }),
      },
    });
  } catch (e) {
    fallback = true;
    modelVersion = 'fallback-heuristic';
    const fresh = await prisma.shipment.findUnique({
      where: { id },
      include: { route: true, originPort: true, destinationPort: true, vessel: true },
    });
    if (!fresh) throw new Error('shipment vanished');
    const departure = fresh.departureTime ? new Date(fresh.departureTime).getTime() : Date.now();
    const daysSince = Math.max(0, (Date.now() - departure) / 86400000);
    const planned = fresh.route.baseDurationDays;
    const s = localFallbackScore({
      id: fresh.id,
      route_type: fresh.route.routeType,
      distance_km: fresh.route.distanceKm,
      remaining_distance_km: fresh.route.distanceKm * (1 - fresh.progress),
      origin_port_congestion: fresh.originPort.congestionIndex,
      destination_port_congestion: fresh.destinationPort.congestionIndex,
      progress_percent: fresh.progress,
      avg_speed_knots: fresh.avgSpeed ?? fresh.vessel.avgSpeed,
      actual_duration_ratio: planned > 0 ? daysSince / planned + 0.05 : 1,
      route_changed_count: fresh.routeChangedCount,
      schedule_change_count: fresh.scheduleChangeCount,
      days_since_departure: daysSince,
      planned_duration_days: planned,
    });
    const predictedEta = computePredictedEta(updated.currentEta ?? updated.originalEta, null);
    await prisma.prediction.create({
      data: {
        shipmentId: id,
        delayProbability: s.delay_probability,
        riskLevel: s.risk_level,
        predictedDelayDays: null,
        predictedEta,
        modelVersion: 'fallback-heuristic',
      },
    });
    await prisma.shipment.update({
      where: { id },
      data: { status: deriveShipmentStatus({ originalEta: updated.originalEta, currentEta: predictedEta ?? updated.currentEta, arrived: updated.status==='ARRIVED', delayProbability: s.delay_probability }) },
    });
  }

  // ---- Notify if material (FR-05) ----
  await evaluateAndNotify({ shipmentId: id, shippingCustomerId: shipment.customerId, adminId: user.id });

  const serializable = (s: any) => JSON.parse(JSON.stringify(s, (k, v) => (v instanceof Date ? v.toISOString() : v)));

  return new Response(
    JSON.stringify({
      ok: true,
      shipment: serializable(updated),
      changes,
      prediction: pred ?? null,
      model_version: modelVersion,
      fallback,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}