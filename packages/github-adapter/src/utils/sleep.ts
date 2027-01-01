import { setTimeout as delay } from 'node:timers/promises'

export const timers = {
  sleep: (milliseconds: number) => delay(milliseconds),
}

export const sleep = (milliseconds: number) => timers.sleep(milliseconds)
