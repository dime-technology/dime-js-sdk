import { Customer } from '../data-objects/customer.js'
import { CustomerRemovalResult } from '../data-objects/customer-removal-result.js'
import { MessageResult } from '../data-objects/message-result.js'
import { CursorPage } from '../pagination/cursor-page.js'
import { AbstractResource } from './abstract-resource.js'

type Raw = Record<string, unknown>

export class Customers extends AbstractResource {
  /**
   * List a merchant's customers. Removed customers are included, marked
   * `removed`; pass `{ removed: true }` for only those, or `{ removed: false }`
   * for only the ones still on the list.
   */
  async list(sid: string, filters: Raw = {}): Promise<CursorPage<Customer>> {
    return this.paginate('GET', 'customer/list', this.envelope({ sid }, filters), Customer.fromRaw)
  }

  async show(sid: string, filters: Raw): Promise<Customer> {
    const raw = await this.transport.request(
      'GET',
      'customer/show',
      this.envelope({ sid }, filters),
    )
    return Customer.fromRaw((raw['data'] as Raw) ?? {})
  }

  /**
   * Create a customer. Anything not saved comes back in the customer's
   * `warnings`, including `removed` when the customer is one the merchant took
   * off their list: their details are saved, but they stay removed until
   * `restore()`.
   *
   * `external_id_one` is your own system's ID for the customer, up to 100
   * characters. It belongs to your merchant account alone, and imports match on
   * it before email or phone. A create only fills it in when the customer has
   * none yet, so re-posting a customer never renumbers them; use `update()` to
   * change it. An ID another of your customers already holds is refused.
   */
  async create(sid: string, attributes: Raw): Promise<Customer> {
    const raw = await this.transport.request(
      'POST',
      'customer/create',
      this.envelope({ sid, ...attributes }),
    )
    const warnings = raw['warnings']
    return Customer.fromRaw(
      (raw['data'] as Raw) ?? {},
      warnings !== null && typeof warnings === 'object' && !Array.isArray(warnings)
        ? (warnings as Raw)
        : {},
    )
  }

  /**
   * Update a customer located by exactly one of `phone`, `email` or `uuid`.
   *
   * `external_id_one` replaces your ID for the customer; pass null to clear it.
   * Unlike every other key, an explicit null `external_id_one` is sent rather
   * than dropped. Leave the key out to keep the ID as it is.
   */
  async update(sid: string, filters: Raw, attributes: Raw): Promise<Customer> {
    const body = this.envelope({ sid, ...attributes }, filters)
    if ('external_id_one' in attributes && attributes['external_id_one'] === null) {
      const data = body['data'] as Raw
      data['external_id_one'] = null
    }
    const raw = await this.transport.request('PATCH', 'customer/update', body)
    return Customer.fromRaw((raw['data'] as Raw) ?? {})
  }

  /**
   * Remove a customer from the merchant's list. The record stays, along with
   * the merchant's addresses for them, so `restore()` can put them back. Their
   * recurring payments, subscriptions and recurring invoice schedules with the
   * merchant are cancelled, and the result counts them.
   */
  async delete(sid: string, filters: Raw): Promise<CustomerRemovalResult> {
    const raw = await this.transport.request(
      'POST',
      'customer/delete',
      this.envelope({ sid }, filters),
    )
    return CustomerRemovalResult.fromRaw((raw['data'] as Raw) ?? raw)
  }

  /**
   * Put a removed customer back on the merchant's list. Nothing cancelled when
   * they were removed is restarted. For a customer already on the list it
   * succeeds and changes nothing; the message says which happened. Needs the
   * `customer:create` ability.
   */
  async restore(sid: string, filters: Raw): Promise<MessageResult> {
    const raw = await this.transport.request(
      'POST',
      'customer/restore',
      this.envelope({ sid }, filters),
    )
    return MessageResult.fromRaw((raw['data'] as Raw) ?? raw)
  }
}
