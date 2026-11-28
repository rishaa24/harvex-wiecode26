import React, { useCallback, useEffect, useMemo, useState } from "react";
import LocalDbInspector from "./LocalDbInspector";
import "./ChainVerifyPanel.css";

const DEFAULT_API_BASE = "http://localhost:8000";

function truncateHash(hash, prefixLen = 10, suffixLen = 8) {
  if (!hash || typeof hash !== "string") return "—";
  if (hash.length <= prefixLen + suffixLen + 3) return hash;
  return `${hash.slice(0, prefixLen)}…${hash.slice(-suffixLen)}`;
}

function formatTriageRoute(route) {
  if (!route) return "—";
  return route.replaceAll("_", " ");
}

function getDiscrepancyBadge(lot) {
  if (lot.discrepancy_flagged) {
    return {
      label: "DISCREPANCY FLAGGED",
      className: "hv-badge hv-badge-danger",
    };
  }
  if (lot.arrival_weight_kg !== null && lot.arrival_weight_kg !== undefined) {
    return {
      label: "RECONCILED OK",
      className: "hv-badge hv-badge-ok",
    };
  }
  return {
    label: "NO DISCREPANCY",
    className: "hv-badge hv-badge-muted",
  };
}

export default function ChainVerifyPanel({ apiBase = DEFAULT_API_BASE, refreshKey = 0 }) {
  const baseUrl = apiBase.replace(/\/+$/, "");

  const [lots, setLots] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLotCode, setSelectedLotCode] = useState(null);
  const [loadingLots, setLoadingLots] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [localRefreshTick, setLocalRefreshTick] = useState(0);

  const fetchLots = useCallback(
    async (preferredLotCode = null) => {
      setLoadingLots(true);
      setErrorMessage("");
      try {
        const res = await fetch(`${baseUrl}/api/lots`);
        if (!res.ok) {
          throw new Error(`Failed to load lots (HTTP ${res.status})`);
        }
        const data = await res.json();
        const items = Array.isArray(data) ? data : [];
        setLots(items);
        setLocalRefreshTick((prev) => prev + 1);

        if (items.length === 0) {
          setSelectedLotCode(null);
          setVerifyResult(null);
          return;
        }

        const targetCode = preferredLotCode || selectedLotCode;
        const exists = items.some((item) => item.lot_code === targetCode);
        setSelectedLotCode(exists ? targetCode : items[0].lot_code);
      } catch (err) {
        setErrorMessage(err.message || "Unable to connect to HARVEX backend.");
      } finally {
        setLoadingLots(false);
      }
    },
    [baseUrl, selectedLotCode]
  );

  useEffect(() => {
    fetchLots();
  }, [fetchLots, refreshKey]);

  const filteredLots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return lots;
    return lots.filter((lot) => {
      const fields = [
        lot.lot_code,
        lot.crop,
        lot.grade,
        lot.triage_route,
        lot.farmer_name,
        lot.fpo_name,
        lot.origin,
        lot.chain_head_hash,
      ];
      return fields.some((val) => String(val || "").toLowerCase().includes(q));
    });
  }, [lots, searchQuery]);

  const selectedLot = useMemo(
    () => lots.find((lot) => lot.lot_code === selectedLotCode) || null,
    [lots, selectedLotCode]
  );

  const handleSelectLot = (lotCode) => {
    setSelectedLotCode(lotCode);
    setVerifyResult(null);
    setErrorMessage("");
    setStatusBanner(null);
  };

  const handleVerifyChain = async () => {
    if (!selectedLot) return;
    setVerifying(true);
    setErrorMessage("");
    try {
      const res = await fetch(
        `${baseUrl}/api/lots/${encodeURIComponent(selectedLot.lot_code)}/verify`
      );
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(
          `Chain verification failed (HTTP ${res.status}): ${errBody}`
        );
      }
      const proof = await res.json();
      setVerifyResult(proof);
    } catch (err) {
      setErrorMessage(err.message || "Verification request failed.");
    } finally {
      setVerifying(false);
    }
  };

  const handleDownloadCertificate = () => {
    if (!selectedLot) return;
    const certUrl = `${baseUrl}/api/lots/${encodeURIComponent(
      selectedLot.lot_code
    )}/certificate.pdf`;
    window.open(certUrl, "_blank", "noopener,noreferrer");
  };

  const handleLoadDemoLots = async () => {
    setSeedingDemo(true);
    setErrorMessage("");
    setStatusBanner(null);
    try {
      const res = await fetch(`${baseUrl}/api/seed-demo`, {
        method: "POST",
      });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Demo seed failed (HTTP ${res.status}): ${errBody}`);
      }
      const data = await res.json();
      const seededCodes = Array.isArray(data.seeded_lot_codes)
        ? data.seeded_lot_codes
        : Array.isArray(data.seeded)
        ? data.seeded
        : [];
      const seededCount =
        typeof data.seeded_count === "number"
          ? data.seeded_count
          : seededCodes.length;
      const firstSeeded = seededCodes.length > 0 ? seededCodes[0] : null;
      await fetchLots(firstSeeded);
      setStatusBanner(
        seededCount > 0
          ? `Seeded ${seededCount} demo lot(s) into the ledger.`
          : `Demo lots already present (${data.total_lots ?? data.lots?.length ?? lots.length} total lots).`
      );
    } catch (err) {
      setErrorMessage(err.message || "Failed to load demo lots.");
    } finally {
      setSeedingDemo(false);
    }
  };

  const activeProof =
    verifyResult && selectedLot && verifyResult.lot_code === selectedLot.lot_code
      ? verifyResult
      : null;

  return (
    <section className="hv-verify-shell" aria-label="HARVEX Chain Verification Panel">
      <header className="hv-panel-header">
        <div>
          <p className="hv-eyebrow">HARVEX CRYPTOGRAPHIC AUDIT</p>
          <h1 className="hv-title">Tamper-Evident Hash-Chain Verification</h1>
          <p className="hv-subtitle">
            Inspect FPO lot provenance, verify SHA-256 event linkages, and export
            QR-embedded AGMARK/DMI triage certificates.
          </p>
        </div>

        <div className="hv-header-actions">
          <button
            type="button"
            className="hv-btn hv-btn-secondary"
            onClick={() => fetchLots()}
            disabled={loadingLots}
          >
            {loadingLots ? "Refreshing..." : "Refresh Lots"}
          </button>
          <button
            type="button"
            className="hv-btn hv-btn-accent"
            onClick={handleLoadDemoLots}
            disabled={seedingDemo}
          >
            {seedingDemo ? "Loading Demo Lots..." : "Load Demo Lots"}
          </button>
        </div>
      </header>

      {errorMessage && (
        <div className="hv-alert hv-alert-error" role="alert">
          <strong>Error:</strong> {errorMessage}
        </div>
      )}

      {statusBanner && (
        <div className="hv-alert hv-alert-info" role="status">
          {statusBanner}
        </div>
      )}

      <div className="hv-grid">
        {/* Left column: Searchable clickable lot list */}
        <div className="hv-card hv-ledger-card">
          <div className="hv-card-top">
            <div>
              <h2 className="hv-card-title">Provenance Lot Ledger</h2>
              <span className="hv-count-pill">
                {filteredLots.length} of {lots.length} lots
              </span>
            </div>
            <div className="hv-search-wrap">
              <input
                type="search"
                className="hv-search-input"
                placeholder="Search lot_code, crop, grade, route, or hash..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search lots"
              />
            </div>
          </div>

          {loadingLots && lots.length === 0 ? (
            <div className="hv-empty-state">Loading lots from {baseUrl}/api/lots...</div>
          ) : filteredLots.length === 0 ? (
            <div className="hv-empty-state">
              <p>No matching lots found.</p>
              <button
                type="button"
                className="hv-btn hv-btn-accent"
                onClick={handleLoadDemoLots}
                disabled={seedingDemo}
              >
                Load Demo Lots
              </button>
            </div>
          ) : (
            <ul className="hv-lot-list" role="listbox" aria-label="Lot list">
              {filteredLots.map((lot) => {
                const isSelected = lot.lot_code === selectedLotCode;
                const badge = getDiscrepancyBadge(lot);
                return (
                  <li key={lot.lot_code}>
                    <button
                      type="button"
                      className={`hv-lot-row ${isSelected ? "is-selected" : ""}`}
                      onClick={() => handleSelectLot(lot.lot_code)}
                      aria-selected={isSelected}
                    >
                      <div className="hv-lot-row-head">
                        <span className="hv-lot-code">{lot.lot_code}</span>
                        <span className={badge.className}>{badge.label}</span>
                      </div>

                      <div className="hv-lot-meta">
                        <span className="hv-tag hv-tag-crop">
                          {String(lot.crop || "").toUpperCase()}
                        </span>
                        <span className="hv-tag">{lot.grade}</span>
                        <span className="hv-tag hv-tag-route">
                          {formatTriageRoute(lot.triage_route)}
                        </span>
                        <span className="hv-tag hv-tag-hours">
                          {lot.safe_hours}h safe
                        </span>
                      </div>

                      <div className="hv-lot-hash-row">
                        <span className="hv-hash-label">chain_head_hash</span>
                        <code className="hv-hash-mono" title={lot.chain_head_hash}>
                          {truncateHash(lot.chain_head_hash)}
                        </code>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right column: Selected lot actions & SHA-256 cryptographic proof card */}
        <div className="hv-card hv-proof-panel">
          {!selectedLot ? (
            <div className="hv-empty-state">
              Select a lot from the ledger or click <strong>Load Demo Lots</strong>{" "}
              to inspect its SHA-256 chain and export its QR PDF certificate.
            </div>
          ) : (
            <>
              <div className="hv-selected-header">
                <div>
                  <span className="hv-eyebrow">SELECTED LOT</span>
                  <h2 className="hv-selected-code">{selectedLot.lot_code}</h2>
                </div>
                <span className={getDiscrepancyBadge(selectedLot).className}>
                  {getDiscrepancyBadge(selectedLot).label}
                </span>
              </div>

              <dl className="hv-specs-grid">
                <div className="hv-spec-item">
                  <dt>Crop</dt>
                  <dd>{String(selectedLot.crop || "").toUpperCase()}</dd>
                </div>
                <div className="hv-spec-item">
                  <dt>Grade</dt>
                  <dd>{selectedLot.grade}</dd>
                </div>
                <div className="hv-spec-item">
                  <dt>Triage Route</dt>
                  <dd>{selectedLot.triage_route}</dd>
                </div>
                <div className="hv-spec-item">
                  <dt>Safe Shelf-Life</dt>
                  <dd>{selectedLot.safe_hours} hours</dd>
                </div>
                <div className="hv-spec-item">
                  <dt>Dispatch Weight</dt>
                  <dd>{selectedLot.weight_kg} kg</dd>
                </div>
                <div className="hv-spec-item">
                  <dt>Arrival / Variance</dt>
                  <dd>
                    {selectedLot.arrival_weight_kg != null
                      ? `${selectedLot.arrival_weight_kg} kg (${selectedLot.variance_pct >= 0 ? "+" : ""}${selectedLot.variance_pct}%)`
                      : "Pending handover"}
                  </dd>
                </div>
              </dl>

              <div className="hv-action-bar">
                <button
                  type="button"
                  className="hv-btn hv-btn-primary"
                  onClick={handleVerifyChain}
                  disabled={verifying}
                >
                  {verifying ? "Verifying SHA-256 Chain..." : "Verify SHA-256 Chain"}
                </button>
                <button
                  type="button"
                  className="hv-btn hv-btn-outline"
                  onClick={handleDownloadCertificate}
                >
                  Download QR PDF Certificate
                </button>
              </div>

              {/* Cryptographic Proof Card */}
              <div className="hv-proof-card" aria-live="polite">
                <div className="hv-proof-card-header">
                  <h3>Cryptographic Proof Card</h3>
                  {activeProof ? (
                    <span
                      className={`hv-badge ${
                        activeProof.valid ? "hv-badge-ok" : "hv-badge-danger"
                      }`}
                    >
                      {activeProof.valid
                        ? "TAMPER-CHECK PASSED"
                        : "TAMPER DETECTED / INVALID"}
                    </span>
                  ) : (
                    <span className="hv-badge hv-badge-muted">NOT YET VERIFIED</span>
                  )}
                </div>

                {activeProof ? (
                  <div className="hv-proof-body">
                    <div className="hv-proof-metrics">
                      <div className="hv-proof-stat">
                        <span className="hv-stat-label">valid</span>
                        <span
                          className={`hv-stat-value ${
                            activeProof.valid ? "text-ok" : "text-danger"
                          }`}
                        >
                          {String(activeProof.valid)}
                        </span>
                      </div>
                      <div className="hv-proof-stat">
                        <span className="hv-stat-label">event_count</span>
                        <span className="hv-stat-value">{activeProof.event_count}</span>
                      </div>
                      <div className="hv-proof-stat">
                        <span className="hv-stat-label">tamper_status</span>
                        <span
                          className={`hv-stat-value ${
                            activeProof.valid ? "text-ok" : "text-danger"
                          }`}
                        >
                          {activeProof.valid
                            ? "INTACT (SHA-256 Verified)"
                            : "COMPROMISED (Hash Mismatch)"}
                        </span>
                      </div>
                    </div>

                    <div className="hv-full-hash-box">
                      <span className="hv-stat-label">head_hash (SHA-256)</span>
                      <code className="hv-full-hash">
                        {activeProof.head_hash || "—"}
                      </code>
                    </div>
                  </div>
                ) : (
                  <div className="hv-proof-placeholder">
                    <p>
                      Stored chain head:{" "}
                      <code className="hv-hash-mono">
                        {selectedLot.chain_head_hash}
                      </code>
                    </p>
                    <p className="hv-muted-note">
                      Click <strong>Verify SHA-256 Chain</strong> to recompute every
                      linked event digest from <code>GENESIS_{selectedLot.lot_code}</code>{" "}
                      to the terminal head hash.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Live Local SQLite DB (harvex_local.db) Inspector */}
      <LocalDbInspector
        apiBase={baseUrl}
        refreshKey={refreshKey + localRefreshTick}
        selectedLotCode={selectedLotCode || ""}
      />
    </section>
  );
}
