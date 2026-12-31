export const createConcurrencyLimiter = (concurrency: number) => {
  if (!Number.isSafeInteger(concurrency) || concurrency <= 0) {
    throw new Error('Concurrency must be a positive safe integer')
  }
  let active = 0
  const queue: Array<() => void> = []
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= concurrency) {
      await new Promise<void>((resolve) => queue.push(resolve))
    } else {
      active += 1
    }
    try {
      return await task()
    } finally {
      const next = queue.shift()
      if (next) next()
      else active -= 1
    }
  }
}

export const mapConcurrent = async <Input, Output>(
  inputs: readonly Input[],
  concurrency: number,
  callback: (input: Input, index: number) => Promise<Output>,
): Promise<Output[]> => {
  if (!Number.isSafeInteger(concurrency) || concurrency <= 0) {
    throw new Error('Concurrency must be a positive safe integer')
  }
  const outputs: Output[] = []
  let next = 0
  let failed = false
  const workers = Array.from(
    { length: Math.min(concurrency, inputs.length) },
    async () => {
      while (!failed && next < inputs.length) {
        const index = next
        next += 1
        try {
          outputs[index] = await callback(inputs[index] as Input, index)
        } catch (error) {
          failed = true
          throw error
        }
      }
    },
  )
  await Promise.all(workers)
  return outputs
}

const parseTotalCountHeader = (
  value: string | null | undefined,
): number | undefined => {
  const trimmed = value?.trim()
  if (!trimmed || !/^\d+$/.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

export type BoundedPageResult<Item> = {
  items: readonly Item[]
  totalHeader?: string | null
  hasNextPage?: boolean
}

export type BoundedPageInfo = {
  page: number
  totalHeader?: string | null
  hasNextPage?: boolean
}

export const paginateBounded = async <Item>(params: {
  label: string
  maxPages: number
  maxItems: number
  pageSize: number
  allowTotalChange?: boolean
  overflowMessage?: string
  fetchPage: (page: number) => Promise<BoundedPageResult<Item>>
  shouldStop?: (
    items: readonly Item[],
    allItems: readonly Item[],
    pageInfo: BoundedPageInfo,
  ) => boolean
}): Promise<Item[]> => {
  const {
    label,
    maxPages,
    maxItems,
    pageSize,
    allowTotalChange = false,
    overflowMessage,
    fetchPage,
    shouldStop,
  } = params
  const items: Item[] = []
  let advertisedTotal: number | undefined

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await fetchPage(page)
    const total = parseTotalCountHeader(response.totalHeader)
    if (total !== undefined) {
      if (
        advertisedTotal !== undefined &&
        advertisedTotal !== total &&
        !allowTotalChange
      ) {
        throw new Error(
          `${label} pagination total changed from ${advertisedTotal} to ${total}`,
        )
      }
      advertisedTotal = total
      if (!shouldStop && total > maxItems) {
        throw new Error(
          overflowMessage ??
            `${label} pagination advertised ${total} items, above the ${maxItems} item limit`,
        )
      }
    }
    if (items.length + response.items.length > maxItems) {
      throw new Error(
        overflowMessage ??
          `${label} pagination exceeded the ${maxItems} item limit`,
      )
    }
    items.push(...response.items)
    if (
      !allowTotalChange &&
      advertisedTotal !== undefined &&
      items.length > advertisedTotal
    ) {
      throw new Error(
        `${label} pagination received ${items.length} items, above the advertised total of ${advertisedTotal}`,
      )
    }
    if (
      shouldStop?.(response.items, items, {
        page,
        totalHeader: response.totalHeader,
        hasNextPage: response.hasNextPage,
      })
    ) {
      return items
    }
    if (advertisedTotal !== undefined) {
      if (
        allowTotalChange
          ? items.length >= advertisedTotal || response.items.length === 0
          : items.length === advertisedTotal
      ) {
        return items
      }
      if (response.items.length === 0) {
        throw new Error(
          `${label} pagination was incomplete: expected ${advertisedTotal} items but received ${items.length}`,
        )
      }
    } else if (!response.hasNextPage && response.items.length < pageSize) {
      return items
    }
  }

  throw new Error(
    `${label} pagination reached the ${maxPages} page limit before proving completion`,
  )
}
