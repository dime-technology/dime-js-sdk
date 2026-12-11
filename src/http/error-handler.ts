import {
  ApiException,
  AuthenticationException,
  IdempotencyException,
  NotFoundException,
  PermissionDeniedException,
  ProcessorNoAnswerException,
  ProcessorUnreachableException,
  RateLimitException,
  ServerException,
  ValidationException,
} from '../exceptions/index.js'

type Raw = Record<string, unknown>

function looksLikeValidation(status: number, body: Raw): boolean {
  if (
    body['errors'] !== undefined &&
    typeof body['errors'] === 'object' &&
    !Array.isArray(body['errors'])
  ) {
    return true
  }
  return (
    (status === 400 || status === 422) &&
    body['message'] !== undefined &&
    typeof body['message'] === 'object' &&
    !Array.isArray(body['message'])
  )
}

function extractErrors(body: Raw): Record<string, string[]> {
  const raw = body['errors'] ?? body['message']
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }

  const errors: Record<string, string[]> = {}
  for (const [field, messages] of Object.entries(raw as Record<string, unknown>)) {
    errors[field] = Array.isArray(messages) ? messages.map(String) : [String(messages)]
  }
  return errors
}

function extractMessage(body: Raw): string | undefined {
  const data = body['data']
  if (data !== null && data !== undefined && typeof data === 'object' && !Array.isArray(data)) {
    const msg = (data as Raw)['message']
    if (typeof msg === 'string') return msg
  }
  if (typeof body['message'] === 'string') return body['message']
  return undefined
}

/** `data.code` on a processor outage: nothing was sent; safe to retry. */
export const PROCESSOR_UNREACHABLE = 'processor_unreachable'

/** `data.code` when the processor gave no answer: the request may have gone through. */
export const PROCESSOR_NO_ANSWER = 'processor_no_answer'

/** The `data.code` an error body carries, if any. */
export function errorCodeOf(body: Raw): string | undefined {
  const data = body['data']
  if (data === null || data === undefined || typeof data !== 'object' || Array.isArray(data)) {
    return undefined
  }
  const code = (data as Raw)['code']
  return typeof code === 'string' ? code : undefined
}

function firstMessage(errors: Record<string, string[]>): string | undefined {
  for (const messages of Object.values(errors)) {
    if (messages.length > 0) return messages[0]
  }
  return undefined
}

export function handleError(status: number, body: Raw, retryAfter?: number): never {
  if (looksLikeValidation(status, body)) {
    const errors = extractErrors(body)
    throw new ValidationException(
      firstMessage(errors) ?? 'The given data was invalid.',
      errors,
      status,
      body,
    )
  }

  const extracted = extractMessage(body)
  const message = extracted ?? `Dime API request failed with status ${status}.`

  // Matched on the message as well as the status: merchant create also answers
  // 409, for a likely duplicate, and that must stay an ApiException.
  if ((status === 409 || status === 422) && extracted?.includes('Idempotency-Key')) {
    throw new IdempotencyException(message, status, body)
  }

  if (status === 401) throw new AuthenticationException(message, status, body)
  if (status === 403) throw new PermissionDeniedException(message, status, body)
  if (status === 404) throw new NotFoundException(message, status, body)
  if (status === 429) throw new RateLimitException(message, retryAfter, status, body)

  // Matched on the code as well as the status: a bare 502/503/504 (an older
  // API, a gateway in front of it) stays a ServerException.
  const code = errorCodeOf(body)
  if (status === 503 && code === PROCESSOR_UNREACHABLE) {
    throw new ProcessorUnreachableException(message, retryAfter, status, body)
  }
  if ((status === 502 || status === 504) && code === PROCESSOR_NO_ANSWER) {
    throw new ProcessorNoAnswerException(message, status, body)
  }

  if (status >= 500) throw new ServerException(message, status, body)
  throw new ApiException(message, status, body)
}
