/** Uses this project's own local database. Skipped when it isn't running. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
process.env.DATABASE_URL = 'postgresql://friday:friday_local_only@localhost:5448/friday'
import { act, newDesk, type State } from './desk'
import { db } from './db'

const up = await db()`select 1`.then(() => true, () => false)
const PUMP = 'missing:1014:PUMP:1:'

describe.skipIf(!up)('a desk', () => {
  let desk: string
  const made: string[] = []
  beforeEach(async () => { desk = await newDesk(); made.push(desk) })
  afterAll(async () => { await db()`delete from desks where id in ${db()(made)}`; await db().end() })

  const finish = async () => {
    let s: State = await act(desk, { do: 'step' })
    for (let i = 0; i < 30 && s.run?.status === 'running'; i++) s = await act(desk, { do: 'step' })
    return s
  }
  const check = async () => { await act(desk, { do: 'start' }); return finish() }
  const pumps = (s: State) => s.week.invoices.filter((i) => i.jobs.includes(1014) && i.lines.some((l) => l.code === 'PUMP'))

  it('checks 40 jobs once each', async () => {
    const s = await check()
    expect(Object.keys(s.checked)).toHaveLength(40)
    expect(s.findings).toHaveLength(11)
  })

  it('stops when a tool goes off, then carries on from the same job', async () => {
    await act(desk, { do: 'start' })
    for (let i = 0; i < 5; i++) await act(desk, { do: 'step' })
    await act(desk, { do: 'switch', tool: 'invoicing', on: false })
    const stopped = await finish()
    expect(stopped.run).toMatchObject({ status: 'waiting', next: 10 })
    await act(desk, { do: 'switch', tool: 'invoicing', on: true })
    const s = await finish()
    expect(s.run?.status).toBe('done')
    expect(Object.keys(s.checked)).toHaveLength(40)
    expect(s.findings).toHaveLength(11)
  })

  it('keeps an approved bill while the invoicing tool is off', async () => {
    await check()
    await act(desk, { do: 'switch', tool: 'invoicing', on: false })
    let s = await act(desk, { do: 'fix', key: PUMP })
    expect(s.findings.find((f) => f.key === PUMP)?.state).toBe('waiting')
    expect(pumps(s)).toHaveLength(0)
    await act(desk, { do: 'switch', tool: 'invoicing', on: true })
    s = await act(desk, { do: 'deliver' })
    expect(pumps(s)).toHaveLength(1)
  })

  it('never bills twice when the answer is lost', async () => {
    await check()
    await act(desk, { do: 'lose', on: true })
    let s = await act(desk, { do: 'fix', key: PUMP })
    expect(s.findings.find((f) => f.key === PUMP)?.state).toBe('waiting') // we don't know, but it did arrive
    expect(pumps(s)).toHaveLength(1)
    s = await act(desk, { do: 'deliver' })
    expect(s.findings.find((f) => f.key === PUMP)?.state).toBe('fixed')
    expect(pumps(s)).toHaveLength(1)
    expect(s.deliveries).toEqual({ keys: [PUMP, PUMP], bills: 1 })
  })

  it('never bills twice when the button is pressed ten times at once', async () => {
    await check()
    await Promise.all(Array.from({ length: 10 }, () => act(desk, { do: 'fix', key: PUMP })))
    expect(pumps(await act(desk, { do: 'look' }))).toHaveLength(1)
  })

  it('survives two tabs stepping the same check', async () => {
    await act(desk, { do: 'start' })
    await Promise.all([finish(), finish()])
    const s = await act(desk, { do: 'look' })
    expect(Object.keys(s.checked)).toHaveLength(40)
    expect(s.findings).toHaveLength(11)
  })

  it('finds nothing left to bill once every money leak is approved', async () => {
    let s = await check()
    for (const f of s.findings) await act(desk, { do: 'fix', key: f.key })
    s = await check()
    expect(s.findings.filter((f) => ['missing', 'not_billed', 'not_sent'].includes(f.kind))).toEqual([])
    expect(s.findings.filter((f) => f.kind === 'over').map((f) => f.job)).toEqual([1035])
  })

  it('will not act on an old check after a record changed', async () => {
    await check()
    await act(desk, { do: 'edit', job: 1001, change: 'unbill', code: 'ZVALVE' })
    let s = await act(desk, { do: 'fix', key: PUMP })
    expect(pumps(s)).toHaveLength(0)
    s = await check()
    expect(s.findings.some((f) => f.job === 1001 && f.kind === 'missing')).toBe(true)
  })

  it('can bill the same part again after a visitor removes the fix', async () => {
    await check()
    await act(desk, { do: 'fix', key: PUMP })
    await act(desk, { do: 'edit', job: 1014, change: 'unbill', code: 'PUMP' })
    await check()
    expect(pumps(await act(desk, { do: 'fix', key: PUMP }))).toHaveLength(1)
  })

  it('answers to questions change the next check', async () => {
    await check()
    await act(desk, { do: 'fitted', key: 'not_noted:1028:PUMP:1:' })
    let s = await check()
    expect(s.findings.some((f) => f.key === 'missing:1028:PUMP:1:')).toBe(true)
    await act(desk, { do: 'assign', key: s.findings.find((f) => f.kind === 'no_job')!.key, job: 1032 })
    s = await check()
    expect(s.findings.some((f) => f.kind === 'no_job')).toBe(false)
  })
})
