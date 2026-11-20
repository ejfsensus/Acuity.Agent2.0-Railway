<script setup lang="ts">
/** Open edition: prompts for the member's own OpenRouter key, or names the model in use. */
const { data: byok, refresh } = useByok()

const message = computed(() => {
  const s = byok.value
  if (!s?.required) return null
  if (s.resolverUnavailable) return 'We couldn’t reach your Acuity profile just now, so answers are paused. Please try again shortly.'
  if (!s.linked) return 'Acuity.Agent answers using your own OpenRouter key. Sign in with your Acuity account, then add your key in your profile.'
  if (!s.llm) return 'Acuity.Agent answers using your own OpenRouter key. Add one in your Acuity profile to start chatting.'
  return null
})

function shortModel(id: string | null) {
  return id ? id.split('/').pop() : ''
}

// Pick up a key added in another tab as soon as the member returns.
const onFocus = () => refresh()
onMounted(() => window.addEventListener('focus', onFocus))
onBeforeUnmount(() => window.removeEventListener('focus', onFocus))
</script>

<template>
  <div v-if="byok?.required" class="w-full">
    <div
      v-if="message"
      role="status"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/60 bg-[#1A2235] px-4 py-3 text-sm text-white"
    >
      <p class="min-w-0 flex-1">
        {{ message }}
      </p>
      <a
        v-if="byok.profileUrl && !byok.resolverUnavailable"
        :href="byok.profileUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex min-h-9 items-center rounded-full bg-[#FADB5F] px-4 font-semibold text-[#030305] hover:bg-[#D4AF37]"
      >
        Add your key
      </a>
    </div>
    <p v-else-if="byok.llm" class="px-1 text-xs text-muted">
      Answering with your OpenRouter model <span class="font-medium text-default">{{ shortModel(byok.model) }}</span> ·
      <a :href="byok.profileUrl ?? '#'" target="_blank" rel="noopener noreferrer" class="underline hover:text-[#FADB5F]">change</a>
    </p>
  </div>
</template>
