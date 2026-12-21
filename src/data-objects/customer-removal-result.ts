import { arrObjectFrom, arrString } from '../support/arr.js'
import { CancelledSchedules } from './cancelled-schedules.js'
import { MessageResult } from './message-result.js'

type Raw = Record<string, unknown>

/**
 * The response to removing a customer from a merchant's list.
 *
 * `wasOnYourList` is false when the customer had already been removed, so the
 * call changed nothing. `cancelled` counts the schedules the removal ended.
 *
 * It extends {@link MessageResult}, so `message` still reads as before. The
 * extra fields are undefined against an API that predates them.
 */
export class CustomerRemovalResult extends MessageResult {
  constructor(
    message?: string,
    public readonly wasOnYourList?: boolean,
    public readonly cancelled?: CancelledSchedules,
  ) {
    super(message)
  }

  static override fromRaw(data: Raw): CustomerRemovalResult {
    const wasOnYourList = data['was_on_your_list']
    const cancelled = arrObjectFrom(data, ['cancelled'])

    return new CustomerRemovalResult(
      arrString(data, 'message'),
      wasOnYourList === null || wasOnYourList === undefined ? undefined : Boolean(wasOnYourList),
      Object.keys(cancelled).length === 0 ? undefined : CancelledSchedules.fromRaw(cancelled),
    )
  }
}
