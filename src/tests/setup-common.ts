import nock from 'nock'
import { afterEach, beforeAll } from 'vite-plus/test'

beforeAll(() => {
  if (!nock.isActive()) nock.activate()
  nock.disableNetConnect()
})

afterEach(() => {
  nock.cleanAll()
})
