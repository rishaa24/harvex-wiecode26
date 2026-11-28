from __future__ import annotations

import hashlib
import io
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import qrcode
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

BASE_DIR = Path(__file__).resolve().parent
RULES_PATH = BASE_DIR / "rules.json"
DB_PATH = Path(os.environ.get("HARVEX_DB_PATH", str(BASE_DIR / "harvex_local.db")))

app = FastAPI(title="HARVEX Triage & Traceability API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS lots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_code TEXT UNIQUE NOT NULL,
                crop TEXT NOT NULL,
                weight_kg REAL NOT NULL,
                metric_value REAL NOT NULL,
                defect_pct REAL NOT NULL,
                fm_pct REAL NOT NULL,
                temp_c REAL,
                humidity_pct REAL,
                farmer_name TEXT,
                fpo_name TEXT,
                origin TEXT,
                notes TEXT,
                grade TEXT NOT NULL,
                safe_hours REAL NOT NULL,
                triage_route TEXT NOT NULL,
                chain_head_hash TEXT NOT NULL,
                arrival_weight_kg REAL,
                tolerance_pct REAL,
                variance_pct REAL,
                discrepancy_flagged INTEGER NOT NULL DEFAULT 0,
                handover_at TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS lot_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lot_code TEXT NOT NULL,
                seq INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                prev_hash TEXT NOT NULL,
                event_hash TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(lot_code, seq)
            )
            """
        )
        conn.commit()


init_db()


def load_rules() -> dict[str, Any]:
    with RULES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def compute_event_hash(
    lot_code: str,
    seq: int,
    event_type: str,
    created_at: str,
    prev_hash: str,
    payload_json: str,
) -> str:
    raw = f"{lot_code}|{seq}|{event_type}|{created_at}|{prev_hash}|{payload_json}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def append_event(
    conn: sqlite3.Connection,
    lot_code: str,
    event_type: str,
    payload: dict[str, Any],
    created_at: str,
) -> str:
    last = conn.execute(
        "SELECT seq, event_hash FROM lot_events WHERE lot_code = ? ORDER BY seq DESC LIMIT 1",
        (lot_code,),
    ).fetchone()
    if last is None:
        seq = 1
        prev_hash = f"GENESIS_{lot_code}"
    else:
        seq = int(last["seq"]) + 1
        prev_hash = str(last["event_hash"])

    payload_json = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    event_hash = compute_event_hash(
        lot_code=lot_code,
        seq=seq,
        event_type=event_type,
        created_at=created_at,
        prev_hash=prev_hash,
        payload_json=payload_json,
    )
    conn.execute(
        """
        INSERT INTO lot_events (lot_code, seq, event_type, payload_json, prev_hash, event_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (lot_code, seq, event_type, payload_json, prev_hash, event_hash, created_at),
    )
    return event_hash


def evaluate_lot(
    crop: str,
    metric_value: float,
    defect_pct: float,
    fm_pct: float,
    temp_c: Optional[float],
    humidity_pct: Optional[float],
) -> tuple[str, float, str]:
    rules = load_rules()
    crops = rules.get("crops", {})
    crop_key = crop.strip().lower()
    if crop_key not in crops:
        supported = ", ".join(sorted(crops.keys()))
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported crop '{crop}'. Supported crops: {supported}",
        )

    cfg = crops[crop_key]
    mode = cfg["mode"]
    base_shelf = float(cfg["base_shelf_hours"])

    matched_tier = cfg["default_tier"]
    for tier in cfg["grades"]:
        if mode == "moisture":
            cond_metric = metric_value <= float(tier["max_moisture_pct"])
        elif mode == "firmness_perishable":
            cond_metric = metric_value >= float(tier["min_firmness"])
        else:
            raise HTTPException(status_code=500, detail=f"Unknown rule mode: {mode}")

        if (
            cond_metric
            and defect_pct <= float(tier["max_defect_pct"])
            and fm_pct <= float(tier["max_fm_pct"])
        ):
            matched_tier = tier
            break

    grade = str(matched_tier["grade"])
    triage_route = str(matched_tier["triage_route"])
    safe_hours = base_shelf * float(matched_tier["shelf_multiplier"])

    if mode == "firmness_perishable" and "heatwave_triage" in cfg:
        hw = cfg["heatwave_triage"]
        if temp_c is not None and temp_c > float(hw["temp_c_threshold"]):
            excess = temp_c - float(hw["temp_c_threshold"])
            heat_mult = max(
                float(hw["min_heat_multiplier"]),
                1.0 - excess * float(hw["temp_penalty_per_deg_c"]),
            )
            safe_hours *= heat_mult
        if humidity_pct is not None and humidity_pct > float(hw["humidity_pct_threshold"]):
            safe_hours *= float(hw["humidity_penalty_factor"])
        if (
            temp_c is not None
            and temp_c >= float(hw["force_cold_or_local_temp_c"])
            and triage_route == "POOLED_DISPATCH"
        ):
            triage_route = "COLD_OR_LOCAL_TRIAGE"

    return grade, round(safe_hours, 2), triage_route


def row_to_lot_dict(row: sqlite3.Row) -> dict[str, Any]:
    data = dict(row)
    data["dispatch_weight_kg"] = data["weight_kg"]
    data["discrepancy_flagged"] = bool(data["discrepancy_flagged"])
    return data


class LotCreate(BaseModel):
    lot_code: Optional[str] = Field(default=None, description="Optional unique lot code")
    crop: str = Field(..., description="copra, ragi, or tomato")
    weight_kg: float = Field(..., gt=0)
    metric_value: float = Field(..., ge=0, description="Moisture % (copra/ragi) or firmness 1-10 (tomato)")
    defect_pct: float = Field(default=0.0, ge=0, le=100)
    fm_pct: float = Field(default=0.0, ge=0, le=100)
    temp_c: Optional[float] = None
    humidity_pct: Optional[float] = Field(default=None, ge=0, le=100)
    farmer_name: Optional[str] = None
    fpo_name: Optional[str] = None
    origin: Optional[str] = None
    notes: Optional[str] = None


class HandoverCreate(BaseModel):
    lot_code: str
    arrival_weight_kg: float = Field(..., gt=0)
    tolerance_pct: float = Field(default=2.0, ge=0)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _create_lot_record(conn: sqlite3.Connection, payload: LotCreate) -> dict[str, Any]:
    """Evaluate a lot, append its LOT_INTAKE event, and insert it into SQLite."""
    crop_norm = payload.crop.strip().lower()
    grade, safe_hours, triage_route = evaluate_lot(
        crop=crop_norm,
        metric_value=payload.metric_value,
        defect_pct=payload.defect_pct,
        fm_pct=payload.fm_pct,
        temp_c=payload.temp_c,
        humidity_pct=payload.humidity_pct,
    )

    lot_code = (
        payload.lot_code.strip()
        if payload.lot_code and payload.lot_code.strip()
        else f"HVX-{crop_norm.upper()}-{uuid.uuid4().hex[:6].upper()}"
    )
    created_at = utc_now_iso()

    existing = conn.execute(
        "SELECT * FROM lots WHERE lot_code = ?", (lot_code,)
    ).fetchone()
    if existing is not None:
        data = row_to_lot_dict(existing)
        data["duplicate"] = True
        return data

    event_payload = {
        "crop": crop_norm,
        "weight_kg": payload.weight_kg,
        "metric_value": payload.metric_value,
        "defect_pct": payload.defect_pct,
        "fm_pct": payload.fm_pct,
        "temp_c": payload.temp_c,
        "humidity_pct": payload.humidity_pct,
        "grade": grade,
        "safe_hours": safe_hours,
        "triage_route": triage_route,
    }
    head_hash = append_event(
        conn=conn,
        lot_code=lot_code,
        event_type="LOT_INTAKE",
        payload=event_payload,
        created_at=created_at,
    )
    conn.execute(
        """
        INSERT INTO lots (
            lot_code, crop, weight_kg, metric_value, defect_pct, fm_pct,
            temp_c, humidity_pct, farmer_name, fpo_name, origin, notes,
            grade, safe_hours, triage_route, chain_head_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            lot_code,
            crop_norm,
            payload.weight_kg,
            payload.metric_value,
            payload.defect_pct,
            payload.fm_pct,
            payload.temp_c,
            payload.humidity_pct,
            payload.farmer_name,
            payload.fpo_name,
            payload.origin,
            payload.notes,
            grade,
            safe_hours,
            triage_route,
            head_hash,
            created_at,
        ),
    )
    row = conn.execute(
        "SELECT * FROM lots WHERE lot_code = ?", (lot_code,)
    ).fetchone()
    return row_to_lot_dict(row)


def _apply_handover_record(
    conn: sqlite3.Connection, payload: HandoverCreate
) -> dict[str, Any]:
    """Record receiver handover, update discrepancy fields, and extend the hash chain."""
    handover_at = utc_now_iso()
    lot = conn.execute(
        "SELECT * FROM lots WHERE lot_code = ?", (payload.lot_code,)
    ).fetchone()
    if lot is None:
        raise HTTPException(
            status_code=404, detail=f"Lot '{payload.lot_code}' not found"
        )
    if lot["arrival_weight_kg"] is not None:
        raise HTTPException(
            status_code=409,
            detail="Handover already recorded for this lot. Duplicate handover blocked.",
        )

    dispatch_weight = float(lot["weight_kg"])
    variance_pct = round(
        ((payload.arrival_weight_kg - dispatch_weight) / dispatch_weight) * 100.0,
        2,
    )
    discrepancy_flagged = abs(variance_pct) > payload.tolerance_pct

    event_payload = {
        "dispatch_weight_kg": dispatch_weight,
        "arrival_weight_kg": payload.arrival_weight_kg,
        "tolerance_pct": payload.tolerance_pct,
        "variance_pct": variance_pct,
        "discrepancy_flagged": discrepancy_flagged,
    }
    new_head_hash = append_event(
        conn=conn,
        lot_code=payload.lot_code,
        event_type="RECEIVER_HANDOVER",
        payload=event_payload,
        created_at=handover_at,
    )
    conn.execute(
        """
        UPDATE lots
        SET arrival_weight_kg = ?,
            tolerance_pct = ?,
            variance_pct = ?,
            discrepancy_flagged = ?,
            handover_at = ?,
            chain_head_hash = ?
        WHERE lot_code = ?
        """,
        (
            payload.arrival_weight_kg,
            payload.tolerance_pct,
            variance_pct,
            1 if discrepancy_flagged else 0,
            handover_at,
            new_head_hash,
            payload.lot_code,
        ),
    )
    updated = conn.execute(
        "SELECT * FROM lots WHERE lot_code = ?", (payload.lot_code,)
    ).fetchone()
    return row_to_lot_dict(updated)


@app.post("/api/lots", status_code=201)
def create_lot(payload: LotCreate) -> dict[str, Any]:
    with get_conn() as conn:
        lot = _create_lot_record(conn, payload)
        conn.commit()
    return lot


@app.get("/api/lots")
def list_lots() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM lots ORDER BY id DESC").fetchall()
    return [row_to_lot_dict(r) for r in rows]


@app.get("/api/lots/{lot_code}")
def get_lot(lot_code: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM lots WHERE lot_code = ?", (lot_code,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_code}' not found")
    return row_to_lot_dict(row)


@app.post("/api/handover")
def record_handover(payload: HandoverCreate) -> dict[str, Any]:
    with get_conn() as conn:
        updated = _apply_handover_record(conn, payload)
        conn.commit()
    return updated


DEMO_LOTS: list[LotCreate] = [
    LotCreate(
        lot_code="LOT-COPRA-101",
        crop="copra",
        weight_kg=500.0,
        metric_value=5.6,
        defect_pct=1.0,
        fm_pct=0.5,
        temp_c=29.0,
        humidity_pct=65.0,
    ),
    LotCreate(
        lot_code="LOT-RAGI-102",
        crop="ragi",
        weight_kg=350.0,
        metric_value=13.4,
        defect_pct=2.5,
        fm_pct=1.0,
        temp_c=31.0,
        humidity_pct=70.0,
    ),
    LotCreate(
        lot_code="LOT-TOM-103",
        crop="tomato",
        weight_kg=250.0,
        metric_value=7.5,
        defect_pct=1.5,
        fm_pct=0.2,
        temp_c=41.0,
        humidity_pct=78.0,
    ),
]


@app.post("/api/seed-demo")
def seed_demo() -> dict[str, Any]:
    """Idempotently seed the three demo lots and apply the demo handover on LOT-COPRA-101."""
    seeded: list[str] = []
    existing: list[str] = []
    lots: list[dict[str, Any]] = []

    with get_conn() as conn:
        for demo_lot in DEMO_LOTS:
            lot_code = demo_lot.lot_code
            assert lot_code is not None
            row = conn.execute(
                "SELECT * FROM lots WHERE lot_code = ?", (lot_code,)
            ).fetchone()
            if row is None:
                lot_dict = _create_lot_record(conn, demo_lot)
                seeded.append(lot_code)
            else:
                lot_dict = row_to_lot_dict(row)
                existing.append(lot_code)

            if lot_code == "LOT-COPRA-101" and lot_dict["handover_at"] is None:
                lot_dict = _apply_handover_record(
                    conn,
                    HandoverCreate(
                        lot_code="LOT-COPRA-101",
                        arrival_weight_kg=480.0,
                        tolerance_pct=2.0,
                    ),
                )

            lots.append(lot_dict)
        conn.commit()
        total_lots = conn.execute("SELECT COUNT(*) FROM lots").fetchone()[0]

    return {
        "seeded": seeded,
        "existing": existing,
        "seeded_count": len(seeded),
        "seeded_lot_codes": seeded,
        "total_lots": total_lots,
        "lots": lots,
    }


@app.get("/api/db/tables")
def get_db_tables() -> dict[str, list[dict[str, Any]]]:
    """Return live rows from SQLite tables (lots and lot_events) for audit inspection."""
    with get_conn() as conn:
        lot_rows = conn.execute("SELECT * FROM lots ORDER BY id DESC").fetchall()
        event_rows = conn.execute(
            "SELECT id, lot_code, seq, event_type, prev_hash, event_hash, payload_json, created_at FROM lot_events ORDER BY id ASC"
        ).fetchall()

    lots: list[dict[str, Any]] = []
    for row in lot_rows:
        item = row_to_lot_dict(row)
        item["dispatch_weight_kg"] = float(item["weight_kg"])
        lots.append(item)

    return {
        "lots": lots,
        "lot_events": [dict(row) for row in event_rows],
    }


@app.get("/api/lots/{lot_code}/verify")
def verify_lot_chain(lot_code: str) -> dict[str, Any]:
    with get_conn() as conn:
        lot = conn.execute(
            "SELECT chain_head_hash FROM lots WHERE lot_code = ?", (lot_code,)
        ).fetchone()
        if lot is None:
            raise HTTPException(status_code=404, detail=f"Lot '{lot_code}' not found")

        events = conn.execute(
            "SELECT * FROM lot_events WHERE lot_code = ? ORDER BY seq ASC",
            (lot_code,),
        ).fetchall()

    if not events:
        return {
            "lot_code": lot_code,
            "valid": False,
            "event_count": 0,
            "head_hash": None,
        }

    expected_prev = f"GENESIS_{lot_code}"
    valid = True
    head_hash = ""

    for ev in events:
        if ev["prev_hash"] != expected_prev:
            valid = False
            break
        recomputed = compute_event_hash(
            lot_code=ev["lot_code"],
            seq=int(ev["seq"]),
            event_type=ev["event_type"],
            created_at=ev["created_at"],
            prev_hash=ev["prev_hash"],
            payload_json=ev["payload_json"],
        )
        if recomputed != ev["event_hash"]:
            valid = False
            break
        expected_prev = ev["event_hash"]
        head_hash = ev["event_hash"]

    if head_hash != lot["chain_head_hash"]:
        valid = False

    return {
        "lot_code": lot_code,
        "valid": valid,
        "event_count": len(events),
        "head_hash": head_hash,
    }


def format_triage_guidance(triage_route: str, safe_hours: float) -> str:
    """Return farmer-friendly triage guidance for a route and shelf-life window."""
    hrs = int(round(float(safe_hours)))
    mapping = {
        "COLD_OR_LOCAL_TRIAGE": f"Priority Cold / Local Sale ({hrs} hrs)",
        "POOLED_DISPATCH": f"Pooled FPO Dispatch ({hrs} hrs)",
        "LOCAL_MANDI": f"Immediate Local Mandi Sale ({hrs} hrs)",
    }
    return mapping.get(triage_route, str(triage_route).replace("_", " "))


@app.get("/api/lots/{lot_code}/certificate.pdf")
def get_lot_certificate(lot_code: str) -> StreamingResponse:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM lots WHERE lot_code = ?", (lot_code,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Lot '{lot_code}' not found")
        latest_event = conn.execute(
            "SELECT * FROM lot_events WHERE lot_code = ? ORDER BY seq DESC LIMIT 1",
            (lot_code,),
        ).fetchone()

    lot = row_to_lot_dict(row)
    chain_head_hash = (
        str(latest_event["event_hash"])
        if latest_event is not None
        else str(lot["chain_head_hash"])
    )
    grade_label = str(lot["grade"]).replace("GRADE_", "Grade ")
    triage_guidance = format_triage_guidance(
        str(lot["triage_route"]), float(lot["safe_hours"])
    )

    if lot["arrival_weight_kg"] is not None:
        tol = lot["tolerance_pct"] if lot["tolerance_pct"] is not None else 2.0
        handover_status = (
            "DISCREPANCY FLAGGED"
            if lot["discrepancy_flagged"]
            else f"VERIFIED WITHIN {tol}% TOLERANCE"
        )
        arrival_line = f"Arrival: {lot['arrival_weight_kg']} kg"
        variance_line = f"Variance: {lot['variance_pct']}%"
    else:
        handover_status = "PENDING HANDOVER"
        arrival_line = "Arrival: Pending Handover"
        variance_line = "Variance: N/A"

    qr_payload = "\n".join(
        [
            f"HARVEX Lot: {lot['lot_code']}",
            f"Crop: {str(lot['crop']).upper()} | {grade_label}",
            f"Guidance: {triage_guidance}",
            f"Dispatch: {lot['weight_kg']} kg | {arrival_line}",
            f"{variance_line} | Status: {handover_status}",
            f"Chain Head: {chain_head_hash}",
        ]
    )
    qr_img = qrcode.make(qr_payload)
    qr_buf = io.BytesIO()
    qr_img.save(qr_buf, format="PNG")
    qr_buf.seek(0)

    pdf_buf = io.BytesIO()
    c = canvas.Canvas(pdf_buf, pagesize=A4)
    width, height = A4

    y = height - 60
    c.setFont("Helvetica-Bold", 18)
    c.drawString(50, y, "HARVEX Lot Quality & Traceability Certificate")
    y -= 28

    c.setFont("Helvetica", 10)
    c.drawString(50, y, f"Generated At (UTC): {utc_now_iso()}")
    y -= 24

    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "Lot Details")
    y -= 18

    c.setFont("Helvetica", 10)
    details = [
        ("Lot Code", lot["lot_code"]),
        ("Crop", str(lot["crop"]).upper()),
        ("Dispatch Weight (kg)", f"{lot['weight_kg']}"),
        ("Metric Value", f"{lot['metric_value']}"),
        ("Defect %", f"{lot['defect_pct']}%"),
        ("Foreign Matter %", f"{lot['fm_pct']}%"),
        ("Grade", grade_label),
        ("Safe Shelf Life (hours)", f"{lot['safe_hours']}"),
        (
            "Triage Action",
            f"{triage_guidance} (Safe Window: {lot['safe_hours']} hrs)",
        ),
        ("Created At (UTC)", lot["created_at"]),
    ]
    if lot.get("farmer_name"):
        details.append(("Farmer", lot["farmer_name"]))
    if lot.get("fpo_name"):
        details.append(("FPO", lot["fpo_name"]))
    if lot.get("origin"):
        details.append(("Origin", lot["origin"]))

    for label, val in details:
        c.drawString(60, y, f"{label}: {val}")
        y -= 15

    y -= 10
    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "Arrival Reconciliation")
    y -= 18
    c.setFont("Helvetica", 10)
    if lot["arrival_weight_kg"] is not None:
        c.drawString(60, y, f"Arrival Weight (kg): {lot['arrival_weight_kg']}")
        y -= 15
        c.drawString(60, y, f"Tolerance (%): {lot['tolerance_pct']}%")
        y -= 15
        c.drawString(60, y, f"Variance (%): {lot['variance_pct']}%")
        y -= 15
        c.drawString(60, y, f"Discrepancy Flagged: {lot['discrepancy_flagged']}")
        y -= 15
        c.drawString(60, y, f"Handover At (UTC): {lot['handover_at']}")
        y -= 15
    else:
        c.drawString(60, y, "Pending receiver handover.")
        y -= 15

    y -= 14
    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "Cryptographic Chain Head")
    y -= 18
    c.setFont("Courier", 8.5)
    c.drawString(60, y, chain_head_hash)

    qr_reader = ImageReader(qr_buf)
    c.drawImage(qr_reader, width - 190, height - 240, width=130, height=130)

    c.showPage()
    c.save()
    pdf_buf.seek(0)

    headers = {
        "Content-Disposition": f'inline; filename="{lot_code}_certificate.pdf"'
    }
    return StreamingResponse(pdf_buf, media_type="application/pdf", headers=headers)
