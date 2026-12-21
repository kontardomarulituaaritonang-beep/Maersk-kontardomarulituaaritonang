"""
FastAPI inference service for the Maersk delay prediction prototype.

Endpoints:
    GET  /                -> {"status":"ok","model_version":...}
    GET  /health          -> health check
    POST /predict         -> per-shipment delay prediction

Run:  python ai/api.py           (or: cd ai && uvicorn api:app --port 8001)
"""

import os

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List, Union

ROOT = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(ROOT, "models")

FEATURES = [
    "route_type",
    "distance_km",
    "remaining_distance_km",
    "origin_port_congestion",
    "destination_port_congestion",
    "progress_percent",
    "avg_speed_knots",
    "actual_duration_ratio",
    "route_changed_count",
    "schedule_change_count",
    "days_since_departure",
    "planned_duration_days",
]

RISK_LOW = 0.30
RISK_HIGH = 0.70

TOP_K_FEATURES = 3


class Shipment(BaseModel):
    id: Union[int, str] = 1
    route_type: str
    distance_km: float
    remaining_distance_km: float
    origin_port_congestion: float
    destination_port_congestion: float
    progress_percent: float
    avg_speed_knots: float
    actual_duration_ratio: float
    route_changed_count: int
    schedule_change_count: int
    days_since_departure: int
    planned_duration_days: int


class PredictRequest(BaseModel):
    shipments: List[Shipment]


class Prediction(BaseModel):
    shipment_id: Union[int, str]
    delay_probability: float
    risk_level: str
    predicted_delay_days: float
    model_version: str
    features: List[str]
    feature_importance: dict


class PredictResponse(BaseModel):
    predictions: List[Prediction]


def encode_route(route_type):
    return 1.0 if str(route_type).strip() == "Cape of Good Hope" else 0.0


def risk_level(prob):
    if prob < RISK_LOW:
        return "Low"
    if prob <= RISK_HIGH - 1e-9:
        return "Medium"
    return "High"


app = FastAPI(title="Maersk Delay Prediction", version="rf_cape_v1")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=400, content={"detail": str(exc.errors())})


classifier = None
regressor = None
model_version = "unknown"


@app.on_event("startup")
def load_models():
    global classifier, regressor, model_version
    clf_path = os.path.join(MODELS_DIR, "classifier.joblib")
    reg_path = os.path.join(MODELS_DIR, "regressor.joblib")
    ver_path = os.path.join(MODELS_DIR, "version.txt")

    missing = [p for p in (clf_path, reg_path) if not os.path.exists(p)]
    if missing:
        raise RuntimeError("Missing model files: %s. Run ai/train.py first." % missing)
    classifier = joblib.load(clf_path)
    regressor = joblib.load(reg_path)
    model_version = "rf_cape_v1"
    if os.path.exists(ver_path):
        with open(ver_path) as fh:
            model_version = fh.read().strip()
    print("Loaded models (version=%s)" % model_version)


@app.get("/")
def root():
    return {"status": "ok", "model_version": model_version}


@app.get("/health")
def health():
    ready = classifier is not None and regressor is not None
    if not ready:
        raise HTTPException(status_code=503, detail="Models not loaded")
    return {"status": "ok", "model_version": model_version}


@app.post("/predict", response_model=PredictResponse)
def predict(req: PredictRequest):
    if classifier is None or regressor is None:
        raise HTTPException(status_code=503, detail="Models not loaded / missing. Run ai/train.py first.")

    try:
        shipments = req.shipments
        if not shipments:
            raise HTTPException(status_code=400, detail="'shipments' list must not be empty")

        X = np.zeros((len(shipments), len(FEATURES)))
        for i, s in enumerate(shipments):
            X[i, 0] = encode_route(s.route_type)
            X[i, 1] = s.distance_km
            X[i, 2] = s.remaining_distance_km
            X[i, 3] = s.origin_port_congestion
            X[i, 4] = s.destination_port_congestion
            X[i, 5] = s.progress_percent
            X[i, 6] = s.avg_speed_knots
            X[i, 7] = s.actual_duration_ratio
            X[i, 8] = float(s.route_changed_count)
            X[i, 9] = float(s.schedule_change_count)
            X[i, 10] = float(s.days_since_departure)
            X[i, 11] = float(s.planned_duration_days)

        proba = classifier.predict_proba(X)[:, 1]
        if np.isnan(proba).any():
            proba = np.nan_to_num(proba, nan=0.5)
        delay = np.maximum(regressor.predict(X), 0.0)

        imp = getattr(classifier, "feature_importances_", None)
        if imp is not None:
            imp = np.asarray(imp, dtype=float).reshape(-1)
            order = np.argsort(-np.abs(imp))
            top_k = order[:TOP_K_FEATURES]
            features = [FEATURES[j] for j in top_k]
            feature_importance = {FEATURES[j]: round(float(imp[j]), 4) for j in top_k}
        else:
            features, feature_importance = [], {}

        predictions = []
        for i, s in enumerate(shipments):
            predictions.append(
                Prediction(
                    shipment_id=s.id,
                    delay_probability=round(float(proba[i]), 4),
                    risk_level=risk_level(proba[i]),
                    predicted_delay_days=round(float(delay[i]), 2),
                    model_version=model_version,
                    features=features,
                    feature_importance=feature_importance,
                )
            )
        return PredictResponse(predictions=predictions)

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid request payload: %s" % str(exc))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("api:app", host="0.0.0.0", port=8001, reload=False)