<script setup lang="ts">
interface Search {
  path: string
  query: string
  phrase: string
  linesScanned: number
  matches: number
  contextLines: number
  passages: number
}
interface ResearchPass {
  selected: Array<{ id: string, title: string, path?: string, reason: string }>
  searches?: Search[]
  evidence?: Array<{ bookId: string, id: string, lineStart?: number, lineEnd?: number }>
}

const props = defineProps<{ data: { passes?: ResearchPass[] } }>()
const passes = computed(() => props.data.passes ?? [])
const files = computed(() => new Set(passes.value.flatMap(pass => pass.selected.map(work => work.path || work.id))).size)
</script>

<template>
  <details v-if="files" class="mb-4 rounded-md border border-default px-3 py-2 text-xs" data-testid="local-text-search">
    <summary class="cursor-pointer text-muted">
      Local text search · {{ files }} {{ files === 1 ? 'file' : 'files' }}
    </summary>
    <div v-for="(pass, index) in passes" :key="index" class="mt-3 space-y-3">
      <p v-if="passes.length > 1" class="text-muted">
        Research pass {{ index + 1 }}
      </p>
      <div v-for="work in pass.selected" :key="work.id" class="space-y-1">
        <p class="font-medium text-highlighted">
          {{ work.title }}
        </p>
        <p v-if="work.path" class="break-all font-mono text-muted">
          {{ work.path }}
        </p>
        <p class="text-muted">
          {{ work.reason }}
        </p>
        <div v-for="(search, scan) in (pass.searches ?? []).filter(search => search.path === work.path)" :key="scan" class="border-l border-default pl-2">
          <p>Search: {{ search.phrase ? `“${search.phrase}” (literal)` : search.query || 'Opening context' }}</p>
          <p class="text-muted">
            Full file scanned: {{ search.linesScanned.toLocaleString() }} lines · {{ search.matches }} matching lines · {{ search.passages }} context excerpts
          </p>
          <p class="text-muted">
            Up to {{ search.contextLines }} lines before and after each match, within excerpt limits.
          </p>
        </div>
        <p v-if="!pass.searches?.length" class="text-muted">
          Detailed search records are unavailable for this saved reply.
        </p>
        <p v-if="pass.evidence?.some(passage => passage.bookId === work.id)" class="text-muted">
          Included context: {{ pass.evidence.filter(passage => passage.bookId === work.id).map(passage => `L${passage.lineStart}–${passage.lineEnd}`).join(', ') }}
        </p>
      </div>
    </div>
  </details>
</template>
