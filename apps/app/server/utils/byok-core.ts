import { createHash } from 'node:crypto'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'

/**
 * Open edition: members bring their own OpenRouter key and model (stored,
 * encrypted, in their Acuity profile). This module holds the framework-free
 * parts so they can be unit-tested: config, the private resolver client with a
 * short in-memory cache, and member-facing error messages. Keys are never
 * logged and never sent to the browser.
 */

export type ByokMode = 'required' | 'off'

export interface ByokConfig {
  mode: ByokMode
  resolverUrl: string | null
  serviceToken: string | null
  profileUrl: string
  cacheMs: number
  openrouterBase: string
  appUrl: string
}

type Env = Record<string, string | undefined>

export function getByokConfig(env: Env = process.env): ByokConfig {
  const cache = Number(env.ACUITY_BYOK_CACHE_MS)
  return {
    mode: (env.ACUITY_BYOK_MODE || '').trim().toLowerCase() === 'off' ? 'off' : 'required',
    resolverUrl: env.ACUITY_BYOK_URL?.trim().replace(/\/+$/, '') || null,
    serviceToken: env.ACUITY_BYOK_SERVICE_TOKEN?.trim() || null,
    profileUrl: env.ACUITY_BYOK_PROFILE_URL?.trim() || 'https://auth.acuity.institute/account',
    cacheMs: Number.isFinite(cache) && cache >= 0 ? Math.min(cache, 300_000) : 60_000,
    openrouterBase: (env.OPENROUTER_API_BASE?.trim() || 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    appUrl: (env.BETTER_AUTH_URL?.trim() || env.NUXT_PUBLIC_SITE_URL?.trim() || 'https://agent.acuity.institute').replace(/\/+$/, ''),
  }
}

export function isByokRequired(env: Env = process.env): boolean {
  return getByokConfig(env).mode === 'required'
}

/** Profile link that brings the member back here afterwards. */
export function profileLink(env: Env = process.env): string {
  const cfg = getByokConfig(env)
  const u = new URL(cfg.profileUrl)
  u.searchParams.set('return', `${cfg.appUrl}/`)
  u.hash = 'ai-keys'
  return u.toString()
}

export interface ByokIdentity {
  email?: string | null
  subject?: string | null
}

export interface OpenRouterCredential {
  apiKey: string
  llmModel: string
}

export type ResolveOutcome =
  | { status: 'ok', openrouter: OpenRouterCredential | null }
  | { status: 'unavailable' }

const cache = new Map<string, { at: number, openrouter: OpenRouterCredential | null }>()

const cacheKey = (id: ByokIdentity) =>
  createHash('sha256').update(`${id.subject ?? ''}|${(id.email ?? '').toLowerCase()}`).digest('hex')

export function clearByokCache(): void {
  cache.clear()
}

export function invalidateByok(id: ByokIdentity): void {
  cache.delete(cacheKey(id))
}

/** Fetches the member's OpenRouter key from acuity-auth over the private network. Never throws. */
export async function resolveOpenRouter(
  identity: ByokIdentity,
  options: { config?: ByokConfig, fetchImpl?: typeof fetch } = {},
): Promise<ResolveOutcome> {
  const cfg = options.config ?? getByokConfig()
  if (!identity.email && !identity.subject) return { status: 'ok', openrouter: null }
  if (!cfg.resolverUrl || !cfg.serviceToken) return { status: 'unavailable' }
  const key = cacheKey(identity)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < cfg.cacheMs) return { status: 'ok', openrouter: hit.openrouter }
  try {
    const res = await (options.fetchImpl ?? fetch)(`${cfg.resolverUrl}/internal/byok/resolve`, {
      method: 'POST',
      headers: { 'authorization': `Bearer ${cfg.serviceToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(identity.subject ? { subject: identity.subject } : { email: identity.email }),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return { status: 'unavailable' }
    const body = await res.json() as { openrouter?: { apiKey?: unknown, llmModel?: unknown } | null }
    const or = body.openrouter
    const openrouter = or && typeof or.apiKey === 'string' && or.apiKey
      ? { apiKey: or.apiKey, llmModel: String(or.llmModel || '').trim() || 'openrouter/auto' }
      : null
    cache.set(key, { at: Date.now(), openrouter })
    if (cache.size > 2000) {
      const cutoff = Date.now() - cfg.cacheMs
      for (const [k, v] of cache) if (v.at < cutoff) cache.delete(k)
    }
    return { status: 'ok', openrouter }
  } catch {
    return { status: 'unavailable' }
  }
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Email a trusted relay (Acuity.Search) names as the member it is asking for. */
export function relayMemberEmail(header: string | undefined | null): string | null {
  const value = header?.trim().toLowerCase()
  return value && value.length <= 254 && EMAIL.test(value) ? value : null
}

export class ByokKeyRequiredError extends Error {

  readonly code = 'BYOK_KEY_REQUIRED'
  readonly statusCode = 403
  constructor(readonly profileUrl: string, readonly resolverUnavailable = false) {
    super(resolverUnavailable
      ? 'We couldn’t reach your Acuity profile just now, so answers are paused. Please try again shortly.'
      : 'Acuity.Agent answers using your own OpenRouter key. Add one in your Acuity profile to start chatting.')
    this.name = 'ByokKeyRequiredError'
  }

}

/** Plain-English message for an OpenRouter failure (never the raw provider body). */
export function describeOpenRouterError(error: unknown): { status: number | null, message: string } | null {
  const e = error as Record<string, any> | undefined
  const status: number | null
    = (typeof e?.statusCode === 'number' && e.statusCode)
      || (typeof e?.status === 'number' && e.status)
      || (typeof e?.cause?.statusCode === 'number' && e.cause.statusCode)
      || (typeof e?.lastError?.statusCode === 'number' && e.lastError.statusCode)
      || null
  switch (status) {
    case 401:
    case 403:
      return { status, message: 'OpenRouter did not accept your key. Check or replace it in your Acuity profile.' }
    case 402:
      return { status, message: 'Your OpenRouter account is out of credit for this model. Add credit, or choose a free (:free) model in your Acuity profile.' }
    case 429:
      return { status, message: 'OpenRouter is rate-limiting your key (free models have daily limits). Try again shortly or choose another model in your Acuity profile.' }
    case 404:
      return { status, message: 'The model chosen in your Acuity profile is not available on OpenRouter (or does not support tools). Choose another model.' }
    default:
      return null
  }
}

/** Language model on the member's own OpenRouter account. */
export function openRouterModel(credential: OpenRouterCredential, config: ByokConfig = getByokConfig()) {
  const provider = createOpenAICompatible({
    name: 'openrouter',
    baseURL: config.openrouterBase,
    apiKey: credential.apiKey,
    headers: { 'HTTP-Referer': config.appUrl, 'X-Title': 'Acuity.Agent' },
  })
  return provider(credential.llmModel)
}
