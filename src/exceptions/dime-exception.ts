export class DimeException extends Error {
  /**
   * The machine-readable reason the API gave in `data.code`, such as
   * `processor_unreachable`. Undefined when the response carried none (older
   * servers, most errors) or there was no response at all.
   */
  readonly errorCode?: string

  /**
   * Whether the API said this exact request can be sent again (`data.retryable`).
   * False when it said no, or said nothing.
   */
  readonly retryable: boolean

  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly responseBody: Record<string, unknown> = {},
    cause?: unknown,
  ) {
    super(message, { cause })
    this.name = this.constructor.name
    Object.setPrototypeOf(this, new.target.prototype)

    const data = responseBody['data']
    const fields =
      typeof data === 'object' && data !== null && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {}
    this.errorCode = typeof fields['code'] === 'string' ? fields['code'] : undefined
    this.retryable = fields['retryable'] === true
  }

  getStatusCode(): number | undefined {
    return this.statusCode
  }

  getResponseBody(): Record<string, unknown> {
    return this.responseBody
  }

  getErrorCode(): string | undefined {
    return this.errorCode
  }

  isRetryable(): boolean {
    return this.retryable
  }
}
