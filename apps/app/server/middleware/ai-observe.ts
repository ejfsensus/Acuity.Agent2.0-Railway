import { enterAIContext } from '@savoir/agent'
import { createByokModelWrapper } from '../utils/byok'

export default defineEventHandler((event) => {
  // Open edition: the member's own OpenRouter key (see utils/byok.ts).
  enterAIContext(createByokModelWrapper(event, createRuntimeModelWrapper(useAI().wrap)))
})
