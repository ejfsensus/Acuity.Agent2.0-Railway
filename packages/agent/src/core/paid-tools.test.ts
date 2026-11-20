import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { braveWebSearchTool } from '../tools/web-search'
import { enterAIContext, paidToolsAllowed, setPaidToolsAllowed } from './observe'

test('paid tools stay available by default and can be withheld per request', async () => {
  await Promise.resolve().then(() => {
    enterAIContext(id => id)
    assert.equal(paidToolsAllowed(), true)
    setPaidToolsAllowed(false)
    assert.equal(paidToolsAllowed(), false)
  })
})

test('Brave refuses to run when paid tools are withheld, before touching any key', async () => {
  const previous = process.env.BRAVE_API_KEY
  const realFetch = globalThis.fetch
  let fetched = 0
  process.env.BRAVE_API_KEY = 'deployment-key'
  globalThis.fetch = (() => {
    fetched++
    return Promise.reject(new Error('should not be called'))
  }) as unknown as typeof fetch
  try {
    await Promise.resolve().then(async () => {
      enterAIContext(id => id)
      setPaidToolsAllowed(false)
      const run = braveWebSearchTool.execute!({ query: 'gnosis' } as never, { toolCallId: 't', messages: [] } as never) as AsyncIterable<{ status: string, error?: string }>
      const updates: Array<{ status: string, error?: string }> = []
      for await (const update of run) updates.push(update)
      assert.equal(fetched, 0)
      assert.ok(updates.some(update => update.status === 'error' || JSON.stringify(update).includes('not available')))
    })
  } finally {
    globalThis.fetch = realFetch
    if (previous === undefined) delete process.env.BRAVE_API_KEY
    else process.env.BRAVE_API_KEY = previous
  }
})
