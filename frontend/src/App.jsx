import { useCallback, useEffect, useState } from 'react'
import {
  Columns2,
  PackageCheck,
  Plus,
  QrCode,
  RefreshCw,
  Sprout,
  Truck,
} from 'lucide-react'
import LotQRCard from './components/LotQRCard'
import ReceiverView from './components/ReceiverView'

const FALLBACK_LOTS = [
  {
    lot_code: 'LOT-2026-TOM-001',
    crop: 'Roma Tomatoes',
    weight_kg: 250.0,
    grade: 'A',
    triage_route: 'Cold Chain -> Fresh Market Hub',
    status: 'awaiting_handover',
  },
  {
    lot_code: 'LOT-2026-POT-002',
    crop: 'Russet Potatoes',
    weight_kg: 500.0,
    grade: 'B',
    triage_route: 'Ambient -> Regional Processing',
    status: 'awaiting_handover',
  },
  {
    lot_code: 'LOT-2026-MNG-003',
    crop: 'Alphonso Mangoes',
    weight_kg: 120.0,
    grade: 'A+',
    triage_route: 'Ripening Chamber -> Export Bay',
    status: 'awaiting_handover',
  },
]

export default function App() {
  const [viewMode, setViewMode] = useState('split') // 'split' | 'intake' | 'receiver'
  const [lots, setLots] = useState(FALLBACK_LOTS)
  const [activeLotCode, setActiveLotCode] = useState(FALLBACK_LOTS[0].lot_code)
  const [apiConnected, setApiConnected] = useState(false)
  const [handoverHistory, setHandoverHistory] = useState([])

  const [showNewLotForm, setShowNewLotForm] = useState(false)
  const [newCrop, setNewCrop] = useState('')
  const [newWeight, setNewWeight] = useState('')
  const [newGrade, setNewGrade] = useState('A')
  const [newRoute, setNewRoute] = useState('Cold Chain -> Fresh Market Hub')
  const [lotFormError, setLotFormError] = useState(null)

  const fetchLotsFromApi = useCallback(async () => {
    const response = await fetch('/api/lots')
    if (!response.ok) throw new Error('Backend returned an error')
    return response.json()
  }, [])

  const applyFetchedLots = useCallback((data) => {
    if (Array.isArray(data) && data.length > 0) {
      setLots(data)
      setActiveLotCode((prev) =>
        prev === null ? null : data.some((item) => item.lot_code === prev) ? prev : data[0].lot_code
      )
    }
    setApiConnected(true)
  }, [])

  const loadLots = useCallback(async () => {
    try {
      const data = await fetchLotsFromApi()
      applyFetchedLots(data)
    } catch {
      setApiConnected(false)
    }
  }, [fetchLotsFromApi, applyFetchedLots])

  useEffect(() => {
    let active = true
    fetchLotsFromApi()
      .then((data) => {
        if (active) applyFetchedLots(data)
      })
      .catch(() => {
        if (active) setApiConnected(false)
      })
    return () => {
      active = false
    }
  }, [fetchLotsFromApi, applyFetchedLots])

  const activeLot =
    activeLotCode === null
      ? null
      : lots.find((item) => item.lot_code === activeLotCode) || null

  const handleCreateLot = async (event) => {
    event.preventDefault()
    setLotFormError(null)

    const parsedWeight = Number(newWeight)
    if (!newCrop.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0) {
      setLotFormError('Enter a crop name and a positive intake weight.')
      return
    }

    try {
      const response = await fetch('/api/lots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crop: newCrop.trim(),
          weight_kg: parsedWeight,
          grade: newGrade.trim() || 'A',
          triage_route: newRoute.trim() || 'Cold Chain -> Fresh Market Hub',
        }),
      })
      const created = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(created.detail || 'Failed to register lot')
      }

      setLots((prev) => [...prev, created])
      setActiveLotCode(created.lot_code)
      setNewCrop('')
      setNewWeight('')
      setShowNewLotForm(false)
      setApiConnected(true)
    } catch (err) {
      setLotFormError(err?.message || 'Could not save lot to backend.')
    }
  }

  const handleHandoverComplete = (handoverResult) => {
    setLots((prev) =>
      prev.map((item) =>
        item.lot_code === handoverResult.lot_code
          ? { ...item, status: handoverResult.status }
          : item
      )
    )
    setHandoverHistory((prev) => [handoverResult, ...prev].slice(0, 6))
  }

  const showIntake = viewMode === 'split' || viewMode === 'intake'
  const showReceiver = viewMode === 'split' || viewMode === 'receiver'

  return (
    <div className="harvex-shell">
      <header className="harvex-header no-print">
        <div className="harvex-header-inner">
          <div className="harvex-brand">
            <span className="harvex-logo">
              <Sprout size={22} />
            </span>
            <div>
              <h1>HARVEX</h1>
              <p>Harvest Intake QR Tagging &amp; Receiver Handover</p>
            </div>
          </div>

          <div className="harvex-header-controls">
            <span
              className={`status-pill ${apiConnected ? 'status-pill--ok' : 'status-pill--offline'}`}
            >
              {apiConnected ? 'API Connected (:8000)' : 'API Offline (Demo Seed)'}
            </span>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={loadLots}
              title="Refresh lots from backend"
            >
              <RefreshCw size={14} />
              Sync
            </button>

            <nav className="tab-group" aria-label="Workflow views">
              <button
                type="button"
                className={`tab-btn ${viewMode === 'split' ? 'tab-btn--active' : ''}`}
                onClick={() => setViewMode('split')}
              >
                <Columns2 size={15} />
                Split Screen
              </button>
              <button
                type="button"
                className={`tab-btn ${viewMode === 'intake' ? 'tab-btn--active' : ''}`}
                onClick={() => setViewMode('intake')}
              >
                <QrCode size={15} />
                QR Tag
              </button>
              <button
                type="button"
                className={`tab-btn ${viewMode === 'receiver' ? 'tab-btn--active' : ''}`}
                onClick={() => setViewMode('receiver')}
              >
                <Truck size={15} />
                Receiver
              </button>
            </nav>
          </div>
        </div>
      </header>

      <main className="harvex-main">
        <div className={`workspace-grid ${viewMode === 'split' ? 'workspace-grid--split' : ''}`}>
          {showIntake && (
            <section className="panel" aria-label="Intake QR Tagging">
              <div className="panel-header no-print">
                <div>
                  <h2 className="panel-title">
                    <QrCode size={18} />
                    1. Intake Lot &amp; QR Tag
                  </h2>
                  <p className="panel-subtitle">
                    Generate, copy, or print the harvest lot QR code before dispatch.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setActiveLotCode(null)}
                  >
                    Clear Active
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowNewLotForm((prev) => !prev)}
                  >
                    <Plus size={14} />
                    New Lot
                  </button>
                </div>
              </div>

              {showNewLotForm && (
                <form className="create-lot-form no-print" onSubmit={handleCreateLot}>
                  <div className="form-grid">
                    <div className="form-row-2">
                      <div className="field-group">
                        <label className="field-label" htmlFor="new-crop-input">
                          Crop
                        </label>
                        <input
                          id="new-crop-input"
                          type="text"
                          className="field-input"
                          placeholder="e.g. Red Onions"
                          value={newCrop}
                          onChange={(e) => setNewCrop(e.target.value)}
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label" htmlFor="new-weight-input">
                          Weight (kg)
                        </label>
                        <input
                          id="new-weight-input"
                          type="number"
                          step="0.1"
                          min="0.1"
                          className="field-input"
                          placeholder="e.g. 180"
                          value={newWeight}
                          onChange={(e) => setNewWeight(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-row-2">
                      <div className="field-group">
                        <label className="field-label" htmlFor="new-grade-input">
                          Grade
                        </label>
                        <input
                          id="new-grade-input"
                          type="text"
                          className="field-input"
                          value={newGrade}
                          onChange={(e) => setNewGrade(e.target.value)}
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label" htmlFor="new-route-input">
                          Triage Route
                        </label>
                        <input
                          id="new-route-input"
                          type="text"
                          className="field-input"
                          value={newRoute}
                          onChange={(e) => setNewRoute(e.target.value)}
                        />
                      </div>
                    </div>

                    {lotFormError && (
                      <div className="banner banner--error">
                        <p className="banner-note">{lotFormError}</p>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowNewLotForm(false)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm">
                        Register Lot
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="lot-selector-bar no-print">
                {lots.map((item) => {
                  const isActive = activeLot?.lot_code === item.lot_code
                  return (
                    <button
                      key={item.lot_code}
                      type="button"
                      className={`lot-chip ${isActive ? 'lot-chip--active' : ''}`}
                      onClick={() => setActiveLotCode(item.lot_code)}
                    >
                      <span className="lot-chip-code">{item.lot_code}</span>
                      <span className="lot-chip-meta">
                        {item.crop} · {item.weight_kg} kg
                      </span>
                    </button>
                  )
                })}
              </div>

              <LotQRCard lot={activeLot} />
            </section>
          )}

          {showReceiver && (
            <section className="panel no-print" aria-label="Receiver Handover Verification">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">
                    <PackageCheck size={18} />
                    2. Receiver Handover Check
                  </h2>
                  <p className="panel-subtitle">
                    Scan or enter a lot code and arrival weight to verify against the 3%
                    tolerance threshold.
                  </p>
                </div>
              </div>

              <ReceiverView
                availableLots={lots}
                onHandoverComplete={handleHandoverComplete}
              />
            </section>
          )}
        </div>

        {handoverHistory.length > 0 && (
          <section className="panel handover-log no-print" aria-label="Recent Handovers">
            <div className="panel-header" style={{ marginBottom: '12px' }}>
              <h2 className="panel-title">Session Handover Log</h2>
            </div>
            <div className="log-list">
              {handoverHistory.map((entry, idx) => (
                <div key={`${entry.lot_code}-${idx}`} className="log-item">
                  <span>
                    <strong className="field-input--mono">{entry.lot_code}</strong> — Intake{' '}
                    {entry.intake_weight_kg} kg → Arrival {entry.arrival_weight_kg} kg (
                    {entry.variance_pct}% variance)
                  </span>
                  <span
                    className={`status-pill ${
                      entry.discrepancy_flagged ? 'status-pill--offline' : 'status-pill--ok'
                    }`}
                  >
                    {entry.discrepancy_flagged ? 'Discrepancy Flagged' : 'Within Tolerance'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
