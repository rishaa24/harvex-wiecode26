import React, { useState, useEffect, useCallback } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "";

function truncateHash(hash, len = 12) {
  if (!hash) return "—";
  if (hash === "GENESIS" || hash.length <= len * 2) return hash;
  return `${hash.slice(0, len)}…${hash.slice(-6)}`;
}

export default function LocalDbInspector({ refreshKey = 0, selectedLotCode = "" }) {
  const [tables, setTables] = useState({ lots: [], lot_events: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [verifyMap, setVerifyMap] = useState({});
  const [activeLotFilter, setActiveLotFilter] = useState(selectedLotCode || "ALL");

  useEffect(() => {
    if (selectedLotCode) setActiveLotFilter(selectedLotCode);
  }, [selectedLotCode]);

  const fetchDbTables = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/db/tables`);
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
  }, []);

  useEffect(() => {
    fetchDbTables();
  }, [fetchDbTables, refreshKey]);

  const handleVerifyChain = async (lotCode) => {
    setVerifyMap((prev) => ({ ...prev, [lotCode]: { loading: true } }));
    try {
      const res = await fetch(`${API_BASE}/api/lots/${encodeURIComponent(lotCode)}/verify`);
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
    const url = `${API_BASE}/api/lots/${encodeURIComponent(lotCode)}/certificate.pdf`;
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${lotCode}_certificate.pdf`);
    link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    link.remove();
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
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h3 className="text-base font-semibold text-slate-900">
              Live Local SQLite Inspector (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">harvex_local.db</code>)
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time audit view of offline SQLite state &amp; cryptographic hash chain
            {lastUpdated ? ` • Synced at ${lastUpdated}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeLotFilter}
            onChange={(e) => setActiveLotFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            aria-label="Filter by lot code"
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
            onClick={fetchDbTables}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh DB"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Table: <code>lots</code> ({visibleLots.length} rows)
          </h4>
          <span className="text-[11px] text-slate-400">
            Verify SHA-256 chain &amp; export live QR certificate directly per row
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-700">
              <tr>
                <th className="px-3 py-2.5">lot_code</th>
                <th className="px-3 py-2.5">crop</th>
                <th className="px-3 py-2.5">grade</th>
                <th className="px-3 py-2.5 text-right">dispatch_weight_kg</th>
                <th className="px-3 py-2.5 text-right">arrival_weight_kg</th>
                <th className="px-3 py-2.5 text-right">variance_pct</th>
                <th className="px-3 py-2.5 text-center">discrepancy_flagged</th>
                <th className="px-3 py-2.5">chain_head_hash</th>
                <th className="px-3 py-2.5 text-right">Judge E2E Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {visibleLots.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-slate-400">
                    No rows found in <code>lots</code>. Create a dispatch batch to populate SQLite.
                  </td>
                </tr>
              ) : (
                visibleLots.map((lot) => {
                  const vState = verifyMap[lot.lot_code];
                  const flagged = Boolean(lot.discrepancy_flagged);
                  return (
                    <tr key={lot.lot_code} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                        {lot.lot_code}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{lot.crop}</td>
                      <td className="px-3 py-2.5 text-slate-700">{lot.grade}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-800">
                        {lot.dispatch_weight_kg ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-800">
                        {lot.arrival_weight_kg != null ? lot.arrival_weight_kg : "PENDING"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {lot.variance_pct != null ? `${Number(lot.variance_pct).toFixed(2)}%` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            flagged
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {flagged ? "TRUE (FLAGGED)" : "FALSE"}
                        </span>
                      </td>
                      <td
                        className="px-3 py-2.5 font-mono text-[11px] text-slate-600"
                        title={lot.chain_head_hash || ""}
                      >
                        {truncateHash(lot.chain_head_hash)}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleVerifyChain(lot.lot_code)}
                              disabled={vState?.loading}
                              className="rounded-md border border-emerald-600 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {vState?.loading ? "Verifying…" : "Verify SHA-256 Chain"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(lot.lot_code)}
                              className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              Download QR PDF Certificate
                            </button>
                          </div>
                          {vState && !vState.loading && (
                            <span
                              className={`text-[11px] font-medium ${
                                vState.valid ? "text-emerald-600" : "text-red-600"
                              }`}
                            >
                              {vState.valid ? "✓ " : "✕ "}
                              {vState.message}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          Table: <code>lot_events</code> ({visibleEvents.length} append-only rows)
        </h4>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-700">
              <tr>
                <th className="px-3 py-2">id</th>
                <th className="px-3 py-2">lot_code</th>
                <th className="px-3 py-2">event_type</th>
                <th className="px-3 py-2">prev_hash</th>
                <th className="px-3 py-2">event_hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {visibleEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-5 text-center text-slate-400">
                    No hash-chained events recorded yet.
                  </td>
                </tr>
              ) : (
                visibleEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-slate-500">{ev.id}</td>
                    <td className="px-3 py-2 font-mono font-medium text-slate-900">
                      {ev.lot_code}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                        {ev.event_type}
                      </span>
                    </td>
                    <td
                      className="px-3 py-2 font-mono text-[11px] text-slate-500"
                      title={ev.prev_hash || ""}
                    >
                      {truncateHash(ev.prev_hash)}
                    </td>
                    <td
                      className="px-3 py-2 font-mono text-[11px] text-slate-800"
                      title={ev.event_hash || ""}
                    >
                      {truncateHash(ev.event_hash)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
