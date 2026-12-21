import { arrInt } from '../support/arr.js'

type Raw = Record<string, unknown>

/**
 * What removing a customer cancelled: how many of their recurring payments,
 * subscriptions and recurring invoice schedules with the merchant were ended.
 *
 * Nothing here is restarted by `customers.restore()`.
 */
export class CancelledSchedules {
  constructor(
    public readonly recurringPayments?: number,
    public readonly subscriptions?: number,
    public readonly recurringInvoices?: number,
  ) {}

  static fromRaw(data: Raw): CancelledSchedules {
    return new CancelledSchedules(
      arrInt(data, 'recurring_payments'),
      arrInt(data, 'subscriptions'),
      arrInt(data, 'recurring_invoices'),
    )
  }
}
