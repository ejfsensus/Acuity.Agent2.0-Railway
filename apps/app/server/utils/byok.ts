import type { H3Event } from 'h3'
import { wrapLanguageModel } from 'ai'
import { db, schema } from '@nuxthub/db'
import { and, eq } from 'drizzle-orm'
import { setPaidToolsAllowed, toolProtocolGuard } from '@savoir/agent'
import {
  ByokKeyRequiredError,
  getByokConfig,
  type ByokIdentity,
  type OpenRouterCredential,
  openRouterModel,
  profileLink,
  relayMemberEmail,
  resolveOpenRouter,
} from './byok-core'
import { isServiceAccount } from './rate-limit'

type ModelWrapper = (model: string) => unknown

export interface ByokState {
  required: boolean
  /** Acuity operator tooling (admin mode, ingestion): runs on Acuity's own provider. */
  operator: boolean
  identity: ByokIdentity | null
  openrouter: OpenRouterCredential | null
  resolverUnavailable: boolean
  profileUrl: string
}

/** The member's Acuity identity (OIDC subject) when this account is linked to Acuity login. */
async function acuitySubjectFor(userId: string): Promise<string | null> {
  const rows = await db.select({ accountId: schema.account.accountId })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, 'acuity')))
    .limit(1)
  return rows[0]?.accountId ?? null
}

/**
 * Resolves whose OpenRouter key this request may spend and stores it on the
 * event for the model wrapper. Signed-in members are identified by their
 * linked Acuity login; Acuity.Search's service account may name the member it
 * relays for (verified email) with `x-acuity-byok-member`.
 */
export async function prepareByok(
  event: H3Event,
  user: { id: string, email?: string | null },
  options: { operator?: boolean } = {},
): Promise<ByokState> {
  const cfg = getByokConfig()
  const base: ByokState = {
    required: cfg.mode === 'required',
    operator: Boolean(options.operator),
    identity: null,
    openrouter: null,
    resolverUnavailable: false,
    profileUrl: profileLink(),
  }
  if (!base.required || base.operator) {
    event.context.byok = base
    return base
  }
  let identity: ByokIdentity | null = null
  if (isServiceAccount(user.email)) {
    const email = relayMemberEmail(getHeader(event, 'x-acuity-byok-member'))
    identity = email ? { email } : null
  } else {
    const subject = await acuitySubjectFor(user.id).catch(() => null)
    identity = subject ? { subject } : null
  }
  // Members' requests never use tools billed to Acuity (Brave web search).
  setPaidToolsAllowed(false)
  const state: ByokState = { ...base, identity }
  if (identity) {
    const outcome = await resolveOpenRouter(identity)
    if (outcome.status === 'ok') state.openrouter = outcome.openrouter
    else state.resolverUnavailable = true
  }
  event.context.byok = state
  return state
}

/** Throws a member-facing 403 when the open edition needs a key the member has not added. */
export function assertByokReady(state: ByokState): void {
  if (!state.required || state.operator || state.openrouter) return
  const err = new ByokKeyRequiredError(state.profileUrl, state.resolverUnavailable)
  throw createError({
    statusCode: state.resolverUnavailable ? 503 : 403,
    statusMessage: state.resolverUnavailable ? 'Profile unavailable' : 'OpenRouter key required',
    message: err.message,
    data: {
      code: err.code,
      why: err.message,
      fix: state.resolverUnavailable ? 'Try again in a moment' : 'Add your OpenRouter key in your Acuity profile',
      profileUrl: state.profileUrl,
    },
  })
}

/**
 * Wraps the deployment's model wrapper. In the open edition every model call
 * uses the member's own OpenRouter key and model; without one it throws (it
 * never falls back to Acuity's keys). Requests that never called prepareByok
 * (e.g. the Discord bot, which has no member) fail closed.
 */
export function createByokModelWrapper(event: H3Event, deploymentWrap: ModelWrapper): ModelWrapper {
  return (model: string) => {
    if (getByokConfig().mode === 'off') return deploymentWrap(model)
    const state = event.context.byok as ByokState | undefined
    if (state?.operator) return deploymentWrap(model)
    if (!state?.openrouter) throw new ByokKeyRequiredError(state?.profileUrl ?? profileLink(), state?.resolverUnavailable)
    return wrapLanguageModel({ model: openRouterModel(state.openrouter), middleware: toolProtocolGuard })
  }
}
