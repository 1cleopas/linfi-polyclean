// General cleaning quotations (houses and offices), following the LINFI quotation template.
import { payment } from '../data/content'

// The quotation header is separate from the tank-cleaning brand line used on invoices and receipts.
export const QUOTE_HEADER = {
  name: 'LINFI POLYCLEAN ENTERPRISE',
  tagline: 'Professional Cleaning Services',
  phones: '0599842689 / 0241915966',
}

// Must match CLEANING_TYPES and STATUSES in server/quotations.js.
export const CLEANING_TYPES = ['Deep Cleaning', 'Normal Cleaning', 'Post-Construction Cleaning', 'Move-In Cleaning']

export const QUOTE_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'declined', label: 'Declined' },
]

export function quoteStatusLabel(value) {
  return QUOTE_STATUSES.find((item) => item.value === value)?.label || value
}

// Counted rows are priced per room ("3 x GH₵100"); the rest are one flat price.
export const DEFAULT_ITEMS = [
  { label: 'Bedrooms', counted: true },
  { label: 'Living Area', counted: false },
  { label: 'Kitchen', counted: false },
  { label: 'Toilets & Baths', counted: true },
  { label: 'Offices', counted: true },
  { label: 'Boys Quarters', counted: false },
  { label: 'Other', counted: false },
]

export const DEFAULT_SCOPE = [
  'Sweeping, mopping and scrubbing of all floors',
  'Deep cleaning and disinfection of toilets and baths',
  'Cleaning of kitchen surfaces, cabinets and sink',
  'Dusting of walls, windows, doors and ceiling fans',
  'Cleaning of glass windows and mirrors',
  'Removal of cobwebs',
  'General disinfection of the property',
]

export const DEFAULT_NOT_INCLUDED = 'Polytank cleaning, compound washing, sofa washing, fumigation - available at extra cost'

function today() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function emptyQuotation() {
  return {
    number: '',
    date: today(),
    clientName: '',
    phone: '',
    location: '',
    cleaningType: CLEANING_TYPES[0],
    status: 'draft',
    items: DEFAULT_ITEMS.map((item) => ({ ...item, quantity: item.counted ? '' : 1, unitPrice: '' })),
    discount: '',
    scope: [...DEFAULT_SCOPE],
    notIncluded: DEFAULT_NOT_INCLUDED,
    duration: '',
    depositPercent: 50,
    validDays: 7,
    notes: '',
  }
}

export function itemTotal(item) {
  const quantity = item.counted ? Number(item.quantity) || 0 : 1
  return quantity * (Number(item.unitPrice) || 0)
}

// Rows with no price (or no rooms counted) are left off the quotation the customer sees.
export function pricedItems(quote) {
  return (quote.items || []).filter((item) => itemTotal(item) > 0)
}

export function quoteSubtotal(quote) {
  return (quote.items || []).reduce((sum, item) => sum + itemTotal(item), 0)
}

export function quoteTotal(quote) {
  return Math.max(0, quoteSubtotal(quote) - (Number(quote.discount) || 0))
}

export function depositAmount(quote) {
  const percent = Number(quote.depositPercent)
  return Math.round(quoteTotal(quote) * (Number.isFinite(percent) ? percent : 50)) / 100
}

export function formatCedis(amount) {
  return `GH₵${Number(amount || 0).toLocaleString('en-GH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

export function formatQuoteDate(value) {
  if (!value) return ''
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GH', { day: 'numeric', month: 'long', year: 'numeric' })
}

// "Bedrooms: 3 x GH₵100 = GH₵300" or "Kitchen: GH₵150", as in the template.
export function itemLine(item) {
  const label = item.label || 'Other'
  if (item.counted) return `${label}: ${Number(item.quantity) || 0} x ${formatCedis(item.unitPrice)} = ${formatCedis(itemTotal(item))}`
  return `${label}: ${formatCedis(itemTotal(item))}`
}

export function termsLines(quote) {
  const percent = Number(quote.depositPercent)
  const deposit = Number.isFinite(percent) ? percent : 50
  const lines = []
  if (deposit >= 100) {
    lines.push(`Full payment (${formatCedis(quoteTotal(quote))}) to confirm booking`)
  } else if (deposit > 0) {
    lines.push(`${deposit}% deposit (${formatCedis(depositAmount(quote))}) to confirm booking`)
    lines.push(`${100 - deposit}% balance (${formatCedis(quoteTotal(quote) - depositAmount(quote))}) immediately after completion`)
  } else {
    lines.push(`Full payment (${formatCedis(quoteTotal(quote))}) immediately after completion`)
  }
  lines.push('Cleaning chemicals and equipment provided by Linfi Polyclean')
  if (quote.duration) lines.push(`Duration: ${quote.duration}`)
  lines.push(`This quotation is valid for ${Number(quote.validDays) || 7} days`)
  return lines
}

// The quotation as a WhatsApp message, laid out like the template (*text* shows as bold in WhatsApp).
export function quotationWhatsAppText(quote) {
  const discount = Number(quote.discount) || 0
  const lines = [
    `*${QUOTE_HEADER.name}*`,
    QUOTE_HEADER.tagline,
    `Tel: ${QUOTE_HEADER.phones}`,
    '',
    '---',
    '',
    '*QUOTATION*',
    '',
    `*Date:* ${formatQuoteDate(quote.date)}`,
    `*Quotation No:* ${quote.number}`,
    `*Client Name:* ${quote.clientName}`,
  ]
  if (quote.location) lines.push(`*Location:* ${quote.location}`)
  lines.push(`*Type of Cleaning:* ${quote.cleaningType}`, '', '*PRICE BREAKDOWN*', '')
  for (const item of pricedItems(quote)) lines.push(`- ${itemLine(item)}`)
  lines.push('', `*Subtotal: ${formatCedis(quoteSubtotal(quote))}*`)
  if (discount > 0) lines.push(`*Discount: ${formatCedis(discount)}*`)
  lines.push(`*TOTAL: ${formatCedis(quoteTotal(quote))}*`)
  if (quote.scope?.length) {
    lines.push('', '*SCOPE OF WORK*')
    for (const line of quote.scope) lines.push(`- ${line}`)
  }
  if (quote.notIncluded) lines.push('', `*Not Included:* ${quote.notIncluded}`)
  lines.push('', '*TERMS & CONDITIONS*')
  for (const line of termsLines(quote)) lines.push(`- ${line}`)
  if (quote.notes) lines.push('', quote.notes)
  lines.push(
    '',
    '*HOW TO PAY*',
    payment.terms,
    `*Merchant ID:* ${payment.merchantId}`,
    `*Merchant name:* ${payment.merchantName}`,
    `*Reference:* ${quote.number}`,
    `Dial *170# > MoMoPay > Merchant ID ${payment.merchantId} > amount and reference > PIN.`,
  )
  return lines.join('\n')
}

export function whatsappDigits(phone) {
  let raw = String(phone || '').replace(/\D/g, '')
  if (raw.startsWith('00')) raw = raw.slice(2)
  if (raw.startsWith('0')) return `233${raw.slice(1)}`
  if (raw.length === 9) return `233${raw}`
  return raw
}
