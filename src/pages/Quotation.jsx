import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { company } from '../data/content'
import { getAdminToken, listAdminQuotations, setAdminToken } from '../lib/api'
import {
  QUOTE_HEADER,
  formatCedis,
  formatQuoteDate,
  itemTotal,
  pricedItems,
  quoteStatusLabel,
  quoteSubtotal,
  quoteTotal,
  quotationWhatsAppText,
  termsLines,
  whatsappDigits,
} from '../lib/quotations'
import Button from '../components/Button'

export default function Quotation() {
  const { id } = useParams()
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [shareNote, setShareNote] = useState('')

  useEffect(() => {
    const meta = document.querySelector('meta[name="robots"]')
    const previous = meta?.getAttribute('content')
    if (meta) meta.setAttribute('content', 'noindex, nofollow')
    return () => {
      if (meta) meta.setAttribute('content', previous || 'index, follow')
    }
  }, [])

  useEffect(() => {
    if (!getAdminToken()) {
      window.location.replace('/admin')
      return undefined
    }
    listAdminQuotations()
      .then((data) => {
        const current = (data.quotations || []).find((item) => item.id === id)
        if (!current) setError('Quotation not found.')
        else setQuote(current)
      })
      .catch((err) => {
        if (err.status === 401) {
          setAdminToken('')
          window.location.replace('/admin')
          return
        }
        setError(err.message)
      })
    return undefined
  }, [id])

  if (error) {
    return (
      <main className="receipt-page" style={{ textAlign: 'center' }}>
        <p className="field-error">{error}</p>
        <Link className="field-title" to="/admin#quotations" style={{ display: 'inline-block', marginTop: '1rem', color: 'var(--color-secondary)' }}>
          Back to General cleaning
        </Link>
      </main>
    )
  }

  if (!quote) {
    return <main className="receipt-page" style={{ textAlign: 'center' }}>Loading quotation…</main>
  }

  const discount = Number(quote.discount) || 0
  const digits = whatsappDigits(quote.phone)
  const items = pricedItems(quote)

  function sendWhatsApp() {
    setShareNote('')
    const text = encodeURIComponent(quotationWhatsAppText(quote))
    // Without the client's number, WhatsApp opens and asks who to send it to.
    window.open(digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer')
    if (!digits) setShareNote('Add the client’s phone number to the quotation to open their chat directly.')
  }

  async function copyText() {
    setShareNote('')
    try {
      await navigator.clipboard.writeText(quotationWhatsAppText(quote))
      setShareNote('Quotation copied. Paste it into WhatsApp or a text message.')
    } catch {
      setShareNote('Could not copy on this device. Use Send on WhatsApp instead.')
    }
  }

  return (
    <main className="receipt-page">
      <div className="wrap" style={{ maxWidth: '46rem' }}>
        <div className="receipt-actions">
          <Button variant="whatsapp" onClick={sendWhatsApp}>
            Send on WhatsApp
          </Button>
          <Button type="button" variant="outline" onClick={copyText}>
            Copy for WhatsApp
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            Print or save PDF
          </Button>
          <Button variant="outline" to="/admin#quotations">
            Back to General cleaning
          </Button>
          {shareNote && <p className="field-hint" style={{ width: '100%' }}>{shareNote}</p>}
        </div>

        <article className="receipt-card">
          <img src="/logo.png" alt="" className="receipt-mark" />
          <div className="receipt-body">
            <div className="receipt-head">
              <div>
                <img src="/logo.png" alt="" className="receipt-logo" />
                <h1 className="headline" style={{ marginTop: '0.75rem', fontSize: '1.5rem' }}>{QUOTE_HEADER.name}</h1>
                <p className="field-hint">{QUOTE_HEADER.tagline}</p>
                <p className="field-hint" style={{ marginTop: '0.5rem' }}>
                  Tel: {QUOTE_HEADER.phones}
                  <br />
                  {company.email}
                  <br />
                  {company.serviceArea}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p className="eyebrow">Quotation</p>
                <p className="headline" style={{ fontSize: '1.125rem' }}>{quote.number}</p>
                <p className="field-hint">{formatQuoteDate(quote.date)}</p>
                <p className={`paid-pill ${quote.status === 'accepted' ? 'is-paid' : ''}`}>{quoteStatusLabel(quote.status)}</p>
              </div>
            </div>

            <dl className="receipt-rows" style={{ marginTop: '1.5rem' }}>
              <div>
                <dt className="muted">Client name</dt>
                <dd style={{ margin: 0 }}>{quote.clientName}</dd>
              </div>
              {quote.phone && (
                <div>
                  <dt className="muted">Phone</dt>
                  <dd style={{ margin: 0 }}>{quote.phone}</dd>
                </div>
              )}
              {quote.location && (
                <div>
                  <dt className="muted">Location</dt>
                  <dd style={{ margin: 0 }}>{quote.location}</dd>
                </div>
              )}
              <div>
                <dt className="muted">Type of cleaning</dt>
                <dd style={{ margin: 0 }}>{quote.cleaningType}</dd>
              </div>
            </dl>

            <p className="eyebrow" style={{ marginTop: '1.75rem' }}>Price breakdown</p>
            <table className="invoice-table" style={{ marginTop: '0.5rem' }}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="right">Number</th>
                  <th className="right">Price</th>
                  <th className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={index}>
                    <td>{item.label || 'Other'}</td>
                    <td className="right">{item.counted ? item.quantity : '—'}</td>
                    <td className="right">{formatCedis(item.unitPrice)}</td>
                    <td className="right">{formatCedis(itemTotal(item))}</td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ color: 'var(--color-muted)' }}>No prices added yet.</td>
                  </tr>
                )}
              </tbody>
            </table>

            <dl className="receipt-rows">
              <div>
                <dt className="muted">Subtotal</dt>
                <dd style={{ margin: 0 }}>{formatCedis(quoteSubtotal(quote))}</dd>
              </div>
              {discount > 0 && (
                <div>
                  <dt className="muted">Discount</dt>
                  <dd style={{ margin: 0 }}>− {formatCedis(discount)}</dd>
                </div>
              )}
            </dl>

            <div className="receipt-total">
              <p className="field-hint" style={{ fontWeight: 600, margin: 0 }}>Total</p>
              <p className="headline" style={{ margin: 0 }}>{formatCedis(quoteTotal(quote))}</p>
            </div>

            {quote.scope.length > 0 && (
              <section className="quote-section">
                <p className="eyebrow">Scope of work</p>
                <ul className="quote-list">
                  {quote.scope.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </section>
            )}

            {quote.notIncluded && (
              <p className="quote-section" style={{ lineHeight: 1.5 }}>
                <strong>Not included:</strong> {quote.notIncluded}
              </p>
            )}

            <section className="quote-section">
              <p className="eyebrow">Terms &amp; conditions</p>
              <ul className="quote-list">
                {termsLines(quote).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>

            {quote.notes && (
              <p className="field-hint" style={{ marginTop: '1.25rem', lineHeight: 1.5, whiteSpace: 'pre-line' }}>{quote.notes}</p>
            )}
          </div>
        </article>
      </div>
    </main>
  )
}
