import type { HttpClient } from '../client.js'
import { AutoPaginatingList } from '../pagination.js'
import type {
  ReceivedInvoice,
  ReceivedInvoiceListParams,
  ReceivedInvoiceRefuseParams,
  ReceivedInvoiceSuspendParams,
  ReceivedInvoiceRecordPaymentParams,
  ReceivedInvoiceActionResponse,
} from '../types.js'

/** Received (incoming) invoices from PA — list, retrieve, approve, refuse, suspend, record payment. */
export class ReceivedInvoices {
  constructor(private readonly client: HttpClient) {}

  list(params?: ReceivedInvoiceListParams): AutoPaginatingList<ReceivedInvoice> {
    return new AutoPaginatingList<ReceivedInvoice>(this.client, '/v1/received-invoices', params)
  }

  async get(id: string): Promise<ReceivedInvoice> {
    return this.client.get<ReceivedInvoice>(`/v1/received-invoices/${id}`)
  }

  async approve(id: string): Promise<ReceivedInvoiceActionResponse> {
    return this.client.post<ReceivedInvoiceActionResponse>(`/v1/received-invoices/${id}/approve`)
  }

  /**
   * Refuse a received invoice (`fr:210`). `reason` is passed to the sender;
   * the optional `reasonCode` is passed unchanged to the platform.
   */
  async refuse(id: string, params: ReceivedInvoiceRefuseParams): Promise<ReceivedInvoiceActionResponse> {
    return this.client.post<ReceivedInvoiceActionResponse>(`/v1/received-invoices/${id}/refuse`, params)
  }

  /**
   * Suspend the processing of a received invoice (`fr:208`). The body is
   * optional: `reasonCode` is passed to the platform with the status.
   */
  async suspend(id: string, params?: ReceivedInvoiceSuspendParams): Promise<ReceivedInvoiceActionResponse> {
    return this.client.post<ReceivedInvoiceActionResponse>(`/v1/received-invoices/${id}/suspend`, params)
  }

  async recordPayment(id: string, params: ReceivedInvoiceRecordPaymentParams): Promise<ReceivedInvoiceActionResponse> {
    return this.client.post<ReceivedInvoiceActionResponse>(`/v1/received-invoices/${id}/record-payment`, params)
  }
}
