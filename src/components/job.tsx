'use client'
import { useEffect, useRef } from 'react'
import type { Action, State } from '@/lib/desk'
import { PRICES, repeatOf } from '@/lib/rules'
import { DAYS, partName } from '@/lib/words'
import { Found } from './finding'
import { Pipe } from './wall'

type Props = { job: number; state: State; send: (a: Action) => void; busy: boolean; close: () => void; start: () => void }

export function Job({ job, state, send, busy, close, start }: Props) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  const { week } = state
  const visit = week.visits.find((v) => v.job === job)!
  const note = week.notes.find((n) => n.job === job)
  const bills = week.bills.filter((b) => b.job === String(job))
  const invoices = week.invoices.filter((i) => i.jobs.includes(job))
  const jobs = [...new Set([job, ...invoices.flatMap((i) => i.jobs)])]
  const shared = jobs.length > 1

  const sum = (lines: { code: string; qty: number }[], code: string) => lines.filter((l) => l.code === code).reduce((n, l) => n + l.qty, 0)
  // Two visits on one invoice are shown together, or the numbers wouldn't line up.
  const noted = week.notes.filter((n) => jobs.includes(n.job)).flatMap((n) => [{ code: 'LAB', qty: n.hours, warranty: false }, ...n.parts])
  const bought = week.bills.filter((b) => jobs.map(String).includes(b.job) && !repeatOf(b, week.bills)).flatMap((b) => b.lines)
  const billed = invoices.filter((i) => i.status !== 'draft').flatMap((i) => i.lines)
  const packed = billed.flatMap((l) => Object.entries(PRICES[l.code]?.includes ?? {}).map(([code, qty]) => ({ code, qty: qty * l.qty })))
  const codes = [...new Set([...noted, ...bought, ...billed.filter((l) => !PRICES[l.code].includes)].map((l) => l.code))]

  const findings = state.findings.filter((f) => f.job === job)
  const changed = state.touched.includes(job)
  const change = (c: Extract<Action, { do: 'edit' }>['change'], code?: string) => send({ do: 'edit', job, change: c, code })
  const running = state.run?.status === 'running' || state.run?.status === 'waiting'

  return (
    <dialog ref={box} onClose={close} aria-labelledby="job-title" className="on-cream" onClick={(e) => { if (e.target === box.current) box.current?.close() }}>
      <div className="p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="job-title" className="shout text-3xl">{visit.customer}</h2>
            <p className="mt-1 text-ink-soft">{visit.what}. {DAYS[visit.day]}, {visit.tech}. Job {job}.{visit.plan && ' Labour is covered by a yearly plan.'}</p>
            {shared && <p className="text-ink-soft">One invoice covers jobs {jobs.sort().join(' and ')}, so they’re shown together.</p>}
          </div>
          <button className="btn" onClick={() => box.current?.close()}>Close</button>
        </div>

        <table className="mt-5 w-full table-fixed text-left">
          <thead className="text-sm text-ink-soft">
            <tr>
              <th scope="col" className="w-[36%] py-1 font-medium">Labour and parts</th>
              <th scope="col" className="py-1 text-right font-medium">Job note</th>
              <th scope="col" className="py-1 text-right font-medium">Supplier</th>
              <th aria-hidden className="hidden w-[22%] sm:table-cell" />
              <th scope="col" className="py-1 text-right font-medium">Invoice</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((code) => {
              const warranty = noted.some((l) => l.code === code && 'warranty' in l && l.warranty)
              const free = warranty || (code === 'LAB' && visit.plan)
              const done = sum(noted, code), got = sum(billed, code), pack = sum(packed, code)
              const short = !free && got + pack < done
              return (
                <tr key={code} className="border-t border-deep/15">
                  <th scope="row" className="py-2.5 pr-2 font-semibold">{code === 'LAB' ? 'Labour (hours)' : partName(code)}</th>
                  <td className="text-right">{done || 'none'}</td>
                  <td className="text-right">{code === 'LAB' ? '' : sum(bought, code) || 'van'}</td>
                  <td className="hidden px-4 sm:table-cell"><Pipe mark={short ? 'leak' : 'ok'} /></td>
                  <td className={`text-right ${short ? 'font-bold' : ''}`}>{got || (warranty ? 'warranty' : free ? 'on plan' : pack ? 'in package' : 'none')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-ink-soft">
          {invoices.length ? invoices.map((i) => `Invoice ${i.no} is ${i.status === 'ready' ? 'ready to send' : i.status}.`).join(' ') : 'No invoice.'}
          {bills.some((b) => repeatOf(b, week.bills)) && ' The supplier’s bill came twice. It’s counted once here.'}
        </p>

        {state.checked[job] === 'early' && !state.run?.stale && <p className="mt-2">This job was finished less than two days ago, so no invoice is due yet.</p>}

        {findings.length > 0 && !state.run?.stale && <ul className="mt-4 divide-y divide-deep/15 border-y border-deep/15">{findings.map((f) => <Found key={f.key} f={f} state={state} send={send} busy={busy} />)}</ul>}

        <h3 className="mt-6 text-lg font-bold">Try to fool the check</h3>
        {running ? <p className="mt-1 text-ink-soft">Wait for the check to finish, then change something.</p> : <>
          <p className="mt-1 text-ink-soft">Make a mistake the way a busy office would.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[...new Set(invoices.flatMap((i) => i.lines.map((l) => l.code)))].map((code) => (
              <button key={code} className="btn" disabled={busy} onClick={() => change('unbill', code)}>Leave {partName(code).toLowerCase()} off the invoice</button>
            ))}
            {invoices.length > 0 && <button className="btn" disabled={busy} onClick={() => change('uninvoice')}>Lose the invoice</button>}
            {invoices.length > 0 && <button className="btn" disabled={busy} onClick={() => change('invoice_twice')}>Send the invoice twice</button>}
            {bills.length > 0 && <button className="btn" disabled={busy} onClick={() => change('bill_twice')}>Repeat the supplier’s bill</button>}
            {bills.length > 0 && <button className="btn" disabled={busy} onClick={() => change('lose_job_number')}>Rub out the job number</button>}
            {note && <button className="btn" disabled={busy} onClick={() => change('more_hours')}>Add an hour to the job note</button>}
            {note?.parts.map((p) => <button key={p.code} className="btn" disabled={busy} onClick={() => change('unnote', p.code)}>Forget to note the {partName(p.code).toLowerCase()}</button>)}
          </div>
        </>}
        <div aria-live="polite">
          {changed && (!state.run || state.run.stale) && !running && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="font-semibold">Changed. Will it notice?</p>
              <button className="btn btn-main" onClick={() => { box.current?.close(); start() }}>Run the check again</button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}
