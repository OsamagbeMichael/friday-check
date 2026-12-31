import book from '../data/prices.json' with { type: 'json' }
import type { Bill, Finding, Invoice, Kind, Week } from './types.ts'

type Item = { name: string; price: number; cost?: number; includes?: Record<string, number> }
export const PRICES: Record<string, Item> = book

/** Monday is 1 and Friday, the day of the check, is 5. */
export const CHECK_DAY = 5
export const DAYS_TO_INVOICE = 2
export const PRICE_RISE = 0.05
/** Less than a quarter of an hour isn't worth a phone call. */
const SMALLEST = 0.25

const add = (m: Map<string, number>, code: string, qty: number) => m.set(code, (m.get(code) ?? 0) + qty)

const make = (kind: Kind, job: number | null, cents: number, extra: Partial<Finding> = {}): Finding => ({
  key: [kind, job ?? '', extra.code ?? '', extra.qty ?? '', extra.ref ?? ''].join(':'),
  kind, job, cents: Math.round(cents), ...extra,
})

const sameLines = (a: { code: string; qty: number }[], b: { code: string; qty: number }[]) => {
  const flat = (lines: { code: string; qty: number }[]) => lines.map((l) => JSON.stringify(l, Object.keys(l).sort())).sort().join()
  return flat(a) === flat(b)
}

/** The bill this one repeats, if any: same supplier, same job, same lines. */
export const repeatOf = (bill: Bill, bills: Bill[]) =>
  bills.slice(0, bills.indexOf(bill)).find((b) => b.supplier === bill.supplier && b.job === bill.job && sameLines(b.lines, bill.lines))

const repeatInvoice = (inv: Invoice, all: Invoice[]) =>
  all.slice(0, all.indexOf(inv)).find((i) => i.jobs.join() === inv.jobs.join() && sameLines(i.lines, inv.lines))

/** What the customer owes for: hours and parts in the note, minus warranty parts and hours a yearly plan covers. */
export function billable(week: Week, jobs: number[]) {
  const used = new Map<string, number>()
  for (const job of jobs) {
    const note = week.notes.find((n) => n.job === job)
    if (!note) continue
    if (!week.visits.find((v) => v.job === job)?.plan) add(used, 'LAB', note.hours)
    for (const p of note.parts) if (!p.warranty) add(used, p.code, p.qty)
  }
  return used
}

export type Checked = { result: 'ok' | 'early' | 'flagged'; findings: Finding[] }

/** Every rule about one job. Same records in, same answer out: no AI and no guessing. */
export function checkJob(week: Week, job: number): Checked {
  const visit = week.visits.find((v) => v.job === job)
  if (!visit) return { result: 'ok', findings: [] }
  const note = week.notes.find((n) => n.job === job)
  if (!note) return { result: 'flagged', findings: [make('no_note', job, 0)] }

  const findings: Finding[] = []
  let early = false

  // Bought for this job, but the note doesn't say it was fitted. Only a person knows.
  const bought = new Map<string, number>()
  for (const bill of week.bills) {
    if (bill.job === String(job) && !repeatOf(bill, week.bills)) for (const l of bill.lines) add(bought, l.code, l.qty)
  }
  for (const [code, qty] of bought) {
    const spare = qty - note.parts.filter((p) => p.code === code).reduce((n, p) => n + p.qty, 0)
    if (spare > 0) findings.push(make('not_noted', job, spare * (PRICES[code]?.price ?? 0), { code, qty: spare }))
  }

  const mine = week.invoices.filter((i) => i.jobs.includes(job))
  const out = mine.filter((i) => i.status !== 'draft')
  const owed = billable(week, [job])
  const total = [...owed].reduce((n, [code, qty]) => n + qty * PRICES[code].price, 0)

  if (!out.length) {
    if (total > 0 && CHECK_DAY - visit.day < DAYS_TO_INVOICE) early = true
    else if (total > 0) {
      const draft = mine[0]
      findings.push(draft
        ? make('not_sent', job, draft.lines.reduce((n, l) => n + l.qty * l.price, 0), { ref: draft.no })
        : make('not_billed', job, total))
    }
  } else {
    // One invoice may cover several visits, so compare the whole group once, on its first job.
    const group = [...new Set(out.flatMap((i) => i.jobs))].sort((a, b) => a - b)
    if (group[0] === job) {
      const used = billable(week, group)
      const billed = new Map<string, number>()
      const inPackage = new Map<string, number>()
      for (const inv of out) {
        if (repeatInvoice(inv, out)) {
          findings.push(make('twice', job, inv.lines.reduce((n, l) => n + l.qty * l.price, 0), { ref: inv.no }))
          continue
        }
        for (const l of inv.lines) {
          const pack = PRICES[l.code]?.includes
          if (pack) for (const [code, qty] of Object.entries(pack)) add(inPackage, code, qty * l.qty)
          else add(billed, l.code, l.qty)
        }
      }
      for (const code of new Set([...used.keys(), ...billed.keys()])) {
        const due = Math.max(0, (used.get(code) ?? 0) - (inPackage.get(code) ?? 0))
        const gap = due - (billed.get(code) ?? 0)
        const price = PRICES[code]?.price ?? 0
        if (gap >= SMALLEST) findings.push(make('missing', job, gap * price, { code, qty: gap }))
        if (gap <= -SMALLEST) findings.push(make('over', job, -gap * price, { code, qty: -gap }))
      }
    }
  }
  return { result: findings.length ? 'flagged' : early ? 'early' : 'ok', findings }
}

/** Rules about the supplier's bills themselves. Run once, after the jobs. */
export function checkBills(week: Week): Finding[] {
  const findings: Finding[] = []
  const jobs = new Set(week.visits.map((v) => String(v.job)))
  for (const bill of week.bills) {
    const job = jobs.has(bill.job) ? Number(bill.job) : null
    if (repeatOf(bill, week.bills)) {
      findings.push(make('double_bill', job, bill.lines.reduce((n, l) => n + l.qty * l.cost, 0), { ref: bill.no }))
      continue
    }
    if (job === null) findings.push(make('no_job', null, bill.lines.reduce((n, l) => n + l.qty * l.cost, 0), { ref: bill.no }))
    for (const l of bill.lines) {
      const last = PRICES[l.code]?.cost
      if (last && l.qty > 0 && l.cost > last * (1 + PRICE_RISE)) {
        findings.push(make('price_up', job, (l.cost - last) * l.qty, {
          code: l.code, qty: l.qty, ref: bill.no, percent: Math.round(((l.cost - last) / last) * 100),
        }))
      }
    }
  }
  return findings
}

export const isLeak = (kind: Kind) => kind === 'not_billed' || kind === 'not_sent' || kind === 'missing'

/** The whole week in one go. The website does it step by step; the tests and the score use this. */
export const checkWeek = (week: Week) => [...week.visits.flatMap((v) => checkJob(week, v.job).findings), ...checkBills(week)]
