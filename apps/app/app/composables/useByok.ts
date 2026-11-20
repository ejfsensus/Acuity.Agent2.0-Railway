export interface ByokStatus {
  required: boolean
  linked: boolean
  llm: boolean
  model: string | null
  resolverUnavailable: boolean
  profileUrl: string | null
}

/** Open edition: whether the member's own OpenRouter key is in place (shared across pages). */
export function useByok() {
  return useFetch<ByokStatus>('/api/byok/status', {
    key: 'byok-status',
    server: false,
    lazy: true,
    default: () => ({ required: false, linked: false, llm: true, model: null, resolverUnavailable: false, profileUrl: null }),
  })
}
