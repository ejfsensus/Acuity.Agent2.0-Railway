import { normalize } from './plan'

const GENERIC = new Set('a an the of and or in on for by book books text texts sacred complete collected selected edition translation translated english volume vol staging test'.split(' '))
const BROAD = new Set('wisdom light life love spirit prayer meditation soul god gods divine sayings teachings gospel dead'.split(' '))
// Related title families guide discovery; they do not establish edition equivalence.
const FAMILIES = [
  ['bhagavad gita', 'bhagavadgita', 'song celestial', 'song of the lord'],
  ['tao te ching', 'tao teh king', 'dao de jing', 'daodejing'],
  ['corpus hermeticum', 'divine pymander', 'divine poimandres'],
  ['quran', 'koran', 'alcoran'],
  ['dhammapada', 'dhamma pada'],
  ['bardo thodol', 'tibetan book of the dead'],
  ['egyptian book of the dead', 'coming forth by day', 'going forth by day'],
  ['yoga sutras', 'yogasutra', 'aphorisms of patanjali'],
]

function tokens(value: string): string[] {
  return [
    ...new Set(normalize(value).split(' ').filter(token => !GENERIC.has(token) && !/^\d+$/.test(token))
      .map(token => token === 'tao' ? 'dao' : token.replace(/(upanishad|sutra)s$/, '$1')))
  ]
}
function similarity(a: string, b: string): number {
  if (a === b) return 1
  if (Math.max(a.length, b.length) > 100) return 0
  if (Math.abs(a.length - b.length) > Math.max(a.length, b.length) * 0.25) return 0
  const row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const old = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = old
    }
  }
  return 1 - row[b.length]! / Math.max(a.length, b.length)
}
function family(value: string): number {
  const normalized = ` ${normalize(value)} `
  return FAMILIES.findIndex(group => group.some(alias => normalized.includes(` ${alias} `)))
}

export function workTitleSimilarity(requested: string, actual: string): number {
  const a = normalize(requested)
  const b = normalize(actual)
  if (!a || !b) return 0
  if (a === b) return 1
  const group = family(requested)
  if (group >= 0 && group === family(actual)) return 0.95
  const wanted = tokens(a)
  const available = tokens(b)
  if (!wanted.length || !available.length) return 0
  const scores = wanted.map(token => Math.max(0, ...available.map(other => similarity(token, other))))
  if (wanted.length === 1) return wanted[0]!.length >= 3 && !BROAD.has(wanted[0]!) && (scores[0] === 1 || wanted[0]!.length >= 5 && scores[0]! >= 0.85) ? 0.8 * scores[0]! : 0
  const strong = scores.filter(score => score >= 0.8)
  const coverage = strong.length / wanted.length
  if (strong.length < 2 || coverage < 0.75) return 0
  return 0.7 * coverage + 0.2 * strong.reduce((sum, score) => sum + score, 0) / strong.length
}

export function workNameMatches(book: { title: string, aliases?: string[], path: string }, requested: string): boolean {
  const names = [book.title, ...(book.aliases ?? []), book.path.split('/').pop()?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') ?? '']
  return names.some(name => workTitleSimilarity(requested, name) >= 0.65)
}
