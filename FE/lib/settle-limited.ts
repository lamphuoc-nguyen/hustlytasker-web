/**
 * `Promise.allSettled` over `items` with at most `limit` running at once; the outcomes keep the order of `items`. A page
 * that reads per folder or per project must not fire them all together: the API's connection pool serves everyone else
 * too. Once `isCurrent` turns false nothing more starts, and the items left over are rejected.
 */
export async function settleLimited<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
  isCurrent: () => boolean = () => true,
): Promise<PromiseSettledResult<R>[]> {
  const outcomes = new Array<PromiseSettledResult<R>>(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      if (!isCurrent()) {
        outcomes[index] = { status: "rejected", reason: new Error("Stopped") }
        continue
      }
      try {
        outcomes[index] = { status: "fulfilled", value: await run(items[index]) }
      } catch (reason) {
        outcomes[index] = { status: "rejected", reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return outcomes
}
