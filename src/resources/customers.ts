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

  async update(sid: string, filters: Raw, attributes: Raw): Promise<Customer> {
    const raw = await this.transport.request(
      'PATCH',
      'customer/update',
      this.envelope({ sid, ...attributes }, filters),
    )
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
