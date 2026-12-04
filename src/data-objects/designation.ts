import { arrInt, arrString } from '../support/arr.js'

type Raw = Record<string, unknown>

/**
 * A fund (item) or campaign a transaction is credited to. A deleted fund or
 * campaign keeps its name.
 */
export class Designation {
  constructor(
    public readonly id?: number,
    public readonly name?: string,
  ) {}

  static fromRaw(data: Raw): Designation {
    return new Designation(arrInt(data, 'id'), arrString(data, 'name'))
  }

  /** The designation under `key`, or undefined when the API sent null or nothing. */
  static fromKey(data: Raw, key: string): Designation | undefined {
    const value = data[key]
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Designation.fromRaw(value as Raw)
      : undefined
  }
}

/**
 * One fund's share of a transaction: one entry per fund the gift went to.
 * `amount` leaves out any processing fee the payer covered, so the parts add up
 * to the gift. It is a decimal string, like every amount in this SDK.
 */
export class DesignationPart {
  constructor(
    public readonly item?: Designation,
    public readonly amount?: string,
  ) {}

  static fromRaw(data: Raw): DesignationPart {
    return new DesignationPart(Designation.fromKey(data, 'item'), arrString(data, 'amount'))
  }
}
