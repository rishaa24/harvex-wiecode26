import { useCallback, useState } from 'react';
import IntakeForm from './components/IntakeForm';
import LotQRCard from './components/LotQRCard';
import SyncStatusBar from './components/SyncStatusBar';
import ChainVerifyPanel from './components/ChainVerifyPanel';

const TABS = [
  { id: 'intake', en: 'Farmer / FPO Intake', kn: '\u0cb0\u0cc8\u0ca4 / FPO \u0ca8\u0ccb\u0c82\u0ca6\u0ca3\u0cbf' },
  { id: 'receiver', en: 'Warehouse / Mandi Receiver', kn: '\u0c97\u0ccb\u0ca6\u0cbe\u0cae\u0cc1 / \u0cae\u0c82\u0ca1\u0cbf \u0cb8\u0ccd\u0cb5\u0cc0\u0c95\u0cbe\u0cb0' },
  { id: 'audit', en: 'Chain Audit & Local DB', kn: '\u0c9a\u0cc8\u0ca8\u0ccd \u0c86\u0ca1\u0cbf\u0c9f\u0ccd \u0cae\u0ca4\u0ccd\u0ca4\u0cc1 \u0cb8\u0ccd\u0ca5\u0cb3\u0cc0\u0caf DB' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('intake');
  const [lang, setLang] = useState('en');
  const [latestLot, setLatestLot] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const bumpRefresh = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  const handleLotReady = useCallback(
    (lot) => {
      if (lot) {
        setLatestLot(lot);
      }
      bumpRefresh();
    },
    [bumpRefresh]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <SyncStatusBar
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'en' ? 'kn' : 'en'))}
        onSyncComplete={bumpRefresh}
        refreshKey={refreshKey}
      />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight">HARVEX</h1>
            <p className="text-xs text-slate-500">
              {lang === 'en'
                ? 'Offline-First Produce Intake, Triage & Provenance'
                : '\u0c86\u0cab\u0ccd\u0cb2\u0cc8\u0ca8\u0ccd \u0cac\u0cc6\u0cb3\u0cc6 \u0ca8\u0ccb\u0c82\u0ca6\u0ca3\u0cbf, \u0cb5\u0cbf\u0c82\u0c97\u0ca1\u0ca3\u0cc6 \u0cae\u0ca4\u0ccd\u0ca4\u0cc1 \u0ca6\u0cbe\u0c96\u0cb2\u0cc6'}
            </p>
          </div>

          <nav aria-label="Role switcher" className="flex flex-wrap gap-2">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {lang === 'en' ? tab.en : tab.kn}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {activeTab === 'intake' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="lg:col-span-7">
              <IntakeForm
                lang={lang}
                onLotCreated={handleLotReady}
                onQueueFlush={bumpRefresh}
              />
            </section>

            <section className="lg:col-span-5">
              {latestLot ? (
                <LotQRCard lot={latestLot} lang={lang} refreshKey={refreshKey} />
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
                  {lang === 'en'
                    ? 'Submit a lot or sync an offline lot to generate its triage pass and printable QR dispatch card.'
                    : '\u0cb5\u0cbf\u0c82\u0c97\u0ca1\u0ca3\u0cc6 \u0caa\u0cbe\u0cb8\u0ccd \u0cae\u0ca4\u0ccd\u0ca4\u0cc1 \u0cae\u0cc1\u0ca6\u0ccd\u0cb0\u0cbf\u0cb8\u0cac\u0cb9\u0cc1\u0ca6\u0cbe\u0ca6 QR \u0c95\u0cbe\u0cb0\u0ccd\u0ca1\u0ccd \u0caa\u0ca1\u0cc6\u0caf\u0cb2\u0cc1 \u0cb2\u0cbe\u0c9f\u0ccd \u0cb8\u0cb2\u0ccd\u0cb2\u0cbf\u0cb8\u0cbf \u0c85\u0ca5\u0cb5\u0cbe \u0cb8\u0cbf\u0c82\u0c95\u0ccd \u0cae\u0cbe\u0ca1\u0cbf.'}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'receiver' && (
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {lang === 'en' ? 'Warehouse / Mandi Receiver' : '\u0c97\u0ccb\u0ca6\u0cbe\u0cae\u0cc1 / \u0cae\u0c82\u0ca1\u0cbf \u0cb8\u0ccd\u0cb5\u0cc0\u0c95\u0cbe\u0cb0'}
              </h2>
              <span className="text-xs text-slate-500">Sync #{refreshKey}</span>
            </div>
            <ChainVerifyPanel
              mode="receiver"
              latestLot={latestLot}
              refreshKey={refreshKey}
              onReconcile={bumpRefresh}
              lang={lang}
            />
          </section>
        )}

        {activeTab === 'audit' && (
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {lang === 'en' ? 'Chain Audit & Local DB' : '\u0c9a\u0cc8\u0ca8\u0ccd \u0c86\u0ca1\u0cbf\u0c9f\u0ccd \u0cae\u0ca4\u0ccd\u0ca4\u0cc1 \u0cb8\u0ccd\u0ca5\u0cb3\u0cc0\u0caf DB'}
              </h2>
              <span className="text-xs text-slate-500">Sync #{refreshKey}</span>
            </div>
            <ChainVerifyPanel
              mode="audit"
              latestLot={latestLot}
              refreshKey={refreshKey}
              lang={lang}
            />
          </section>
        )}
      </main>
    </div>
  );
}
