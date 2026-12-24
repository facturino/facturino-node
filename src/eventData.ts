import type { ObligationFollowUp, PaymentCollectionStatus, WebhookEvent } from './types.js'
/** Typed payloads selected by event type. Unknown fields remain available in the raw response. */
export interface InvoiceWebhookData {
  obligation?: ObligationFollowUp | null
  id: string
  object: "invoice"
  status: string
  previous_status?: string
  livemode?: boolean
  number?: string | null
  documentStatus?: "draft" | "finalized" | "cancelled"
  transmissionStatus?: "not_applicable" | "pending" | "sending" | "deposited" | "transmitted" | "approved" | "rejected"
  transmissionDetail?: 'available' | 'received' | 'suspended' | 'refused' | null
  paymentStatus?: "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded"
  paErrorCode?: string | null
  rejectionReason?: string | null
  rejectionCategory?: "buyer_not_in_directory" | "addressing_error" | "other" | "format_invalid" | "semantic_error" | "duplicate" | "platform_auth" | "platform_unavailable" | "refused_by_buyer" | "suspended" | "unknown" | null
  rejectionCode?: string | null
  rejectionSource?: "platform" | "buyer" | "facturino" | null
  metadata?: Record<string, unknown>
}

export interface IncomingInvoiceWebhookData {
  id: string
  object: "received_invoice"
  pa_invoice_id: string
  sender_siret?: string
  sender_name?: string
  number?: string | null
  total_ht?: string
  total_tva?: string
  total_ttc?: string
}

export interface QuoteWebhookData {
  id: string
  object: "quote"
  status: string
  previous_status?: string
  livemode?: boolean
  number?: string | null
  metadata?: Record<string, unknown>
}

export interface CreditNoteWebhookData {
  obligation?: ObligationFollowUp | null
  paStatus?: string
  paInvoiceId?: string | null
  id: string
  object: "credit_note"
  status: string
  previous_status?: string
  livemode?: boolean
  number?: string | null
  documentStatus?: "draft" | "finalized" | "cancelled"
  transmissionStatus?: "not_applicable" | "pending" | "sending" | "deposited" | "transmitted" | "approved" | "rejected"
  transmissionDetail?: 'available' | 'received' | 'suspended' | 'refused' | null
  paymentStatus?: "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded"
  paErrorCode?: string | null
  rejectionReason?: string | null
  rejectionCategory?: "buyer_not_in_directory" | "addressing_error" | "other" | "format_invalid" | "semantic_error" | "duplicate" | "platform_auth" | "platform_unavailable" | "refused_by_buyer" | "suspended" | "unknown" | null
  rejectionCode?: string | null
  rejectionSource?: "platform" | "buyer" | "facturino" | null
  metadata?: Record<string, unknown>
  relatedInvoiceId?: string | null
  relatedInvoiceNumber?: string | null
}

export interface CustomerWebhookData {
  id: string
  object: "customer"
  livemode: boolean
}

export interface PaymentCreatedWebhookData {
  invoiceId: string
  paymentId: string
  amount: string
  method: string
}

export interface PaymentReceivedWebhookData {
  obligation?: ObligationFollowUp | null
  paymentId?: string | null
  fr212?: PaymentCollectionStatus | null
  id: string
  object: "invoice"
  status?: string
  previous_status?: string
  livemode?: boolean
  number?: string | null
  documentStatus?: "draft" | "finalized" | "cancelled"
  transmissionStatus?: "not_applicable" | "pending" | "sending" | "deposited" | "transmitted" | "approved" | "rejected"
  transmissionDetail?: 'available' | 'received' | 'suspended' | 'refused' | null
  paymentStatus?: "unpaid" | "partially_paid" | "paid" | "partially_refunded" | "refunded"
  paErrorCode?: string | null
  rejectionReason?: string | null
  rejectionCategory?: "buyer_not_in_directory" | "addressing_error" | "other" | "format_invalid" | "semantic_error" | "duplicate" | "platform_auth" | "platform_unavailable" | "refused_by_buyer" | "suspended" | "unknown" | null
  rejectionCode?: string | null
  rejectionSource?: "platform" | "buyer" | "facturino" | null
  metadata?: Record<string, unknown>
  amount: string
  total_paid: string
  total_due: string
  total?: string
  amountDue?: string
}

export interface ObligationWebhookData {
  id: string
  object: 'invoice' | 'credit_note' | 'payment' | 'ereporting'
  status?: string
  obligation: ObligationFollowUp
  reason: string | null
  invoiceId?: string
  fr212?: PaymentCollectionStatus | null
}

export interface EreportingWebhookData {
  obligation?: ObligationFollowUp | null
  paRejectionCode?: string | null
  paRejectionReason?: string | null
  id: string
  object: "ereporting"
  status: string
  type?: string | null
  period?: string | null
  attempt?: number
}

export interface RecurringGeneratedWebhookData {
  id: string
  object: "invoice"
  recurringInvoiceId: string
  livemode?: boolean
}

export interface RecurringFailedWebhookData {
  id: string
  object: "recurring_invoice"
  error: string
}

/**
 * Data of `export.ready`. `id` is the job: read it back with
 * `exports.getExportStatus()` for the signed URLs.
 */
export interface ExportWebhookData {
  id: string
  object: "export"
  count: number
  /** Data export only: the export requested. */
  export_type?: "invoices" | "invoice_lines" | "credit_notes" | "payments"
  /** Data export only: lines written to the file, header excluded. */
  rows?: number
  /** Data export only: sums of the exported rows, in integer cents (`totalHT`, `totalVAT`, `totalTTC`, or `amount` for payments). */
  totals?: {
    totalHT?: number
    totalVAT?: number
    totalTTC?: number
    amount?: number
  }
  /** Split invoices archive only: number of ZIP files. `count` then counts the pieces processed across all files. */
  parts?: number
}

export interface SubscriptionWebhookData {
  plan?: string
  status: string
  stripeSubscriptionId?: string
  pausedUntil?: string | null
  reason?: string
}

export interface EventDataMap {
  "invoice.created": InvoiceWebhookData
  "invoice.finalized": InvoiceWebhookData
  "invoice.sending": InvoiceWebhookData
  "invoice.sent": InvoiceWebhookData
  "invoice.deposited": InvoiceWebhookData
  "invoice.transmitted": InvoiceWebhookData
  "invoice.available": InvoiceWebhookData
  "invoice.received": InvoiceWebhookData
  "invoice.approved": InvoiceWebhookData
  "invoice.refused": InvoiceWebhookData
  "invoice.rejected": InvoiceWebhookData
  "invoice.suspended": InvoiceWebhookData
  "invoice.paid": InvoiceWebhookData
  "invoice.partially_paid": InvoiceWebhookData
  "invoice.overdue": InvoiceWebhookData
  "invoice.incoming.received": IncomingInvoiceWebhookData
  "quote.created": QuoteWebhookData
  "quote.sent": QuoteWebhookData
  "quote.viewed": QuoteWebhookData
  "quote.accepted": QuoteWebhookData
  "quote.refused": QuoteWebhookData
  "quote.expired": QuoteWebhookData
  "quote.converted": QuoteWebhookData
  "credit_note.created": CreditNoteWebhookData
  "credit_note.finalized": CreditNoteWebhookData
  "credit_note.credit_deposited": CreditNoteWebhookData
  "credit_note.credit_transmitted": CreditNoteWebhookData
  "credit_note.credit_approved": CreditNoteWebhookData
  "credit_note.credit_refused": CreditNoteWebhookData
  "credit_note.sent": CreditNoteWebhookData
  "customer.created": CustomerWebhookData
  "customer.updated": CustomerWebhookData
  "customer.deleted": CustomerWebhookData
  "payment.created": PaymentCreatedWebhookData
  "payment.received": PaymentReceivedWebhookData
  "ereporting.submitted": EreportingWebhookData
  "ereporting.accepted": EreportingWebhookData
  "ereporting.rejected": EreportingWebhookData
  "ereporting.obligation_updated": ObligationWebhookData
  "invoice.obligation_updated": ObligationWebhookData
  "credit_note.obligation_updated": ObligationWebhookData
  "payment.obligation_updated": ObligationWebhookData
  "recurring_invoice.generated": RecurringGeneratedWebhookData
  "recurring_invoice.failed": RecurringFailedWebhookData
  "export.ready": ExportWebhookData
  "subscription.created": SubscriptionWebhookData
  "subscription.cancelled": SubscriptionWebhookData
  "subscription.renewed": SubscriptionWebhookData
  "subscription.paused": SubscriptionWebhookData
}

export type TypedWebhookEvent = { [T in keyof EventDataMap]: Omit<WebhookEvent, 'type' | 'data'> & { type: T; data: EventDataMap[T] } }[keyof EventDataMap]
