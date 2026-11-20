import { AsyncLocalStorage } from 'node:async_hooks'

type WrapFn = (model: string) => any

export interface GatewayMetadata {
  userId?: string
  tags?: string[]
}

interface AIContextStore {
  wrap: WrapFn
  userId?: string
  tags?: string[]
  /** False when tools billed to the deployment (e.g. Brave web search) must not run. */
  paidTools?: boolean
}

const aiContext = new AsyncLocalStorage<AIContextStore>()

export function enterAIContext(wrapFn: WrapFn, metadata?: GatewayMetadata): void {
  aiContext.enterWith({ wrap: wrapFn, userId: metadata?.userId, tags: metadata?.tags })
}

export function setAIGatewayMetadata(metadata: GatewayMetadata): void {
  const ctx = aiContext.getStore()
  if (ctx) {
    if (metadata.userId !== undefined) ctx.userId = metadata.userId
    if (metadata.tags !== undefined) ctx.tags = metadata.tags
  }
}

export function resolveModelWrapper(): WrapFn {
  return aiContext.getStore()?.wrap ?? ((model: string) => model)
}

export function resolveGatewayMetadata(): GatewayMetadata {
  const ctx = aiContext.getStore()
  return { userId: ctx?.userId, tags: ctx?.tags }
}

/**
 * Open edition: members bring their own AI key, so tools that would spend the
 * deployment's own paid keys (Brave web search) are withheld for this request.
 */
export function setPaidToolsAllowed(allowed: boolean): void {
  const ctx = aiContext.getStore()
  if (ctx) ctx.paidTools = allowed
}

export function paidToolsAllowed(): boolean {
  return aiContext.getStore()?.paidTools !== false
}
