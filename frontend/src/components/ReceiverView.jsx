import { useEffect, useRef, useState } from 'react';
import {
  Search,
  PackageCheck,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

const DEFAULT_API_BASE =
  import.meta.env?.VITE_API_BASE || 'http://localhost:8000';

export default function ReceiverView({
  latestLot = null,
  refreshKey = 0,
  onLotLoaded,
  onHandoverComplete,
  apiBase = DEFAULT_API_BASE,
  lang = 'en',
}) {
  const baseUrl = apiBase.replace(/\/+$/, '');

  const [lotCode, setLotCode] = useState(latestLot?.lot_code || '');
  const [loadedLot, setLoadedLot] = useState(latestLot);
  const [arrivalWeight, setArrivalWeight] = useState('');
  const [tolerancePct, setTolerancePct] = useState('2.0');
  const [loadingLot, setLoadingLot] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [handoverSuccess, setHandoverSuccess] = useState('');
  const prevLotCodeRef = useRef(latestLot?.lot_code || '');

  useEffect(() => {
    if (latestLot?.lot_code) {
      if (latestLot.lot_code !== prevLotCodeRef.current) {
        setHandoverSuccess('');
        setError('');
        prevLotCodeRef.current = latestLot.lot_code;
      }
      setLotCode(latestLot.lot_code);
      setLoadedLot(latestLot);
    }
  }, [latestLot, refreshKey]);

  const handleLookup = async (e) => {
    e?.preventDefault();
    const trimmed = lotCode.trim();
    if (!trimmed) {
      setError(
        lang === 'kn'
          ? 'ದಯವಿಟ್ಟು ಲಾಟ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
          : 'Please enter a lot code to look up.',
      );
      return;
    }

    setLoadingLot(true);
    setError('');
    setHandoverSuccess('');
    try {
      const res = await fetch(
        `${baseUrl}/api/lots/${encodeURIComponent(trimmed)}`,
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.detail || `Lot lookup failed (HTTP ${res.status})`,
        );
      }
      const data = await res.json();
      setLoadedLot(data);
      onLotLoaded?.(data);
    } catch (err) {
      setError(err.message || 'Failed to fetch lot details.');
    } finally {
      setLoadingLot(false);
    }
  };

  const handleHandover = async (e) => {
    e.preventDefault();
    const targetCode = (loadedLot?.lot_code || lotCode).trim();
    const weightNum = Number(arrivalWeight);
    const tolNum = Number(tolerancePct);

    if (!targetCode) {
      setError(
        lang === 'kn' ? 'ಲಾಟ್ ಕೋಡ್ ಅಗತ್ಯವಿದೆ.' : 'Lot code is required.',
      );
      return;
    }
    if (!Number.isFinite(weightNum) || weightNum <= 0) {
      setError(
        lang === 'kn'
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಸ್ವೀಕಾರ ತೂಕ (> 0) ನಮೂದಿಸಿ.'
          : 'Please enter a valid arrival weight (> 0 kg).',
      );
      return;
    }
    if (!Number.isFinite(tolNum) || tolNum < 0) {
      setError(
        lang === 'kn'
          ? 'ಸಹಿಷ್ಣುತೆ % 0 ಅಥವಾ ಅದಕ್ಕಿಂತ ಹೆಚ್ಚಿರಬೇಕು.'
          : 'Tolerance % must be 0 or greater.',
      );
      return;
    }

    setSubmitting(true);
    setError('');
    setHandoverSuccess('');
    try {
      const res = await fetch(`${baseUrl}/api/handover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lot_code: targetCode,
          arrival_weight_kg: weightNum,
          tolerance_pct: tolNum,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.detail || `Handover failed (HTTP ${res.status})`,
        );
      }
      const updated = await res.json();
      setLoadedLot(updated);
      setHandoverSuccess(
        updated.discrepancy_flagged
          ? `Handover recorded — DISCREPANCY FLAGGED (${updated.variance_pct}% variance exceeds ±${updated.tolerance_pct}% tolerance).`
          : `Handover recorded — Reconciled OK (${updated.variance_pct}% variance within ±${updated.tolerance_pct}% tolerance).`,
      );
      onHandoverComplete?.(updated);
    } catch (err) {
      setError(err.message || 'Failed to record handover.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center gap-2">
        <PackageCheck className="h-5 w-5 text-emerald-700" />
        <h2 className="text-base font-bold text-slate-900">
          {lang === 'kn'
            ? 'ಗೋದಾಮು ಸ್ವೀಕಾರಕ ಹಸ್ತಾಂತರ'
            : 'Warehouse Receiver Handover'}
        </h2>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {lang === 'kn'
          ? 'ಲಾಟ್ ಕೋಡ್ ಹುಡುಕಿ ಮತ್ತು 2.0% ಸಹಿಷ್ಣುತೆಯೊಂದಿಗೆ ಆಗಮನ ತೂಕವನ್ನು ದಾಖಲಿಸಿ.'
          : 'Look up a dispatched lot and record arrival weight against the 2.0% transit tolerance.'}
      </p>

      <form onSubmit={handleLookup} className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={lotCode}
          onChange={(e) => setLotCode(e.target.value)}
          placeholder="e.g. LOT-COPRA-101"
          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loadingLot}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          <Search className="h-3.5 w-3.5" />
          {loadingLot
            ? lang === 'kn'
              ? 'ಹುಡುಕುತ್ತಿದೆ...'
              : 'Loading...'
            : lang === 'kn'
              ? 'ಲಾಟ್ ಹುಡುಕಿ'
              : 'Fetch Lot'}
        </button>
      </form>

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 ring-1 ring-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {handoverSuccess && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
            loadedLot?.discrepancy_flagged
              ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
              : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
          }`}
        >
          {loadedLot?.discrepancy_flagged ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{handoverSuccess}</span>
        </div>
      )}

      <form
        onSubmit={handleHandover}
        className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            {lang === 'kn' ? 'ಆಗಮನ ತೂಕ (ಕೆಜಿ)' : 'Arrival Weight (kg)'}
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={arrivalWeight}
            onChange={(e) => setArrivalWeight(e.target.value)}
            placeholder={
              loadedLot ? `Dispatched: ${loadedLot.weight_kg}` : 'e.g. 480.0'
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            {lang === 'kn' ? 'ಸಹಿಷ್ಣುತೆ (%)' : 'Tolerance (%)'}
          </label>
          <input
            type="number"
            step="0.1"
            min="0"
            value={tolerancePct}
            onChange={(e) => setTolerancePct(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {submitting
              ? lang === 'kn'
                ? 'ದಾಖಲಿಸುತ್ತಿದೆ...'
                : 'Recording...'
              : lang === 'kn'
                ? 'ಹಸ್ತಾಂತರ ದಾಖಲಿಸಿ'
                : 'Record Handover'}
          </button>
        </div>
      </form>
    </div>
  );
}
