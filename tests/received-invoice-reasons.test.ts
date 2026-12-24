import { afterEach, describe, expect, it, vi } from 'vitest'
import Facturino, { ValidationError } from '../src/index.js'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const failure = (type: string, code: string, extra: Record<string, unknown> = {}) => ({
  error: { type, code, message: 'refused', request_id: 'req_received', ...extra },
})

afterEach(() => vi.unstubAllGlobals())

describe('receivedInvoices.refuse with a reason code', () => {
  it('sends the reason and the optional reasonCode unchanged', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'rec_1', object: 'received_invoice', status: 'refused' }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await new Facturino('fac_test_received').receivedInvoices.refuse('rec_1', {
      reason: 'Le montant total ne correspond pas à la commande.',
      reasonCode: 'MONTANTTOTAL_ERR',
    })

    expect(result.status).toBe('refused')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://facturino.com/api/v1/received-invoices/rec_1/refuse')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      reason: 'Le montant total ne correspond pas à la commande.',
      reasonCode: 'MONTANTTOTAL_ERR',
    })
  })

  it('keeps the code out of the body when it is not given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'rec_1', object: 'received_invoice', status: 'refused' }))
    vi.stubGlobal('fetch', fetchMock)

    await new Facturino('fac_test_received').receivedInvoices.refuse('rec_1', { reason: 'Adressée par erreur.' })

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ reason: 'Adressée par erreur.' })
  })

  it('answers 422 for a code longer than 32 characters', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('validation_error', 'validation_error', { param: 'reasonCode' }), 422)))

    const error = await new Facturino('fac_test_received').receivedInvoices
      .refuse('rec_1', { reason: 'Refus', reasonCode: 'X'.repeat(33) })
      .catch(e => e)

    expect(error).toBeInstanceOf(ValidationError)
    expect(error.param).toBe('reasonCode')
  })

  it('answers 400 invalid_status_transition when the invoice cannot be refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('invalid_request_error', 'invalid_status_transition'), 400)))

    await expect(new Facturino('fac_test_received').receivedInvoices.refuse('rec_1', { reason: 'Refus', reasonCode: 'JUSTIF_ABS' }))
      .rejects.toMatchObject({ status: 400, code: 'invalid_status_transition' })
  })
})

describe('receivedInvoices.suspend with a reason code', () => {
  it('sends the reasonCode as the optional body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'rec_1', object: 'received_invoice', status: 'suspended' }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await new Facturino('fac_test_received').receivedInvoices.suspend('rec_1', { reasonCode: 'JUSTIF_ABS' })

    expect(result.status).toBe('suspended')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://facturino.com/api/v1/received-invoices/rec_1/suspend')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ reasonCode: 'JUSTIF_ABS' })
  })

  it('still suspends without a body, as before', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'rec_1', object: 'received_invoice', status: 'suspended' }))
    vi.stubGlobal('fetch', fetchMock)

    await new Facturino('fac_test_received').receivedInvoices.suspend('rec_1')

    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()
  })

  it('answers 422 for a code longer than 32 characters', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('validation_error', 'validation_error', { param: 'reasonCode' }), 422)))

    await expect(new Facturino('fac_test_received').receivedInvoices.suspend('rec_1', { reasonCode: 'X'.repeat(33) }))
      .rejects.toBeInstanceOf(ValidationError)
  })

  it('retries a transient failure with the same idempotency key', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(failure('api_error', 'internal_error'), 503, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json({ id: 'rec_1', object: 'received_invoice', status: 'suspended' }))
    vi.stubGlobal('fetch', fetchMock)

    await new Facturino('fac_test_received').receivedInvoices.suspend('rec_1', { reasonCode: 'JUSTIF_ABS' })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1].headers['Idempotency-Key']).toBe(fetchMock.mock.calls[1][1].headers['Idempotency-Key'])
  })
})
