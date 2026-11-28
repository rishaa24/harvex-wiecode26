import { useState } from 'react';
import {
  Flame,
  Sprout,
  CheckCircle2,
  CloudOff,
  Sparkles,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { enqueueLot } from '../db';
import { formatFarmerGuidance, formatGradeLabel } from '../utils/triageFormat';

const API_URL =
  import.meta.env?.VITE_API_URL || 'http://localhost:8000/api/lots';

const LABELS = {
  en: {
    title: 'Lot Intake & Triage',
    crop: 'Crop',
    copra: 'Copra',
    ragi: 'Ragi',
    tomato: 'Tomato',
    lotCode: 'Lot Code',
    autoGen: 'Auto-Generate',
    farmerName: 'Farmer Name',
    village: 'Village',
    weightKg: 'Weight (kg)',
    moisturePct: 'Moisture (%)',
    firmness: 'Firmness (1–10)',
    defectPct: 'Defect (%)',
    fmPct: 'Foreign Matter (%)',
    tempC: 'Temperature (°C)',
    humidityPct: 'Humidity (%)',
    heatwave41: '41°C Heatwave Test',
    submit: 'Submit Lot',
    submitting: 'Submitting...',
    queuedTitle: 'Saved Offline — Queued for Sync',
    queuedDesc:
      'Stored locally in IndexedDB (lotQueue). It will sync automatically or when you click Sync Now.',
    triageTitle: 'Triage Result',
    grade: 'Grade',
    safeHours: 'Safe Storage Hours',
    triageRoute: 'Triage Route',
    triageReason: 'Triage Reason',
    chainHash: 'Chain Head Hash',
    reqError: 'Please enter Lot Code and Farmer Name.',
    numError:
      'Please enter valid numbers (weight > 0, percentages 0–100, firmness 1–10 for tomato).',
    queueFailError:
      'Failed to save lot offline. Please check browser storage.',
  },
  kn: {
    title: 'ಬ್ಯಾಚ್ ನೋಂದಣಿ ಮತ್ತು ವಿಂಗಡಣೆ',
    crop: 'ಬೆಳೆ',
    copra: 'ಕೊಬ್ಬರಿ',
    ragi: 'ರಾಗಿ',
    tomato: 'ಟೊಮ್ಯಾಟೊ',
    lotCode: 'ಲಾಟ್ ಕೋಡ್',
    autoGen: 'ಸ್ವಯಂ ರಚಿಸಿ',
    farmerName: 'ರೈತರ ಹೆಸರು',
    village: 'ಗ್ರಾಮ',
    weightKg: 'ತೂಕ (ಕೆಜಿ)',
    moisturePct: 'ತೇವಾಂಶ (%)',
    firmness: 'ಗಟ್ಟಿತನ (1–10)',
    defectPct: 'ದೋಷ (%)',
    fmPct: 'ಕಸ / ಇತರೆ (%)',
    tempC: 'ತಾಪಮಾನ (°C)',
    humidityPct: 'ಆರ್ದ್ರತೆ (%)',
    heatwave41: '41°C ಬಿಸಿಗಾಳಿ ಪರೀಕ್ಷೆ',
    submit: 'ಲಾಟ್ ಸಲ್ಲಿಸಿ',
    submitting: 'ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...',
    queuedTitle: 'ಆಫ್ಲೈನ್ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ — ಸಿಂಕ್ ಸರದಿಯಲ್ಲಿದೆ',
    queuedDesc:
      'ಸ್ಥಳೀಯ IndexedDB (lotQueue) ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ. ನೆಟ್ವರ್ಕ್ ಬಂದಾಗ ಅಥವಾ Sync Now ಒತ್ತಿದಾಗ ಸಿಂಕ್ ಆಗುತ್ತದೆ.',
    triageTitle: 'ವಿಂಗಡಣೆ ಫಲಿತಾಂಶ',
    grade: 'ಗ್ರೇಡ್',
    safeHours: 'ಸುರಕ್ಷಿತ ಅವಧಿ (ಗಂಟೆ)',
    triageRoute: 'ವಿಂಗಡಣೆ ಮಾರ್ಗ',
    triageReason: 'ಕಾರಣ',
    chainHash: 'ಚೈನ್ ಹೆಡ್ ಹ್ಯಾಶ್',
    reqError: 'ದಯವಿಟ್ಟು ಲಾಟ್ ಕೋಡ್ ಮತ್ತು ರೈತರ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
    numError:
      'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಸಂಖ್ಯೆಗಳನ್ನು ನಮೂದಿಸಿ (ತೂಕ > 0, ಶೇಕಡಾವಾರು 0–100, ಟೊಮ್ಯಾಟೊ ಗಟ್ಟಿತನ 1–10).',
    queueFailError:
      'ಆಫ್ಲೈನ್ನಲ್ಲಿ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಬ್ರೌಸರ್ ಸ್ಟೋರೇಜ್ ಪರಿಶೀಲಿಸಿ.',
  },
};

function makeLotCode(crop) {
  const prefix = crop.slice(0, 3).toUpperCase();
  const stamp = Date.now().toString().slice(-5);
  const rand = Math.floor(10 + Math.random() * 90);
  return `HVX-${prefix}-${stamp}${rand}`;
}

export default function IntakeForm({
  lang = 'en',
  onLotQueued,
  onLotSubmitted,
  apiUrl = API_URL,
}) {
  const t = LABELS[lang] || LABELS.en;

  const [form, setForm] = useState({
    crop: 'copra',
    lot_code: makeLotCode('copra'),
    farmer_name: '',
    village: '',
    weight_kg: '250',
    moisture_pct: '7.5',
    firmness: '7',
    defect_pct: '2',
    fm_pct: '1',
    temp_c: '29',
    humidity_pct: '65',
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [queuedItem, setQueuedItem] = useState(null);
  const [triageResult, setTriageResult] = useState(null);
  const [showAuditProof, setShowAuditProof] = useState(false);

  const isTomato = form.crop === 'tomato';
  const isHeatwaveActive = Number(form.temp_c) >= 41;

  const sanityWarnings = [];
  if (form.weight_kg.trim() !== '') {
    const w = Number(form.weight_kg);
    if (Number.isFinite(w) && (w < 5 || w > 5000)) {
      sanityWarnings.push(
        lang === 'kn'
          ? `ತೂಕ (${w} ಕೆಜಿ) ಸಾಮಾನ್ಯ 5–5000 ಕೆಜಿ ವ್ಯಾಪ್ತಿಯಿಂದ ಹೊರಗಿದೆ.`
          : `Weight (${w} kg) is outside the typical 5–5000 kg range.`,
      );
    }
  }
  if (!isTomato && form.moisture_pct.trim() !== '') {
    const m = Number(form.moisture_pct);
    if (Number.isFinite(m) && (m < 4 || m > 30)) {
      sanityWarnings.push(
        lang === 'kn'
          ? `ತೇವಾಂಶ (${m}%) ಸಾಮಾನ್ಯ 4–30% ವ್ಯಾಪ್ತಿಯಿಂದ ಹೊರಗಿದೆ.`
          : `Moisture (${m}%) is outside the typical 4–30% range.`,
      );
    }
  }
  if (form.temp_c.trim() !== '') {
    const tc = Number(form.temp_c);
    if (Number.isFinite(tc) && (tc < 10 || tc > 48)) {
      sanityWarnings.push(
        lang === 'kn'
          ? `ತಾಪಮಾನ (${tc}°C) ಸಾಮಾನ್ಯ 10–48°C ವ್ಯಾಪ್ತಿಯಿಂದ ಹೊರಗಿದೆ.`
          : `Temperature (${tc}°C) is outside the typical 10–48°C range.`,
      );
    }
  }

  const handleCropChange = (nextCrop) => {
    setForm((prev) => ({
      ...prev,
      crop: nextCrop,
      lot_code: makeLotCode(nextCrop),
    }));
  };

  const handleHeatwaveToggle = () => {
    setForm((prev) => ({
      ...prev,
      temp_c: Number(prev.temp_c) >= 41 ? '29' : '41',
    }));
  };

  const queueOfflineLot = async (payload) => {
    try {
      await enqueueLot(payload);
      setQueuedItem(payload);
      setTriageResult(null);
      setForm((prev) => ({ ...prev, lot_code: makeLotCode(prev.crop) }));
      if (onLotQueued) await onLotQueued();
    } catch (err) {
      setErrorMsg(err?.message || t.queueFailError);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!form.lot_code.trim() || !form.farmer_name.trim()) {
      setErrorMsg(t.reqError);
      return;
    }

    const weight = Number(form.weight_kg);
    const qualityVal = isTomato
      ? Number(form.firmness)
      : Number(form.moisture_pct);
    const defect = Number(form.defect_pct);
    const fm = Number(form.fm_pct);
    const temp = Number(form.temp_c);
    const humidity = Number(form.humidity_pct);

    const hasInvalidNumber =
      form.weight_kg.trim() === '' ||
      !Number.isFinite(weight) ||
      weight <= 0 ||
      (isTomato
        ? form.firmness.trim() === '' ||
          !Number.isFinite(qualityVal) ||
          qualityVal < 1 ||
          qualityVal > 10
        : form.moisture_pct.trim() === '' ||
          !Number.isFinite(qualityVal) ||
          qualityVal < 0 ||
          qualityVal > 100) ||
      form.defect_pct.trim() === '' ||
      !Number.isFinite(defect) ||
      defect < 0 ||
      defect > 100 ||
      form.fm_pct.trim() === '' ||
      !Number.isFinite(fm) ||
      fm < 0 ||
      fm > 100 ||
      form.temp_c.trim() === '' ||
      !Number.isFinite(temp) ||
      form.humidity_pct.trim() === '' ||
      !Number.isFinite(humidity) ||
      humidity < 0 ||
      humidity > 100;

    if (hasInvalidNumber) {
      setErrorMsg(t.numError);
      return;
    }

    const payload = {
      crop: form.crop,
      lot_code: form.lot_code.trim(),
      farmer_name: form.farmer_name.trim(),
      origin: form.village.trim() || undefined,
      weight_kg: weight,
      metric_value: qualityVal,
      ...(isTomato ? { firmness: qualityVal } : { moisture_pct: qualityVal }),
      defect_pct: defect,
      fm_pct: fm,
      temp_c: temp,
      humidity_pct: humidity,
      created_at: new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await queueOfflineLot(payload);
        return;
      }

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        if (res.status >= 500) {
          await queueOfflineLot(payload);
          return;
        }
        const errBody = await res.json().catch(() => ({}));
        const detail =
          typeof errBody.detail === 'string'
            ? errBody.detail
            : Array.isArray(errBody.detail)
              ? errBody.detail.map((d) => d.msg).join(', ')
              : '';
        throw new Error(detail || `Request failed (${res.status})`);
      }

      const data = await res.json();
      setTriageResult(data);
      setQueuedItem(null);
      setForm((prev) => ({ ...prev, lot_code: makeLotCode(prev.crop) }));
      if (onLotSubmitted) await onLotSubmitted(data);
    } catch (err) {
      const isNetworkFailure =
        err instanceof TypeError || /fetch|network/i.test(err?.message || '');
      if (isNetworkFailure) {
        await queueOfflineLot(payload);
      } else {
        setErrorMsg(err?.message || 'Submission error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-2xl rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Sprout className="h-5 w-5 text-emerald-600" />
          {t.title}
        </h2>

        <button
          type="button"
          onClick={handleHeatwaveToggle}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
            isHeatwaveActive
              ? 'bg-orange-600 text-white shadow-sm'
              : 'bg-orange-50 text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          {t.heatwave41}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="crop"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.crop}
            </label>
            <select
              id="crop"
              value={form.crop}
              onChange={(e) => handleCropChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="copra">{t.copra}</option>
              <option value="ragi">{t.ragi}</option>
              <option value="tomato">{t.tomato}</option>
            </select>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="lot_code"
                className="text-xs font-semibold text-slate-700"
              >
                {t.lotCode}
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    lot_code: makeLotCode(prev.crop),
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                {t.autoGen}
              </button>
            </div>
            <input
              id="lot_code"
              type="text"
              value={form.lot_code}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, lot_code: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="farmer_name"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.farmerName}
            </label>
            <input
              id="farmer_name"
              type="text"
              value={form.farmer_name}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, farmer_name: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="village"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.village}
            </label>
            <input
              id="village"
              type="text"
              value={form.village}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, village: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="weight_kg"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.weightKg}
            </label>
            <input
              id="weight_kg"
              type="number"
              min="0.1"
              step="0.1"
              value={form.weight_kg}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, weight_kg: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor={isTomato ? 'firmness' : 'moisture_pct'}
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {isTomato ? t.firmness : t.moisturePct}
            </label>
            {isTomato ? (
              <input
                id="firmness"
                type="number"
                min="1"
                max="10"
                step="0.1"
                value={form.firmness}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, firmness: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                required
              />
            ) : (
              <input
                id="moisture_pct"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={form.moisture_pct}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, moisture_pct: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                required
              />
            )}
          </div>

          <div>
            <label
              htmlFor="defect_pct"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.defectPct}
            </label>
            <input
              id="defect_pct"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={form.defect_pct}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, defect_pct: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="fm_pct"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.fmPct}
            </label>
            <input
              id="fm_pct"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={form.fm_pct}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, fm_pct: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="temp_c"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.tempC}
            </label>
            <input
              id="temp_c"
              type="number"
              step="0.1"
              value={form.temp_c}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, temp_c: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>

          <div>
            <label
              htmlFor="humidity_pct"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t.humidityPct}
            </label>
            <input
              id="humidity_pct"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={form.humidity_pct}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, humidity_pct: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              required
            />
          </div>
        </div>

        {sanityWarnings.length > 0 && (
          <div
            role="status"
            className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-300"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>
                {lang === 'kn'
                  ? 'ಪ್ರಾಯೋಗಿಕ ಎಚ್ಚರಿಕೆ (ಸಲ್ಲಿಕೆಗೆ ಅಡ್ಡಿಯಿಲ್ಲ):'
                  : 'Sanity Check Warning (non-blocking):'}
              </span>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {sanityWarnings.map((warn, idx) => (
                <li key={idx}>{warn}</li>
              ))}
            </ul>
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
          >
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
        >
          {submitting ? t.submitting : t.submit}
        </button>
      </form>

      {queuedItem && (
        <div className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-950 ring-1 ring-amber-300">
          <div className="flex items-center gap-2 text-sm font-bold">
            <CloudOff className="h-4 w-4 text-amber-700" />
            {t.queuedTitle}
          </div>
          <p className="mt-1 text-xs text-amber-800">{t.queuedDesc}</p>
          <p className="mt-2 font-mono text-xs font-semibold">
            {queuedItem.lot_code} ({queuedItem.crop})
          </p>
        </div>
      )}

      {triageResult && (
        <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-emerald-950 ring-1 ring-emerald-300">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              {t.triageTitle}
            </div>
            {triageResult.lot_code && (
              <span className="rounded-full bg-emerald-700 px-3 py-1 font-mono text-xs font-bold text-white">
                {lang === 'kn' ? 'ಸಲ್ಲಿಸಿದ ಲಾಟ್ ಕೋಡ್:' : 'Submitted Lot Code:'}{' '}
                {triageResult.lot_code}
              </span>
            )}
          </div>
          <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-emerald-800">{t.grade}</dt>
              <dd className="font-bold">
                {formatGradeLabel(triageResult.grade)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-emerald-800">{t.safeHours}</dt>
              <dd className="font-bold">{triageResult.safe_hours ?? '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-emerald-800">{t.triageRoute}</dt>
              <dd className="font-bold">
                {formatFarmerGuidance(
                  triageResult.triage_route,
                  triageResult.safe_hours,
                  lang,
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-emerald-800">
                {t.triageReason}
              </dt>
              <dd>{triageResult.triage_reason ?? '—'}</dd>
            </div>
          </dl>

          <div className="mt-3 border-t border-emerald-200 pt-2">
            <button
              type="button"
              onClick={() => setShowAuditProof((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
            >
              {showAuditProof ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {lang === 'kn' ? 'ತಾಂತ್ರಿಕ ಆಡಿಟ್ ಪುರಾವೆ' : 'Technical Audit Proof'}
            </button>
            {showAuditProof && (
              <div className="mt-1.5 rounded-lg bg-white/80 p-2 font-mono text-[11px] break-all text-slate-800 ring-1 ring-emerald-200">
                {triageResult.chain_head_hash ?? '—'}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
