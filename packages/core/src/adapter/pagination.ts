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
          outputs[index] = await callback(inputs[index], index)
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

export type BoundedPage<Item> = {
  page: number
  items: readonly Item[]
  total?: number
  hasNextPage?: boolean
}

export async function* iterateBoundedPages<Item>(params: {
  label: string
  maxPages: number
  maxItems: number
  pageSize: number
  overflowMessage?: string
  failOnTotalOverflow?: boolean
  fetchPage: (page: number) => Promise<BoundedPageResult<Item>>
}): AsyncGenerator<BoundedPage<Item>, void, void> {
  const {
    label,
    maxPages,
    maxItems,
    pageSize,
    overflowMessage,
    failOnTotalOverflow = false,
    fetchPage,
  } = params
  let received = 0

  for (let page = 1; page <= maxPages; page += 1) {
    const response = await fetchPage(page)
    const total = parseTotalCountHeader(response.totalHeader)
    if (failOnTotalOverflow && total !== undefined && total > maxItems) {
      throw new Error(
        overflowMessage ??
          `${label} pagination advertised ${total} items, above the ${maxItems} item limit`,
      )
    }
    if (received + response.items.length > maxItems) {
      throw new Error(
        overflowMessage ??
          `${label} pagination exceeded the ${maxItems} item limit`,
      )
    }
    received += response.items.length
    yield {
      page,
      items: response.items,
      total,
      hasNextPage: response.hasNextPage,
    }
    if (response.items.length === 0 && !response.hasNextPage) return
    if (total !== undefined) {
      if (received >= total) return
    } else if (!response.hasNextPage && response.items.length < pageSize) {
      return
    }
  }

  throw new Error(
    `${label} pagination reached the ${maxPages} page limit before proving completion`,
  )
}

export const paginateBounded = async <Item>(params: {
  label: string
  maxPages: number
  maxItems: number
  pageSize: number
  overflowMessage?: string
  fetchPage: (page: number) => Promise<BoundedPageResult<Item>>
}): Promise<Item[]> => {
  const items: Item[] = []
  for await (const page of iterateBoundedPages({
    ...params,
    failOnTotalOverflow: true,
  })) {
    items.push(...page.items)
  }
  return items
}
