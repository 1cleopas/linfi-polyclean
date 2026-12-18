import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArchiveRestore, CalendarDays, CircleDollarSign, ClipboardCheck, ClipboardList, Eye, EyeOff, FileText, LogOut, Plus, ReceiptText, Search, Trash2, Users, Wallet } from 'lucide-react'
import { services, tankSizes, tankTypes } from '../data/content'
import { firstCleaningDate, nextCleaningDate, workWeeksForMonths } from '../lib/weeks'
import { jobWorkDate } from '../lib/commission'
import {
  adminLogin,
  clearAdminData,
  createAdminJob,
  deleteAdminJob,
  getAdminToken,
  listAdminExpenses,
  listAdminInvoices,
  listAdminJobs,
  listAdminQuotations,
  listAdminWorkers,
  restoreAdminData,
  setAdminToken,
  updateAdminJob,
  wakeAdminApi,
} from '../lib/api'
import AdminExpenses from '../components/AdminExpenses'
import AdminInvoices from '../components/AdminInvoices'
import AdminQuotations from '../components/AdminQuotations'
import AdminSalaries from '../components/AdminSalaries'
import Button from '../components/Button'

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'done', label: 'Done' },
  { value: 'paid', label: 'Paid' },
  { value: 'cancelled', label: 'Cancelled' },
]

const emptyJob = {
  fullName: '',
  phone: '',
  whatsapp: '',
  email: '',
  location: '',
  gpsAddress: '',
  service: '',
  tankType: '',
  tankSize: '',
  tanks: '',
  week: '',
  time: '',
  extra: '',
  status: 'confirmed',
  amount: '',
  notes: '',
  workerId: '',
}

function formatCedis(amount) {
  if (amount == null || amount === '') return '—'
  return `GH₵${Number(amount).toLocaleString('en-GH')}`
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

// Count a job in the month it is worked, matching the payroll figures.
function jobMonth(job) {
  const date = jobWorkDate(job)
  return date && !Number.isNaN(date.getTime()) ? monthKey(date) : ''
}

function weekTime(job) {
  return firstCleaningDate(job.week)?.getTime() ?? Number.POSITIVE_INFINITY
}

function statusLabel(value) {
  return STATUSES.find((item) => item.value === value)?.label || value
}

function formatNextCleaning(week) {
  const next = nextCleaningDate(week)
  if (!next) return ''
  return next.toLocaleDateString('en-GH', { day: 'numeric', month: 'long', year: 'numeric' })
}

function customerKey(job) {
  const name = String(job.fullName || '').trim().toLowerCase()
  const phone = String(job.phone || job.whatsapp || '').replace(/\D/g, '')
  return `${name}|${phone}|${job.week || ''}`
}

function leadReceiptId(job, allJobs) {
  const lead = allJobs
    .filter((item) => item.status !== 'cancelled' && customerKey(item) === customerKey(job))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0]
  return lead?.id || job.id
}

// Base price per tank size. Sizes must match tankSizes in content.js.
const PRICE_LIST = [
  { size: 'Up to 2,000L', amount: 700 },
  { size: '2,500L', amount: 750 },
  { size: '3,000L', amount: 800 },
  { size: '3,500L', amount: 850 },
  { size: '4,000L', amount: 900 },
  { size: '4,500L', amount: 950 },
  { size: '5,000L', amount: 1000 },
  { size: '5,500L', amount: 1050 },
  { size: '6,000L', amount: 1100 },
  { size: '6,500L', amount: 1150 },
  { size: '7,000L', amount: 1200 },
  { size: '7,500L', amount: 1250 },
  { size: '8,000L', amount: 1300 },
  { size: '8,500L', amount: 1350 },
  { size: '9,000L', amount: 1400 },
  { size: '9,500L', amount: 1450 },
  { size: '10,000L', amount: 1500 },
]

function priceForSize(size) {
  return PRICE_LIST.find((item) => item.size === size)?.amount
}

const VIEWS = [
  { value: 'jobs', label: 'Jobs & bookings', icon: ClipboardList },
  { value: 'invoices', label: 'Invoices', icon: FileText },
  { value: 'quotations', label: 'General cleaning', icon: ClipboardCheck },
  { value: 'salaries', label: 'Salaries', icon: Users },
  { value: 'expenses', label: 'Expenses', icon: Wallet },
]

function viewFromHash() {
  const hash = window.location.hash.replace('#', '')
  return VIEWS.some((view) => view.value === hash) ? hash : 'jobs'
}

export default function Admin() {
  const [tokenReady, setTokenReady] = useState(Boolean(getAdminToken()))
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [jobs, setJobs] = useState([])
  const [workers, setWorkers] = useState([])
  const [invoices, setInvoices] = useState([])
  const [expenses, setExpenses] = useState([])
  const [quotations, setQuotations] = useState([])
  const [view, setView] = useState(viewFromHash)
  const navRef = useRef(null)

  // On phones the section menu is a swipeable row: keep the open section in view.
  useEffect(() => {
    const nav = navRef.current
    const active = nav?.querySelector('.is-active')
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return
    nav.scrollTo({ left: active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' })
  }, [view])
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('week')
  const [weekFilter, setWeekFilter] = useState('all')
  const [countWeek, setCountWeek] = useState('')
  const [month, setMonth] = useState('all')
  const [selected, setSelected] = useState(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState(emptyJob)
  const weeks = useMemo(() => workWeeksForMonths(3), [])
  const requestSeq = useRef(0)
  const handleUnauthorized = useCallback(() => {
    setAdminToken('')
    setTokenReady(false)
  }, [])

  useEffect(() => {
    const meta = document.querySelector('meta[name="robots"]')
    if (!meta) return undefined
    const previous = meta.getAttribute('content')
    meta.setAttribute('content', 'noindex, nofollow')
    return () => meta.setAttribute('content', previous || 'index, follow')
  }, [])

  // Let the manager install this page as its own home-screen app.
  useEffect(() => {
    const added = [
      ['link', { rel: 'manifest', href: '/manager.webmanifest' }],
      ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
      ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
      ['meta', { name: 'apple-mobile-web-app-title', content: 'LINFI Manager' }],
      ['meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' }],
    ].map(([tag, attrs]) => {
      const el = document.createElement(tag)
      Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value))
      document.head.appendChild(el)
      return el
    })
    const touchIcon = document.querySelector('link[rel="apple-touch-icon"]')
    const previousIcon = touchIcon?.getAttribute('href')
    touchIcon?.setAttribute('href', '/manager-icon-192.png')
    return () => {
      added.forEach((el) => el.remove())
      if (touchIcon && previousIcon) touchIcon.setAttribute('href', previousIcon)
    }
  }, [])

  useEffect(() => {
    if (tokenReady) return undefined
    wakeAdminApi()
    return undefined
  }, [tokenReady])

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  function openView(value) {
    setView(value)
    window.history.replaceState(null, '', value === 'jobs' ? window.location.pathname : `#${value}`)
    window.scrollTo({ top: 0 })
  }

  async function refresh() {
    const seq = ++requestSeq.current
    try {
      const [jobData, workerData, invoiceData, expenseData, quotationData] = await Promise.all([
        listAdminJobs(),
        listAdminWorkers(),
        listAdminInvoices(),
        listAdminExpenses(),
        listAdminQuotations(),
      ])
      if (seq !== requestSeq.current) return
      setJobs(jobData.jobs || [])
      setWorkers(workerData.workers || [])
      setInvoices(invoiceData.invoices || [])
      setExpenses(expenseData.expenses || [])
      setQuotations(quotationData.quotations || [])
      setLoadError('')
    } catch (err) {
      if (seq !== requestSeq.current) return
      throw err
    }
  }

  useEffect(() => {
    if (!tokenReady) return undefined

    let cancelled = false
    const load = (showSpinner = false) => {
      if (showSpinner) setLoading(true)
      return refresh()
        .catch((err) => {
          if (cancelled) return
          if (err.status === 401) {
            setAdminToken('')
            setTokenReady(false)
          }
          setLoadError(err.message)
        })
        .finally(() => {
          if (!cancelled && showSpinner) setLoading(false)
        })
    }

    load(true)
    const timer = window.setInterval(() => load(false), 8000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [tokenReady])

  const thisMonth = monthKey(new Date())
  const monthJobs = useMemo(
    () => jobs.filter((job) => jobMonth(job) === thisMonth && job.status !== 'cancelled'),
    [jobs, thisMonth],
  )

  const monthlyEstimate = monthJobs.reduce((sum, job) => sum + (Number(job.amount) || 0), 0)
  const monthlyEarned = monthJobs
    .filter((job) => job.status === 'paid')
    .reduce((sum, job) => sum + (Number(job.amount) || 0), 0)
  const doneCount = jobs.filter((job) => job.status === 'done' || job.status === 'paid').length

  const weekCounts = useMemo(() => {
    const counts = {}
    for (const job of jobs) {
      if (!job.week || job.status === 'cancelled') continue
      counts[job.week] = (counts[job.week] || 0) + 1
    }
    return counts
  }, [jobs])

  const weekChoices = useMemo(() => {
    const known = new Set(weeks.map((week) => week.label))
    const extras = Object.keys(weekCounts).filter((label) => !known.has(label))
    return [...weeks, ...extras.map((label) => ({ value: label, label }))]
  }, [weekCounts, weeks])
  const selectedCountWeek = weekChoices.some((week) => week.label === countWeek) ? countWeek : weeks[0]?.label || ''
  const selectedWeekCount = weekCounts[selectedCountWeek] || 0

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const next = jobs.filter((job) => {
      if (status !== 'all' && job.status !== status) return false
      if (weekFilter !== 'all' && job.week !== weekFilter) return false
      if (month !== 'all' && jobMonth(job) !== month) return false
      if (!query) return true
      return [job.fullName, job.phone, job.location, job.gpsAddress, job.week, job.service, job.tankSize]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })

    next.sort((a, b) => {
      if (sort === 'amount') return (Number(b.amount) || 0) - (Number(a.amount) || 0)
      if (sort === 'week') {
        const diff = weekTime(a) - weekTime(b)
        if (diff) return diff
        return String(a.createdAt).localeCompare(String(b.createdAt))
      }
      if (sort === 'status') return String(a.status).localeCompare(String(b.status))
      return String(b.createdAt).localeCompare(String(a.createdAt))
    })
    return next
  }, [jobs, month, search, sort, status, weekFilter])

  const months = useMemo(() => {
    const keys = new Set(jobs.map(jobMonth).filter(Boolean))
    keys.add(monthKey(new Date()))
    return [...keys].sort().reverse()
  }, [jobs])

  async function onLogin(e) {
    e.preventDefault()
    setError('')
    if (!password.trim()) {
      setError('Enter the manager password first.')
      return
    }
    setSubmitting(true)
    try {
      const data = await adminLogin(password)
      setAdminToken(data.token)
      setTokenReady(true)
      setPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function saveSelected(e) {
    e.preventDefault()
    if (!selected) return
    setError('')
    try {
      const data = await updateAdminJob(selected.id, selected)
      setJobs((prev) => prev.map((job) => (job.id === data.job.id ? data.job : job)))
      setSelected(null)
      refresh().catch(() => {})
    } catch (err) {
      if (err.status === 401) handleUnauthorized()
      setError(err.message)
    }
  }

  async function addJob(e) {
    e.preventDefault()
    setError('')
    try {
      const data = await createAdminJob({ ...draft, source: 'manual' })
      setJobs((prev) => [data.job, ...prev])
      setDraft(emptyJob)
      setAdding(false)
      refresh().catch(() => {})
    } catch (err) {
      if (err.status === 401) handleUnauthorized()
      setError(err.message)
    }
  }

  async function removeJob(id) {
    if (!window.confirm('Delete this job record?')) return
    setError('')
    try {
      await deleteAdminJob(id)
      setJobs((prev) => prev.filter((job) => job.id !== id))
      if (selected?.id === id) setSelected(null)
      refresh().catch(() => {})
    } catch (err) {
      if (err.status === 401) handleUnauthorized()
      setError(err.message)
    }
  }

  async function clearAllData() {
    const typed = window.prompt(
      'This deletes every job, worker, invoice, expense and quotation, and cannot be undone. Type CLEAR to continue.',
    )
    if (typed === null) return
    if (typed.trim().toUpperCase() !== 'CLEAR') {
      window.alert('Nothing was deleted. Type CLEAR exactly to confirm.')
      return
    }
    setError('')
    try {
      await clearAdminData()
      setJobs([])
      setWorkers([])
      setInvoices([])
      setExpenses([])
      setQuotations([])
      setSelected(null)
      refresh().catch(() => {})
      window.alert('All jobs, workers, invoices, expenses and quotations were deleted.')
    } catch (err) {
      if (err.status === 401) handleUnauthorized()
      window.alert(err.message)
    }
  }

  async function restoreFromFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    let backup
    try {
      backup = JSON.parse(await file.text())
    } catch {
      window.alert('That file could not be read. Choose a linfi-backup ….json file from the Google Drive backups folder.')
      return
    }
    const lists = ['jobs', 'workers', 'invoices', 'expenses']
    if (!backup || typeof backup !== 'object' || !lists.every((name) => Array.isArray(backup[name]))) {
      window.alert('That is not a LINFI backup file. Choose a linfi-backup ….json file from the Google Drive backups folder.')
      return
    }

    const made = backup.createdAt ? new Date(backup.createdAt) : null
    const when = made && !Number.isNaN(made.getTime())
      ? made.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
      : 'an unknown date'
    const typed = window.prompt(
      `This backup was made on ${when} and has ${backup.jobs.length} jobs, ${backup.workers.length} workers, ` +
        `${backup.invoices.length} invoices, ${backup.expenses.length} expenses` +
        (Array.isArray(backup.quotations) ? ` and ${backup.quotations.length} quotations.\n\n` : '.\n\nThis backup was made before quotations were added, so the quotations in the dashboard now are kept.\n\n') +
        'Restoring replaces everything in the dashboard now with this backup. Anything added after the backup was made will be removed.\n\n' +
        'Type RESTORE to continue.',
    )
    if (typed === null) return
    if (typed.trim().toUpperCase() !== 'RESTORE') {
      window.alert('Nothing was changed. Type RESTORE exactly to confirm.')
      return
    }

    setError('')
    try {
      const data = await restoreAdminData(backup)
      setSelected(null)
      await refresh().catch(() => {})
      const r = data.restored
      window.alert(
        `Backup restored: ${r.jobs} jobs, ${r.workers} workers, ${r.invoices} invoices, ${r.expenses} expenses` +
          (r.quotations != null ? ` and ${r.quotations} quotations.` : '. Quotations were kept as they were.'),
      )
    } catch (err) {
      if (err.status === 401) handleUnauthorized()
      window.alert(`Nothing was changed. ${err.message}`)
    }
  }

  if (!tokenReady) {
    return (
      <main className="admin-login">
        <form onSubmit={onLogin} className="login-card">
          <p className="eyebrow">Manager</p>
          <h1 className="headline">LINFI POLYCLEAN</h1>
          <p className="lede">Enter the manager password to open the dashboard.</p>
          <label className="field field-title" style={{ marginTop: '1.5rem' }}>
            Password
            <span className="password-wrap">
              <input
                className="input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((open) => !open)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="icon-lg" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  <Eye className="icon-lg" strokeWidth={2.25} aria-hidden="true" />
                )}
              </button>
            </span>
          </label>
          {error && <p className="field-error" style={{ marginTop: '0.75rem' }}>{error}</p>}
          <div style={{ marginTop: '1.5rem' }}>
            <Button type="submit" fullWidth disabled={submitting}>
              Open dashboard
            </Button>
          </div>
        </form>
      </main>
    )
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <aside className="admin-side" aria-label="Dashboard sections">
          <div className="admin-side-brand">
            <img src="/logo.png" alt="" className="admin-side-logo" />
            <div className="admin-side-brand-text">
              <p className="admin-side-name">Linfi Polyclean</p>
              <p className="admin-side-role">Manager</p>
            </div>
            <button
              type="button"
              className="admin-side-signout"
              onClick={() => {
                setAdminToken('')
                setTokenReady(false)
              }}
            >
              <LogOut className="icon-sm" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>

          <p className="admin-side-group">Menu</p>
          <nav className="admin-side-nav" aria-label="Sections" ref={navRef}>
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                className={`admin-side-link ${view === value ? 'is-active' : ''}`}
                aria-current={view === value ? 'page' : undefined}
                onClick={() => openView(value)}
              >
                <span className="admin-side-icon">
                  <Icon className="icon-sm" aria-hidden="true" />
                </span>
                <span className="admin-side-label">{label}</span>
              </button>
            ))}
          </nav>

          <div className="admin-side-tools">
            <p className="admin-side-group">Data</p>
            <div className="admin-side-tool-row">
              <label className="admin-side-tool">
                <ArchiveRestore className="icon-sm" aria-hidden="true" />
                <span>Restore backup</span>
                <input type="file" accept=".json,application/json" onChange={restoreFromFile} hidden />
              </label>
              <button type="button" className="admin-side-tool is-danger" onClick={clearAllData}>
                <Trash2 className="icon-sm" aria-hidden="true" />
                <span>Clear all data</span>
              </button>
            </div>
          </div>
        </aside>

        <div className="admin-main">
        <div className="admin-head">
          <div>
            <p className="eyebrow">Manager dashboard</p>
            <h1 className="headline">{VIEWS.find((item) => item.value === view)?.label}</h1>
          </div>
          {view === 'jobs' && (
            <div className="admin-actions">
              <Button onClick={() => { setError(''); setDraft(emptyJob); setAdding(true) }}>
                <Plus className="icon-sm" />
                Add job
              </Button>
            </div>
          )}
        </div>

        {view === 'invoices' && (
          <AdminInvoices
            invoices={invoices}
            jobs={jobs}
            priceForSize={priceForSize}
            onInvoicesUpdated={refresh}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {view === 'quotations' && (
          <AdminQuotations quotations={quotations} onQuotationsUpdated={refresh} onUnauthorized={handleUnauthorized} />
        )}

        {view === 'salaries' && (
          <AdminSalaries
            jobs={jobs}
            workers={workers}
            onWorkersUpdated={refresh}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {view === 'expenses' && (
          <AdminExpenses
            expenses={expenses}
            jobs={jobs}
            onExpensesUpdated={refresh}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {view === 'jobs' && (<>
        <div className="stat-grid">
          <div className="stat-card">
            <CalendarDays className="icon" />
            <label className="field" style={{ marginTop: '0.75rem' }}>
              Bookings in week
              <select className="select" value={selectedCountWeek} onChange={(e) => setCountWeek(e.target.value)}>
                {weekChoices.map((week) => (
                  <option key={week.value} value={week.label}>
                    {week.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="headline" style={{ marginTop: '0.75rem' }}>{selectedWeekCount}</p>
            <p className="field-hint">No weekly cap</p>
          </div>
          <Stat icon={CircleDollarSign} label="Month estimate" value={formatCedis(monthlyEstimate)} note="Quoted amounts this month" />
          <Stat icon={CircleDollarSign} label="Month earned" value={formatCedis(monthlyEarned)} note="Marked as paid" />
          <Stat icon={ClipboardList} label="Jobs completed" value={String(doneCount)} note="Done or paid in total" />
        </div>

        <section className="price-list" style={{ marginTop: '2rem' }}>
          <h2 className="headline" style={{ fontSize: '1.125rem' }}>Price list</h2>
          <p className="field-hint">Prices may vary due to location and tank position.</p>
          <ul className="price-rows">
            {PRICE_LIST.map((item) => (
              <li key={item.size}>
                <span>{item.size}</span>
                <span style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>{formatCedis(item.amount)}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="admin-filters">
          <label className="search-wrap">
            <Search className="icon-sm" />
            <input
              className="input"
              placeholder="Search name, phone, area, GPS or week"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            {STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={weekFilter}
            onChange={(e) => {
              setWeekFilter(e.target.value)
              if (e.target.value !== 'all') setCountWeek(e.target.value)
            }}
          >
            <option value="all">All weeks</option>
            {weekChoices.map((week) => (
              <option key={week.value} value={week.label}>
                {week.label} ({weekCounts[week.label] || 0})
              </option>
            ))}
          </select>
          <select className="select" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="all">All months</option>
            {months.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="week">Sort by week</option>
            <option value="status">Sort by status</option>
            <option value="amount">Sort by amount</option>
          </select>
        </div>

        {(error || loadError) && <p className="field-error" style={{ marginTop: '1rem' }}>{error || loadError}</p>}
        {loading && <p className="field-hint" style={{ marginTop: '1rem' }}>Loading jobs…</p>}

        <div className="job-table-wrap">
          <table className="job-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Week</th>
                <th>Worker</th>
                <th>Service</th>
                <th>Status</th>
                <th className="right">Amount</th>
                <th className="right">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const shown = new Set()
                return visible.map((job) => {
                  const receiptId = leadReceiptId(job, jobs)
                  const showReceipt = !shown.has(receiptId)
                  if (showReceipt) shown.add(receiptId)
                  return (
                    <tr key={job.id} className="is-clickable" onClick={() => { setError(''); setSelected(job) }}>
                      <td>
                        <p style={{ margin: 0, fontWeight: 600, color: 'var(--color-primary)' }}>{job.fullName}</p>
                        <p className="field-hint">{[job.location, job.gpsAddress, job.phone].filter(Boolean).join(' · ')}{job.source === 'google-form' ? ' · via Google Form' : ''}</p>
                      </td>
                      <td>
                        {job.week || '—'}
                        {job.week ? (
                          <span className="field-hint" style={{ display: 'block' }}>
                            {weekCounts[job.week] || 0} booking{(weekCounts[job.week] || 0) === 1 ? '' : 's'}
                            {job.time ? ` · ${job.time}` : ''}
                          </span>
                        ) : null}
                      </td>
                      <td>{workers.find((worker) => worker.id === job.workerId)?.fullName || '—'}</td>
                      <td>
                        <p style={{ margin: 0 }}>{job.service || 'Polytank cleaning'}</p>
                        <p className="field-hint">{job.tankSize || 'Size not given'}</p>
                      </td>
                      <td>
                        <span className="status-pill">{statusLabel(job.status)}</span>
                      </td>
                      <td className="right" style={{ fontWeight: 600, color: 'var(--color-secondary)' }}>{formatCedis(job.amount)}</td>
                      <td className="right">
                        {showReceipt ? (
                          <a
                            href={`/admin/receipt/${receiptId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="receipt-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ReceiptText className="icon-xs" aria-hidden="true" />
                            Receipt
                          </a>
                        ) : (
                          <span className="field-hint">On this receipt</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              })()}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--color-muted)' }}>
                    No jobs match these filters yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>)}
        </div>
      </div>

      {(selected || adding) && (
        <div className="modal">
          <form onSubmit={adding ? addJob : saveSelected} className="modal-card">
            <h2 className="headline" style={{ fontSize: '1.25rem' }}>{adding ? 'Add a job' : 'Update job'}</h2>
            <div className="modal-grid">
              <Field label="Name" value={adding ? draft.fullName : selected.fullName} onChange={(value) => (adding ? setDraft({ ...draft, fullName: value }) : setSelected({ ...selected, fullName: value }))} />
              <Field label="Phone" value={adding ? draft.phone : selected.phone} onChange={(value) => (adding ? setDraft({ ...draft, phone: value }) : setSelected({ ...selected, phone: value }))} />
              <Field label="WhatsApp" value={adding ? draft.whatsapp : selected.whatsapp || ''} onChange={(value) => (adding ? setDraft({ ...draft, whatsapp: value }) : setSelected({ ...selected, whatsapp: value }))} />
              <Field label="Email" type="email" value={adding ? draft.email : selected.email || ''} onChange={(value) => (adding ? setDraft({ ...draft, email: value }) : setSelected({ ...selected, email: value }))} />
              <Field label="Location" value={adding ? draft.location : selected.location} onChange={(value) => (adding ? setDraft({ ...draft, location: value }) : setSelected({ ...selected, location: value }))} />
              <Field label="GPS address" value={adding ? draft.gpsAddress : selected.gpsAddress || ''} onChange={(value) => (adding ? setDraft({ ...draft, gpsAddress: value }) : setSelected({ ...selected, gpsAddress: value }))} />
              <label className="field">
                Week
                <select
                  className="select"
                  value={adding ? draft.week : selected.week}
                  onChange={(e) => (adding ? setDraft({ ...draft, week: e.target.value }) : setSelected({ ...selected, week: e.target.value }))}
                >
                  <option value="">Select week</option>
                  {(() => {
                    const current = adding ? draft.week : selected.week
                    if (current && !weeks.some((week) => week.label === current)) {
                      return <option value={current}>{current}</option>
                    }
                    return null
                  })()}
                  {weeks.map((week) => (
                    <option key={week.value} value={week.label}>
                      {week.label} ({weekCounts[week.label] || 0})
                    </option>
                  ))}
                </select>
                {formatNextCleaning(adding ? draft.week : selected.week) && (
                  <span className="field-hint">Next cleaning date: {formatNextCleaning(adding ? draft.week : selected.week)}</span>
                )}
              </label>
              <Field label="Preferred time" value={adding ? draft.time : selected.time || ''} onChange={(value) => (adding ? setDraft({ ...draft, time: value }) : setSelected({ ...selected, time: value }))} />
              <label className="field">
                Service
                <select
                  className="select"
                  value={adding ? draft.service : selected.service}
                  onChange={(e) => (adding ? setDraft({ ...draft, service: e.target.value }) : setSelected({ ...selected, service: e.target.value }))}
                >
                  <option value="">Select service</option>
                  <CurrentOption value={adding ? draft.service : selected.service} known={services.map((item) => item.name)} />
                  {services.map((item) => (
                    <option key={item.id} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Tank size
                <select
                  className="select"
                  value={adding ? draft.tankSize : selected.tankSize}
                  onChange={(e) => (adding ? setDraft({ ...draft, tankSize: e.target.value }) : setSelected({ ...selected, tankSize: e.target.value }))}
                >
                  <option value="">Select size</option>
                  {(() => {
                    const current = adding ? draft.tankSize : selected.tankSize
                    if (current && !tankSizes.includes(current)) {
                      return <option value={current}>{current}</option>
                    }
                    return null
                  })()}
                  {tankSizes.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                {priceForSize(adding ? draft.tankSize : selected.tankSize) != null && (
                  <span className="field-hint">
                    Base price: {formatCedis(priceForSize(adding ? draft.tankSize : selected.tankSize))}.
                  </span>
                )}
              </label>
              <label className="field">
                Tank type
                <select
                  className="select"
                  value={adding ? draft.tankType : selected.tankType}
                  onChange={(e) => (adding ? setDraft({ ...draft, tankType: e.target.value }) : setSelected({ ...selected, tankType: e.target.value }))}
                >
                  <option value="">Select type</option>
                  <CurrentOption value={adding ? draft.tankType : selected.tankType} known={tankTypes} />
                  {tankTypes.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Status
                <select
                  className="select"
                  value={adding ? draft.status : selected.status}
                  onChange={(e) => (adding ? setDraft({ ...draft, status: e.target.value }) : setSelected({ ...selected, status: e.target.value }))}
                >
                  {STATUSES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Worker
                <select
                  className="select"
                  value={adding ? draft.workerId : selected.workerId || ''}
                  onChange={(e) => (adding ? setDraft({ ...draft, workerId: e.target.value }) : setSelected({ ...selected, workerId: e.target.value }))}
                >
                  <option value="">Unassigned</option>
                  {(() => {
                    const current = adding ? draft.workerId : selected.workerId
                    if (current && !workers.some((worker) => worker.id === current)) {
                      return <option value={current}>Removed worker</option>
                    }
                    return null
                  })()}
                  {workers.map((worker) => (
                    <option key={worker.id} value={worker.id}>
                      {worker.fullName}
                    </option>
                  ))}
                </select>
                <span className="field-hint">Commission is counted when this job is marked done or paid.</span>
              </label>
              <Field
                label="Amount earned (GH₵)"
                type="number"
                value={adding ? draft.amount : selected.amount ?? ''}
                onChange={(value) => (adding ? setDraft({ ...draft, amount: value }) : setSelected({ ...selected, amount: value }))}
              />
              <Field
                label="Notes"
                value={adding ? draft.notes : selected.notes}
                onChange={(value) => (adding ? setDraft({ ...draft, notes: value }) : setSelected({ ...selected, notes: value }))}
              />
              <label className="field" style={{ gridColumn: '1 / -1' }}>
                Customer's message
                <textarea
                  className="textarea"
                  rows={3}
                  value={(adding ? draft.extra : selected.extra) || ''}
                  onChange={(e) => (adding ? setDraft({ ...draft, extra: e.target.value }) : setSelected({ ...selected, extra: e.target.value }))}
                />
                <span className="field-hint">What the customer wrote when booking. Your own notes go in Notes.</span>
              </label>
            </div>
            {error && <p className="field-error" style={{ marginTop: '1rem' }}>{error}</p>}
            <div className="admin-actions" style={{ marginTop: '1.5rem', flexWrap: 'wrap' }}>
              <Button type="submit">{adding ? 'Save job' : 'Save changes'}</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelected(null)
                  setAdding(false)
                  setError('')
                }}
              >
                Close
              </Button>
              {!adding && selected && (
                <Button type="button" variant="outline" href={`/admin/receipt/${leadReceiptId(selected, jobs)}`} target="_blank">
                  Receipt
                </Button>
              )}
              {!adding && selected && (
                <Button type="button" variant="ghost" onClick={() => removeJob(selected.id)}>
                  Delete
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </main>
  )
}

function Stat({ icon: Icon, label, value, note }) {
  return (
    <div className="stat-card">
      <Icon className="icon" />
      <p className="eyebrow" style={{ marginTop: '0.75rem' }}>{label}</p>
      <p className="headline">{value}</p>
      <p className="field-hint">{note}</p>
    </div>
  )
}

// Keeps a saved value visible when it is not one of the fixed choices, for example a Google Form answer.
function CurrentOption({ value, known }) {
  if (!value || known.includes(value)) return null
  return <option value={value}>{value}</option>
}

function Field({ label, value, onChange, type = 'text' }) {
  return (
    <label className="field">
      {label}
      <input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
