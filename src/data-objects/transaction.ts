import { arrArrayFrom, arrBool, arrInt, arrObjectFrom, arrString } from '../support/arr.js'
import { Designation, DesignationPart } from './designation.js'
import { TransactionAddress } from './transaction-address.js'

type Raw = Record<string, unknown>

/**
 * A transaction as returned by the API. Amounts are decimal strings.
 *
 * Where the gift went: `items` lists one {@link DesignationPart} per fund,
 * `item` is the fund when there is exactly one, and `campaign` is the campaign
 * it came through. Refunds, returns, their fees and chargebacks carry none of
 * these: read them through the gift, named by `parentTransactionNumber`.
 *
 * What it cost: `discountFee`, `perTransFee` and `netAmount` are undefined until
 * the nightly settlement prices the transaction, so a charge response never has
 * them. `grossAmount` repeats `amount`; `coverProcessingAmount` is the part of it
 * the payer added to cover the fee.
 */
export class Transaction {
  constructor(
    public readonly transactionType?: string,
    public readonly transactionStatus?: string,
    public readonly transactionStatusDescription?: string,
    public readonly transactionNumber?: string,
    public readonly transactionDate?: string,
    public readonly fundDate?: string,
    public readonly settleDate?: string,
    public readonly amount?: string,
    public readonly description?: string,
    public readonly statusCode?: string,
    public readonly statusText?: string,
    public readonly email?: string,
    public readonly phone?: string,
    public readonly customerUuid?: string,
    public readonly multiUseToken?: string,
    public readonly pending: boolean = false,
    public readonly transactionInfoId?: string,
    public readonly parentTransactionInfoId?: string,
    public readonly billingAddress: TransactionAddress = new TransactionAddress(),
    public readonly shippingAddress: TransactionAddress = new TransactionAddress(),
    public readonly item?: Designation,
    public readonly items: DesignationPart[] = [],
    public readonly campaign?: Designation,
    public readonly recurringPaymentId?: number,
    public readonly parentTransactionNumber?: string,
    public readonly grossAmount?: string,
    public readonly discountFee?: string,
    public readonly perTransFee?: string,
    public readonly netAmount?: string,
    public readonly coverProcessingAmount?: string,
  ) {}

  static fromRaw(data: Raw): Transaction {
    return new Transaction(
      arrString(data, 'transaction_type'),
      arrString(data, 'transaction_status'),
      arrString(data, 'transaction_status_description'),
      arrString(data, 'transaction_number'),
      arrString(data, 'transaction_date'),
      arrString(data, 'fund_date'),
      arrString(data, 'settle_date'),
      arrString(data, 'amount'),
      arrString(data, 'description'),
      arrString(data, 'status_code'),
      arrString(data, 'status_text'),
      arrString(data, 'email'),
      arrString(data, 'phone'),
      arrString(data, 'customer_uuid'),
      arrString(data, 'multi_use_token'),
      arrBool(data, 'pending'),
      arrString(data, 'transaction_info_id'),
      arrString(data, 'parent_transaction_info_id'),
      TransactionAddress.fromRaw(arrObjectFrom(data, ['billing_address'])),
      // The API returns shipping under the camelCase key `shippingAddress`; accept
      // snake_case too in case that is ever corrected server-side.
      TransactionAddress.fromRaw(arrObjectFrom(data, ['shippingAddress', 'shipping_address'])),
      Designation.fromKey(data, 'item'),
      arrArrayFrom(data, 'items')
        .filter((part) => part && typeof part === 'object')
        .map((part) => DesignationPart.fromRaw(part)),
      Designation.fromKey(data, 'campaign'),
      arrInt(data, 'recurring_payment_id'),
      arrString(data, 'parent_transaction_number'),
      arrString(data, 'gross_amount'),
      arrString(data, 'discount_fee'),
      arrString(data, 'per_trans_fee'),
      arrString(data, 'net_amount'),
      arrString(data, 'cover_processing_amount'),
    )
  }
}
