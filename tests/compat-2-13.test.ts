import { describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

/**
 * A consumer written against 2.13 must keep compiling: every signature and type
 * it relies on is used below exactly as 2.13 documented it. 2.14 only adds
 * optional parameters, optional fields and new members.
 */
const example = `
import Facturino, {
  type ExportWebhookData,
  type InvoiceStatus,
  type Job,
  type JobResponse,
  type JobType,
  type PaginatedResponse,
  type ReceivedInvoiceRefuseParams,
  type SellerTaxProfile,
  type TypedWebhookEvent,
  type WebhookEventType,
} from '../src/index.js'

const client = new Facturino('fac_test_example', { maxRetries: 2 })

export async function main(): Promise<void> {
  // Received invoices, as in 2.13.
  const refusal: ReceivedInvoiceRefuseParams = { reason: 'Wrong amount' }
  await client.receivedInvoices.refuse('rec_1', refusal)
  await client.receivedInvoices.refuse('rec_1', { reason: 'Wrong amount' })
  await client.receivedInvoices.suspend('rec_1')
  await client.receivedInvoices.approve('rec_1')
  const incoming: PaginatedResponse<{ id: string }> = await client.receivedInvoices.list({ status: 'received', limit: 10 })
  void incoming

  // Exports, as in 2.13.
  const archive: JobResponse = await client.exports.exportInvoices({ period_start: '2026-01-01', period_end: '2026-12-31', statuses: ['paid'] })
  const bare: JobResponse = await client.exports.exportInvoices()
  const status: JobResponse = await client.exports.getExportStatus(archive.id)
  const url: string | undefined = status.download_url
  const truncated: boolean | undefined = status.truncated
  const fec: JobResponse = await client.exports.generateFec({ period_start: '2026-01-01', send_to_accountant: false })
  const fecStatus: JobResponse = await client.exports.getFecStatus(fec.id)
  void [bare, url, truncated, fecStatus]

  // A job built by hand with the 2.13 required fields only.
  const handmade: JobResponse = { id: 'job_1', object: 'job', type: 'invoice_export', status: 'completed' }
  const job: Job = await client.jobs.poll(handmade.id, 10, 3)
  const kinds: Record<JobType, string> = {
    pdf: 'PDF', facturx: 'Factur-X', fec: 'FEC', export: 'Export', invoice_export: 'Invoices ZIP', rgpd_export: 'RGPD', audit_trail_pdf: 'Audit trail',
  }
  void kinds[job.type]

  // Webhook data, as in 2.13.
  const data: ExportWebhookData = { id: 'job_1', object: 'export', count: 3 }
  const event: TypedWebhookEvent = {
    object: 'event', apiVersion: '2026-09-01', created: '2026-12-01T00:00:00.000Z', livemode: false, request: null,
    id: 'evt_1', type: 'export.ready', data,
  } as TypedWebhookEvent
  const types: WebhookEventType[] = ['export.ready', 'invoice.created']
  void [event, types]

  // Tax decisions keep their frozen open seller profile.
  const profile: SellerTaxProfile = { vatRegime: 'normal_monthly', localTaxRegistrations: [] }
  const status2: InvoiceStatus = 'paid'
  void [profile, status2]
}
`

const diagnose = (source: string): string[] => {
  const virtualPath = fileURLToPath(new URL('./__compat_2_13__.ts', import.meta.url))
  const options: ts.CompilerOptions = { noEmit: true, strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, skipLibCheck: true }
  const host = ts.createCompilerHost(options)
  const read = host.getSourceFile.bind(host)
  host.getSourceFile = (path, language, onError, create) => path === virtualPath ? ts.createSourceFile(path, source, ts.ScriptTarget.ES2022, true) : read(path, language, onError, create)
  const program = ts.createProgram([virtualPath], options, host)
  return ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
}

describe('2.13 consumers keep compiling against 2.14', () => {
  it('compiles an example that uses every 2.13 signature touched by 2.14', () => {
    expect(diagnose(example)).toEqual([])
  })

  it('is not vacuous: a wrong type in the same example is reported', () => {
    const broken = example.replace("const refusal: ReceivedInvoiceRefuseParams = { reason: 'Wrong amount' }", "const refusal: ReceivedInvoiceRefuseParams = { reasonn: 'Wrong amount' }")
    expect(broken).not.toBe(example)
    expect(diagnose(broken)).not.toEqual([])
  })
})
