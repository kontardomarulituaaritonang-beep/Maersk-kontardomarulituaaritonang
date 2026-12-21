import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { riskLevelFromProbability } from '@/lib/types';

// FR-12 Model Evaluation: expose evaluation metadata + example prediction results.
export async function GET(req: NextRequest) {
  const user = getSessionUser(req);
  if (!user || user.role !== 'ADMIN') {
    return new Response(JSON.stringify({ error: 'Admin access required' }), { status: 403 });
  }

  // Model version + basic deployment info from env / AI.
  const modelVersion = process.env.AI_MODEL_VERSION || 'unknown';

  // Gather all stored predictions for example results.
  const predictions = await prisma.prediction.findMany({
    include: { shipment: { include: { container: true } } },
    orderBy: { predictedAt: 'desc' },
    take: 200,
  });

  const totalPredictions = predictions.length;
  let high = 0, medium = 0, low = 0, fallback = 0;
  for (const p of predictions) {
    if (p.riskLevel === 'High') high++;
    else if (p.riskLevel === 'Medium') medium++;
    else low++;
    if (p.modelVersion && p.modelVersion.includes('fallback')) fallback++;
  }

  const examples = predictions.slice(0, 10).map((p) => ({
    id: p.id,
    container: p.shipment.container.containerNumber,
    probability: p.delayProbability,
    risk: p.riskLevel,
    predicted_delay_days: p.predictedDelayDays,
    model_version: p.modelVersion,
    predicted_at: p.predictedAt,
  }));

  return new Response(
    JSON.stringify({
      model_version: modelVersion,
      total_predictions: totalPredictions,
      distribution: { high, medium, low },
      fallback_used: fallback,
      // Note: real classifier metrics (precision/recall/F1/confusion matrix) are
      // produced by the Python training script (ai/train.py). This API surfaces
      // runtime prediction history. See ai/train.py output for model metrics.
      note: 'Run ai/train.py to view classifier/regressor metrics (precision, recall, F1, AUC, MAE, RMSE) and confusion matrix.',
      examples,
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
}