import { existsSync, readFileSync } from 'node:fs'
import process from 'node:process'
import * as core from '@actions/core'

type PayloadRepository = {
  full_name?: string
  id?: number
  name: string
  owner: {
    id?: number
    login: string
    name?: string
  }
}

/** @testonly */
export type WebhookPayload = {
  [key: string]: unknown
  action?: string
  after?: string
  number?: number
  ref?: string
  pusher?: {
    login?: string
  }
  sender?: {
    id?: number
    type?: string
  }
  repository?: PayloadRepository
  pull_request?: {
    [key: string]: unknown
    number: number
    title?: string
    body?: string | null
    base?: { ref?: string }
    head?: { ref?: string }
    labels?: Array<{ name: string } | string>
  }
}

/** @testonly */
export type ActionRepo = {
  owner: string
  repo: string
}

const readEventPayload = (env: NodeJS.ProcessEnv): WebhookPayload => {
  const eventPath = env.GITHUB_EVENT_PATH
  if (!eventPath) return {}
  if (existsSync(eventPath)) {
    return JSON.parse(readFileSync(eventPath, 'utf8')) as WebhookPayload
  }
  core.warning(`GITHUB_EVENT_PATH ${eventPath} does not exist`)
  return {}
}

/**
 * GitHub Actions runtime context hydrated from `GITHUB_*` environment variables.
 *
 * @testonly
 */
export class ActionContext {
  payload: WebhookPayload = {}
  eventName!: string
  ref!: string
  private env: NodeJS.ProcessEnv = process.env

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.hydrate(env)
  }

  /** Re-read context fields from the provided environment. */
  hydrate(env: NodeJS.ProcessEnv = process.env): void {
    this.env = env
    this.payload = readEventPayload(env)
    this.eventName = env.GITHUB_EVENT_NAME as string
    this.ref = env.GITHUB_REF as string
  }

  get repo(): ActionRepo {
    const repository = this.env.GITHUB_REPOSITORY
    if (repository) {
      const [owner, repo, ...rest] = repository.split('/')
      if (!owner || !repo || rest.length > 0) {
        throw new Error(
          "context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'",
        )
      }
      return { owner, repo }
    }
    if (this.payload.repository?.owner?.login && this.payload.repository.name) {
      return {
        owner: this.payload.repository.owner.login,
        repo: this.payload.repository.name,
      }
    }
    throw new Error(
      "context.repo requires a GITHUB_REPOSITORY environment variable like 'owner/repo'",
    )
  }
}

export const context = new ActionContext()
