"""
Generate a realistic simulated shipment dataset for the Maersk delay prediction
prototype (PRD section 9).

Standalone script: uses only the Python standard library (random, math, csv) so
it runs anywhere. Deterministic with a fixed random seed plus controlled noise.

Usage:
    python data/generate_dataset.py [N]

Output:
    data/dataset.csv  (header row + N records)
"""

import csv
import math
import os
import random
import sys

SEED = 42

# Route reference distances (km) used to ground the simulation plausibly.
ROUTE_REF_DISTANCE_KM = {
    "Suez": 15000.0,
    "Cape of Good Hope": 22000.0,
}

# Base arrival-day ratio (actual/planned) per route before modifiers.
# Values below 1.0 center the label near zero so a substantial share of
# shipments end up on-time/early (~45-55%).
BASE_DURATION_RATIO = {
    "Suez": 0.56,
    "Cape of Good Hope": 0.64,  # longer/weather-prone route adds delay on average
}

COLUMNS = [
    "id",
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
    "delay_days",
    "actual_arrived_flag",
    "departure_date",
]


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def generate_row(row_id, rng):
    # --- Route & schedule facts (ground truth "plan") ----------------------
    route = rng.choice(["Suez", "Cape of Good Hope"])
    reference_km = ROUTE_REF_DISTANCE_KM[route]
    noise_km = rng.gauss(0.0, 1800.0)
    distance_km = round(clamp(reference_km + noise_km, 8000.0, 28000.0), 1)

    planned_duration_days = round(clamp(distance_km / (rng.uniform(13.0, 20.0) * 24.0), 12.0, 60.0), 1)

    # Departure date in the recent past (2026 year for the prototype).
    # Dates carry a temporal ordering so training can do a real time-based
    # train/test split (earlier departures appear first in the dataset).
    day_of_year = 1 + (row_id * 29) % 300  # spreads departures across ~10 months
    mon = 1 + (day_of_year - 1) // 28
    day = 1 + ((day_of_year - 1) % 28)
    departure_date = "2026-%02d-%02d" % (mon, day)

    # --- Prediction-time "now" state ---------------------------------------
    progress_percent = rng.uniform(0.05, 0.98)
    remaining_distance_km = round(distance_km * (1.0 - progress_percent), 1)
    days_since_departure = round(planned_duration_days * progress_percent + rng.gauss(0.0, 1.5), 1)
    days_since_departure = round(clamp(days_since_departure, 1.0, planned_duration_days * 1.8), 1)

    origin_congestion = round(rng.uniform(0.0, 1.0), 3)
    destination_congestion = round(rng.uniform(0.0, 1.0), 3)

    avg_speed = round(clamp(rng.gauss(17.0 if route == "Suez" else 14.5, 3.5), 6.0, 26.0), 1)

    route_changed_count = rng.choice([0, 0, 0, 1, 1, 2, 3])
    schedule_change_count = rng.choice([0, 0, 1, 1, 1, 2, 2, 3, 4])

    # --- Build the LABEL (delay_days) from interacting factors + noise -----
    # Delay base comes from how far the *actual* duration ratio drifts above 1.
    # We synthesize the actual_duration_ratio here as an observable that itself
    # is influenced by the same latent congestion/schedule factors.
    base_ratio = BASE_DURATION_RATIO[route]
    latent_pressure = (
        destination_congestion * 0.55
        + origin_congestion * 0.15
        + min(route_changed_count, 3) * 0.10
        - progress_percent * 0.12
    )
    actual_duration_ratio = round(clamp(base_ratio + latent_pressure + rng.gauss(0.0, 0.18), 0.5, 3.0), 3)

    # Expected shift in days depends on planned duration and the ratio.
    raw_delay = (actual_duration_ratio - 1.0) * planned_duration_days

    # Additional interacting factors:
    #   - Cape route structural penalty
    #   - destination congestion surge
    #   - accumulated schedule re-churning
    structure_boost = 0.7 if route == "Cape of Good Hope" else 0.0
    congestion_boost = destination_congestion * 1.4
    churn_boost = schedule_change_count * 0.45

    delay_days = raw_delay + structure_boost + congestion_boost + churn_boost + rng.gauss(0.0, 1.2)
    delay_days = round(clamp(delay_days, -8.0, 40.0), 2)

    actual_arrived_flag = 1 if days_since_departure >= planned_duration_days * 0.85 else 0

    return [
        row_id,
        route,
        distance_km,
        remaining_distance_km,
        origin_congestion,
        destination_congestion,
        round(progress_percent, 3),
        avg_speed,
        actual_duration_ratio,
        route_changed_count,
        schedule_change_count,
        days_since_departure,
        planned_duration_days,
        delay_days,
        actual_arrived_flag,
        departure_date,
    ]


def main():
    n = 8000
    if len(sys.argv) > 1:
        try:
            n = int(sys.argv[1])
        except ValueError:
            print("Ignoring invalid N=%r, using default 8000" % sys.argv[1])

    rng = random.Random(SEED)

    # An "index" concept wasn't a dedicated column; we add departure ordering
    # determinism via departure_date for the temporal split in training.
    records = [generate_row(i, rng) for i in range(1, n + 1)]

    data_dir = os.path.dirname(os.path.abspath(__file__))
    out_path = os.path.join(data_dir, "dataset.csv")
    with open(out_path, "w", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(COLUMNS)
        writer.writerows(records)

    # --- Report distribution -----------------------------------------------
    ontime = sum(1 for r in records if r[COLUMNS.index("delay_days")] <= 0.0)
    late = n - ontime
    late_gt1 = sum(1 for r in records if r[COLUMNS.index("delay_days")] > 1.0)
    print("Dataset written to %s" % out_path)
    print("Rows: %d" % n)
    print("On-time / early (delay_days <= 0): %d (%.1f%%)" % (ontime, 100.0 * ontime / n))
    print("Late (delay_days > 0):            %d (%.1f%%)" % (late, 100.0 * late / n))
    print("Classifier-late (> 1.0 day):      %d (%.1f%%)" % (late_gt1, 100.0 * late_gt1 / n))


if __name__ == "__main__":
    main()