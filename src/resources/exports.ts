import type { HttpClient } from '../client.js'
import type {
  DataExportCreateParams,
  DataExportJob,
  ExportTypeList,
  FecExportParams,
  InvoiceExportParams,
  JobResponse,
  RequestOptions,
} from '../types.js'

/**
 * Data exports — CSV exports of invoices, invoice lines, credit notes and
 * payments, FEC accounting files and the invoices ZIP. For RGPD data
 * portability (art. 20), use `account.requestExport`.
 */
export class Exports {
  constructor(private readonly client: HttpClient) {}

  /**
   * The catalogue of data exports: columns (stable key, French label, nature,
   * default selection), filterable statuses, the sums the job carries, and what
   * the key can do with each export (`available`, `columns_selectable`), plus
   * the `daily_limit`. Reads no data and does not use the quota.
   */
  async listTypes(): Promise<ExportTypeList> {
    return this.client.get<ExportTypeList>('/v1/exports/types')
  }

  /**
   * Export invoices, invoice lines, credit notes or payments over a period, as
   * one CSV file (24 months at most). Asynchronous: the call answers with the
   * job (`type: 'data_export'`, `status: 'pending'`). When the file is ready the
   * `export.ready` event is emitted; `getExportStatus()` then returns `rows`,
   * `totals` (in cents) and `files` with a signed URL per file.
   *
   * Free plan: `invoices` and `credit_notes` on their default columns only;
   * `invoice_lines`, `payments` and the choice of `columns` need a paid plan
   * (`402 plan_limit_error`). The company can create 3 exports per day on the
   * free plan and 50 on a paid plan, per mode and per Paris calendar day (`402`
   * with code `quota_exceeded` beyond). An identical request over a closed
   * period whose file is less than 7 days old returns that job with
   * `reused: true`, without using the quota.
   */
  async create(params: DataExportCreateParams, options?: RequestOptions): Promise<DataExportJob> {
    return this.client.post<DataExportJob>('/v1/exports', params, options)
  }

  /** Async FEC generation (art. A.47 A-1 LPF). Pro/Cabinet plan. */
  async generateFec(params?: FecExportParams, options?: RequestOptions): Promise<JobResponse> {
    return this.client.post<JobResponse>('/v1/exports/fec', params ?? {}, options)
  }

  async getFecStatus(jobId: string): Promise<JobResponse> {
    return this.client.get<JobResponse>(`/v1/exports/fec/${jobId}`)
  }

  /**
   * Status of an export job — a data export, an invoices archive or a FEC. A
   * finished job carries `download_url` and `expires_in` for its first file. For
   * a data export it also carries `export_type`, `rows` (lines written, header
   * excluded) and `totals` (in cents). `files` lists every file with its signed
   * URL (valid one hour) and size: one for a data export or a single archive,
   * one per file for a split archive. It is empty until the job is finished and
   * once the files are deleted, 7 days after the end of the job: call again to
   * get fresh URLs.
   */
  async getExportStatus(jobId: string): Promise<JobResponse> {
    return this.client.get<JobResponse>(`/v1/exports/${jobId}`)
  }

  /**
   * Bulk export finalized invoices as a ZIP (Factur-X PDF + CII XML per invoice).
   * Available on all plans. Optionally filter by issue-date period and/or
   * lifecycle statuses; with no params, every non-draft invoice is exported.
   * Without `statuses`, credit notes are included too (`avoirs/` folder of the
   * ZIP). `manifest.csv` lists every piece with its type, totals, due date,
   * payment status and linked invoice. The archive holds at most 5 000
   * pieces; beyond that the job carries `truncated: true`.
   *
   * With `split: true` the whole selection is written, never truncated, as
   * several ZIP files of at most 1 000 pieces. `period_start` and `period_end`
   * are then required (24 months at most) and the request counts against the
   * daily quota of data exports (`402` with code `quota_exceeded` beyond). The
   * accepted job carries `split: true`; the finished job lists each file in
   * `files` (`getExportStatus()`).
   */
  async exportInvoices(params?: InvoiceExportParams, options?: RequestOptions): Promise<JobResponse> {
    return this.client.post<JobResponse>('/v1/exports/invoices', params ?? {}, options)
  }
}
