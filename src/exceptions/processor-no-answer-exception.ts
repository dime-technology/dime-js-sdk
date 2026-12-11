import { ServerException } from './server-exception.js'

/**
 * HTTP 504 (the payment processor timed out after the request was sent) or
 * 502 (any other failure after sending), with code `processor_no_answer`.
 *
 * The request **may have gone through**. Check the transaction (for example
 * with `transactions.list` or `transactions.show`) before trying again. The SDK
 * never retries this on its own, and a retry with the same `Idempotency-Key`
 * only replays this answer; a new key could charge or refund twice.
 */
export class ProcessorNoAnswerException extends ServerException {}
