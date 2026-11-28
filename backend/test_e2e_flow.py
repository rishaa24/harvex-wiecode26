"""Automated end-to-end lifecycle verification for the HARVEX FastAPI backend."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.request
from uuid import uuid4

API_BASE = os.environ.get("HARVEX_API_BASE", "http://127.0.0.1:8000").rstrip("/")
BACKEND_DIR = Path(__file__).resolve().parent


def http_request(
    method: str,
    path: str,
    payload: dict | None = None,
) -> tuple[int, dict[str, str], bytes]:
    """Perform an HTTP request against API_BASE and return (status, headers, body)."""
    url = f"{API_BASE}{path}"
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, resp.read()
    except urllib.error.HTTPError as exc:
        body = exc.read()
        raise AssertionError(
            f"{method} {url} failed with HTTP {exc.code}: {body.decode('utf-8', errors='replace')}"
        ) from exc


def http_json(method: str, path: str, payload: dict | None = None) -> tuple[int, dict | list]:
    """Perform a JSON HTTP request and return (status_code, parsed_json)."""
    status_code, _headers, body = http_request(method, path, payload)
    return status_code, json.loads(body.decode("utf-8"))


def is_server_healthy() -> bool:
    """Return True if the target HARVEX server responds to /health."""
    try:
        status_code, data = http_json("GET", "/health")
        return status_code == 200 and isinstance(data, dict) and data.get("status") == "ok"
    except Exception:
        return False


def start_local_server() -> subprocess.Popen[str]:
    """Start uvicorn locally on 127.0.0.1:8000 when no server is running."""
    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        cwd=str(BACKEND_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    deadline = time.time() + 15.0
    while time.time() < deadline:
        if proc.poll() is not None:
            stdout, stderr = proc.communicate()
            raise RuntimeError(
                f"Failed to start HARVEX server (exit {proc.returncode}).\nSTDOUT:\n{stdout}\nSTDERR:\n{stderr}"
            )
        if is_server_healthy():
            return proc
        time.sleep(0.25)
    proc.terminate()
    raise RuntimeError("Timed out waiting for HARVEX server on http://127.0.0.1:8000/health")


def run_e2e_flow() -> None:
    """Execute the full HARVEX E2E verification suite."""
    suffix = uuid4().hex[:6].upper()
    print(f"[1/6] Checking backend health at {API_BASE}/health ...")
    status_code, health = http_json("GET", "/health")
    assert status_code == 200 and health.get("status") == "ok", f"Unexpected health: {health}"

    # 1. Create copra lot
    copra_code = f"HVX-E2E-COPRA-{suffix}"
    print(f"[2/6] Creating copra lot {copra_code} ...")
    code, copra_lot = http_json(
        "POST",
        "/api/lots",
        {
            "lot_code": copra_code,
            "crop": "copra",
            "weight_kg": 500.0,
            "metric_value": 5.5,
            "defect_pct": 1.0,
            "fm_pct": 0.3,
            "farmer_name": "Ankitha Test Farmer",
            "fpo_name": "Tiptur Copra FPO",
            "origin": "Tiptur",
        },
    )
    assert code == 201, f"Expected 201 for copra, got {code}"
    assert copra_lot["crop"] == "copra"
    assert copra_lot["grade"] == "GRADE_A", f"Expected GRADE_A, got {copra_lot}"
    assert copra_lot["triage_route"] == "POOLED_DISPATCH"
    assert len(copra_lot["chain_head_hash"]) == 64

    # 2. Create ragi lot
    ragi_code = f"HVX-E2E-RAGI-{suffix}"
    print(f"[3/6] Creating ragi lot {ragi_code} ...")
    code, ragi_lot = http_json(
        "POST",
        "/api/lots",
        {
            "lot_code": ragi_code,
            "crop": "ragi",
            "weight_kg": 400.0,
            "metric_value": 9.2,
            "defect_pct": 1.2,
            "fm_pct": 0.5,
            "farmer_name": "Mandya Grower",
            "fpo_name": "Mandya Millet FPO",
            "origin": "Mandya",
        },
    )
    assert code == 201, f"Expected 201 for ragi, got {code}"
    assert ragi_lot["crop"] == "ragi"
    assert ragi_lot["grade"] == "GRADE_A"
    assert ragi_lot["triage_route"] == "POOLED_DISPATCH"
    assert len(ragi_lot["chain_head_hash"]) == 64

    # 3. Create 41°C heatwave tomato lot
    tomato_code = f"HVX-E2E-TOMATO-{suffix}"
    print(f"[4/6] Creating 41°C heatwave tomato lot {tomato_code} ...")
    code, tomato_lot = http_json(
        "POST",
        "/api/lots",
        {
            "lot_code": tomato_code,
            "crop": "tomato",
            "weight_kg": 250.0,
            "metric_value": 8.0,
            "defect_pct": 1.5,
            "fm_pct": 0.2,
            "temp_c": 41.0,
            "humidity_pct": 65.0,
            "farmer_name": "Kolar Tomato Grower",
            "fpo_name": "Kolar Fresh FPO",
            "origin": "Kolar",
        },
    )
    assert code == 201, f"Expected 201 for tomato, got {code}"
    assert tomato_lot["crop"] == "tomato"
    assert tomato_lot["temp_c"] == 41.0
    assert tomato_lot["triage_route"] == "COLD_OR_LOCAL_TRIAGE", (
        f"Expected heatwave triage escalation to COLD_OR_LOCAL_TRIAGE, got {tomato_lot['triage_route']}"
    )
    assert tomato_lot["safe_hours"] < 96.0, (
        f"Expected heatwave shelf-life reduction below 96h, got {tomato_lot['safe_hours']}"
    )

    # 4. Submit out-of-tolerance handover and assert discrepancy_flagged == True
    print(f"[5/6] Submitting out-of-tolerance handover for {tomato_code} ...")
    code, handover_lot = http_json(
        "POST",
        "/api/handover",
        {
            "lot_code": tomato_code,
            "arrival_weight_kg": 225.0,
            "tolerance_pct": 2.0,
        },
    )
    assert code == 200, f"Expected 200 for handover, got {code}"
    assert handover_lot["discrepancy_flagged"] is True, (
        f"Expected discrepancy_flagged == True, got {handover_lot['discrepancy_flagged']}"
    )
    assert handover_lot["variance_pct"] == -10.0, (
        f"Expected variance_pct == -10.0, got {handover_lot['variance_pct']}"
    )

    # 5. Verify SHA-256 hash chain (valid == True, event_count == 2)
    print(f"[6/6] Verifying SHA-256 chain and QR PDF certificate for {tomato_code} ...")
    code, verify_resp = http_json("GET", f"/api/lots/{tomato_code}/verify")
    assert code == 200, f"Expected 200 for verify, got {code}"
    assert verify_resp["valid"] is True, f"Expected valid == True, got {verify_resp}"
    assert verify_resp["event_count"] == 2, (
        f"Expected event_count == 2, got {verify_resp['event_count']}"
    )
    assert verify_resp["head_hash"] == handover_lot["chain_head_hash"]

    # 6. Fetch QR PDF certificate and assert HTTP 200 with valid %PDF- bytes
    pdf_status, pdf_headers, pdf_bytes = http_request(
        "GET", f"/api/lots/{tomato_code}/certificate.pdf"
    )
    assert pdf_status == 200, f"Expected HTTP 200 for certificate.pdf, got {pdf_status}"
    assert pdf_headers.get("content-type", "").startswith("application/pdf"), (
        f"Unexpected content-type: {pdf_headers.get('content-type')}"
    )
    assert pdf_bytes.startswith(b"%PDF-"), "Certificate response does not start with %PDF- magic bytes"
    assert len(pdf_bytes) > 1000, f"PDF byte length unexpectedly small: {len(pdf_bytes)}"

    # Also validate demo seed endpoint and live SQLite DB tables inspector endpoint
    seed_code, seed_resp = http_json("POST", "/api/seed-demo")
    assert seed_code == 200 and seed_resp["total_lots"] >= 3

    db_code, db_resp = http_json("GET", "/api/db/tables")
    assert db_code == 200, f"Expected 200 for /api/db/tables, got {db_code}"
    assert isinstance(db_resp.get("lots"), list) and isinstance(db_resp.get("lot_events"), list)
    matching_lot = next((l for l in db_resp["lots"] if l["lot_code"] == tomato_code), None)
    assert matching_lot is not None, f"Lot {tomato_code} missing from /api/db/tables lots"
    for col in (
        "lot_code",
        "crop",
        "grade",
        "dispatch_weight_kg",
        "arrival_weight_kg",
        "variance_pct",
        "discrepancy_flagged",
        "chain_head_hash",
    ):
        assert col in matching_lot, f"Column '{col}' missing in /api/db/tables lot row"
    matching_events = [e for e in db_resp["lot_events"] if e["lot_code"] == tomato_code]
    assert len(matching_events) == 2, f"Expected 2 events for {tomato_code}, got {len(matching_events)}"
    for col in ("id", "lot_code", "event_type", "prev_hash", "event_hash"):
        assert col in matching_events[0], f"Column '{col}' missing in /api/db/tables event row"

    print(
        f"ALL HARVEX E2E CHECKS PASSED: copra={copra_code}, ragi={ragi_code}, "
        f"tomato_41c={tomato_code} (discrepancy_flagged=True, valid=True, event_count=2, pdf_bytes={len(pdf_bytes)})"
    )


def main() -> int:
    server_proc: subprocess.Popen[str] | None = None
    try:
        if not is_server_healthy():
            print(f"No server detected at {API_BASE}; starting temporary uvicorn instance ...")
            server_proc = start_local_server()
        run_e2e_flow()
        return 0
    finally:
        if server_proc is not None:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server_proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
