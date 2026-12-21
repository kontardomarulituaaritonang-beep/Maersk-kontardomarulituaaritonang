import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { buildPredictionInputs, runPrediction, localFallbackScore, computePredictedEta, AIPredictionError } from '@/lib/prediction';
import { deriveShipmentStatus } from '@/lib/types';

// Runs the (real) ML prediction for one or more shipments and stores results in
// the predictions + updates currentEta / status. PRD 12.2 & FR-04.
export async function POST(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  if (user.role !== 'ADMIN') {
    return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number) : [];
  if (!body.ids || ids.length === 0) {
    // allow predicting a single shipment id
    if (body.shipmentId) ids.push(Number(body.shipmentId));
    if (ids.length === 0) {
      return new Response(JSON.stringify({ error: 'shipment ids required' }), { status: 400 });
    }
  }

  try {
    const inputs = await buildPredictionInputs(ids);
    let aiPreds;
    let fallback = false;
    try {
      aiPreds = await runPrediction(inputs);
    } catch (e) {
      console.error('[predict] AI service error:', e instanceof Error ? e.message : e);
      // PRD NFR: on AI failure, fall back to last valid / local scoring, marked
      // clearly. Do not fabricate numbers as model output.
      fallback = true;
      aiPreds = {
        predictions: inputs.map((i) => {
          const s = localFallbackScore(i);
          return {
            shipment_id: i.id,
            delay_probability: s.delay_probability,
            risk_level: s.risk_level,
            predicted_delay_days: null,
            model_version: 'fallback-heuristic',
            features: ['fallback'],
            feature_importance: {} as Record<string, number>,
          };
        }),
      };
    }

    const modelVersion =
      fallback ? 'fallback-heuristic' : (aiPreds.predictions[0]?.model_version ?? process.env.AI_MODEL_VERSION ?? 'unknown');

    const results = [];
    for (const pred of aiPreds.predictions) {
      const shipment = await prisma.shipment.findUnique({
        where: { id: pred.shipment_id },
        include: { route: true },
      });
      if (!shipment) continue;

      // predicted ETA computed from reference (current which is original at first)
      const predictedEta = fallback
        ? shipment.currentEta ?? shipment.originalEta
        : computePredictedEta(shipment.currentEta ?? shipment.originalEta, pred.predicted_delay_days);

      const predictedAt = new Date();
      await prisma.prediction.create({
        data: {
          shipmentId: shipment.id,
          delayProbability: pred.delay_probability,
          riskLevel: pred.risk_level,
          predictedDelayDays: pred.predicted_delay_days,
          predictedEta,
          modelVersion,
          factored: JSON.stringify({ features: pred.features, importance: pred.feature_importance }),
          predictedAt,
        },
      });

      const status = deriveShipmentStatus({
        originalEta: shipment.originalEta,
        currentEta: predictedEta ?? shipment.currentEta,
        arrived: shipment.status === 'ARRIVED',
        delayProbability: pred.delay_probability,
      });

      await prisma.shipment.update({
        where: { id: shipment.id },
        data: { status, currentEta: predictedEta ?? shipment.currentEta },
      });

      results.push({
        shipment_id: pred.shipment_id,
        delay_probability: pred.delay_probability,
        risk_level: pred.risk_level,
        predicted_delay_days: pred.predicted_delay_days,
        predicted_eta: predictedEta,
        status,
        model_version: modelVersion,
        fallback,
        features: pred.features,
        feature_importance: pred.feature_importance,
      });
    }

    return new Response(
      JSON.stringify({ ok: true, fallback, model_version: modelVersion, predictions: results }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (e) {
    if (e instanceof AIPredictionError) {
      return new Response(JSON.stringify({ error: e.message }), { status: 503 });
    }
    const msg = e instanceof Error ? e.message : 'Prediction failed';
    return new Response(JSON.stringify({ error: msg }), { status: 500 });
  }
}