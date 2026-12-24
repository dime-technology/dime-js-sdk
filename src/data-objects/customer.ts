import { arrString } from '../support/arr.js'

type Raw = Record<string, unknown>

/**
 * A customer as returned by the customer endpoints (list, show, create, update).
 *
 * `removed` is true when the merchant has taken the customer off their list,
 * with `customers.delete()` or on their own screen, and `customers.restore()`
 * puts them back. It is undefined against an API that predates it.
 *
 * `warnings` is only filled on a create: each key is a field that was not
 * saved (`phone`, `address`) or an action that was not taken (`removed`: the
 * customer is one the merchant removed, and creating them again did not put
 * them back), and its value says why. Empty when everything was saved.
 *
 * `externalIdOne` is the calling merchant's own ID for the customer, or
 * undefined when they have not given one. Another merchant's ID for the same
 * person is never returned.
 */
export class Customer {
  constructor(
    public readonly uuid?: string,
    public readonly firstName?: string,
    public readonly lastName?: string,
    public readonly phone?: string,
    public readonly email?: string,
    public readonly addr1?: string,
    public readonly addr2?: string,
    public readonly addr3?: string,
    public readonly city?: string,
    public readonly state?: string,
    public readonly zip?: string,
    public readonly country?: string,
    public readonly removed?: boolean,
    public readonly warnings: Record<string, string> = {},
    public readonly externalIdOne?: string,
  ) {}

  /** `warnings` is the response's top-level `warnings`, if any. */
  static fromRaw(data: Raw, warnings: Raw = {}): Customer {
    const removed = data['removed']

    return new Customer(
      arrString(data, 'uuid'),
      arrString(data, 'first_name'),
      arrString(data, 'last_name'),
      arrString(data, 'phone'),
      arrString(data, 'email'),
      arrString(data, 'addr1'),
      arrString(data, 'addr2'),
      arrString(data, 'addr3'),
      arrString(data, 'city'),
      arrString(data, 'state'),
      arrString(data, 'zip'),
      arrString(data, 'country'),
      removed === null || removed === undefined ? undefined : Boolean(removed),
      Object.fromEntries(
        Object.entries(warnings)
          .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
          .map(([key, value]) => [key, String(value)]),
      ),
      arrString(data, 'external_id_one'),
    )
  }
}
