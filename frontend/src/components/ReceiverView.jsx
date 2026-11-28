import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Link2,
  Loader2,
  Search,
} from 'lucide-react'

const SCANNER_REGION_ID = 'harvex-qr-scanner-region'
const DEFAULT_TOLERANCE_PCT = 2.0

function extractLotCodeFromScan(rawText) {
  const trimmed = String(rawText || '').trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed && typeof parsed.lot_code === 'string' && parsed.lot_code.trim()) {
        return parsed.lot_code.trim()
      }
    } catch {
      // Fall back to raw scanned string if payload is not valid JSON
    }
  }
  return trimmed
}

/**
 * Receiver handover console supporting optional camera QR scanning,
 * live GET /api/lots/{lot_code} lookup, 2.0% transit variance preview,
 * and POST /api/handover verification with chain_head_hash output.
 */
export default function ReceiverView({ availableLots = [], onHandoverComplete }) {
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerError, setScannerError] = useState(null)

  const [lotCode, setLotCode] = useState('')
  const [lotDetails, setLotDetails] = useState(null)
  const [lotLoading, setLotLoading] = useState(false)
  const [lotLookupError, setLotLookupError] = useState(null)

  const [arrivalWeight, setArrivalWeight] = useState('')
  const [tolerancePct, setTolerancePct] = useState(DEFAULT_TOLERANCE_PCT)
  const [notes, setNotes] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [result, setResult] = useState(null)

  const scannerRef = useRef(null)
  const lastFetchedCodeRef = useRef('')

  const findInAvailableLots = useCallback(
    (targetCode) =>
      availableLots.find(
        (item) =>
          String(item.lot_code || '').trim().toUpperCase() ===
          String(targetCode || '').trim().toUpperCase()
      ) || null,
    [availableLots]
  )

  const fetchLotDetails = useCallback(
    async (rawCode) => {
      const code = String(rawCode || '').trim()
      if (!code) {
        lastFetchedCodeRef.current = ''
        setLotDetails(null)
        setLotLookupError(null)
        setLotLoading(false)
        return
      }

      lastFetchedCodeRef.current = code
      setLotLoading(true)
      setLotLookupError(null)

      try {
        const response = await fetch(`/api/lots/${encodeURIComponent(code)}`)
        if (response.ok) {
          const data = await response.json()
          setLotDetails(data)
          setLotLookupError(null)
          return
        }

        const fallbackMatch = findInAvailableLots(code)
        if (fallbackMatch) {
          setLotDetails(fallbackMatch)
          setLotLookupError(null)
          return
        }

        const errData = await response.json().catch(() => ({}))
        setLotDetails(null)
        setLotLookupError(
          errData.detail ||
            (response.status === 404
              ? `Lot '${code}' not found.`
              : `Failed to fetch lot (${response.status})`)
        )
      } catch (err) {
        const fallbackMatch = findInAvailableLots(code)
        if (fallbackMatch) {
          setLotDetails(fallbackMatch)
          setLotLookupError(null)
        } else {
          setLotDetails(null)
          setLotLookupError(
            err?.message || `Unable to fetch live details for '${code}'.`
          )
        }
      } finally {
        setLotLoading(false)
      }
    },
    [findInAvailableLots]
  )

  useEffect(() => {
    const trimmed = lotCode.trim()
    if (!trimmed) {
      const timer = setTimeout(() => {
        lastFetchedCodeRef.current = ''
        setLotDetails(null)
        setLotLookupError(null)
      }, 0)
      return () => clearTimeout(timer)
    }

    if (trimmed === lastFetchedCodeRef.current) {
      return undefined
    }

    const timer = setTimeout(() => {
      fetchLotDetails(trimmed)
    }, 300)

    return () => clearTimeout(timer)
  }, [lotCode, fetchLotDetails])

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
          const extractedCode = extractLotCodeFromScan(decodedText)
          if (extractedCode) {
            setLotCode(extractedCode)
            setSubmitError(null)
            setScannerError(null)
            setScannerOpen(false)
            fetchLotDetails(extractedCode)
          }
        },
        (scanErrorMessage) => {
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
  }, [scannerOpen, fetchLotDetails])

  const selectedDropdownMatch = availableLots.find(
    (item) => item.lot_code.toUpperCase() === lotCode.trim().toUpperCase()
  )

  const handleSelectLot = (event) => {
    const chosenCode = event.target.value
    setLotCode(chosenCode)
    setSubmitError(null)
    setResult(null)
    fetchLotDetails(chosenCode)
  }

  const handleToggleScanner = () => {
    setScannerError(null)
    setScannerOpen((prev) => !prev)
  }

  const rawExpectedWeight = lotDetails
    ? (lotDetails.weight_kg ?? lotDetails.weight ?? lotDetails.intake_weight_kg ?? 0)
    : null
  const parsedExpectedWeight =
    rawExpectedWeight !== null && !Number.isNaN(Number(rawExpectedWeight))
      ? Number(rawExpectedWeight)
      : null
  const expectedIntakeWeight =
    lotDetails !== null ? (parsedExpectedWeight ?? 0) : null

  const parsedArrivalWeight =
    arrivalWeight !== '' && !Number.isNaN(Number(arrivalWeight))
      ? Number(arrivalWeight)
      : null

  const parsedTolerance =
    tolerancePct !== '' && !Number.isNaN(Number(tolerancePct)) && Number(tolerancePct) >= 0
      ? Number(tolerancePct)
      : DEFAULT_TOLERANCE_PCT

  const hasLivePreview =
    expectedIntakeWeight !== null &&
    expectedIntakeWeight > 0 &&
    parsedArrivalWeight !== null &&
    parsedArrivalWeight > 0

  const previewVariancePct = hasLivePreview
    ? Number(
        (((parsedArrivalWeight - expectedIntakeWeight) / expectedIntakeWeight) * 100).toFixed(
          2
        )
      )
    : null

  const previewDiscrepancyFlagged =
    previewVariancePct !== null ? Math.abs(previewVariancePct) > parsedTolerance : false

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError(null)

    const trimmedCode = lotCode.trim()
    const parsedWeight = Number(arrivalWeight)

    if (!trimmedCode) {
      setSubmitError('Please enter or select a lot code.')
      return
    }
    if (arrivalWeight === '' || Number.isNaN(parsedWeight) || parsedWeight <= 0) {
      setSubmitError('Please enter a valid positive arrival weight in kg.')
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
          tolerance_pct: parsedTolerance,
          notes: notes.trim(),
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.detail || `Handover failed (HTTP ${response.status})`)
      }

      const rawIntakeWeight = data.intake_weight_kg ?? data.weight_kg ?? data.weight ?? 0
      const intakeWeight = Number.isFinite(Number(rawIntakeWeight))
        ? Number(rawIntakeWeight)
        : 0
      const varianceValue = Number.isFinite(Number(data.variance_pct))
        ? Number(data.variance_pct)
        : 0
      const toleranceUsed = Number.isFinite(Number(data.tolerance_pct))
        ? Number(data.tolerance_pct)
        : parsedTolerance
      const discrepancyFlagged = Boolean(data.discrepancy_flagged)

      const signedVariance = `${varianceValue > 0 ? '+' : ''}${varianceValue.toFixed(2)}%`
      const dynamicNote = discrepancyFlagged
        ? `Weight variance of ${signedVariance} exceeds the ${toleranceUsed}% tolerance threshold.`
        : `Weight variance of ${signedVariance} is within the ${toleranceUsed}% tolerance threshold.`

      const normalizedResult = {
        ...data,
        intake_weight_kg: intakeWeight,
        arrival_weight_kg: Number(data.arrival_weight_kg ?? parsedWeight),
        variance_pct: varianceValue,
        tolerance_pct: toleranceUsed,
        discrepancy_flagged: discrepancyFlagged,
        discrepancy_note: dynamicNote,
        chain_head_hash: data.chain_head_hash || null,
      }

      setResult(normalizedResult)
      if (data.lot_code) {
        setLotDetails((prev) => ({ ...(prev || {}), ...data }))
      }

      if (typeof onHandoverComplete === 'function') {
        await onHandoverComplete(normalizedResult)
      }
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
              Quick Lot Selector
            </label>
            <select
              id="lot-quick-select"
              className="field-input"
              value={selectedDropdownMatch ? selectedDropdownMatch.lot_code : ''}
              onChange={handleSelectLot}
            >
              <option value="">-- Select an available lot --</option>
              {availableLots.map((item) => {
                const itemWeight = Number(
                  item.weight_kg ?? item.weight ?? item.intake_weight_kg ?? 0
                )
                return (
                  <option key={item.lot_code} value={item.lot_code}>
                    {item.lot_code} — {item.crop ?? 'Unknown'} (
                    {Number.isFinite(itemWeight) ? itemWeight : 0} kg)
                  </option>
                )
              })}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="lot-code-input">
              Lot Code (Manual / Scanned)
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                id="lot-code-input"
                type="text"
                className="field-input field-input--mono"
                placeholder="e.g. HVX-TOMATO-..."
                value={lotCode}
                onChange={(e) => setLotCode(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fetchLotDetails(lotCode)}
                disabled={!lotCode.trim() || lotLoading}
                title="Fetch live lot details"
              >
                {lotLoading ? <Loader2 size={15} /> : <Search size={15} />}
              </button>
            </div>
          </div>
        </div>

        {lotLoading && (
          <div className="field-hint" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Loader2 size={14} />
            Fetching live lot details from registry...
          </div>
        )}

        {lotLookupError && (
          <div className="banner banner--info" role="status">
            <div className="banner-head">
              <AlertTriangle size={16} />
              Lot Lookup Notice
            </div>
            <p className="banner-note">{lotLookupError}</p>
          </div>
        )}

        {lotDetails && (
          <div className="qr-card" style={{ padding: '14px' }} aria-label="Expected Lot Details">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '10px',
              }}
            >
              <strong style={{ fontSize: '0.86rem' }}>Expected Lot Details</strong>
              <span className="qr-lot-badge" style={{ fontSize: '0.78rem' }}>
                {lotDetails.lot_code}
              </span>
            </div>

            <div className="form-row-2">
              <div className="qr-field">
                <span className="qr-field-label">Expected Intake Weight</span>
                <span className="qr-field-value">
                  {(expectedIntakeWeight ?? 0).toFixed(2)} kg
                </span>
              </div>
              <div className="qr-field">
                <span className="qr-field-label">Crop</span>
                <span className="qr-field-value">{lotDetails.crop ?? '—'}</span>
              </div>
              <div className="qr-field">
                <span className="qr-field-label">Grade</span>
                <span className="qr-field-value">{lotDetails.grade ?? '—'}</span>
              </div>
              <div className="qr-field">
                <span className="qr-field-label">Triage Route</span>
                <span className="qr-field-value">{lotDetails.triage_route ?? '—'}</span>
              </div>
            </div>
          </div>
        )}

        <div className="form-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="arrival-weight-input">
              Arrival Weight (kg)
            </label>
            <input
              id="arrival-weight-input"
              type="number"
              step="0.01"
              min="0.01"
              className="field-input"
              placeholder={
                expectedIntakeWeight !== null
                  ? `Intake recorded at ${expectedIntakeWeight} kg`
                  : 'Enter measured weight at receiver dock'
              }
              value={arrivalWeight}
              onChange={(e) => setArrivalWeight(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="tolerance-pct-input">
              Transit Tolerance (%)
            </label>
            <input
              id="tolerance-pct-input"
              type="number"
              step="0.1"
              min="0"
              className="field-input"
              value={tolerancePct}
              onChange={(e) => setTolerancePct(e.target.value)}
            />
          </div>
        </div>

        {hasLivePreview && (
          <div
            className={`banner ${
              previewDiscrepancyFlagged ? 'banner--discrepancy' : 'banner--verified'
            }`}
            role="status"
          >
            <div className="banner-head">
              {previewDiscrepancyFlagged ? (
                <AlertTriangle size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}
              Live Variance Preview:{' '}
              {previewDiscrepancyFlagged ? 'Discrepancy Flagged' : 'Within Tolerance'}
            </div>
            <p className="banner-note">
              Variance: <strong>{previewVariancePct > 0 ? '+' : ''}{previewVariancePct}%</strong>{' '}
              ({parsedArrivalWeight.toFixed(2)} kg arrival vs {expectedIntakeWeight.toFixed(2)} kg
              expected; threshold ±{parsedTolerance.toFixed(1)}%).
            </p>
          </div>
        )}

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

      {result && (
        <div
          className={`banner ${
            result.discrepancy_flagged ? 'banner--discrepancy' : 'banner--verified'
          }`}
          role={result.discrepancy_flagged ? 'alert' : 'status'}
        >
          <div className="banner-head">
            {result.discrepancy_flagged ? (
              <AlertTriangle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}
            {result.discrepancy_flagged ? 'Discrepancy Flagged' : 'Within Tolerance'} —{' '}
            {result.lot_code}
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
              <span className="metric-label">Variance (±{result.tolerance_pct}%)</span>
              <span className="metric-value">
                {result.variance_pct > 0 ? '+' : ''}
                {result.variance_pct}%
              </span>
            </div>
          </div>

          <p className="banner-note">{result.discrepancy_note}</p>

          {result.chain_head_hash && (
            <div className="metric-box">
              <span
                className="metric-label"
                style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
              >
                <Link2 size={12} />
                Updated Chain Head Hash
              </span>
              <span
                className="metric-value"
                style={{ fontSize: '0.78rem', wordBreak: 'break-all' }}
              >
                {result.chain_head_hash}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
