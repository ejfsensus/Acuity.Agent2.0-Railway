import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, test } from 'node:test'
import {
  ByokKeyRequiredError,
  clearByokCache,
  describeOpenRouterError,
  getByokConfig,
  invalidateByok,
  profileLink,
  relayMemberEmail,
  resolveOpenRouter,
} from './byok-core'

const keys = ['ACUITY_BYOK_MODE', 'ACUITY_BYOK_URL', 'ACUITY_BYOK_SERVICE_TOKEN', 'ACUITY_BYOK_PROFILE_URL', 'BETTER_AUTH_URL'] as const
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
beforeEach(() => {
  for (const key of keys) delete process.env[key]
  process.env.ACUITY_BYOK_URL = 'http://auth.internal:8080'
  process.env.ACUITY_BYOK_SERVICE_TOKEN = 'svc-agent-test'
  process.env.ACUITY_BYOK_PROFILE_URL = 'https://auth.example/account'
  process.env.BETTER_AUTH_URL = 'https://agent.example'
  clearByokCache()
})
afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
})

test('open edition is on unless explicitly switched off', () => {
  assert.equal(getByokConfig().mode, 'required')
  process.env.ACUITY_BYOK_MODE = 'off'
  assert.equal(getByokConfig().mode, 'off')
})

test('profile link returns the member to the Agent and opens the keys section', () => {
  const u = new URL(profileLink())
  assert.equal(u.origin + u.pathname, 'https://auth.example/account')
  assert.equal(u.searchParams.get('return'), 'https://agent.example/')
  assert.equal(u.hash, '#ai-keys')
})

test('resolves by Acuity subject with the service token, caches, and can be invalidated', async () => {
  const calls: Array<{ url: string, init: RequestInit }> = []
  const fetchImpl = ((url: string, init: RequestInit) => {
    calls.push({ url, init })
    return Promise.resolve(Response.json({ found: true, openrouter: { apiKey: 'sk-or-member', llmModel: 'x/y:free' }, composio: { apiKey: 'not-for-agent' } }))
  }) as unknown as typeof fetch
  const id = { subject: 'auth-user-1' }
  const first = await resolveOpenRouter(id, { fetchImpl })
  assert.deepEqual(first, { status: 'ok', openrouter: { apiKey: 'sk-or-member', llmModel: 'x/y:free' } })
  await resolveOpenRouter(id, { fetchImpl })
  assert.equal(calls.length, 1)
  assert.equal(calls[0]!.url, 'http://auth.internal:8080/internal/byok/resolve')
  assert.equal((calls[0]!.init.headers as Record<string, string>).authorization, 'Bearer svc-agent-test')
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), { subject: 'auth-user-1' })
  invalidateByok(id)
  await resolveOpenRouter(id, { fetchImpl })
  assert.equal(calls.length, 2)
})

test('a member without a key gets none, and an unreachable resolver never throws', async () => {
  const none = (() => Promise.resolve(Response.json({ found: true, openrouter: null }))) as unknown as typeof fetch
  assert.deepEqual(await resolveOpenRouter({ email: 'm@example.com' }, { fetchImpl: none }), { status: 'ok', openrouter: null })
  clearByokCache()
  const down = (() => Promise.reject(new Error('ECONNREFUSED'))) as unknown as typeof fetch
  assert.deepEqual(await resolveOpenRouter({ email: 'm@example.com' }, { fetchImpl: down }), { status: 'unavailable' })
  delete process.env.ACUITY_BYOK_SERVICE_TOKEN
  assert.deepEqual(await resolveOpenRouter({ email: 'm@example.com' }), { status: 'unavailable' })
})

test('relay member header must be a plain email', () => {
  assert.equal(relayMemberEmail(' Member@Example.com '), 'member@example.com')
  assert.equal(relayMemberEmail('not-an-email'), null)
  assert.equal(relayMemberEmail(undefined), null)
})

test('clear messages for OpenRouter 401, 402 and 429; key-required is a 403', () => {
  assert.match(describeOpenRouterError({ statusCode: 401 })!.message, /did not accept your key/)
  assert.match(describeOpenRouterError({ status: 402 })!.message, /out of credit/)
  assert.match(describeOpenRouterError({ lastError: { statusCode: 429 } })!.message, /rate-limiting/)
  assert.equal(describeOpenRouterError(new Error('other')), null)
  const err = new ByokKeyRequiredError('https://auth.example/account#ai-keys')
  assert.equal(err.statusCode, 403)
  assert.equal(err.code, 'BYOK_KEY_REQUIRED')
  assert.doesNotMatch(err.message, /sk-/)
})
