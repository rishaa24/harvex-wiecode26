import React, { useState, useEffect, useCallback } from "react";

const DEFAULT_API_BASE = "http://localhost:8000";

function truncateHash(hash, len = 12) {
  if (!hash) return "—";
  if (hash === "GENESIS" || hash.length <= len * 2) return hash;
  return `${hash.slice(0, len)}…${hash.slice(-6)}`;
}

export default function LocalDbInspector({
  apiBase = DEFAULT_API_BASE,
  refreshKey = 0,
  selectedLotCode = "",
}) {
  const baseUrl = (apiBase || DEFAULT_API_BASE).replace(/\/+$/, "");
  const [tables, setTables] = useState({ lots: [], lot_events: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [verifyMap, setVerifyMap] = useState({});
  const [activeLotFilter, setActiveLotFilter] = useState(selectedLotCode || "ALL");

  useEffect(() => {
    setActiveLotFilter(selectedLotCode || "ALL");
  }, [selectedLotCode]);

  const fetchDbTables = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${baseUrl}/api/db/tables`);
      if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to read harvex_local.db`);
      const data = await res.json();
      setTables({
        lots: Array.isArray(data.lots) ? data.lots : [],
        lot_events: Array.isArray(data.lot_events) ? data.lot_events : [],
      });
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err.message || "Unable to fetch SQLite tables.");
    } finally {
      setLoading(false);
    }
  }, [baseUrl]);

  useEffect(() => {
    fetchDbTables();
  }, [fetchDbTables, refreshKey]);

  const handleVerifyChain = async (lotCode) => {
    setVerifyMap((prev) => ({ ...prev, [lotCode]: { loading: true } }));
    try {
      const res = await fetch(`${baseUrl}/api/lots/${encodeURIComponent(lotCode)}/verify`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Verification failed");
      const isValid = Boolean(data.valid ?? data.verified ?? data.intact);
      setVerifyMap((prev) => ({
        ...prev,
        [lotCode]: {
          loading: false,
          valid: isValid,
          message: isValid
            ? `Intact (${data.event_count ?? data.events_checked ?? "all"} events)`
            : data.reason || "Hash mismatch detected",
        },
      }));
    } catch (err) {
      setVerifyMap((prev) => ({
        ...prev,
        [lotCode]: { loading: false, valid: false, message: err.message },
      }));
    }
  };

  const handleDownloadPdf = (lotCode) => {
    const url = `${baseUrl}/api/lots/${encodeURIComponent(lotCode)}/certificate.pdf`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const visibleLots =
    activeLotFilter === "ALL"
      ? tables.lots
      : tables.lots.filter((l) => l.lot_code === activeLotFilter);

  const visibleEvents =
    activeLotFilter === "ALL"
      ? tables.lot_events
      : tables.lot_events.filter((e) => e.lot_code === activeLotFilter);

  return (
    <div className="hv-card" style={{ marginTop: "1.5rem" }}>
      <div className="hv-card-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h2 className="hv-card-title">
            Live Local SQLite DB (<code>harvex_local.db</code>)
          </h2>
          <p className="hv-muted-note" style={{ marginTop: "0.25rem" }}>
            Direct judge inspection of SQLite tables &amp; append-only SHA-256 chain
            {lastUpdated ? ` • Synced at ${lastUpdated}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <select
            value={activeLotFilter}
            onChange={(e) => setActiveLotFilter(e.target.value)}
            className="hv-search-input"
            style={{ width: "auto" }}
            aria-label="Filter SQLite rows by lot code"
          >
            <option value="ALL">All Lots ({tables.lots.length})</option>
            {tables.lots.map((lot) => (
              <option key={lot.lot_code} value={lot.lot_code}>
                {lot.lot_code}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="hv-btn hv-btn-secondary"
            onClick={fetchDbTables}
            disabled={loading}
          >
            {loading ? "Refreshing DB..." : "Refresh DB"}
          </button>
        </div>
      </div>

      {error && (
        <div className="hv-alert hv-alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          <strong>DB Error:</strong> {error}
        </div>
      )}

      {/* Table 1: lots */}
      <div style={{ marginTop: "1rem" }}>
        <h3 style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: "0.5rem" }}>
          Table: <code>lots</code> ({visibleLots.length} rows)
        </h3>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(148,163,184,0.3)" }}>
                <th style={{ padding: "0.5rem" }}>lot_code</th>
                <th style={{ padding: "0.5rem" }}>crop</th>
                <th style={{ padding: "0.5rem" }}>grade</th>
                <th style={{ padding: "0.5rem" }}>dispatch_weight_kg</th>
                <th style={{ padding: "0.5rem" }}>arrival_weight_kg</th>
                <th style={{ padding: "0.5rem" }}>variance_pct</th>
                <th style={{ padding: "0.5rem" }}>discrepancy_flagged</th>
                <th style={{ padding: "0.5rem" }}>chain_head_hash</th>
                <th style={{ padding: "0.5rem", textAlign: "right" }}>Live Audit Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleLots.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: "1rem", textAlign: "center", opacity: 0.7 }}>
                    No rows in <code>lots</code>. Click <strong>Load Demo Lots</strong> or dispatch a lot.
                  </td>
                </tr>
              ) : (
                visibleLots.map((lot) => {
                  const vState = verifyMap[lot.lot_code];
                  const flagged = Boolean(lot.discrepancy_flagged);
                  const dispatchKg = lot.dispatch_weight_kg ?? lot.weight_kg ?? "—";
                  return (
                    <tr key={lot.lot_code} style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}>
                      <td style={{ padding: "0.5rem", fontFamily: "monospace", fontWeight: 600 }}>{lot.lot_code}</td>
                      <td style={{ padding: "0.5rem" }}>{lot.crop}</td>
                      <td style={{ padding: "0.5rem" }}>{lot.grade}</td>
                      <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>{dispatchKg}</td>
                      <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>
                        {lot.arrival_weight_kg != null ? lot.arrival_weight_kg : "PENDING"}
                      </td>
                      <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>
                        {lot.variance_pct != null ? `${Number(lot.variance_pct).toFixed(2)}%` : "—"}
                      </td>
                      <td style={{ padding: "0.5rem" }}>
                        <span className={`hv-badge ${flagged ? "hv-badge-danger" : "hv-badge-ok"}`}>
                          {flagged ? "TRUE" : "FALSE"}
                        </span>
                      </td>
                      <td style={{ padding: "0.5rem", fontFamily: "monospace" }} title={lot.chain_head_hash || ""}>
                        {truncateHash(lot.chain_head_hash)}
                      </td>
                      <td style={{ padding: "0.5rem", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: "0.4rem", alignItems: "center" }}>
                          <button
                            type="button"
                            className="hv-btn hv-btn-primary"
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            onClick={() => handleVerifyChain(lot.lot_code)}
                            disabled={vState?.loading}
                          >
                            {vState?.loading ? "Verifying..." : "Verify SHA-256 Chain"}
                          </button>
                          <button
                            type="button"
                            className="hv-btn hv-btn-outline"
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            onClick={() => handleDownloadPdf(lot.lot_code)}
                          >
                            Download QR PDF Certificate
                          </button>
                        </div>
                        {vState && !vState.loading && (
                          <div style={{ fontSize: "0.72rem", marginTop: "0.2rem", fontWeight: 600 }}>
                            {vState.valid ? `✓ ${vState.message}` : `✕ ${vState.message}`}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Table 2: lot_events */}
      <div style={{ marginTop: "1.25rem" }}>
        <h3 style={{ fontSize: "0.85rem", fontWeight: 700, marginBottom: "0.5rem" }}>
          Table: <code>lot_events</code> ({visibleEvents.length} append-only rows)
        </h3>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(148,163,184,0.3)" }}>
                <th style={{ padding: "0.5rem" }}>id</th>
                <th style={{ padding: "0.5rem" }}>lot_code</th>
                <th style={{ padding: "0.5rem" }}>event_type</th>
                <th style={{ padding: "0.5rem" }}>prev_hash</th>
                <th style={{ padding: "0.5rem" }}>event_hash</th>
              </tr>
            </thead>
            <tbody>
              {visibleEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "1rem", textAlign: "center", opacity: 0.7 }}>
                    No rows in <code>lot_events</code> yet.
                  </td>
                </tr>
              ) : (
                visibleEvents.map((ev) => (
                  <tr key={ev.id} style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>{ev.id}</td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace", fontWeight: 600 }}>{ev.lot_code}</td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>{ev.event_type}</td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace" }} title={ev.prev_hash || ""}>
                      {truncateHash(ev.prev_hash)}
                    </td>
                    <td style={{ padding: "0.5rem", fontFamily: "monospace" }} title={ev.event_hash || ""}>
                      {truncateHash(ev.event_hash)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
