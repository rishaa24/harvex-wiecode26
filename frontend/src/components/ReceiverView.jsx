import { useEffect, useRef, useState } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
} from 'lucide-react'

const SCANNER_REGION_ID = 'harvex-qr-scanner-region'

/**
 * Receiver handover console supporting optional camera QR scanning
 * plus always-available manual lot entry, weight verification, and discrepancy alerts.
 */
export default function ReceiverView({ availableLots = [], onHandoverComplete }) {
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerError, setScannerError] = useState(null)

  const [lotCode, setLotCode] = useState('')
  const [arrivalWeight, setArrivalWeight] = useState('')
  const [notes, setNotes] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [result, setResult] = useState(null)

  const scannerRef = useRef(null)

  useEffect(() => {
    if (!scannerOpen) {
      return undefined
    }

    let cancelled = false
    let scannerInstance = null

    try {
      const mountNode = document.getElementById(SCANNER_REGION_ID)
      if (!mountNode) {
        throw new Error('Scanner container is not mounted.')
      }

      scannerInstance = new Html5QrcodeScanner(
        SCANNER_REGION_ID,
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          rememberLastUsedCamera: true,
        },
        false
      )
      scannerRef.current = scannerInstance

      scannerInstance.render(
        (decodedText) => {
          if (cancelled) return
          const cleaned = String(decodedText || '').trim()
          if (cleaned) {
            setLotCode(cleaned)
            setScannerError(null)
            setScannerOpen(false)
          }
        },
        (scanErrorMessage) => {
          // html5-qrcode invokes this callback on every frame without a QR match;
          // only surface explicit permission/hardware errors.
          const msg = String(scanErrorMessage || '')
          if (
            msg.includes('NotAllowedError') ||
            msg.includes('Permission') ||
            msg.includes('NotFoundError')
          ) {
            setScannerError(
              'Camera access unavailable or denied. Use manual lot input or the quick selector below.'
            )
          }
        }
      )
    } catch (err) {
      const errorMessage = err?.message
        ? `Camera scanner could not start (${err.message}). Manual input remains active.`
        : 'Camera scanner could not start. Manual input remains active.'
      queueMicrotask(() => {
        if (!cancelled) {
          setScannerError(errorMessage)
          setScannerOpen(false)
        }
      })
    }

    return () => {
      cancelled = true
      const activeScanner = scannerRef.current || scannerInstance
      scannerRef.current = null
      if (activeScanner) {
        try {
          Promise.resolve(activeScanner.clear()).catch(() => {})
        } catch {
          // Ignore teardown errors when camera never initialized
        }
      }
    }
  }, [scannerOpen])

  const selectedLotMatch = availableLots.find(
    (item) => item.lot_code.toUpperCase() === lotCode.trim().toUpperCase()
  )

  const handleSelectLot = (event) => {
    const chosenCode = event.target.value
    setLotCode(chosenCode)
    setSubmitError(null)
  }

  const handleToggleScanner = () => {
    setScannerError(null)
    setScannerOpen((prev) => !prev)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError(null)

    const trimmedCode = lotCode.trim()
    const parsedWeight = Number(arrivalWeight)

    if (!trimmedCode) {
      setSubmitError('Please enter or select a lot code.')
      return
    }
    if (arrivalWeight === '' || Number.isNaN(parsedWeight) || parsedWeight < 0) {
      setSubmitError('Please enter a valid non-negative arrival weight in kg.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lot_code: trimmedCode,
          arrival_weight_kg: parsedWeight,
          notes: notes.trim(),
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.detail || `Handover failed (HTTP ${response.status})`)
      }

      setResult(data)
      onHandoverComplete?.(data)
    } catch (err) {
      setResult(null)
      setSubmitError(
        err?.message || 'Unable to reach handover API. Ensure backend is running on port 8000.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="receiver-stack">
      <div className="scanner-box">
        <div className="scanner-header">
          <div>
            <strong style={{ fontSize: '0.9rem' }}>QR Camera Scanner</strong>
            <div className="field-hint">
              Optional camera scan — manual lot entry below is always available.
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleToggleScanner}
          >
            {scannerOpen ? <CameraOff size={15} /> : <Camera size={15} />}
            {scannerOpen ? 'Close Camera' : 'Scan QR'}
          </button>
        </div>

        {scannerOpen && <div id={SCANNER_REGION_ID} className="scanner-mount" />}

        {scannerError && (
          <div className="banner banner--info" style={{ marginTop: '12px' }} role="status">
            <div className="banner-head">
              <AlertTriangle size={16} />
              Camera Fallback Active
            </div>
            <p className="banner-note">{scannerError}</p>
          </div>
        )}
      </div>

      <form className="form-grid" onSubmit={handleSubmit}>
        <div className="form-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="lot-quick-select">
              Quick Test Lot Selector
            </label>
            <select
              id="lot-quick-select"
              className="field-input"
              value={selectedLotMatch ? selectedLotMatch.lot_code : ''}
              onChange={handleSelectLot}
            >
              <option value="">-- Select an available lot --</option>
              {availableLots.map((item) => (
                <option key={item.lot_code} value={item.lot_code}>
                  {item.lot_code} — {item.crop} ({item.weight_kg} kg)
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="lot-code-input">
              Lot Code (Manual / Scanned)
            </label>
            <input
              id="lot-code-input"
              type="text"
              className="field-input field-input--mono"
              placeholder="e.g. LOT-2026-TOM-001"
              value={lotCode}
              onChange={(e) => setLotCode(e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="arrival-weight-input">
            Arrival Weight (kg)
          </label>
          <input
            id="arrival-weight-input"
            type="number"
            step="0.01"
            min="0"
            className="field-input"
            placeholder={
              selectedLotMatch
                ? `Intake recorded at ${selectedLotMatch.weight_kg} kg`
                : 'Enter measured weight at receiver dock'
            }
            value={arrivalWeight}
            onChange={(e) => setArrivalWeight(e.target.value)}
          />
          {selectedLotMatch && (
            <span className="field-hint">
              Expected intake weight: <strong>{selectedLotMatch.weight_kg} kg</strong> (±3.0%
              tolerance)
            </span>
          )}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="handover-notes-input">
            Receiver Notes (optional)
          </label>
          <textarea
            id="handover-notes-input"
            rows={2}
            className="field-input"
            placeholder="Seal condition, moisture check, crate count..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? <Loader2 size={16} /> : <ClipboardCheck size={16} />}
          {submitting ? 'Verifying Handover...' : 'Confirm Handover'}
        </button>
      </form>

      {submitError && (
        <div className="banner banner--error" role="alert">
          <div className="banner-head">
            <AlertTriangle size={18} />
            Handover Error
          </div>
          <p className="banner-note">{submitError}</p>
        </div>
      )}

      {result &&
        (result.discrepancy_flagged ? (
          <div className="banner banner--discrepancy" role="alert">
            <div className="banner-head">
              <AlertTriangle size={18} />
              Discrepancy Alert — {result.lot_code}
            </div>
            <div className="banner-metrics">
              <div className="metric-box">
                <span className="metric-label">Intake Weight</span>
                <span className="metric-value">{result.intake_weight_kg} kg</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Arrival Weight</span>
                <span className="metric-value">{result.arrival_weight_kg} kg</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Variance</span>
                <span className="metric-value">{result.variance_pct}%</span>
              </div>
            </div>
            <p className="banner-note">{result.discrepancy_note}</p>
          </div>
        ) : (
          <div className="banner banner--verified" role="status">
            <div className="banner-head">
              <CheckCircle2 size={18} />
              Within Tolerance — {result.lot_code}
            </div>
            <div className="banner-metrics">
              <div className="metric-box">
                <span className="metric-label">Intake Weight</span>
                <span className="metric-value">{result.intake_weight_kg} kg</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Arrival Weight</span>
                <span className="metric-value">{result.arrival_weight_kg} kg</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Variance</span>
                <span className="metric-value">{result.variance_pct}%</span>
              </div>
            </div>
            <p className="banner-note">{result.discrepancy_note}</p>
          </div>
        ))}
    </div>
  )
}
