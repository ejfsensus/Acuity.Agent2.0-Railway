import { prepareByok } from '../../utils/byok'

defineRouteMeta({
  openAPI: {
    description: 'Whether the signed-in member has added their own OpenRouter key (never returns the key).',
    tags: ['ai'],
  },
})

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthorizedUser(event)
  const state = await prepareByok(event, user, { operator: false })
  setHeader(event, 'Cache-Control', 'no-store')
  return {
    required: state.required,
    linked: Boolean(state.identity),
    llm: Boolean(state.openrouter),
    model: state.openrouter?.llmModel ?? null,
    resolverUnavailable: state.resolverUnavailable,
    profileUrl: state.required ? state.profileUrl : null,
  }
})
