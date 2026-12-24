import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import Facturino, {
  ConflictError,
  PlanLimitError,
  RateLimitError,
  ValidationError,
  type DataExportCreateParams,
  type DataExportJob,
  type EventDataMap,
  type ExportTypeList,
  type JobResponse,
  type TypedWebhookEvent,
} from '../src/index.js'

const fixture = <T>(name: string): T => JSON.parse(readFileSync(new URL(`./fixtures/contract/${name}.json`, import.meta.url), 'utf8'))
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const failure = (type: string, code: string, extra: Record<string, unknown> = {}) => ({
  error: { type, code, message: 'refused', request_id: 'req_export', ...extra },
})

const catalogue = fixture<ExportTypeList>('export-types')
const created = fixture<DataExportJob>('data-export-job')
const reused = fixture<DataExportJob>('data-export-job-reused')
const finished = fixture<JobResponse>('export-status')
const split = fixture<JobResponse>('export-status-split')
const request: DataExportCreateParams = { type: 'invoices', period_start: '2026-01-01', period_end: '2026-12-31' }

afterEach(() => vi.unstubAllGlobals())

describe('exports.listTypes', () => {
  it('reads the catalogue of data exports without a body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(catalogue))
    vi.stubGlobal('fetch', fetchMock)

    const result = await new Facturino('fac_test_exports').exports.listTypes()

    expect(result).toEqual(catalogue)
    expect(result.daily_limit).toBe(50)
    expect(result.data.map(item => item.type)).toEqual(['invoices', 'invoice_lines', 'credit_notes', 'payments'])
    const payments = result.data.find(item => item.type === 'payments')!
    expect(payments.statuses).toBeNull()
    expect(payments.totals).toEqual(['amount'])
    expect(result.data[0].columns.some(column => column.default)).toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://facturino.com/api/v1/exports/types')
    expect(init.method).toBe('GET')
    expect(init.body).toBeUndefined()
  })
})

describe('exports.create', () => {
  it('requests an export and returns the pending job', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(created, 202))
    vi.stubGlobal('fetch', fetchMock)

    const job = await new Facturino('fac_test_exports').exports.create(request)

    expect(job).toEqual(created)
    expect(job.type).toBe('data_export')
    expect(job.status).toBe('pending')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://facturino.com/api/v1/exports')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(request)
    expect(init.headers['Idempotency-Key']).toBeTruthy()
  })

  it('sends status, customer, columns and locale exactly as given', async () => {
    const full: DataExportCreateParams = {
      type: 'payments',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      customer_id: 'cus_abc123',
      columns: ['payment_date', 'amount', 'method', 'invoice_number'],
      locale: 'intl',
    }
    const withStatuses: DataExportCreateParams = { ...request, statuses: ['paid', 'partially_paid'] }
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(created, 202)))
    vi.stubGlobal('fetch', fetchMock)
    const client = new Facturino('fac_test_exports')

    await client.exports.create(full, { idempotencyKey: 'export-nov' })
    await client.exports.create(withStatuses)

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(full)
    expect(fetchMock.mock.calls[0][1].headers['Idempotency-Key']).toBe('export-nov')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(withStatuses)
  })

  it('reads a reused job: completed, with rows and totals, quota untouched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(reused, 202)))

    const job = await new Facturino('fac_test_exports').exports.create({ ...request, type: 'payments' })

    expect(job.reused).toBe(true)
    expect(job.status).toBe('completed')
    expect(job.rows).toBe(212)
    expect(job.totals).toEqual({ amount: 4873050 })
  })

  it('answers 402 plan_limit_error when the plan does not open the export', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('plan_limit_error', 'plan_limit_exceeded'), 402)))

    const error = await new Facturino('fac_test_exports').exports.create({ ...request, type: 'invoice_lines' }).catch(e => e)

    expect(error).toBeInstanceOf(PlanLimitError)
    expect(error.status).toBe(402)
    expect(error.type).toBe('plan_limit_error')
  })

  it('answers 402 quota_exceeded once the daily quota is reached, without retrying', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(failure('plan_limit_error', 'quota_exceeded'), 402))
    vi.stubGlobal('fetch', fetchMock)

    const error = await new Facturino('fac_test_exports').exports.create(request).catch(e => e)

    expect(error).toBeInstanceOf(PlanLimitError)
    expect(error.code).toBe('quota_exceeded')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each(['type', 'period_end', 'columns', 'statuses', 'customer_id', 'locale'])('answers 422 naming %s', async param => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('validation_error', 'validation_error', { param }), 422)))

    const error = await new Facturino('fac_test_exports').exports.create(request).catch(e => e)

    expect(error).toBeInstanceOf(ValidationError)
    expect(error.param).toBe(param)
  })

  it('answers 409 when an idempotency key is reused with another body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('conflict_error', 'conflict'), 409)))

    await expect(new Facturino('fac_test_exports').exports.create(request, { idempotencyKey: 'same-key' }))
      .rejects.toBeInstanceOf(ConflictError)
  })

  it('retries 429 then 503 with one idempotency key and opens a single job', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(failure('rate_limit_error', 'rate_limit_exceeded'), 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json(failure('api_error', 'internal_error'), 503, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json(created, 202))
    vi.stubGlobal('fetch', fetchMock)

    const job = await new Facturino('fac_test_exports').exports.create(request)

    expect(job).toEqual(created)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const keys = fetchMock.mock.calls.map(call => call[1].headers['Idempotency-Key'])
    expect(new Set(keys).size).toBe(1)
  })

  it('gives up with the rate-limit error once the retries are spent', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(failure('rate_limit_error', 'rate_limit_exceeded'), 429, { 'retry-after': '0' })))
    vi.stubGlobal('fetch', fetchMock)

    const error = await new Facturino('fac_test_exports', { maxRetries: 2 }).exports.create(request).catch(e => e)

    expect(error).toBeInstanceOf(RateLimitError)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('exports.getExportStatus', () => {
  it('reads rows, totals and files of a finished data export', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(finished))
    vi.stubGlobal('fetch', fetchMock)

    const job = await new Facturino('fac_test_exports').exports.getExportStatus(finished.id)

    expect(job).toEqual(finished)
    expect(job.export_type).toBe('invoices')
    expect(job.rows).toBe(15000)
    expect(job.totals).toEqual({ totalHT: 100000010, totalVAT: 20000002, totalTTC: 120000012 })
    expect(job.files).toHaveLength(1)
    expect(job.files?.[0]).toMatchObject({ name: 'factures-2026-01-01_2026-12-31.csv', size: 2048 })
    expect(fetchMock.mock.calls[0][0]).toBe(`https://facturino.com/api/v1/exports/${finished.id}`)
  })

  it('lists every file of a split archive', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(split)))

    const job = await new Facturino('fac_test_exports').exports.getExportStatus(split.id)

    expect(job.type).toBe('invoice_export')
    expect(job.truncated).toBe(false)
    expect(job.files?.map(file => file.name)).toEqual([
      'factures-2025-01-01_2026-12-31-partie-001.zip',
      'factures-2025-01-01_2026-12-31-partie-002.zip',
    ])
    expect(job.files?.every(file => typeof file.download_url === 'string')).toBe(true)
  })

  it('follows a job from pending to completed', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ id: created.id, object: 'job', type: 'data_export', status: 'processing' }))
      .mockResolvedValueOnce(json(finished))
    vi.stubGlobal('fetch', fetchMock)
    const client = new Facturino('fac_test_exports')

    let job = await client.exports.getExportStatus(created.id)
    expect(job.files).toBeUndefined()
    job = await client.exports.getExportStatus(created.id)

    expect(job.status).toBe('completed')
    expect(job.files).toHaveLength(1)
  })
})

describe('exports.exportInvoices split', () => {
  it('sends split with the period and reads the split job', async () => {
    const accepted = { id: split.id, object: 'job', type: 'invoice_export', status: 'pending', split: true }
    const fetchMock = vi.fn().mockResolvedValue(json(accepted, 202))
    vi.stubGlobal('fetch', fetchMock)
    const params = { period_start: '2025-01-01', period_end: '2026-12-31', statuses: ['paid'], split: true }

    const job = await new Facturino('fac_test_exports').exports.exportInvoices(params)

    expect(job.split).toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(params)
    expect(fetchMock.mock.calls[0][0]).toBe('https://facturino.com/api/v1/exports/invoices')
  })

  it('keeps the unsplit call unchanged: no split key is sent', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'job_1', object: 'job', type: 'invoice_export', status: 'pending' }, 202))
    vi.stubGlobal('fetch', fetchMock)

    await new Facturino('fac_test_exports').exports.exportInvoices({ period_start: '2026-01-01' })

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ period_start: '2026-01-01' })
  })

  it('answers 402 quota_exceeded for a split archive and 422 when the period is missing', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(failure('plan_limit_error', 'quota_exceeded'), 402))
      .mockResolvedValueOnce(json(failure('validation_error', 'validation_error', { param: 'period_start' }), 422))
    vi.stubGlobal('fetch', fetchMock)
    const client = new Facturino('fac_test_exports')

    await expect(client.exports.exportInvoices({ period_start: '2025-01-01', period_end: '2026-12-31', split: true }))
      .rejects.toMatchObject({ status: 402, code: 'quota_exceeded' })
    await expect(client.exports.exportInvoices({ split: true }))
      .rejects.toMatchObject({ status: 422, param: 'period_start' })
  })
})

describe('export.ready event types', () => {
  const event = (data: object) => ({
    object: 'event', apiVersion: '2026-09-01', created: '2026-12-23T09:00:00.000Z', livemode: false, request: null,
    id: 'evt_export_ready', type: 'export.ready', data,
  })

  it('types the data export, split archive and historical shapes', () => {
    const data: EventDataMap['export.ready'][] = [
      { id: 'job_1', object: 'export', count: 15000, export_type: 'invoices', rows: 15000, totals: { totalHT: 100, totalVAT: 20, totalTTC: 120 } },
      { id: 'job_2', object: 'export', count: 212, export_type: 'payments', rows: 212, totals: { amount: 4873050 } },
      { id: 'job_3', object: 'export', count: 2300, parts: 3 },
      { id: 'job_4', object: 'export', count: 10 },
    ]
    const events: TypedWebhookEvent[] = data.map(item => event(item) as unknown as TypedWebhookEvent)
    const ready = events.find(item => item.type === 'export.ready')
    if (ready?.type === 'export.ready') {
      const exportType: 'invoices' | 'invoice_lines' | 'credit_notes' | 'payments' | undefined = ready.data.export_type
      const parts: number | undefined = ready.data.parts
      void [exportType, parts]
    }
    // @ts-expect-error `rows` is a number.
    const invalid: EventDataMap['export.ready'] = { id: 'job_5', object: 'export', count: 1, rows: '10' }
    void invalid
    expect(events).toHaveLength(4)
  })

  it('parses the event of a signed delivery with its export fields', () => {
    const payload = JSON.stringify(event({ id: 'job_1', object: 'export', count: 15000, export_type: 'invoices', rows: 15000, totals: { totalTTC: 120 } }))
    const timestamp = Math.floor(Date.now() / 1000)
    const signature = createHmac('sha256', 'whsec_test').update(`${timestamp}.${payload}`).digest('hex')

    const parsed = new Facturino('fac_test_exports').webhooks.constructEvent(payload, `t=${timestamp},v1=${signature}`, 'whsec_test')

    expect(parsed.type).toBe('export.ready')
    expect(parsed.data).toMatchObject({ export_type: 'invoices', rows: 15000, totals: { totalTTC: 120 } })
  })
})
