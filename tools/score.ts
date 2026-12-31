/** Runs the rules on the 50 generated weeks and counts what they found, missed and got wrong. */
import { readFileSync, writeFileSync } from 'node:fs'
import { PLANTED, WEEK } from '../src/data/week.ts'
import { checkWeek } from '../src/lib/rules.ts'
import type { Week } from '../src/lib/types.ts'

type Truth = { what: string; job: number; accept: [string, number | null][] }
const weeks: { week: Week; truth: Truth[] }[] = JSON.parse(readFileSync(new URL('./weeks.json', import.meta.url), 'utf8'))

const types: Record<string, { planted: number; found: number }> = {}
const wrong: Record<string, number> = {}
let jobs = 0, repeats = 0
for (const { week, truth } of weeks) {
  jobs += week.visits.length
  const left = checkWeek(week)
  for (const t of truth.filter((x) => x.accept.length)) {
    const row = (types[t.what] ??= { planted: 0, found: 0 })
    row.planted++
    // One finding can answer for one mistake only.
    const at = left.findIndex((f) => t.accept.some(([kind, job]) => f.kind === kind && f.job === job))
    if (at >= 0) { row.found++; left.splice(at, 1) }
  }
  for (const f of left) {
    // A second flag about a mistake we planted isn't a false alarm, only a repeat.
    if (truth.some((t) => t.accept.length && (t.job === f.job || t.accept.some(([, job]) => job === f.job)))) { repeats++; continue }
    const why = truth.find((t) => t.job === f.job)?.what ?? 'unexplained'
    wrong[why] = (wrong[why] ?? 0) + 1
  }
}
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0)
const planted = sum(Object.values(types).map((t) => t.planted))
const found = sum(Object.values(types).map((t) => t.found))

const mine = checkWeek(WEEK)
const hits = PLANTED.filter((p) => mine.some((f) => f.kind === p.kind && f.job === p.job && (!p.code || f.code === p.code))).length

const score = {
  measured: process.env.SCORE_DATE ?? new Date().toISOString().slice(0, 10),
  week: { jobs: WEEK.visits.length, planted: PLANTED.length, found: hits, missed: PLANTED.length - hits, wrong: mine.length - hits },
  generated: { weeks: weeks.length, jobs, planted, found, missed: planted - found, wrong: sum(Object.values(wrong)), repeats, types, wrongBecause: wrong },
}
writeFileSync(new URL('../src/data/score.json', import.meta.url), JSON.stringify(score, null, 2) + '\n')
console.log(JSON.stringify(score, null, 1))
