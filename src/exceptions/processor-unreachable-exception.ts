import { ServerException } from './server-exception.js'

/**
 * HTTP 503 with code `processor_unreachable`: the API could not reach the
 * payment processor, so **nothing was sent**. Sending the same request again,
 * with the same `Idempotency-Key`, is safe; the API frees the key on this
 * answer.
 *
 * `retryAfter` is how many seconds the API asked you to wait (the
 * `Retry-After` header). Set `maxProcessorRetries` on the `Config` to have the
 * SDK retry this for you; by default it throws straight away.
 */
export class ProcessorUnreachableException extends ServerException {
  constructor(
    message: string,
    public readonly retryAfter?: number,
    statusCode = 503,
    responseBody: Record<string, unknown> = {},
    cause?: unknown,
  ) {
    super(message, statusCode, responseBody, cause)
  }

  getRetryAfter(): number | undefined {
    return this.retryAfter
  }
}
