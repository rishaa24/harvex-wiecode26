import { useCallback, useEffect, useState } from 'react';
import SyncStatusBar from './components/SyncStatusBar';
import IntakeForm from './components/IntakeForm';
import { getQueuedCount, subscribeQueueChange } from './db';

async function readQueueCount() {
  try {
    return await getQueuedCount();
  } catch {
    return 0;
  }
}

export default function App() {
  const [lang, setLang] = useState('en');
  const [pendingCount, setPendingCount] = useState(0);
  const [activeTab, setActiveTab] = useState('intake');
  const [latestLot, setLatestLot] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refreshQueueCount = useCallback(async () => {
    const count = await readQueueCount();
    setPendingCount(count);
  }, []);

  const handleSyncComplete = useCallback(async () => {
    await refreshQueueCount();
    setRefreshKey((prev) => prev + 1);
  }, [refreshQueueCount]);

  useEffect(() => {
    let cancelled = false;
    const syncCount = async () => {
      const count = await readQueueCount();
      if (!cancelled) {
        setPendingCount(count);
      }
    };

    void syncCount();
    const unsubscribe = subscribeQueueChange(() => {
      void syncCount();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <SyncStatusBar
        pendingCount={pendingCount}
        onSyncComplete={handleSyncComplete}
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'en' ? 'kn' : 'en'))}
      />

      <main className="mx-auto max-w-4xl px-4 py-6">
        <nav
          role="tablist"
          aria-label={lang === 'kn' ? 'ಪ್ರಮುಖ ವಿಭಾಗಗಳು' : 'Primary sections'}
          className="mb-5 flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            id="tab-intake"
            aria-selected={activeTab === 'intake'}
            aria-controls="panel-intake"
            onClick={() => setActiveTab('intake')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'intake'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {lang === 'kn' ? 'ಲಾಟ್ ನೋಂದಣಿ' : 'Lot Intake'}
          </button>

          {/* Slot for Minchan R U: LotQRCard / ReceiverView */}
          <button
            type="button"
            role="tab"
            id="tab-qr-receiver"
            aria-selected={activeTab === 'qr-receiver'}
            aria-controls="panel-qr-receiver"
            onClick={() => setActiveTab('qr-receiver')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'qr-receiver'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {lang === 'kn' ? 'QR / ಸ್ವೀಕಾರಕ' : 'QR & Receiver'}
          </button>

          {/* Slot for Ankitha M: ChainVerify / Lot Feed */}
          <button
            type="button"
            role="tab"
            id="tab-chain-feed"
            aria-selected={activeTab === 'chain-feed'}
            aria-controls="panel-chain-feed"
            onClick={() => setActiveTab('chain-feed')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'chain-feed'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {lang === 'kn' ? 'ಚೈನ್ ಮತ್ತು ಲಾಟ್ ಪಟ್ಟಿ' : 'Chain & Lot Feed'}
          </button>
        </nav>

        <div
          id="panel-intake"
          role="tabpanel"
          aria-labelledby="tab-intake"
          className={activeTab === 'intake' ? 'block' : 'hidden'}
        >
          <IntakeForm
            lang={lang}
            onLotQueued={refreshQueueCount}
            onLotSubmitted={(data) => {
              setLatestLot(data);
              setRefreshKey((prev) => prev + 1);
              refreshQueueCount();
            }}
          />
        </div>

        <section
          id="panel-qr-receiver"
          role="tabpanel"
          aria-labelledby="tab-qr-receiver"
          className={`mx-auto max-w-2xl rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 ${
            activeTab === 'qr-receiver' ? 'block' : 'hidden'
          }`}
        >
          <h2 className="text-base font-bold text-slate-900">
            {lang === 'kn' ? 'QR ಮತ್ತು ಸ್ವೀಕಾರಕ ವೀಕ್ಷಣೆ' : 'QR & Receiver View'}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {lang === 'kn'
              ? 'LotQRCard ಮತ್ತು ReceiverView ಘಟಕಗಳಿಗೆ ಮೀಸಲಾದ ಸ್ಥಳ.'
              : 'Placeholder slot for LotQRCard and ReceiverView.'}
          </p>
          {latestLot?.lot_code && (
            <p className="mt-3 font-mono text-xs text-emerald-700">
              {lang === 'kn' ? 'ಇತ್ತೀಚಿನ ಸಿಂಕ್ ಆದ ಲಾಟ್:' : 'Latest synced lot:'}{' '}
              {latestLot.lot_code}
            </p>
          )}
        </section>

        <section
          id="panel-chain-feed"
          role="tabpanel"
          aria-labelledby="tab-chain-feed"
          data-refresh-key={refreshKey}
          className={`mx-auto max-w-2xl rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 ${
            activeTab === 'chain-feed' ? 'block' : 'hidden'
          }`}
        >
          <h2 className="text-base font-bold text-slate-900">
            {lang === 'kn'
              ? 'ಚೈನ್ ಪರಿಶೀಲನೆ ಮತ್ತು ಲಾಟ್ ಪಟ್ಟಿ'
              : 'Chain Verification & Lot Feed'}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {lang === 'kn'
              ? 'ChainVerify ಮತ್ತು Lot Feed ಘಟಕಗಳಿಗೆ ಮೀಸಲಾದ ಸ್ಥಳ.'
              : 'Placeholder slot for ChainVerify and Lot Feed.'}
          </p>
        </section>
      </main>
    </div>
  );
}
