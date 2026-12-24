import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import Facturino, {
  ConflictError,
  NotFoundError,
  PermissionError,
  ValidationError,
  type PaginatedResponse,
  type TaxProfile,
  type TaxProfileCreateParams,
} from '../src/index.js'

const fixture = <T>(name: string): T => JSON.parse(readFileSync(new URL(`./fixtures/contract/${name}.json`, import.meta.url), 'utf8'))
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const failure = (type: string, code: string, extra: Record<string, unknown> = {}) => ({
  error: { type, code, message: 'refused', request_id: 'req_tax_profile', ...extra },
})

const COMPANY = 'comp_a1b2c3d4e5f60718293a4b5c6d7e8f90'
const revision = fixture<TaxProfile>('tax-profile')
const declaration: TaxProfileCreateParams = {
  vatRegime: 'normal_monthly',
  sizeCategory: 'sme',
  supportedSupplyCategories: ['goods', 'services'],
  priceMode: 'tax_exclusive',
  effectiveFrom: '2026-12-01',
}

afterEach(() => vi.unstubAllGlobals())

describe('taxProfiles.create', () => {
  it('declares a revision with the five mandatory fields and returns it complete', async () => {
    const request = vi.fn().mockResolvedValue(json(revision, 201))
    vi.stubGlobal('fetch', request)
    const client = new Facturino('fac_test_profiles')

    const created = await client.taxProfiles.create(COMPANY, declaration)

    expect(created).toEqual(revision)
    expect(created.origin).toBe('declared')
    expect(created.euB2cDestination).toBeNull()
    expect(created.localTaxRegistrations).toEqual([])
    const [url, init] = request.mock.calls[0]
    expect(url).toBe(`https://facturino.com/api/v1/companies/${COMPANY}/tax-profiles`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(declaration)
    expect(init.headers['Facturino-Version']).toBe('2026-09-01')
    expect(init.headers['Idempotency-Key']).toBeTruthy()
  })

  it('sends every optional declaration untouched, and an explicit idempotency key', async () => {
    const full: TaxProfileCreateParams = {
      ...declaration,
      establishment: { country: 'FR', postalCode: '75002' },
      additionalEstablishments: [{ country: 'DE', postalCode: null }],
      franchiseEnBase: false,
      vatOnDebits: true,
      euB2cDestination: {
        destinationOption: { effectiveFrom: '2026-12-01', effectiveTo: null, declaredAt: '2026-11-20' },
        ossRegistrations: [{ scheme: 'union', memberStateOfIdentification: 'FR', reference: null, effectiveFrom: '2026-12-01', effectiveTo: null }],
        localVatRegistrations: [{ memberState: 'DE', reference: 'DE811128135', effectiveFrom: '2026-12-01', effectiveTo: null }],
        declaredAt: '2026-11-20',
      },
      localTaxRegistrations: [{ territory: 'MF', reference: 'MF-123', effectiveFrom: '2026-12-01', effectiveTo: null }],
      voluntaryEarlyAdoption: true,
      effectiveTo: null,
      closePreviousOpenRevision: true,
    }
    const request = vi.fn().mockResolvedValue(json(revision, 201))
    vi.stubGlobal('fetch', request)

    await new Facturino('fac_test_profiles').taxProfiles.create(COMPANY, full, { idempotencyKey: 'declare-2026-12' })

    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual(full)
    expect(request.mock.calls[0][1].headers['Idempotency-Key']).toBe('declare-2026-12')
  })

  it('surfaces an overlapping period as a 409 conflict with the exact refusal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('conflict_error', 'conflict', {
      issues: [{ code: 'overlapping_revision', param: 'effectiveFrom', message: 'A revision already covers the period.' }],
    }), 409)))

    const error = await new Facturino('fac_test_profiles').taxProfiles.create(COMPANY, declaration).catch(e => e)

    expect(error).toBeInstanceOf(ConflictError)
    expect(error.status).toBe(409)
    expect(error.issues[0].code).toBe('overlapping_revision')
  })

  it.each([
    ['incoherent_declaration', 'franchiseEnBase'],
    ['invalid_effective_period', 'effectiveTo'],
    ['unsupported_ruleset', 'effectiveFrom'],
    ['revision_already_used', 'effectiveFrom'],
  ])('surfaces %s as a 422 validation error naming the field', async (code, param) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('validation_error', 'validation_error', {
      param,
      issues: [{ code, param, message: 'refused' }],
    }), 422)))

    const error = await new Facturino('fac_test_profiles').taxProfiles.create(COMPANY, declaration).catch(e => e)

    expect(error).toBeInstanceOf(ValidationError)
    expect(error.param).toBe(param)
    expect(error.issues[0].code).toBe(code)
  })

  it('surfaces a restricted key as 403 and a foreign company as 404, neither retried', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(json(failure('permission_error', 'forbidden'), 403))
      .mockResolvedValueOnce(json(failure('not_found_error', 'not_found'), 404))
    vi.stubGlobal('fetch', request)
    const client = new Facturino('fac_test_profiles')

    await expect(client.taxProfiles.create(COMPANY, declaration)).rejects.toBeInstanceOf(PermissionError)
    await expect(client.taxProfiles.create('comp_other', declaration)).rejects.toBeInstanceOf(NotFoundError)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retries a transient failure with the same idempotency key, so one revision is written', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(json(failure('api_error', 'internal_error'), 503, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json(failure('rate_limit_error', 'rate_limit_exceeded'), 429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(json(revision, 201))
    vi.stubGlobal('fetch', request)

    const created = await new Facturino('fac_test_profiles').taxProfiles.create(COMPANY, declaration)

    expect(created).toEqual(revision)
    expect(request).toHaveBeenCalledTimes(3)
    const keys = request.mock.calls.map(call => call[1].headers['Idempotency-Key'])
    expect(keys[0]).toBeTruthy()
    expect(new Set(keys).size).toBe(1)
  })

  it('does not retry a POST that carries no idempotency key', async () => {
    const request = vi.fn().mockResolvedValue(json(failure('api_error', 'internal_error'), 503, { 'retry-after': '0' }))
    vi.stubGlobal('fetch', request)

    await expect(new Facturino('fac_test_profiles', { autoIdempotency: false }).taxProfiles.create(COMPANY, declaration))
      .rejects.toMatchObject({ status: 503 })
    expect(request).toHaveBeenCalledTimes(1)
  })
})

describe('taxProfiles.list', () => {
  const page = fixture<PaginatedResponse<TaxProfile>>('tax-profiles')

  it('returns the first page when awaited, with the usual cursor parameters', async () => {
    const request = vi.fn().mockResolvedValue(json(page))
    vi.stubGlobal('fetch', request)

    const result = await new Facturino('fac_test_profiles').taxProfiles.list(COMPANY, { limit: 2, starting_after: 'stp_previous' })

    expect(result).toEqual(page)
    expect(result.data.map(item => item.revision)).toEqual([2, 1])
    expect(result.data[1].effectiveTo).toBe('2027-01-01')
    const [url, init] = request.mock.calls[0]
    expect(url).toBe(`https://facturino.com/api/v1/companies/${COMPANY}/tax-profiles?limit=2&starting_after=stp_previous`)
    expect(init.method).toBe('GET')
    expect(init.body).toBeUndefined()
  })

  it('walks every page with for await, following the cursor', async () => {
    const [newest, oldest] = page.data
    const request = vi.fn()
      .mockResolvedValueOnce(json({ ...page, data: [newest], has_more: true, next_cursor: newest.id }))
      .mockResolvedValueOnce(json({ ...page, data: [oldest], has_more: false, next_cursor: null }))
    vi.stubGlobal('fetch', request)

    const seen: string[] = []
    for await (const profile of new Facturino('fac_test_profiles').taxProfiles.list(COMPANY, { limit: 1 })) seen.push(profile.id)

    expect(seen).toEqual([newest.id, oldest.id])
    expect(String(request.mock.calls[1][0])).toContain(`starting_after=${newest.id}`)
  })

  it('reads the fictitious test default revision as a sandbox_default origin', async () => {
    const sandbox = { ...revision, id: 'stp_sandbox_default', origin: 'sandbox_default' as const }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ ...page, data: [sandbox] })))

    const result = await new Facturino('fac_test_profiles').taxProfiles.list(COMPANY)

    expect(result.data[0].origin).toBe('sandbox_default')
  })

  it('surfaces a cursor outside the list as a 400', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('invalid_request_error', 'invalid_field_value', { param: 'starting_after' }), 400)))

    await expect(new Facturino('fac_test_profiles').taxProfiles.list(COMPANY, { starting_after: 'stp_unknown' }))
      .rejects.toMatchObject({ status: 400, param: 'starting_after' })
  })
})

describe('taxProfiles.get', () => {
  it('reads one revision', async () => {
    const request = vi.fn().mockResolvedValue(json(revision))
    vi.stubGlobal('fetch', request)

    const result = await new Facturino('fac_test_profiles').taxProfiles.get(COMPANY, revision.id)

    expect(result).toEqual(revision)
    expect(request.mock.calls[0][0]).toBe(`https://facturino.com/api/v1/companies/${COMPANY}/tax-profiles/${revision.id}`)
    expect(request.mock.calls[0][1].method).toBe('GET')
  })

  it('retrieve is an alias of get', async () => {
    const request = vi.fn().mockImplementation(() => Promise.resolve(json(revision)))
    vi.stubGlobal('fetch', request)
    const client = new Facturino('fac_test_profiles')

    expect(await client.taxProfiles.retrieve(COMPANY, revision.id)).toEqual(await client.taxProfiles.get(COMPANY, revision.id))
    expect(request.mock.calls[0][0]).toBe(request.mock.calls[1][0])
  })

  it('answers 404 for a revision of the other mode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(failure('not_found_error', 'not_found'), 404)))

    await expect(new Facturino('fac_test_profiles').taxProfiles.get(COMPANY, 'stp_live_only')).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('taxProfiles types', () => {
  it('keeps the published enums closed and the neutral values typed', () => {
    const regime: TaxProfile['vatRegime'][] = ['normal_monthly', 'normal_quarterly', 'simplified', 'franchise']
    const size: TaxProfile['sizeCategory'][] = ['micro', 'sme', 'mid_cap', 'large']
    // @ts-expect-error `debit` is a company setting, not a seller tax profile regime.
    const invalid: TaxProfile['vatRegime'] = 'debit'
    // @ts-expect-error The five declarations are mandatory.
    const incomplete: TaxProfileCreateParams = { vatRegime: 'franchise', sizeCategory: 'micro' }
    void [regime, size, invalid, incomplete]
    expect(revision.vatRegime).toBe('normal_monthly')
  })
})
