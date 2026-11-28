import { useState } from 'react';
import {
  FileText,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatFarmerGuidance, formatGradeLabel } from '../utils/triageFormat';

const DEFAULT_API_BASE =
  import.meta.env?.VITE_API_BASE || 'http://localhost:8000';

export default function LotQRCard({
  lot,
  apiBase = DEFAULT_API_BASE,
  lang = 'en',
}) {
  const [showAuditProof, setShowAuditProof] = useState(false);
  const baseUrl = apiBase.replace(/\/+$/, '');

  if (!lot) {
    return (
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2 text-slate-800">
          <QrCode className="h-5 w-5 text-emerald-700" />
          <h2 className="text-base font-bold">
            {lang === 'kn' ? 'QR ರವಾನೆ ಕಾರ್ಡ್' : 'QR Dispatch Card'}
          </h2>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          {lang === 'kn'
            ? 'ಲಾಟ್ ನೋಂದಣಿ ಸಲ್ಲಿಸಿ ಅಥವಾ ಕೆಳಗಿನ ಸ್ವೀಕಾರಕ ಹುಡುಕಾಟದಲ್ಲಿ ಲಾಟ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
            : 'Submit a lot in Lot Intake or look up a lot code below to inspect its QR dispatch passport and PDF certificate.'}
        </p>
      </div>
    );
  }

  const certUrl = `${baseUrl}/api/lots/${encodeURIComponent(
    lot.lot_code,
  )}/certificate.pdf?t=${Date.now()}`;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'kn' ? 'QR ರವಾನೆ ಪಾಸ್‌ಪೋರ್ಟ್' : 'QR Dispatch Passport'}
            </h2>
          </div>
          <p className="mt-1 font-mono text-sm font-bold text-emerald-800">
            {lot.lot_code}
          </p>
        </div>

        <a
          href={certUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
        >
          <FileText className="h-4 w-4" />
          {lang === 'kn' ? 'QR PDF ಪ್ರಮಾಣಪತ್ರ' : 'Open QR PDF Certificate'}
        </a>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-slate-500">{lang === 'kn' ? 'ಬೆಳೆ' : 'Crop'}</dt>
          <dd className="font-semibold uppercase text-slate-900">{lot.crop}</dd>
        </div>
        <div>
          <dt className="text-slate-500">{lang === 'kn' ? 'ಗ್ರೇಡ್' : 'Grade'}</dt>
          <dd className="font-semibold text-slate-900">
            {formatGradeLabel(lot.grade)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">
            {lang === 'kn' ? 'ತೂಕ (ಕೆಜಿ)' : 'Dispatch Weight'}
          </dt>
          <dd className="font-semibold text-slate-900">{lot.weight_kg} kg</dd>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <dt className="text-slate-500">
            {lang === 'kn' ? 'ರೈತರಿಗೆ ಮಾರ್ಗದರ್ಶನ' : 'Recommended Action'}
          </dt>
          <dd className="font-semibold text-emerald-800">
            {formatFarmerGuidance(lot.triage_route, lot.safe_hours, lang)}
          </dd>
        </div>
      </dl>

      {lot.arrival_weight_kg !== null && lot.arrival_weight_kg !== undefined && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
            lot.discrepancy_flagged
              ? 'bg-rose-50 text-rose-800 ring-1 ring-rose-200'
              : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
          }`}
        >
          {lot.discrepancy_flagged ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldCheck className="h-4 w-4 shrink-0" />
          )}
          <span>
            {lang === 'kn' ? 'ಸ್ವೀಕಾರ ತೂಕ:' : 'Arrival:'} {lot.arrival_weight_kg}{' '}
            kg · {lang === 'kn' ? 'ವ್ಯತ್ಯಾಸ:' : 'Variance:'} {lot.variance_pct}% (
            {lot.discrepancy_flagged
              ? lang === 'kn'
                ? 'ವ್ಯತ್ಯಾಸ ಪತ್ತೆಯಾಗಿದೆ'
                : 'DISCREPANCY FLAGGED'
              : lang === 'kn'
                ? 'ಸಹಿಷ್ಣುತೆಯೊಳಗೆ'
                : 'RECONCILED OK'}
            )
          </span>
        </div>
      )}

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <button
          type="button"
          onClick={() => setShowAuditProof((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
        >
          {showAuditProof ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
          {lang === 'kn' ? 'ತಾಂತ್ರಿಕ ಆಡಿಟ್ ಪುರಾವೆ' : 'Technical Audit Proof'}
        </button>
        {showAuditProof && (
          <div className="mt-2 break-all font-mono text-xs text-slate-800">
            {lot.chain_head_hash}
          </div>
        )}
      </div>
    </div>
  );
}
