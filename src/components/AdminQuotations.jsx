import { useMemo, useState } from 'react'
import { CircleDollarSign, ClipboardCheck, Plus, ReceiptText, Trash2 } from 'lucide-react'
import { createAdminQuotation, deleteAdminQuotation, updateAdminQuotation } from '../lib/api'
import {
  CLEANING_TYPES,
  QUOTE_STATUSES,
  emptyQuotation,
  formatCedis,
  formatQuoteDate,
  itemTotal,
  quoteStatusLabel,
  quoteSubtotal,
  quoteTotal,
  quotationWhatsAppText,
} from '../lib/quotations'
import Button from './Button'

// The form keeps the scope of work as one line per task, so it is easy to edit as text.
function toForm(quote) {
  return { ...quote, scopeText: (quote.scope || []).join('\n') }
}

function toPayload(form) {
  const { scopeText, ...rest } = form
  return {
    ...rest,
    scope: String(scopeText || '').split('\n').map((line) => line.trim()).filter(Boolean),
    // Only rows with a price are saved; empty template rows come back when the quotation is reopened.
    items: form.items.filter((item) => itemTotal(item) > 0 || Number(item.unitPrice) > 0),
  }
}

export default function AdminQuotations({ quotations = [], onQuotationsUpdated, onUnauthorized }) {
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')

  const visible = useMemo(
    () => (statusFilter === 'all' ? quotations : quotations.filter((quote) => quote.status === statusFilter)),
    [quotations, statusFilter],
  )
  const awaiting = quotations.filter((quote) => quote.status === 'sent')
  const accepted = quotations.filter((quote) => quote.status === 'accepted')
  const acceptedValue = accepted.reduce((sum, quote) => sum + quoteTotal(quote), 0)

  function openNew() {
    setError('')
    setNote('')
    setForm(toForm(emptyQuotation()))
  }

  function openExisting(quote) {
    setError('')
    setNote('')
    // Show the room rows from the template that this quotation left empty, so they can be filled in later.
    const base = emptyQuotation().items.filter((row) => !quote.items.some((item) => item.label === row.label))
    setForm(toForm({ ...quote, items: [...quote.items, ...base] }))
  }

  function closeForm() {
    setForm(null)
    setError('')
    setNote('')
  }

  function setItem(index, patch) {
    setForm({ ...form, items: form.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) })
  }

  async function saveQuotation(e) {
    e.preventDefault()
    setError('')
    setNote('')
    setSaving(true)
    try {
      const payload = toPayload(form)
      const data = form.id ? await updateAdminQuotation(form.id, payload) : await createAdminQuotation(payload)
      await onQuotationsUpdated?.()
      // Stay open so the quotation can be sent to the client straight away.
      openExisting(data.quotation)
      setNote(`${data.quotation.number} saved. Open it to send the PDF on WhatsApp, or to print it.`)
    } catch (err) {
      if (err.status === 401) onUnauthorized?.()
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function copyText() {
    setNote('')
    try {
      await navigator.clipboard.writeText(quotationWhatsAppText(toPayload(form)))
      setNote('Quotation copied as text. Paste it into WhatsApp.')
    } catch {
      setNote('Could not copy here. Open the quotation and use Copy as text there.')
    }
  }

  async function removeQuotation(id) {
    if (!window.confirm('Delete this quotation?')) return
    try {
      await deleteAdminQuotation(id)
      closeForm()
      await onQuotationsUpdated?.()
    } catch (err) {
      if (err.status === 401) onUnauthorized?.()
      setError(err.message)
    }
  }

  return (
    <section className="salary-section" id="quotations">
      <div className="salary-head">
        <div>
          <p className="eyebrow">Quotations</p>
          <h2 className="headline" style={{ fontSize: '1.125rem' }}>Cleaning quotations</h2>
          <p className="field-hint">
            Price a house or office clean room by room, then send the quotation to the client. Rows left without a price are
            not shown on the quotation.
          </p>
        </div>
        <Button type="button" onClick={openNew}>
          <Plus className="icon-sm" />
          New quotation
        </Button>
      </div>

      <div className="stat-grid salary-stats">
        <div className="stat-card">
          <ClipboardCheck className="icon" />
          <p className="eyebrow" style={{ marginTop: '0.75rem' }}>Quotations</p>
          <p className="headline">{quotations.length}</p>
          <p className="field-hint">{quotations.filter((quote) => quote.status === 'draft').length} draft</p>
        </div>
        <div className="stat-card">
          <ClipboardCheck className="icon" />
          <p className="eyebrow" style={{ marginTop: '0.75rem' }}>Awaiting reply</p>
          <p className="headline">{awaiting.length}</p>
          <p className="field-hint">Sent to the client</p>
        </div>
        <div className="stat-card">
          <CircleDollarSign className="icon" />
          <p className="eyebrow" style={{ marginTop: '0.75rem' }}>Accepted</p>
          <p className="headline">{formatCedis(acceptedValue)}</p>
          <p className="field-hint">{accepted.length} quotation{accepted.length === 1 ? '' : 's'} accepted</p>
        </div>
      </div>

      <label className="field" style={{ maxWidth: '16rem', marginTop: '1.5rem' }}>
        Show
        <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All quotations</option>
          {QUOTE_STATUSES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      {error && !form && <p className="field-error" style={{ marginTop: '1rem' }}>{error}</p>}

      <div className="job-table-wrap">
        <table className="job-table">
          <thead>
            <tr>
              <th>Quotation</th>
              <th>Client</th>
              <th>Type of cleaning</th>
              <th>Status</th>
              <th className="right">Total</th>
              <th className="right">Send</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((quote) => (
              <tr key={quote.id} className="is-clickable" onClick={() => openExisting(quote)}>
                <td>
                  <p style={{ margin: 0, fontWeight: 600, color: 'var(--color-primary)' }}>{quote.number}</p>
                  <p className="field-hint">{formatQuoteDate(quote.date)}</p>
                </td>
                <td>
                  <p style={{ margin: 0, fontWeight: 600, color: 'var(--color-primary)' }}>{quote.clientName}</p>
                  <p className="field-hint">{[quote.location, quote.phone].filter(Boolean).join(' · ') || '—'}</p>
                </td>
                <td>{quote.cleaningType}</td>
                <td>
                  <span className="status-pill">{quoteStatusLabel(quote.status)}</span>
                </td>
                <td className="right" style={{ fontWeight: 600, color: 'var(--color-secondary)' }}>{formatCedis(quoteTotal(quote))}</td>
                <td className="right">
                  <a
                    href={`/admin/quotation/${quote.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="receipt-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ReceiptText className="icon-xs" aria-hidden="true" />
                    Open
                  </a>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--color-muted)' }}>
                  {quotations.length === 0
                    ? 'No quotations yet. Use New quotation to price a general cleaning job.'
                    : 'No quotations match this filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="modal">
          <form onSubmit={saveQuotation} className="modal-card invoice-modal">
            <h2 className="headline" style={{ fontSize: '1.25rem' }}>{form.id ? `Edit ${form.number}` : 'New quotation'}</h2>

            <div className="modal-grid" style={{ marginTop: '1rem' }}>
              <label className="field">
                Client name
                <input
                  className="input"
                  value={form.clientName}
                  onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                  maxLength={120}
                  required
                />
              </label>
              <label className="field">
                Phone
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={40} />
              </label>
              <label className="field">
                Location
                <input
                  className="input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="House or office location"
                  maxLength={200}
                />
              </label>
              <label className="field">
                Type of cleaning
                <select className="select" value={form.cleaningType} onChange={(e) => setForm({ ...form, cleaningType: e.target.value })}>
                  {CLEANING_TYPES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Date
                <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="field">
                Quotation number
                <input
                  className="input"
                  value={form.number}
                  onChange={(e) => setForm({ ...form, number: e.target.value })}
                  placeholder="Auto, e.g. LPC-001"
                  maxLength={40}
                />
              </label>
              <label className="field">
                Status
                <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {QUOTE_STATUSES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <h3 className="field-title" style={{ marginTop: '1.25rem' }}>Price breakdown</h3>
            <p className="field-hint">Tick “Per room” for rows priced per room, such as bedrooms. Leave a row empty to keep it off the quotation.</p>
            <div className="invoice-lines">
              {form.items.map((item, index) => (
                <div className="invoice-line quote-line" key={index}>
                  <label className="field invoice-line-desc">
                    Item
                    <input
                      className="input"
                      value={item.label}
                      onChange={(e) => setItem(index, { label: e.target.value })}
                      placeholder="e.g. Store room"
                      maxLength={120}
                    />
                  </label>
                  <label className="field quote-line-check">
                    <span>Per room</span>
                    <input
                      type="checkbox"
                      checked={Boolean(item.counted)}
                      onChange={(e) => setItem(index, { counted: e.target.checked, quantity: e.target.checked ? '' : 1 })}
                    />
                  </label>
                  <label className="field">
                    Number
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={item.counted ? item.quantity : ''}
                      onChange={(e) => setItem(index, { quantity: e.target.value })}
                      disabled={!item.counted}
                      placeholder={item.counted ? '0' : '—'}
                    />
                  </label>
                  <label className="field">
                    {item.counted ? 'Price each' : 'Price'}
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={item.unitPrice}
                      onChange={(e) => setItem(index, { unitPrice: e.target.value })}
                    />
                  </label>
                  <p className="invoice-line-total">{formatCedis(itemTotal(item))}</p>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Remove row"
                    title="Remove row"
                    onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== index) })}
                  >
                    <Trash2 className="icon-sm" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <div style={{ marginTop: '0.75rem' }}>
              <Button
                type="button"
                variant="outline"
                onClick={() => setForm({ ...form, items: [...form.items, { label: '', counted: false, quantity: 1, unitPrice: '' }] })}
              >
                <Plus className="icon-sm" />
                Add row
              </Button>
            </div>

            <div className="modal-grid" style={{ marginTop: '1rem' }}>
              <label className="field">
                Discount (GH₵)
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form.discount ?? ''}
                  onChange={(e) => setForm({ ...form, discount: e.target.value })}
                />
              </label>
            </div>

            <ul className="price-rows invoice-sums">
              <li>
                <span>Subtotal</span>
                <span>{formatCedis(quoteSubtotal(form))}</span>
              </li>
              {Number(form.discount) > 0 && (
                <li>
                  <span>Discount</span>
                  <span>− {formatCedis(form.discount)}</span>
                </li>
              )}
              <li>
                <span style={{ fontWeight: 600 }}>Total</span>
                <span style={{ color: 'var(--color-secondary)', fontWeight: 700 }}>{formatCedis(quoteTotal(form))}</span>
              </li>
            </ul>

            <label className="field" style={{ marginTop: '1rem' }}>
              Scope of work
              <textarea
                className="textarea"
                rows={7}
                value={form.scopeText}
                onChange={(e) => setForm({ ...form, scopeText: e.target.value })}
              />
              <span className="field-hint">One task per line.</span>
            </label>
            <label className="field" style={{ marginTop: '1rem' }}>
              Not included
              <input
                className="input"
                value={form.notIncluded}
                onChange={(e) => setForm({ ...form, notIncluded: e.target.value })}
                maxLength={500}
              />
            </label>

            <h3 className="field-title" style={{ marginTop: '1.25rem' }}>Terms</h3>
            <div className="modal-grid">
              <label className="field">
                Duration
                <input
                  className="input"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: e.target.value })}
                  placeholder="e.g. 6 hours, or 2 days"
                  maxLength={120}
                />
              </label>
              <label className="field">
                Deposit to confirm (%)
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={form.depositPercent}
                  onChange={(e) => setForm({ ...form, depositPercent: e.target.value })}
                />
              </label>
              <label className="field">
                Valid for (days)
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={form.validDays}
                  onChange={(e) => setForm({ ...form, validDays: e.target.value })}
                />
              </label>
            </div>
            <label className="field" style={{ marginTop: '1rem' }}>
              Extra note on the quotation
              <textarea
                className="textarea"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional"
                maxLength={1000}
              />
            </label>

            {note && <p className="field-hint" style={{ marginTop: '0.75rem', color: 'var(--color-secondary)', fontWeight: 600 }}>{note}</p>}
            {error && <p className="field-error" style={{ marginTop: '0.75rem' }}>{error}</p>}
            <div className="admin-actions" style={{ marginTop: '1.5rem', flexWrap: 'wrap' }}>
              <Button type="submit" disabled={saving}>{form.id ? 'Save changes' : 'Save quotation'}</Button>
              <Button type="button" variant="outline" onClick={closeForm}>
                Close
              </Button>
              {form.id && (
                <Button variant="whatsapp" href={`/admin/quotation/${form.id}`} target="_blank" rel="noreferrer">
                  Open quotation
                </Button>
              )}
              {form.id && (
                <Button type="button" variant="outline" onClick={copyText}>
                  Copy as text
                </Button>
              )}
              {form.id && (
                <Button type="button" variant="ghost" onClick={() => removeQuotation(form.id)}>
                  Delete
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
