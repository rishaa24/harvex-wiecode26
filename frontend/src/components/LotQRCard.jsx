import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Printer, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'

/**
 * Displays a printable QR tag card for an active harvest lot,
 * or a placeholder when no lot is selected.
 */
export default function LotQRCard({ lot }) {
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  if (!lot || !lot.lot_code) {
    return (
      <div className="qr-card qr-card--empty" role="region" aria-label="Lot QR Card Placeholder">
        <QrCode size={40} strokeWidth={1.6} />
        <h3>No Active Lot Selected</h3>
        <p>
          Select an intake lot above or register a new harvest batch to generate a
          scannable QR handover tag.
        </p>
      </div>
    )
  }

  const handleCopyLotCode = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lot.lot_code)
      } else {
        const tempInput = document.createElement('textarea')
        tempInput.value = lot.lot_code
        tempInput.setAttribute('readonly', '')
        tempInput.style.position = 'absolute'
        tempInput.style.left = '-9999px'
        document.body.appendChild(tempInput)
        tempInput.select()
        document.execCommand('copy')
        document.body.removeChild(tempInput)
      }
      setCopied(true)
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const handlePrintTag = () => {
    window.print()
  }

  return (
    <article className="qr-card printable-lot-card" aria-label={`QR Tag for ${lot.lot_code}`}>
      <div className="qr-card-top">
        <span className="qr-lot-badge">{lot.lot_code}</span>
        <span className="qr-grade-pill">Grade {lot.grade}</span>
      </div>

      <div className="qr-card-body">
        <div className="qr-code-frame">
          <QRCodeSVG
            value={lot.lot_code}
            size={172}
            level="M"
            marginSize={2}
            title={`QR code for ${lot.lot_code}`}
          />
        </div>

        <div className="qr-details-grid">
          <div className="qr-field">
            <span className="qr-field-label">Crop</span>
            <span className="qr-field-value">{lot.crop}</span>
          </div>

          <div className="qr-field">
            <span className="qr-field-label">Intake Weight</span>
            <span className="qr-field-value">{Number(lot.weight_kg).toFixed(2)} kg</span>
          </div>

          <div className="qr-field">
            <span className="qr-field-label">Triage Route</span>
            <span className="qr-field-value">{lot.triage_route}</span>
          </div>
        </div>
      </div>

      <div className="qr-card-actions no-print">
        <button type="button" className="btn btn-secondary" onClick={handleCopyLotCode}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Copied!' : 'Copy Lot Code'}
        </button>

        <button type="button" className="btn btn-primary" onClick={handlePrintTag}>
          <Printer size={16} />
          Print Tag
        </button>
      </div>
    </article>
  )
}
