'use client'
import { useState } from 'react'
import type { Action, Shown, State } from '@/lib/desk'
import { explain, GROUP, message, money } from '@/lib/words'

type Props = { f: Shown; state: State; send: (a: Action) => void; busy: boolean; open?: (job: number) => void }

export function Found({ f, state, send, busy, open }: Props) {
  const [copied, setCopied] = useState(false)
  const [job, setJob] = useState('')
  const { title, why } = explain(f, state.week)
  const visit = state.week.visits.find((v) => v.job === f.job)
  const note = message(f, state.week)
  const old = state.run?.stale || state.run?.status !== 'done'
  const off = busy || old

  return (
    <li className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="font-semibold">
          {title}
          {f.cents > 0 && GROUP[f.kind] !== 'ask' && <span className="ml-3 font-bold">{money(f.cents)}</span>}
        </p>
        <p className="text-ink-soft">
          {open && visit && <><button className="font-medium underline underline-offset-3" onClick={() => open(visit.job)}>{visit.customer}, job {visit.job}</button>. </>}
          {why}
        </p>
        {note && f.state === 'open' && <p className="mt-2 max-w-[60ch] rounded-lg bg-white/70 p-3 text-sm">{note}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {f.state === 'fixed' && <p className="font-semibold">Ready to send in the invoicing tool</p>}
        {f.state === 'waiting' && <p className="font-semibold">Saved. Waiting for the invoicing tool</p>}
        {f.state === 'decided' && <p className="text-ink-soft">You sorted this</p>}
        {f.state === 'open' && GROUP[f.kind] === 'money' && <>
          <button className="btn btn-dark" disabled={off} onClick={() => send({ do: 'fix', key: f.key })}>{f.kind === 'not_sent' ? 'Get it ready to send' : 'Write the bill'}</button>
          <button className="btn" disabled={off} onClick={() => send({ do: 'decide', key: f.key })}>Don’t charge</button>
        </>}
        {f.state === 'open' && note && <>
          <button className="btn" onClick={() => navigator.clipboard.writeText(note).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy message'}</button>
          <button className="btn" disabled={off} onClick={() => send({ do: 'decide', key: f.key })}>Mark as sorted</button>
        </>}
        {f.state === 'open' && f.kind === 'not_noted' && <>
          <button className="btn" disabled={off} onClick={() => send({ do: 'fitted', key: f.key })}>It was fitted</button>
          <button className="btn" disabled={off} onClick={() => send({ do: 'decide', key: f.key })}>It’s a spare</button>
        </>}
        {f.state === 'open' && f.kind === 'no_note' && <button className="btn" disabled={off} onClick={() => send({ do: 'decide', key: f.key })}>Mark as sorted</button>}
        {f.state === 'open' && f.kind === 'no_job' && <>
          <label className="sr-only" htmlFor={f.key}>Which job was this bill for?</label>
          <select id={f.key} className="field max-w-52" value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">Choose the job</option>
            {state.week.visits.map((v) => <option key={v.job} value={v.job}>{v.job} {v.customer}, {v.what.toLowerCase()}</option>)}
          </select>
          <button className="btn" disabled={off || !job} onClick={() => send({ do: 'assign', key: f.key, job: Number(job) })}>Save job</button>
        </>}
      </div>
    </li>
  )
}
