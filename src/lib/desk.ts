import 'server-only'
import type { Sql, TransactionSql } from 'postgres'
import { z } from 'zod'
import { JOBS, WEEK } from '@/data/week'
import { db } from './db'
import { billable, checkBills, checkJob, PRICES } from './rules'
import type { Bill, Finding, Invoice, Note, Week } from './types'

export const TOOLS = ['calendar', 'notes', 'supplier', 'invoicing'] as const
export type Tool = (typeof TOOLS)[number]
const JOBS_PER_STEP = 2

const job = z.number().int().refine((n) => JOBS.includes(n))
const text = z.string().max(80)
export const Action = z.discriminatedUnion('do', [
  z.object({ do: z.literal('look') }),
  z.object({ do: z.literal('start') }),
  z.object({ do: z.literal('step') }),
  z.object({ do: z.literal('switch'), tool: z.enum(TOOLS), on: z.boolean() }),
  z.object({ do: z.literal('lose'), on: z.boolean() }),
  z.object({ do: z.literal('fix'), key: text }),
  z.object({ do: z.literal('deliver') }),
  z.object({ do: z.literal('decide'), key: text }),
  z.object({ do: z.literal('fitted'), key: text }),
  z.object({ do: z.literal('assign'), key: text, job }),
  z.object({ do: z.literal('edit'), job, change: z.enum(['unbill', 'uninvoice', 'invoice_twice', 'bill_twice', 'lose_job_number', 'more_hours', 'unnote']), code: text.optional() }),
  z.object({ do: z.literal('reset') }),
])
export type Action = z.infer<typeof Action>

export type Shown = Finding & { state: 'open' | 'waiting' | 'fixed' | 'decided' }
export type State = {
  week: Week
  off: Tool[]
  lose: boolean
  run: { status: 'running' | 'waiting' | 'done'; next: number; stale: boolean } | null
  checked: Record<number, 'ok' | 'early' | 'flagged'>
  findings: Shown[]
  touched: number[]
  deliveries: { keys: string[]; bills: number } // one key per try
  log: string[]
}
export const FRESH: State = {
  week: WEEK, off: [], lose: false, run: null, checked: {}, findings: [], touched: [], deliveries: { keys: [], bills: 0 }, log: [],
}

type Q = Sql | TransactionSql
/** Turns one of our typed objects into a JSON column. */
const json = (value: unknown) => db().json(value as never)
const say = (q: Q, desk: string, line: string) => q`insert into log (desk_id, line) values (${desk}, ${line})`
const NAMES: Record<Tool, string> = { calendar: 'calendar', notes: 'job notes', supplier: 'supplier bills', invoicing: 'invoicing tool' }

class ToolOff extends Error { constructor(public tool: Tool) { super(`${tool} is off`) } }
class AnswerLost extends Error {}

/** The made-up week with this visitor's changes laid on top. */
async function readWeek(q: Q, desk: string): Promise<Week> {
  const rows = await q<{ tool: Tool; ref: string; body: unknown }[]>`select tool, ref, body from records where desk_id = ${desk} order by ref`
  const week = structuredClone(WEEK)
  const lay = <T,>(list: T[], tool: Tool, id: (x: T) => string) => {
    for (const r of rows.filter((x) => x.tool === tool)) {
      const at = list.findIndex((x) => id(x) === r.ref)
      if (r.body === null) { if (at >= 0) list.splice(at, 1) }
      else if (at >= 0) list[at] = r.body as T
      else list.push(r.body as T)
    }
  }
  lay(week.notes, 'notes', (n) => String(n.job))
  lay(week.bills, 'supplier', (b) => b.no)
  lay(week.invoices, 'invoicing', (i) => i.no)
  return week
}

const save = (q: Q, desk: string, tool: Tool, ref: string, jobNo: number | null, body: Note | Bill | Invoice | null, visitor: boolean) => q`
  insert into records (desk_id, tool, ref, job, body, by_visitor)
  values (${desk}, ${tool}, ${ref}, ${jobNo}, ${body && json(body)}, ${visitor})
  on conflict (desk_id, tool, ref) do update set body = excluded.body, by_visitor = records.by_visitor or excluded.by_visitor`

/** Locks the desk row, so two clicks or two tabs take turns instead of racing. */
async function lock(q: Q, desk: string) {
  const [row] = await q<{ tools_off: Tool[]; lose_reply: boolean }[]>`select tools_off, lose_reply from desks where id = ${desk} for update`
  return row
}

/* ---------- The practice invoicing tool ---------- */

/** Accepts one bill. It remembers every key, so asking twice can never make two bills. */
async function invoicingAccepts(desk: string, key: string, invoice: Invoice) {
  const answer = await db().begin(async (q) => {
    const d = await lock(q, desk)
    if (d.tools_off.includes('invoicing')) throw new ToolOff('invoicing')
    const isNew = (await q`insert into invoice_writes (desk_id, key) values (${desk}, ${key}) on conflict do nothing returning key`).length > 0
    if (isNew) {
      const week = await readWeek(q, desk)
      let no = invoice.no
      const old = week.invoices.find((i) => i.no === no)
      // Sending a draft replaces it. Anything else gets its own number.
      if (old && old.status !== 'draft') for (let n = 2; week.invoices.some((i) => i.no === no); n++) no = `${invoice.no}-${n}`
      await save(q, desk, 'invoicing', no, invoice.jobs[0], { ...invoice, no }, false)
    }
    if (d.lose_reply) await q`update desks set lose_reply = false where id = ${desk}`
    return { isNew, lost: d.lose_reply }
  })
  // The bill above is already saved. Only the answer goes missing, which is the dangerous case.
  if (answer.lost) throw new AnswerLost()
  return answer.isNew
}

/** Sends every approved bill that isn't confirmed yet. Returns false if something is still waiting. */
async function deliver(desk: string): Promise<boolean> {
  const sql = db()
  const waiting = await sql<{ key: string; body: Invoice }[]>`select key, body from fixes where desk_id = ${desk} and not sent order by created_at`
  for (const f of waiting) {
    try {
      await sql`update fixes set tries = tries + 1 where desk_id = ${desk} and key = ${f.key}`
      const isNew = await invoicingAccepts(desk, f.key, f.body)
      await sql`update fixes set sent = true where desk_id = ${desk} and key = ${f.key}`
      await say(sql, desk, isNew
        ? `Bill for job ${f.body.jobs[0]} added to the invoicing tool.`
        : `Asked again about job ${f.body.jobs[0]}. The invoicing tool already had that bill, so no second one was made.`)
    } catch (e) {
      if (e instanceof ToolOff) await say(sql, desk, `The invoicing tool is off. The bill for job ${f.body.jobs[0]} is saved here and will go when it’s back.`)
      else if (e instanceof AnswerLost) await say(sql, desk, `Sent the bill for job ${f.body.jobs[0]}, but no answer came back. Not sure it arrived, so it will ask again.`)
      else throw e
      return false
    }
  }
  return true
}

/* ---------- The check ---------- */

async function start(desk: string) {
  await db().begin(async (q) => {
    await lock(q, desk)
    await q`delete from runs where desk_id = ${desk}`
    await q`insert into runs (desk_id) values (${desk})`
    await q`delete from fixes where desk_id = ${desk} and sent`
    await say(q, desk, 'Friday’s check started.')
  })
}

/** Checks the next two jobs and moves the bookmark, all in one transaction. Stopping between steps loses nothing. */
async function step(desk: string) {
  if (!(await deliver(desk))) {
    await db()`update runs set status = 'waiting' where desk_id = ${desk} and status = 'running'`
    return
  }
  await db().begin(async (q) => {
    const d = await lock(q, desk)
    const [run] = await q<{ id: string; status: string; next_step: number }[]>`select id, status, next_step from runs where desk_id = ${desk}`
    if (!run || run.status === 'done') return
    if (d.tools_off.length) {
      if (run.status !== 'waiting') {
        await q`update runs set status = 'waiting' where id = ${run.id}`
        await say(q, desk, `Can’t reach the ${d.tools_off.map((t) => NAMES[t]).join(' or the ')}. Stopped at job ${JOBS[run.next_step] ?? JOBS.at(-1)}. Nothing is lost.`)
      }
      return
    }
    if (run.status === 'waiting') await say(q, desk, `Carried on from job ${JOBS[run.next_step] ?? JOBS.at(-1)}.`)

    const week = await readWeek(q, desk)
    const batch = JOBS.slice(run.next_step, run.next_step + JOBS_PER_STEP)
    const found: Finding[] = []
    for (const j of batch) {
      const { result, findings } = checkJob(week, j)
      await q`insert into checked (run_id, job, result) values (${run.id}, ${j}, ${result})`
      found.push(...findings)
    }
    const next = run.next_step + batch.length
    const done = next >= JOBS.length
    if (done) found.push(...checkBills(week))
    for (const f of found) await q`insert into findings (run_id, key, body) values (${run.id}, ${f.key}, ${json(f)}) on conflict do nothing`
    await q`update runs set next_step = ${next}, status = ${done ? 'done' : 'running'} where id = ${run.id}`
    if (done) await say(q, desk, `Checked ${JOBS.length} jobs, each one once.`)
  })
}

/** A finding from the latest check, but only while that check still matches the records. */
async function finding(q: Q, desk: string, key: string) {
  const [row] = await q<{ body: Finding; run: string }[]>`
    select f.body, r.id as run from findings f join runs r on r.id = f.run_id
    where r.desk_id = ${desk} and r.status = 'done' and not r.stale and f.key = ${key}`
  return row
}

async function fix(desk: string, key: string) {
  await db().begin(async (q) => {
    await lock(q, desk)
    const row = await finding(q, desk, key)
    if (!row?.body.job) return
    const f = row.body
    const week = await readWeek(q, desk)
    const priced = (code: string, qty: number) => ({ code, qty, price: PRICES[code].price })
    const old = week.invoices.find((i) => i.jobs.includes(f.job!))
    let invoice: Invoice
    if (f.kind === 'not_sent' && old) invoice = { ...old, status: 'ready' }
    else if (f.kind === 'not_billed') invoice = { no: `N${f.job}`, jobs: [f.job!], status: 'ready', lines: [...billable(week, [f.job!])].map(([c, n]) => priced(c, n)) }
    else if (f.kind === 'missing' && old) invoice = { no: `${old.no}-B`, jobs: old.jobs, status: 'ready', lines: [priced(f.code!, f.qty!)] }
    else return
    // The key names this check and this finding. Pressing the button twice adds nothing.
    await q`insert into fixes (desk_id, key, finding, body) values (${desk}, ${row.run + key}, ${key}, ${json(invoice)}) on conflict do nothing`
  })
  await deliver(desk)
}

async function edit(q: Q, desk: string, a: Extract<Action, { do: 'edit' }>) {
  const week = await readWeek(q, desk)
  const note = week.notes.find((n) => n.job === a.job)
  const bill = week.bills.find((b) => b.job === String(a.job))
  const mine = week.invoices.filter((i) => i.jobs.includes(a.job))
  if (a.change === 'unbill') {
    const inv = mine.find((i) => i.lines.some((l) => l.code === a.code))
    if (inv) await save(q, desk, 'invoicing', inv.no, a.job, { ...inv, lines: inv.lines.filter((l) => l.code !== a.code) }, true)
  }
  if (a.change === 'uninvoice') for (const i of mine) await save(q, desk, 'invoicing', i.no, a.job, null, true)
  if (a.change === 'invoice_twice' && mine[0]) await save(q, desk, 'invoicing', `${mine[0].no}R`, a.job, { ...mine[0], no: `${mine[0].no}R` }, true)
  if (a.change === 'bill_twice' && bill) await save(q, desk, 'supplier', `${bill.no}R`, a.job, { ...bill, no: `${bill.no}R` }, true)
  if (a.change === 'lose_job_number' && bill) await save(q, desk, 'supplier', bill.no, a.job, { ...bill, job: '' }, true)
  if (a.change === 'more_hours' && note && note.hours < 12) await save(q, desk, 'notes', String(a.job), a.job, { ...note, hours: note.hours + 1 }, true)
  if (a.change === 'unnote' && note) await save(q, desk, 'notes', String(a.job), a.job, { ...note, parts: note.parts.filter((p) => p.code !== a.code) }, true)
  await q`update runs set stale = true where desk_id = ${desk}`
}

export async function newDesk(): Promise<string> {
  const sql = db()
  await sql`delete from desks where created_at < now() - interval '3 days'`
  const [row] = await sql<{ id: string }[]>`insert into desks default values returning id`
  return row.id
}
export const deskExists = async (id: string) => (await db()`select 1 from desks where id = ${id}`).length > 0

export async function act(desk: string, a: Action): Promise<State> {
  const sql = db()
  switch (a.do) {
    case 'start': await start(desk); break
    case 'step': await step(desk); break
    case 'fix': await fix(desk, a.key); break
    case 'deliver': await deliver(desk); break
    case 'reset':
      await sql.begin(async (q) => {
        await lock(q, desk)
        await q`delete from records where desk_id = ${desk}`
        await q`delete from runs where desk_id = ${desk}`
        await q`delete from decisions where desk_id = ${desk}`
        await q`delete from fixes where desk_id = ${desk}`
        await q`delete from invoice_writes where desk_id = ${desk}`
        await q`delete from log where desk_id = ${desk}`
        await q`update desks set tools_off = '{}', lose_reply = false where id = ${desk}`
      })
      break
    case 'switch':
      await sql.begin(async (q) => {
        const d = await lock(q, desk)
        const off = d.tools_off.filter((t) => t !== a.tool)
        if (!a.on) off.push(a.tool)
        await q`update desks set tools_off = ${off} where id = ${desk}`
        await say(q, desk, `You switched ${a.on ? 'on' : 'off'} the ${NAMES[a.tool]}.`)
      })
      break
    case 'lose': await sql`update desks set lose_reply = ${a.on} where id = ${desk}`; break
    case 'edit': await sql.begin(async (q) => { await lock(q, desk); await edit(q, desk, a) }); break
    case 'decide':
    case 'fitted':
    case 'assign':
      await sql.begin(async (q) => {
        await lock(q, desk)
        const f = (await finding(q, desk, a.key))?.body
        if (!f) return
        if (a.do === 'decide') { await q`insert into decisions (desk_id, key) values (${desk}, ${a.key}) on conflict do nothing`; return }
        const week = await readWeek(q, desk)
        const note = week.notes.find((n) => n.job === f.job)
        const bill = week.bills.find((b) => b.no === f.ref)
        if (a.do === 'fitted' && f.kind === 'not_noted' && note) {
          await save(q, desk, 'notes', String(f.job), f.job, { ...note, parts: [...note.parts, { code: f.code!, qty: f.qty! }] }, false)
        } else if (a.do === 'assign' && f.kind === 'no_job' && bill) {
          await save(q, desk, 'supplier', bill.no, a.job, { ...bill, job: String(a.job) }, false)
        } else return
        await q`update runs set stale = true where desk_id = ${desk}`
      })
      break
  }
  return getState(desk)
}

export async function getState(desk: string): Promise<State> {
  const sql = db()
  const [d, week, run, decided, fixes, writes, touched, log] = await Promise.all([
    sql<{ tools_off: Tool[]; lose_reply: boolean }[]>`select tools_off, lose_reply from desks where id = ${desk}`,
    readWeek(sql, desk),
    sql<{ id: string; status: 'running' | 'waiting' | 'done'; next_step: number; stale: boolean }[]>`select id, status, next_step, stale from runs where desk_id = ${desk}`,
    sql<{ key: string }[]>`select key from decisions where desk_id = ${desk}`,
    sql<{ key: string; finding: string; sent: boolean; tries: number }[]>`select key, finding, sent, tries from fixes where desk_id = ${desk} order by created_at`,
    sql<{ n: number }[]>`select count(*)::int as n from invoice_writes join fixes using (desk_id, key) where desk_id = ${desk}`,
    sql<{ job: number }[]>`select distinct job from records where desk_id = ${desk} and by_visitor and job is not null order by job`,
    sql<{ line: string }[]>`select line from log where desk_id = ${desk} order by id desc limit 30`,
  ])
  const r = run[0]
  const [checked, found] = r ? await Promise.all([
    sql<{ job: number; result: 'ok' | 'early' | 'flagged' }[]>`select job, result from checked where run_id = ${r.id}`,
    sql<{ body: Finding }[]>`select body from findings where run_id = ${r.id}`,
  ]) : [[], []]
  return {
    week, off: d[0].tools_off, lose: d[0].lose_reply,
    run: r ? { status: r.status, next: r.next_step, stale: r.stale } : null,
    checked: Object.fromEntries(checked.map((c) => [c.job, c.result])),
    findings: found.map(({ body }) => {
      const sent = fixes.find((x) => x.finding === body.key)
      return { ...body, state: sent ? (sent.sent ? 'fixed' as const : 'waiting' as const) : decided.some((x) => x.key === body.key) ? 'decided' as const : 'open' as const }
    }).sort((a, b) => b.cents - a.cents || a.key.localeCompare(b.key)),
    touched: touched.map((t) => t.job),
    deliveries: { keys: fixes.flatMap((f) => Array<string>(f.tries).fill(f.finding)), bills: writes[0].n },
    log: log.map((l) => l.line),
  }
}
