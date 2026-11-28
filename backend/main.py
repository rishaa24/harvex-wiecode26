from datetime import datetime, timezone
from typing import List, Optional

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

TOLERANCE_THRESHOLD_PCT = 3.0

app = FastAPI(title="Harvex API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Lot(BaseModel):
    lot_code: str
    crop: str
    weight_kg: float = Field(..., gt=0)
    grade: str
    triage_route: str
    origin: Optional[str] = None
    status: str = "awaiting_handover"


class LotCreateRequest(BaseModel):
    lot_code: Optional[str] = None
    crop: str = Field(..., min_length=1)
    weight_kg: float = Field(..., gt=0)
    grade: str = Field(..., min_length=1)
    triage_route: str = Field(..., min_length=1)
    origin: Optional[str] = None


class HandoverRequest(BaseModel):
    lot_code: str = Field(..., min_length=1)
    arrival_weight_kg: float = Field(..., ge=0)
    notes: Optional[str] = ""


class HandoverResponse(BaseModel):
    status: str
    lot_code: str
    intake_weight_kg: float
    arrival_weight_kg: float
    variance_pct: float
    discrepancy_flagged: bool
    discrepancy_note: str


LOTS_DB: dict[str, dict] = {
    "LOT-2026-TOM-001": {
        "lot_code": "LOT-2026-TOM-001",
        "crop": "Roma Tomatoes",
        "weight_kg": 250.0,
        "grade": "A",
        "triage_route": "Cold Chain -> Fresh Market Hub",
        "origin": "Nashik FPO Cluster 4",
        "status": "awaiting_handover",
    },
    "LOT-2026-POT-002": {
        "lot_code": "LOT-2026-POT-002",
        "crop": "Russet Potatoes",
        "weight_kg": 500.0,
        "grade": "B",
        "triage_route": "Ambient -> Regional Processing",
        "origin": "Agra Cooperative Shed 2",
        "status": "awaiting_handover",
    },
    "LOT-2026-MNG-003": {
        "lot_code": "LOT-2026-MNG-003",
        "crop": "Alphonso Mangoes",
        "weight_kg": 120.0,
        "grade": "A+",
        "triage_route": "Ripening Chamber -> Export Bay",
        "origin": "Ratnagiri Orchard Lot 9",
        "status": "awaiting_handover",
    },
}

HANDOVER_LOGS: list[dict] = []


def _find_lot(raw_lot_code: str) -> Optional[dict]:
    code = raw_lot_code.strip()
    if code in LOTS_DB:
        return LOTS_DB[code]
    upper_code = code.upper()
    for key, lot in LOTS_DB.items():
        if key.upper() == upper_code:
            return lot
    return None


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": "Harvex Backend"}


@app.get("/api/lots", response_model=List[Lot])
def list_lots():
    return list(LOTS_DB.values())


@app.post("/api/lots", response_model=Lot, status_code=status.HTTP_201_CREATED)
def create_lot(payload: LotCreateRequest):
    if payload.lot_code and payload.lot_code.strip():
        lot_code = payload.lot_code.strip().upper()
    else:
        crop_prefix = "".join(ch for ch in payload.crop.upper() if ch.isalpha())[:3] or "LOT"
        lot_code = f"LOT-2026-{crop_prefix}-{len(LOTS_DB) + 1:03d}"

    if _find_lot(lot_code) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Lot '{lot_code}' already exists.",
        )

    new_lot = {
        "lot_code": lot_code,
        "crop": payload.crop.strip(),
        "weight_kg": round(payload.weight_kg, 2),
        "grade": payload.grade.strip(),
        "triage_route": payload.triage_route.strip(),
        "origin": payload.origin.strip() if payload.origin else None,
        "status": "awaiting_handover",
    }
    LOTS_DB[lot_code] = new_lot
    return new_lot


@app.post("/api/handover", response_model=HandoverResponse)
def record_handover(payload: HandoverRequest):
    lot = _find_lot(payload.lot_code)
    if lot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lot '{payload.lot_code.strip()}' not found in Harvex registry.",
        )

    intake_weight_kg = float(lot["weight_kg"])
    arrival_weight_kg = round(float(payload.arrival_weight_kg), 2)

    if intake_weight_kg <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Lot '{lot['lot_code']}' has invalid intake weight.",
        )

    variance_pct = round(abs(arrival_weight_kg - intake_weight_kg) / intake_weight_kg * 100, 2)
    discrepancy_flagged = variance_pct > TOLERANCE_THRESHOLD_PCT
    delta_kg = round(arrival_weight_kg - intake_weight_kg, 2)

    if discrepancy_flagged:
        direction = "under" if delta_kg < 0 else "over"
        handover_status = "discrepancy_flagged"
        discrepancy_note = (
            f"Weight variance of {variance_pct:.2f}% ({abs(delta_kg):.2f} kg {direction} "
            f"intake weight) exceeds the {TOLERANCE_THRESHOLD_PCT:.1f}% tolerance threshold."
        )
    else:
        handover_status = "verified"
        discrepancy_note = (
            f"Weight variance of {variance_pct:.2f}% is within the "
            f"{TOLERANCE_THRESHOLD_PCT:.1f}% tolerance threshold."
        )

    lot["status"] = handover_status

    response_payload = {
        "status": handover_status,
        "lot_code": lot["lot_code"],
        "intake_weight_kg": intake_weight_kg,
        "arrival_weight_kg": arrival_weight_kg,
        "variance_pct": variance_pct,
        "discrepancy_flagged": discrepancy_flagged,
        "discrepancy_note": discrepancy_note,
    }

    HANDOVER_LOGS.append(
        {
            **response_payload,
            "notes": (payload.notes or "").strip(),
            "recorded_at": datetime.now(timezone.utc).isoformat(),
        }
    )

    return response_payload


@app.get("/api/handovers")
def list_handovers():
    return list(reversed(HANDOVER_LOGS))
