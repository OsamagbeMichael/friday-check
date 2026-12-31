import { describe, expect, it } from 'vitest'
import { PLANTED, WEEK } from '@/data/week'
import { checkJob, checkWeek, isLeak } from './rules'

const copy = () => structuredClone(WEEK)
const kinds = (job: number, week = WEEK) => checkJob(week, job).findings.map((f) => f.kind)

describe('the made-up week', () => {
  const found = checkWeek(WEEK)
  const hit = (p: (typeof PLANTED)[number]) => found.some((f) => f.kind === p.kind && f.job === p.job && (!p.code || f.code === p.code))

  it('finds every planted mistake except the part nobody wrote down', () => {
    expect(PLANTED.filter((p) => !hit(p))).toEqual([{ kind: 'missing', job: 1033, code: 'FILT' }])
  })
  it('flags nothing that was not planted', () => expect(found).toHaveLength(PLANTED.length - 1))
  it('prices the missing pump at $412', () => expect(found.find((f) => f.job === 1014)?.cents).toBe(41200))
  it('adds up the money that was never billed', () => {
    expect(found.filter((f) => isLeak(f.kind)).reduce((n, f) => n + f.cents, 0)).toBe(41200 + 40200 + 31800 + 12000 + 18900 + 9200)
  })
})

describe('things that look wrong and are not', () => {
  it.each([
    ['a warranty part', 1008], ['one invoice for two visits', 1011], ['the second of those visits', 1012],
    ['a visit covered by a yearly plan', 1017], ['a part that was returned', 1024], ['a filter inside a package', 1029],
  ])('stays quiet about %s', (_, job) => expect(kinds(job)).toEqual([]))
  it('waits two days before asking for an invoice', () => {
    expect(checkJob(WEEK, 1038).result).toBe('early')
    const w = copy()
    w.visits.find((v) => v.job === 1038)!.day = 3
    expect(kinds(1038, w)).toEqual(['not_billed'])
  })
})

describe('edges', () => {
  it('ignores a price rise of exactly 5%', () => {
    const w = copy()
    w.bills.find((b) => b.job === '1036')!.lines[0].cost = 6720
    expect(checkWeek(w).filter((f) => f.kind === 'price_up' && f.job === 1036)).toEqual([])
    w.bills.find((b) => b.job === '1036')!.lines[0].cost = 6721
    expect(checkWeek(w).filter((f) => f.kind === 'price_up' && f.job === 1036)).toHaveLength(1)
  })
  it('counts an invoice sent twice once, not line by line', () => {
    const w = copy()
    w.invoices.push({ ...structuredClone(w.invoices.find((i) => i.jobs[0] === 1001)!), no: '5900' })
    expect(kinds(1001, w)).toEqual(['twice'])
  })
  it('still finds a missing part when the same invoice covers two visits', () => {
    const w = copy()
    w.invoices.find((i) => i.jobs.includes(1012))!.lines.pop()
    expect(kinds(1011, w)).toEqual(['missing'])
    expect(kinds(1012, w)).toEqual([])
  })
  it('asks when a visit has no note', () => {
    const w = copy()
    w.notes = w.notes.filter((n) => n.job !== 1002)
    expect(kinds(1002, w)).toEqual(['no_note'])
  })
  it('does not call a part unbilled when nobody noted it: it asks', () => expect(kinds(1028)).toEqual(['not_noted']))
  it('gives the same answer every time', () => expect(checkWeek(copy())).toEqual(checkWeek(copy())))
})
