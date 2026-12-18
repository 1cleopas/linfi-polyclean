import { readList, storageLabel, writeList } from './db.js'

// Quotations for general cleaning of houses and offices, priced room by room.
// Must match CLEANING_TYPES and QUOTE_STATUSES in src/lib/quotations.js.
const CLEANING_TYPES = ['Deep Cleaning', 'Normal Cleaning', 'Post-Construction Cleaning', 'Move-In Cleaning']
const STATUSES = ['draft', 'sent', 'accepted', 'declined']

function readQuotations() {
  return readList('quotations')
    .filter((quote) => quote && typeof quote === 'object' && quote.id)
    .map(normalizeQuotation)
}

function writeQuotations(quotations) {
  return writeList('quotations', quotations)
}

function invalidError(message) {
  const error = new Error(message)
  error.code = 'INVALID'
  return error
}

function text(value, max = 500) {
  return String(value ?? '').trim().slice(0, max)
}

function money(value) {
  if (value === '' || value == null) return 0
  const amount = Number(value)
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0
}

function wholeNumber(value, fallback) {
  if (value === '' || value == null) return fallback
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number) : fallback
}

function normalizeItem(item) {
  const counted = Boolean(item?.counted)
  return {
    label: text(item?.label, 120),
    counted,
    // Rooms that are counted (bedrooms, toilets, offices) carry a number; the rest are one flat price.
    quantity: counted ? wholeNumber(item?.quantity, 0) : 1,
    unitPrice: money(item?.unitPrice),
  }
}

function normalizeQuotation(quote) {
  const items = Array.isArray(quote.items) ? quote.items.map(normalizeItem).slice(0, 40) : []
  const scope = Array.isArray(quote.scope) ? quote.scope.map((line) => text(line, 300)).filter(Boolean).slice(0, 40) : []
  return {
    id: quote.id,
    number: text(quote.number, 40),
    createdAt: quote.createdAt,
    updatedAt: quote.updatedAt,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(quote.date || '')) ? quote.date : '',
    clientName: text(quote.clientName, 120),
    phone: text(quote.phone, 40),
    location: text(quote.location, 200),
    cleaningType: CLEANING_TYPES.includes(quote.cleaningType) ? quote.cleaningType : CLEANING_TYPES[0],
    status: STATUSES.includes(quote.status) ? quote.status : 'draft',
    items,
    discount: money(quote.discount),
    scope,
    notIncluded: text(quote.notIncluded, 500),
    duration: text(quote.duration, 120),
    depositPercent: Math.min(100, Math.max(0, wholeNumber(quote.depositPercent, 50))),
    validDays: Math.min(365, Math.max(1, wholeNumber(quote.validDays, 7))),
    notes: text(quote.notes, 1000),
  }
}

function validate(quote) {
  if (!quote.clientName) throw invalidError('Client name is required.')
  if (quote.items.some((item) => item.quantity < 0 || item.unitPrice < 0)) {
    throw invalidError('Numbers and prices cannot be negative.')
  }
  if (quote.discount < 0) throw invalidError('Discount cannot be negative.')
  return quote
}

// LPC-001, LPC-002, … as in the quotation template.
function nextNumber(quotations) {
  const highest = quotations
    .map((quote) => /^LPC-(\d+)$/.exec(quote.number))
    .filter(Boolean)
    .map((match) => Number.parseInt(match[1], 10) || 0)
    .reduce((max, value) => Math.max(max, value), 0)
  return `LPC-${String(highest + 1).padStart(3, '0')}`
}

export function quotationsFilePath() {
  return storageLabel('quotations')
}

export function listQuotations() {
  return readQuotations().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

export async function createQuotation(input) {
  const existing = readQuotations()
  const now = new Date().toISOString()
  const quote = validate(
    normalizeQuotation({
      ...input,
      id: crypto.randomUUID(),
      number: text(input.number, 40) || nextNumber(existing),
      createdAt: now,
      updatedAt: now,
      date: input.date || now.slice(0, 10),
    }),
  )
  if (existing.some((item) => item.number === quote.number)) {
    throw invalidError('That quotation number is already used.')
  }
  await writeQuotations([...existing, quote])
  return quote
}

export async function updateQuotation(id, patch) {
  const quotations = readQuotations()
  const index = quotations.findIndex((quote) => quote.id === id)
  if (index === -1) return null

  const current = quotations[index]
  const next = validate(
    normalizeQuotation({
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
      number: text(patch.number ?? current.number, 40) || current.number,
    }),
  )
  if (quotations.some((item) => item.id !== id && item.number === next.number)) {
    throw invalidError('That quotation number is already used.')
  }
  quotations[index] = next
  await writeQuotations(quotations)
  return next
}

export async function deleteQuotation(id) {
  const quotations = readQuotations()
  const next = quotations.filter((quote) => quote.id !== id)
  if (next.length === quotations.length) return false
  await writeQuotations(next)
  return true
}
