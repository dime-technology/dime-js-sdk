import { describe, expect, it } from 'vitest'
import { CancelledSchedules, CustomerRemovalResult, MessageResult } from '../../src/index.js'
import { fakeClient, sentBody, sentQuery, sentUrl } from '../helpers.js'

const customerBody = {
  uuid: 'cust-uuid-1',
  first_name: 'Jane',
  last_name: 'Doe',
  email: 'jane@example.com',
  phone: '4045550100',
}

describe('Customers', () => {
  it('create sends envelope and maps response', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: customerBody } }])

    const customer = await client.customers.create('000010', {
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
    })

    expect(sentUrl(calls)).toContain('customer/create')
    expect((sentBody(calls) as Record<string, unknown>)?.['data']).toMatchObject({ sid: '000010' })
    expect(customer.uuid).toBe('cust-uuid-1')
    expect(customer.firstName).toBe('Jane')
  })

  it('show sends filters in filters envelope', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: customerBody } }])

    await client.customers.show('000010', { uuid: 'cust-uuid-1' })

    expect(sentQuery(calls)).toEqual({
      'data[sid]': '000010',
      'filters[uuid]': 'cust-uuid-1',
    })
  })

  it('update merges attributes into data and filters separately', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: customerBody } }])

    await client.customers.update('000010', { uuid: 'cust-uuid-1' }, { first_name: 'Janet' })

    expect(sentBody(calls)).toEqual({
      data: { sid: '000010', first_name: 'Janet' },
      filters: { uuid: 'cust-uuid-1' },
    })
  })

  it('delete sends POST with filters envelope', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: { message: 'Deleted' } } }])

    const result = await client.customers.delete('000010', { uuid: 'cust-uuid-1' })

    expect(sentUrl(calls)).toContain('customer/delete')
    expect(result.message).toBe('Deleted')
  })

  it('list returns CursorPage with customers', async () => {
    const { client } = fakeClient([{ status: 200, body: { data: [customerBody], meta: {} } }])

    const page = await client.customers.list('000010')

    expect(page.data).toHaveLength(1)
    expect(page.data[0]?.uuid).toBe('cust-uuid-1')
  })

  it('reads whether a customer is off the merchant list, and undefined when the API does not say', async () => {
    const { client } = fakeClient([
      { status: 200, body: { data: { ...customerBody, removed: true } } },
      { status: 200, body: { data: { ...customerBody, removed: false } } },
      { status: 200, body: { data: customerBody } },
    ])

    expect((await client.customers.show('000010', { uuid: 'a' })).removed).toBe(true)
    expect((await client.customers.show('000010', { uuid: 'b' })).removed).toBe(false)
    expect((await client.customers.show('000010', { uuid: 'c' })).removed).toBeUndefined()
  })

  it('list sends removed as 1 or 0 in the query string, which the API accepts', async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: { data: [{ ...customerBody, removed: true }], meta: {} } },
      { status: 200, body: { data: [{ ...customerBody, removed: false }], meta: {} } },
    ])

    const removed = await client.customers.list('000010', { removed: true })
    const listed = await client.customers.list('000010', { removed: false })

    expect(sentQuery(calls, 0)).toEqual({ 'data[sid]': '000010', 'filters[removed]': '1' })
    expect(sentQuery(calls, 1)).toEqual({ 'data[sid]': '000010', 'filters[removed]': '0' })
    expect(removed.data[0]?.removed).toBe(true)
    expect(listed.data[0]?.removed).toBe(false)
  })

  it('delete returns what the removal changed and still reads as a message result', async () => {
    const { client } = fakeClient([
      {
        status: 200,
        body: {
          data: {
            message: 'Customer removed successfully',
            was_on_your_list: true,
            cancelled: { recurring_payments: 1, subscriptions: 0, recurring_invoices: 2 },
          },
        },
      },
    ])

    const result = await client.customers.delete('000010', { uuid: 'cust-uuid-1' })

    expect(result).toBeInstanceOf(CustomerRemovalResult)
    expect(result).toBeInstanceOf(MessageResult)
    expect(result.message).toBe('Customer removed successfully')
    expect(result.wasOnYourList).toBe(true)
    expect(result.cancelled).toBeInstanceOf(CancelledSchedules)
    expect(result.cancelled?.recurringPayments).toBe(1)
    expect(result.cancelled?.subscriptions).toBe(0)
    expect(result.cancelled?.recurringInvoices).toBe(2)
  })

  it('delete reads a response from an API that predates the new fields', async () => {
    const { client } = fakeClient([
      { status: 200, body: { data: { message: 'Customer removed successfully' } } },
    ])

    const result = await client.customers.delete('000010', { uuid: 'cust-uuid-1' })

    expect(result.message).toBe('Customer removed successfully')
    expect(result.wasOnYourList).toBeUndefined()
    expect(result.cancelled).toBeUndefined()
  })

  it('restore POSTs the filters envelope to customer/restore', async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: { data: { message: 'Customer is already on your list.' } } },
    ])

    const result = await client.customers.restore('000010', { email: 'jane@example.com' })

    expect(sentUrl(calls)).toContain('customer/restore')
    expect(calls[0]?.method).toBe('POST')
    expect(sentBody(calls)).toEqual({
      data: { sid: '000010' },
      filters: { email: 'jane@example.com' },
    })
    expect(result).toBeInstanceOf(MessageResult)
    expect(result.message).toBe('Customer is already on your list.')
  })

  it('create carries the warnings, including a removed customer not put back', async () => {
    const { client } = fakeClient([
      {
        status: 200,
        body: {
          data: { ...customerBody, removed: true },
          warnings: { removed: 'This customer is on your list as removed.' },
        },
      },
      { status: 200, body: { data: customerBody } },
    ])

    const removed = await client.customers.create('000010', { first_name: 'Jane' })
    const fresh = await client.customers.create('000010', { first_name: 'John' })

    expect(removed.removed).toBe(true)
    expect(removed.warnings).toEqual({ removed: 'This customer is on your list as removed.' })
    expect(fresh.warnings).toEqual({})
  })
  it('sends your own customer id on create and reads it back', async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: { data: { ...customerBody, external_id_one: 'CRM-4417' } } },
    ])

    const customer = await client.customers.create('000010', {
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane@example.com',
      external_id_one: 'CRM-4417',
    })

    expect(
      (sentBody(calls) as Record<string, Record<string, unknown>>)['data']?.['external_id_one'],
    ).toBe('CRM-4417')
    expect(customer.externalIdOne).toBe('CRM-4417')
  })

  it('reads a missing or null customer id as undefined', async () => {
    const { client } = fakeClient([
      { status: 200, body: { data: customerBody } },
      { status: 200, body: { data: { ...customerBody, external_id_one: null } } },
    ])

    expect(
      (await client.customers.show('000010', { uuid: 'cust-uuid-1' })).externalIdOne,
    ).toBeUndefined()
    expect(
      (await client.customers.show('000010', { uuid: 'cust-uuid-1' })).externalIdOne,
    ).toBeUndefined()
  })

  it('sends an explicit null to clear your customer id, rather than dropping it', async () => {
    const { client, calls } = fakeClient([{ status: 200, body: { data: customerBody } }])

    await client.customers.update(
      '000010',
      { uuid: 'cust-uuid-1' },
      { first_name: 'Jane', city: null, external_id_one: null },
    )

    const data = (sentBody(calls) as Record<string, Record<string, unknown>>)['data'] ?? {}
    expect(data).toHaveProperty('external_id_one', null)
    // Every other null is still dropped.
    expect(data).not.toHaveProperty('city')
  })

  it('changes your customer id on update, and leaves it alone when not mentioned', async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: { data: { ...customerBody, external_id_one: 'CRM-5001' } } },
      { status: 200, body: { data: customerBody } },
    ])

    const changed = await client.customers.update(
      '000010',
      { uuid: 'cust-uuid-1' },
      { external_id_one: 'CRM-5001' },
    )
    await client.customers.update('000010', { uuid: 'cust-uuid-1' }, { first_name: 'Jane' })

    expect(
      (sentBody(calls, 0) as Record<string, Record<string, unknown>>)['data']?.['external_id_one'],
    ).toBe('CRM-5001')
    expect(changed.externalIdOne).toBe('CRM-5001')
    expect(
      (sentBody(calls, 1) as Record<string, Record<string, unknown>>)['data'],
    ).not.toHaveProperty('external_id_one')
  })
})
