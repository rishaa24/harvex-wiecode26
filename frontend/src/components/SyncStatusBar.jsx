import { useCallback, useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff, RefreshCw, Globe, AlertCircle } from 'lucide-react';
import { flushLotQueue } from '../db';

const API_URL =
  import.meta.env?.VITE_API_URL || 'http://localhost:8000/api/lots';

export default function SyncStatusBar({
  pendingCount = 0,
  onSyncComplete,
  lang = 'en',
  onToggleLang,
  apiUrl = API_URL,
}) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

  const syncingRef = useRef(false);
  const onSyncCompleteRef = useRef(onSyncComplete);

  useEffect(() => {
    onSyncCompleteRef.current = onSyncComplete;
  }, [onSyncComplete]);

  const visibleSyncError = pendingCount > 0 ? syncError : '';

  const handleSync = useCallback(async () => {
    if (syncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    syncingRef.current = true;
    setIsSyncing(true);
    setSyncError('');

    try {
      const result = await flushLotQueue({ apiUrl });
      if (result?.errors?.length > 0) {
        setSyncError(
          result.errors[0]?.message ||
            (lang === 'kn'
              ? 'ಸಿಂಕ್ ವಿಫಲವಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Sync failed. Please retry.')
        );
      }
      if (onSyncCompleteRef.current) {
        await onSyncCompleteRef.current();
      }
    } catch (err) {
      setSyncError(
        err?.message ||
          (lang === 'kn'
            ? 'ಸಿಂಕ್ ವಿಫಲವಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Sync failed. Please retry.')
      );
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [apiUrl, lang]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      handleSync();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleSync]);

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white shadow-md">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-lg font-extrabold tracking-wide text-emerald-400">
          HARVEX
        </span>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
            isOnline
              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
              : 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40'
          }`}
        >
          {isOnline ? (
            <Wifi className="h-3.5 w-3.5" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" />
          )}
          {isOnline
            ? lang === 'kn'
              ? 'ಆನ್ಲೈನ್'
              : 'Online'
            : lang === 'kn'
              ? 'ಆಫ್ಲೈನ್'
              : 'Offline'}
        </span>

        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 ring-1 ring-slate-700">
          {lang === 'kn' ? 'ಸರದಿಯಲ್ಲಿ' : 'Queued'}:{' '}
          <strong className="text-amber-400">{pendingCount}</strong>
        </span>

        {isSyncing && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            {lang === 'kn' ? 'ಸಿಂಕ್ ಆಗುತ್ತಿದೆ...' : 'Syncing...'}
          </span>
        )}

        {visibleSyncError && (
          <span
            role="alert"
            className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-300 ring-1 ring-rose-400/40"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {visibleSyncError}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSync}
          disabled={!isOnline || isSyncing || pendingCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
          />
          {lang === 'kn' ? 'ಈಗ ಸಿಂಕ್ ಮಾಡಿ' : 'Sync Now'}
        </button>

        <button
          type="button"
          onClick={onToggleLang}
          aria-label={
            lang === 'en' ? 'Switch language to Kannada' : 'Switch language to English'
          }
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-100 ring-1 ring-slate-600 transition hover:bg-slate-700"
        >
          <Globe className="h-3.5 w-3.5 text-emerald-400" />
          {lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}
        </button>
      </div>
    </header>
  );
}
