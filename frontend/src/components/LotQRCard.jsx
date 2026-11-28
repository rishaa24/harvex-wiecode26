export default function LotQRCard({ lot, lang = 'en' }) {
  if (!lot) return null;

  const lotCode = lot.lot_code || lot.lotCode || lot.id || 'LOT';
  const grade = lot.grade || lot.agmark_grade || lot.triage_grade || 'GRADED';
  const route = lot.triage_route || lot.route || lot.dispatch_route || 'STANDARD';
  const storageHours = lot.safe_storage_hours ?? lot.storage_hours ?? '-';
  const chainHash = lot.chain_head_hash || lot.chain_hash || lot.hash || '';

  const qrPayload = encodeURIComponent(
    JSON.stringify({ lot_code: lotCode, grade, route, chain_hash: chainHash })
  );
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${qrPayload}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            {lang === 'en' ? 'QR Dispatch Pass' : 'QR ರವಾನೆ ಪಾಸ್'}
          </p>
          <h3 className="mt-1 text-lg font-bold text-slate-900">{lotCode}</h3>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
        >
          {lang === 'en' ? 'Print Pass' : 'ಪಾಸ್ ಮುದ್ರಿಸಿ'}
        </button>
      </div>

      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <img
          src={qrUrl}
          alt={`QR code for ${lotCode}`}
          className="h-40 w-40 rounded-lg border border-slate-200 p-1"
        />
        <div className="w-full space-y-2 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{lang === 'en' ? 'Grade' : 'ದರ್ಜೆ'}:</span>
            <span className="font-semibold text-slate-900">{grade}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{lang === 'en' ? 'Triage Route' : 'ವಿಂಗಡಣೆ ಮಾರ್ಗ'}:</span>
            <span className="font-semibold text-slate-900">{route}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{lang === 'en' ? 'Safe Storage (hrs)' : 'ಸುರಕ್ಷಿತ ಸಂಗ್ರಹ (ಗಂಟೆ)'}:</span>
            <span className="font-semibold text-slate-900">{storageHours}</span>
          </div>
          {chainHash && (
            <div className="pt-1">
              <span className="block text-xs text-slate-500">
                {lang === 'en' ? 'Chain Hash' : 'ಚೈನ್ ಹ್ಯಾಶ್'}
              </span>
              <span className="break-all font-mono text-xs text-slate-700">{chainHash}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
