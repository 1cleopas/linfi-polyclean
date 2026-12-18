import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { company, payment } from '../data/content'
import PaymentDetails from '../components/PaymentDetails'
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
import { buildQuotationPdf } from '../lib/receiptPdf'
import Button from '../components/Button'

function pdfCedis(amount) {
  return formatCedis(amount).replace('GH₵', 'GHS ')
}

export function quotationPdf(quote) {
  const discount = Number(quote.discount) || 0
  return buildQuotationPdf({
    number: quote.number,
    date: formatQuoteDate(quote.date),
    status: quoteStatusLabel(quote.status),
    header: {
      name: QUOTE_HEADER.name,
      tagline: QUOTE_HEADER.tagline,
      phone: `Tel: ${QUOTE_HEADER.phones}`,
      email: company.email,
      serviceArea: company.serviceArea,
    },
    client: {
      name: quote.clientName,
      details: [
        ['Phone', quote.phone],
        ['Location', quote.location],
        ['Type of cleaning', quote.cleaningType],
      ],
    },
    items: pricedItems(quote).map((item) => ({
      label: item.label || 'Other',
      quantity: item.counted ? String(item.quantity) : '-',
      unitPrice: pdfCedis(item.unitPrice),
      amount: pdfCedis(itemTotal(item)),
    })),
    subtotal: pdfCedis(quoteSubtotal(quote)),
    discount: discount ? pdfCedis(discount) : '',
    total: pdfCedis(quoteTotal(quote)),
    scope: quote.scope || [],
    notIncluded: quote.notIncluded,
    terms: termsLines(quote).map((term) => term.replace(/GH₵/g, 'GHS ')),
    notes: quote.notes,
    payment,
  })
}

export default function Quotation() {
  const { id } = useParams()
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [shareNote, setShareNote] = useState('')
  const [sending, setSending] = useState(false)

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

  async function sendPdf() {
    setShareNote('')
    setSending(true)
    try {
      const filename = `Quotation ${quote.number}.pdf`
      const blob = await quotationPdf(quote)
      const file = new File([blob], filename, { type: 'application/pdf' })
      const caption = `Quotation ${quote.number} for ${quote.clientName} from ${QUOTE_HEADER.name}: ${quote.cleaningType}, ${formatCedis(quoteTotal(quote))}. Valid for ${Number(quote.validDays) || 7} days. Pay by MoMo: dial *170#, MoMoPay, Merchant ID ${payment.merchantId} (${payment.merchantName}), reference ${quote.number}.`

      // On phones this opens the share sheet, where WhatsApp sends the PDF itself.
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: filename, text: caption })
          return
        } catch (err) {
          if (err?.name === 'AbortError') return
        }
      }

      // Computers cannot attach files to WhatsApp from a web page: save the PDF and open the chat.
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)

      if (digits) {
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer')
        setShareNote(`${filename} is in your Downloads. In the WhatsApp chat that opened, tap the paperclip, choose Document, and select that file.`)
      } else {
        setShareNote(`${filename} is in your Downloads. Add the client’s phone number to the quotation to open their WhatsApp chat directly.`)
      }
    } catch {
      setShareNote('The PDF could not be created. Try again, or use Print or save PDF.')
    } finally {
      setSending(false)
    }
  }

  async function copyText() {
    setShareNote('')
    try {
      await navigator.clipboard.writeText(quotationWhatsAppText(quote))
      setShareNote('Quotation copied. Paste it into WhatsApp or a text message.')
    } catch {
      setShareNote('Could not copy on this device. Use Send PDF on WhatsApp instead.')
    }
  }

  return (
    <main className="receipt-page">
      <div className="wrap" style={{ maxWidth: '46rem' }}>
        <div className="receipt-actions">
          <Button variant="whatsapp" onClick={sendPdf} disabled={sending}>
            {sending ? 'Preparing PDF…' : 'Send PDF on WhatsApp'}
          </Button>
          <Button type="button" variant="outline" onClick={copyText}>
            Copy as text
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

            <PaymentDetails reference={quote.number} />
          </div>
        </article>
      </div>
    </main>
  )
}
