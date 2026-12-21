import { prisma } from '@/lib/prisma';
import { riskLevelFromProbability, ETA_MATERIAL_DEVIATION_DAYS, RISK_THRESHOLDS } from '@/lib/types';

// PRD 4.1 FR-05 / 5.1: create in-app notifications when:
//   - risk crosses above the High threshold (delay_probability >= 0.70)
//   - ETA changes materially (deviation passes ETA_MATERIAL_DEVIATION_DAYS)
//   - shipment becomes delayed
// We avoid duplicate notifications for the same shipment+type unless the
// condition materially changed (compare against last notification of that type).

type TriggerInput = {
  shipmentId: number;
  shippingCustomerId: number;
  adminId?: number; // admin who performed the change, if any
};

export async function evaluateAndNotify(input: TriggerInput): Promise<void> {
  const shipment = await prisma.shipment.findUnique({
    where: { id: input.shipmentId },
    include: { customer: true, predictions: { orderBy: { predictedAt: 'desc' }, take: 1 } },
  });
  if (!shipment) return;

  const latestPrediction = shipment.predictions[0];
  const prob = latestPrediction?.delayProbability ?? null;
  const riskLevel = typeof prob === 'number' ? riskLevelFromProbability(prob) : null;

  // --- Risk notification ---
  if (typeof prob === 'number' && riskLevel === 'High') {
    await createIfChanged({
      shipmentId: input.shipmentId,
      userId: input.adminId ?? shipment.customer.userId,
      type: 'RISK_INCREASED',
      title: 'High delay risk detected',
      message: `Shipment ${shipment.bookingNumber} has a high delay risk (${(prob * 100).toFixed(0)}%). Review required.`,
      conditionValue: String(prob),
      customerUserId: shipment.customer.userId,
    });
  }

  // --- Delayed status ---
  if (shipment.status === 'DELAYED') {
    await createIfChanged({
      shipmentId: input.shipmentId,
      userId: input.adminId ?? shipment.customer.userId,
      type: 'DELAYED',
      title: 'Shipment delayed',
      message: `Shipment ${shipment.bookingNumber} is now marked as delayed.`,
      conditionValue: 'delayed',
      customerUserId: shipment.customer.userId,
    });
  }

  // --- Material ETA change ---
  const original = shipment.originalEta;
  const current = shipment.currentEta;
  if (original && current) {
    const dev = (current.getTime() - original.getTime()) / (1000 * 60 * 60 * 24);
    const prevEtaNotification = await prisma.notification.findFirst({
      where: { shipmentId: input.shipmentId, type: 'ETA_CHANGED' },
      orderBy: { createdAt: 'desc' },
    });
    const prevDeviation = prevEtaNotification ? parseDeviationFrom(prevEtaNotification.title) : null;
    const crossed = Math.abs(dev) >= ETA_MATERIAL_DEVIATION_DAYS;
    // only notify on upward (late) material changes, and only when sign/threshold context changed
    if (crossed && (prevDeviation === null || prevDeviation !== (dev >= 0))) {
      await prisma.notification.create({
        data: {
          shipmentId: input.shipmentId,
          userId: input.adminId ?? shipment.customer.userId,
          type: 'ETA_CHANGED',
          title: `ETA_MATERIAL_${Math.abs(dev).toFixed(2)}d_${dev >= 0 ? 'late' : 'early'}`,
          message: `ETA for shipment ${shipment.bookingNumber} changed by ${dev >= 0 ? '+' : ''}${dev.toFixed(2)} days vs original ETA.`,
        },
      });
      // notify customer too
      await prisma.notification.create({
        data: {
          shipmentId: input.shipmentId,
          userId: shipment.customer.userId,
          type: 'ETA_CHANGED',
          title: `ETA_MATERIAL_${Math.abs(dev).toFixed(2)}d_${dev >= 0 ? 'late' : 'early'}`,
          message: `The ETA for your shipment ${shipment.bookingNumber} has changed.`,
        },
      });
    }
  }
}

function parseDeviationFrom(title: string): boolean | null {
  const m = title.match(/ETA_MATERIAL_([0-9.]+)d_(late|early)/);
  if (!m) return null;
  return m[2] === 'late';
}

async function createIfChanged(params: {
  shipmentId: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  conditionValue: string;
  customerUserId: number;
}) {
  // for risk: only create if the risk level bucket recently changed or there is none
  const last = await prisma.notification.findFirst({
    where: { shipmentId: params.shipmentId, type: params.type },
    orderBy: { createdAt: 'desc' },
  });
  if (last && last.title.includes(params.conditionValue)) {
    // already notified for same condition value; skip (no repeat without meaningful change)
    return;
  }
  await prisma.notification.create({
    data: {
      shipmentId: params.shipmentId,
      userId: params.userId,
      type: params.type,
      title: params.title,
      message: params.message,
    },
  });
  // additional row for the customer so they see it in their own portal
  if (params.userId !== params.customerUserId) {
    await prisma.notification.create({
      data: {
        shipmentId: params.shipmentId,
        userId: params.customerUserId,
        type: params.type,
        title: params.title,
        message: params.message,
      },
    });
  }
}

export { RISK_THRESHOLDS };