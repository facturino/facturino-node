import type { HttpClient } from '../client.js'
import { AutoPaginatingList } from '../pagination.js'
import type {
  RequestOptions,
  TaxProfile,
  TaxProfileCreateParams,
  TaxProfileListParams,
} from '../types.js'

/**
 * Seller tax profile — the dated revisions of a company's fiscal situation (VAT
 * regime, size, what it invoices, price policy), on which every tax decision
 * rests.
 *
 * A revision is immutable: there is no update and no delete. A change is a NEW
 * revision; to replace the open one, create the new revision with
 * `closePreviousOpenRevision: true`. The key must be unrestricted and the
 * company must be the one of the key (404 otherwise).
 *
 * With a test key, a company that declared no revision is not blocked: the
 * first tax decision writes a fictitious `sandbox_default` revision. A live key
 * gets `422 tax_profile_missing` instead.
 */
export class TaxProfiles {
  constructor(private readonly client: HttpClient) {}

  /**
   * Declare a new revision of the seller's tax profile. Returns the complete
   * revision, with the neutral values written.
   *
   * Refusals: `409` when the period is already covered by another revision
   * (`error.issues[0].code` is `overlapping_revision`), `422` for the other
   * refusals (`invalid_effective_period`, `incoherent_declaration`,
   * `unsupported_ruleset`, `revision_already_used`), with `error.param` naming
   * the field to correct. Nothing is written on a refusal.
   */
  async create(companyId: string, params: TaxProfileCreateParams, options?: RequestOptions): Promise<TaxProfile> {
    return this.client.post<TaxProfile>(`/v1/companies/${companyId}/tax-profiles`, params, options)
  }

  /**
   * List the revisions of the company in the mode of the key, most recently
   * created first. Awaiting the result gives the first page; iterating it with
   * `for await` walks every page.
   */
  list(companyId: string, params?: TaxProfileListParams): AutoPaginatingList<TaxProfile> {
    return new AutoPaginatingList<TaxProfile>(this.client, `/v1/companies/${companyId}/tax-profiles`, params)
  }

  /** Read one revision. A revision of the other mode answers 404. */
  async get(companyId: string, profileId: string): Promise<TaxProfile> {
    return this.client.get<TaxProfile>(`/v1/companies/${companyId}/tax-profiles/${profileId}`)
  }

  /** Alias of {@link TaxProfiles.get}, matching the name used by the other SDKs and `taxDecisions.retrieve`. */
  async retrieve(companyId: string, profileId: string): Promise<TaxProfile> {
    return this.get(companyId, profileId)
  }
}
