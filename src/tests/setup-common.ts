import nock from 'nock'
import { afterEach, beforeAll, beforeEach, vi } from 'vite-plus/test'

beforeAll(() => {
  if (!nock.isActive()) nock.activate()
  nock.disableNetConnect()
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  nock.cleanAll()
})
