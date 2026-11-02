import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { workTitleSimilarity } from './work-matching'

test('different title forms and transliterations identify potential local works', () => {
  for (const [remote, local] of [
    ['Bhagavad Gita', 'The Bhagavad-Gîtâ, translated by Annie Besant'],
    ['Tao Te Ching', 'Tao Teh King'],
    ['Corpus Hermeticum', 'The Divine Pymander of Hermes Mercurius Trismegistus'],
    ['Katha Upanishad', 'The Katha-Upanishads'],
    ['Gospel of Buddha', 'The Gospel of the Buddha'],
    ['Koran', 'The Quran'],
    ['John', 'The Gospel According to John'],
  ]) assert.ok(workTitleSimilarity(remote!, local!) >= 0.65, `${remote} → ${local}`)
})

test('generic thematic overlap does not identify a work', () => {
  for (const [remote, local] of [
    ['Divine Light', 'Divine Providence'],
    ['Book of Wisdom', 'The Light of Wisdom'],
    ['Tibetan Book of the Dead', 'The Egyptian Book of the Dead'],
    ['Gospel of Buddha', 'Gospel of John'],
  ]) assert.equal(workTitleSimilarity(remote!, local!), 0, `${remote} → ${local}`)
})
