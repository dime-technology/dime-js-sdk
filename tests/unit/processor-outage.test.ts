import { describe, expect, it } from 'vitest'
import { Config } from '../../src/config.js'
import {
  ConnectionException,
  DimeException,
  ProcessorNoAnswerException,
  ProcessorUnreachableException,
  ServerException,
} from '../../src/exceptions/index.js'
import { fakeClient, sentHeaders, txnResponse, type MockResponse } from '../helpers.js'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const unreachable = (retryAfter = '60'): MockResponse => ({
  status: 503,
  headers: { 'Retry-After': retryAfter },
  body: {
    data: {
      message: 'The payment processor could not be reached. Nothing was sent; try again.',
      code: 'processor_unreachable',
      retryable: true,
    },
  },
})

const noAnswer = (status: 502 | 504): MockResponse => ({
  status,
  body: {
    data: {
      message: 'The payment processor did not answer. Check the transaction before retrying.',
      code: 'processor_no_answer',
      retryable: false,
    },
  },
})

const charge = { amount: '10.00', token: 't' }

/** A sleep that records each wait (ms) instead of waiting. */
function recordingSleep() {
  const waits: number[] = []
  return { waits, sleep: (ms: number) => (waits.push(ms), Promise.resolve()) }
}

describe('Processor outage errors', () => {
  it('maps a 503 processor_unreachable to ProcessorUnreachableException', async () => {
    const { client, calls } = fakeClient([unreachable('60')])

    await expect(client.transactions.chargeAch('000010', { amount: '10.00' })).rejects.toSatisfy(
      (e) =>
        e instanceof ProcessorUnreachableException &&
        e instanceof ServerException &&
        e instanceof DimeException &&
        e.statusCode === 503 &&
        e.errorCode === 'processor_unreachable' &&
        e.getErrorCode() === 'processor_unreachable' &&
        e.retryable === true &&
        e.isRetryable() &&
        e.getRetryAfter() === 60 &&
        e.message.startsWith('The payment processor could not be reached.'),
    )
    expect(calls).toHaveLength(1)
  })

  it.each([502, 504] as const)(
    'maps a %d processor_no_answer to ProcessorNoAnswerException',
    async (status) => {
      const { client, calls } = fakeClient([noAnswer(status)])

      await expect(
        client.transactions.refund('000010', { amount: '5.00', transaction_info_id: 1 }),
      ).rejects.toSatisfy(
        (e) =>
          e instanceof ProcessorNoAnswerException &&
          e instanceof ServerException &&
          e.statusCode === status &&
          e.errorCode === 'processor_no_answer' &&
          e.retryable === false,
      )
      expect(calls).toHaveLength(1)
    },
  )

  it.each([502, 503, 504])('keeps a %d without a code a ServerException', async (status) => {
    const bare = { status, body: { message: 'Gateway trouble' } }
    const { client } = fakeClient([bare], { maxRetries: 0 })

    await expect(client.transactions.list('000010')).rejects.toSatisfy(
      (e) =>
        e instanceof ServerException &&
        !(e instanceof ProcessorUnreachableException) &&
        !(e instanceof ProcessorNoAnswerException) &&
        e.errorCode === undefined &&
        e.retryable === false,
    )
  })

  it('keeps a processor code on the wrong status a ServerException', async () => {
    const { client } = fakeClient([
      { ...unreachable(), status: 502 },
      { ...noAnswer(504), status: 503 },
    ])

    await expect(client.transactions.chargeCard('000010', charge)).rejects.toSatisfy(
      (e) => e instanceof ServerException && !(e instanceof ProcessorUnreachableException),
    )
    await expect(client.transactions.chargeCard('000010', charge)).rejects.toSatisfy(
      (e) => e instanceof ServerException && !(e instanceof ProcessorNoAnswerException),
    )
  })

  it('leaves errorCode undefined and retryable false without a response', async () => {
    const client = new (await import('../../src/client.js')).Client(
      new Config({
        token: 'test-token',
        fetch: () => Promise.reject(new TypeError('Failed to fetch')),
        sleep: () => Promise.resolve(),
        maxRetries: 0,
      }),
    )

    await expect(client.transactions.list('000010')).rejects.toSatisfy(
      (e) => e instanceof ConnectionException && e.errorCode === undefined && !e.retryable,
    )
  })
})

describe('Processor outage retries', () => {
  it('are off by default: a 503 throws after one call', async () => {
    const { waits, sleep } = recordingSleep()
    const { client, calls } = fakeClient([unreachable(), txnResponse()], { sleep })

    await expect(client.transactions.chargeCard('000010', charge)).rejects.toBeInstanceOf(
      ProcessorUnreachableException,
    )
    expect(calls).toHaveLength(1)
    expect(waits).toEqual([])
  })

  it('retry a 503 with the same key, honouring Retry-After', async () => {
    const { waits, sleep } = recordingSleep()
    const { client, calls } = fakeClient([unreachable('5'), unreachable('7'), txnResponse()], {
      sleep,
      maxProcessorRetries: 2,
    })

    const txn = await client.transactions.chargeCard('000010', charge, {
      idempotencyKey: 'order-1042',
    })

    expect(txn.transactionNumber).toBe('TXN123')
    expect(calls).toHaveLength(3)
    expect(calls.map((_, i) => sentHeaders(calls, i)['Idempotency-Key'])).toEqual([
      'order-1042',
      'order-1042',
      'order-1042',
    ])
    expect(waits).toEqual([5_000, 7_000])
  })

  it('cap the wait at 60 seconds', async () => {
    const { waits, sleep } = recordingSleep()
    const { client } = fakeClient([unreachable('3600'), txnResponse()], {
      sleep,
      maxProcessorRetries: 1,
    })

    await client.transactions.chargeCard('000010', charge)

    expect(waits).toEqual([60_000])
  })

  it('back off when there is no Retry-After', async () => {
    const { waits, sleep } = recordingSleep()
    const withoutHeader = { ...unreachable(), headers: {} }
    const { client } = fakeClient([withoutHeader, withoutHeader, txnResponse()], {
      sleep,
      maxProcessorRetries: 2,
      retryBaseDelay: 0.5,
    })

    await client.transactions.chargeCard('000010', charge)

    expect(waits).toEqual([500, 1_000])
  })

  it('give up after the cap and throw the last 503', async () => {
    const { waits, sleep } = recordingSleep()
    const { client, calls } = fakeClient([unreachable(), unreachable(), unreachable()], {
      sleep,
      maxProcessorRetries: 2,
    })

    await expect(client.transactions.chargeCard('000010', charge)).rejects.toSatisfy(
      (e) => e instanceof ProcessorUnreachableException && e.getRetryAfter() === 60,
    )
    expect(calls).toHaveLength(3)
    expect(waits).toEqual([60_000, 60_000])
  })

  it('are counted apart from maxRetries', async () => {
    const { client, calls } = fakeClient([unreachable(), unreachable()], {
      maxRetries: 5,
      maxProcessorRetries: 1,
    })

    await expect(client.transactions.chargeCard('000010', charge)).rejects.toBeInstanceOf(
      ProcessorUnreachableException,
    )
    expect(calls).toHaveLength(2)
  })

  it.each([502, 504] as const)('never retry a %d processor_no_answer', async (status) => {
    const { client, calls } = fakeClient([noAnswer(status), txnResponse()], {
      maxRetries: 5,
      maxProcessorRetries: 5,
    })

    await expect(client.transactions.chargeCard('000010', charge)).rejects.toBeInstanceOf(
      ProcessorNoAnswerException,
    )
    expect(calls).toHaveLength(1)
  })

  it('still retry a bare 5xx under maxRetries, as before', async () => {
    const { client, calls } = fakeClient(
      [{ status: 503, body: { message: 'Unavailable' } }, txnResponse()],
      { maxRetries: 1 },
    )

    await client.transactions.chargeCard('000010', charge)

    expect(calls).toHaveLength(2)
  })

  it('generate one key for a POST that has none, and resend it', async () => {
    const { client, calls } = fakeClient(
      [unreachable(), { status: 200, body: { data: { uuid: 'c-1' } } }],
      { maxProcessorRetries: 1 },
    )

    await client.customers.create('000010', { first_name: 'Jane' })

    const key = sentHeaders(calls, 0)['Idempotency-Key']
    expect(key).toMatch(UUID_V4)
    expect(sentHeaders(calls, 1)['Idempotency-Key']).toBe(key)
  })

  it('generate a key for a PATCH that has none', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: { uuid: 'c-1' } } }], {
      maxProcessorRetries: 1,
    })

    await client.customers.update('000010', { uuid: 'c-1' }, { first_name: 'Jane' })

    expect(calls[0]?.method).toBe('PATCH')
    expect(sentHeaders(calls)['Idempotency-Key']).toMatch(UUID_V4)
  })

  it('add no key to a GET, or to any request when off', async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: { data: [], meta: {} } },
      { status: 200, body: { data: { uuid: 'c-1' } } },
    ])
    const on = fakeClient([{ status: 200, body: { data: [], meta: {} } }], {
      maxProcessorRetries: 1,
    })

    await client.transactions.list('000010')
    await client.customers.create('000010', { first_name: 'Jane' })
    await on.client.transactions.list('000010')

    expect(sentHeaders(calls, 0)).not.toHaveProperty('Idempotency-Key')
    expect(sentHeaders(calls, 1)).not.toHaveProperty('Idempotency-Key')
    expect(sentHeaders(on.calls)).not.toHaveProperty('Idempotency-Key')
  })

  it('keep the key a transaction call generated', async () => {
    const { client, calls } = fakeClient([unreachable(), unreachable(), txnResponse()], {
      maxProcessorRetries: 2,
    })

    await client.transactions.chargeAch('000010', { amount: '10.00' })

    const key = sentHeaders(calls, 0)['Idempotency-Key']
    expect(key).toMatch(UUID_V4)
    expect(new Set(calls.map((_, i) => sentHeaders(calls, i)['Idempotency-Key']))).toEqual(
      new Set([key]),
    )
  })
})
