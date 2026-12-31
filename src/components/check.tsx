'use client'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, State, Tool } from '@/lib/desk'
import { firstTimeOnly } from '@/lib/mine'
import { GROUP, money } from '@/lib/words'
import { Found } from './finding'
import { Job } from './job'
import { Wall } from './wall'

const TOOLS: [Tool, string][] = [['calendar', 'Calendar'], ['notes', 'Job notes'], ['supplier', 'Supplier bills'], ['invoicing', 'Invoicing']]
const LISTS = [
  ['money', 'Done but never billed'],
  ['ask', 'It can’t know, so it asks'],
  ['supplier', 'Ask the supplier'],
  ['customer', 'The customer paid too much'],
] as const

/** What the page should do next by itself, if anything. */
function next(s: State): [Action, number] | null {
  if (s.run?.status === 'running') return [{ do: 'step' }, 180]
  if (s.off.length) return null
  if (s.run?.status === 'waiting') return [{ do: 'step' }, 900]
  if (s.findings.some((f) => f.state === 'waiting')) return [{ do: 'deliver' }, 1600]
  return null
}

/** The amount flies from the leak down to the bucket. */
function fly(job: number, cents: number, wait: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const from = document.querySelector(`[data-job="${job}"] .pipe`)?.getBoundingClientRect()
  const to = document.querySelector('#bucket')?.getBoundingClientRect()
  if (!from || !to || from.bottom < 0 || from.top > innerHeight) return
  const el = Object.assign(document.createElement('span'), { className: 'flying', textContent: money(cents) })
  el.setAttribute('aria-hidden', 'true')
  document.body.append(el)
  const x = from.left + from.width * 0.7, tx = to.left + to.width / 2 - 24
  el.animate(
    [{ transform: `translate(${x}px, ${from.top}px) scale(.6)` }, { transform: `translate(${x}px, ${from.top + 14}px)`, offset: 0.2 }, { transform: `translate(${tx}px, ${to.top - 6}px) scale(.7)`, opacity: 1, offset: 0.95 }, { transform: `translate(${tx}px, ${to.top + 16}px) scale(.4)`, opacity: 0 }],
    { duration: 850, delay: wait, easing: 'cubic-bezier(.5,0,.7,1)', fill: 'both' },
  ).finished.finally(() => el.remove())
}

function Bucket({ cents, full }: { cents: number; full: number }) {
  const level = full ? Math.min(1, cents / full) : 0
  return (
    <svg id="bucket" viewBox="0 0 64 60" className="h-14 w-15 shrink-0" aria-hidden>
      <defs><clipPath id="inside"><path d="M7 14h50l-6 42H13z" /></clipPath></defs>
      <path d="M7 14h50l-6 42H13z" fill="#8fa8a1" />
      <g clipPath="url(#inside)"><rect className="water" x="0" y="17" width="64" height="44" fill="#7be0f2" style={{ transform: `translateY(${(1 - level) * 42}px)` }} /></g>
      <path d="M7 14h50l-6 42H13z" fill="none" stroke="#fff1dc" strokeWidth="3" strokeLinejoin="round" />
      <path d="M7 14C12-2 52-2 57 14" fill="none" stroke="#fff1dc" strokeWidth="2.5" />
    </svg>
  )
}

export function Check({ first }: { first: State }) {
  const [state, setState] = useState(first)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [job, setJob] = useState<number | null>(null)
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const seen = useRef(new Set(first.findings.map((f) => f.key)))

  // One request at a time, so an older answer can never cover a newer one.
  const send = useCallback((a: Action) => {
    const quiet = a.do === 'step' || a.do === 'deliver'
    if (!quiet) setBusy(true)
    if (a.do === 'start' || a.do === 'reset') seen.current.clear()
    const turn = line.current.then(async () => {
      try {
        const r = await fetch('/api/desk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) })
        const body = await r.json()
        if (!r.ok) throw new Error(body.error)
        const s = body as State
        let n = 0
        for (const f of s.findings) if (!seen.current.has(f.key)) {
          seen.current.add(f.key)
          if (f.job && GROUP[f.kind] === 'money' && f.state === 'open') fly(f.job, f.cents, n++ * 120)
        }
        setState(s)
        setError('')
      } catch (e) {
        setError(e instanceof Error && e.message && !(e instanceof TypeError) ? e.message : 'The page can’t reach the server. Check your connection and try again.')
      } finally {
        if (!quiet) setBusy(false)
      }
    })
    line.current = turn
    return turn
  }, [])

  useEffect(() => {
    const todo = error ? null : next(state)
    if (!todo) return
    const t = setTimeout(() => send(todo[0]), todo[1])
    return () => clearTimeout(t)
  }, [state, error, send])

  const { run, findings, off } = state
  const checking = run?.status === 'running' || run?.status === 'waiting'
  const done = run?.status === 'done'
  const leaks = findings.filter((f) => GROUP[f.kind] === 'money')
  const total = leaks.reduce((n, f) => n + f.cents, 0)
  const open = leaks.filter((f) => f.state === 'open' || f.state === 'waiting').reduce((n, f) => n + f.cents, 0)
  const back = leaks.filter((f) => f.state === 'fixed').reduce((n, f) => n + f.cents, 0)
  const start = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); return send({ do: 'start' }) }
  const switchTool = (tool: Tool) => send({ do: 'switch', tool, on: off.includes(tool) })
  const at = state.week.visits[run?.next ?? 0]
  const should = firstTimeOnly(state.deliveries.keys)?.length

  const heading = !run ? 'Someone forgot to bill a $412 pump'
    : run.status === 'waiting' ? 'It stopped, and it kept its place'
    : run.status === 'running' ? 'Testing every job for leaks'
    : run.stale ? 'You changed something'
    : open ? `${money(open)} of work was never billed`
    : total ? 'No leaks left' : 'No money is leaking'
  const under = !run ? 'Nadia’s heating company finished 40 jobs this week, and every invoice looks fine. Press the button to compare each job with its calendar, job note, supplier bill and invoice.'
    : run.status === 'waiting' ? (off.length ? `It can’t reach one of the tools. Switch it back on and it carries on from job ${at?.job ?? 1040}.` : 'An answer got lost. It’s asking again.')
    : run.status === 'running' ? 'A pipe that holds means all four records agree.'
    : run.stale ? 'These results are from before your change. Run the check again to see if it notices.'
    : open ? 'Pick a leaking pipe to see why, or go down the list and write the missing bills.'
    : back ? `${money(back)} is back on a bill, ready for Nadia to send. In this demo nothing is sent to anyone.` : 'Pick any pipe and try to fool the check.'

  return (
    <>
      <header className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
        <p><span className="shout text-xl">Warm by Supper Heating</span><span className="block text-sm text-soft">A made-up company. The system is real.</span></p>
        <Link href="/what-you-get" className="inline-flex min-h-11 items-center font-medium underline">What you’d get</Link>
      </header>

      <main className="wrap pb-32">
        <div className="grid items-end gap-x-10 gap-y-5 pb-7 lg:grid-cols-[1fr_auto]">
          <div aria-live="polite" className="lg:min-h-[8.5rem]">
            <h1 className="shout text-[clamp(2.3rem,5.2vw,4.4rem)]">{heading}</h1>
            <p className="mt-3 max-w-[68ch] text-lg text-soft">{under}</p>
          </div>
          <button className="btn btn-main min-h-14 min-w-60 text-lg" disabled={checking || busy} onClick={start}>
            {run?.status === 'waiting' ? `Waiting at job ${at?.job ?? 1040}` : checking ? `Checking job ${at?.job ?? 1040}` : run ? 'Run the check again' : 'Run Friday’s check'}
          </button>
        </div>
        {error && <p role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-cream p-3 text-deep">{error} <button className="btn" onClick={() => send({ do: 'look' })}>Try again</button></p>}

        <Wall state={state} open={setJob} />

        {done && !run.stale && (
          <section id="found" className="on-cream mt-10 scroll-mt-4 rounded-2xl bg-cream p-5 text-deep sm:p-8">
            {state.touched.length > 0 && <div className="mb-8">
              <h2 className="shout text-2xl">Your changes</h2>
              <ul className="mt-2">{state.touched.map((j) => {
                const caught = findings.some((f) => f.job === j) || (findings.some((f) => f.kind === 'no_job' && state.week.bills.find((b) => b.no === f.ref)?.no === `S${6000 + j}`))
                return <li key={j}><b>{state.week.visits.find((v) => v.job === j)?.customer}, job {j}:</b> {caught ? 'it noticed.' : 'nothing to flag. Either the records still agree, or you left no trace.'}</li>
              })}</ul>
            </div>}
            {LISTS.map(([group, title]) => {
              const list = findings.filter((f) => GROUP[f.kind] === group)
              return list.length > 0 && (
                <div key={group} className="mb-8 last:mb-0">
                  <h2 className="shout text-2xl">{title}</h2>
                  <ul className="mt-1 divide-y divide-deep/15">{list.map((f) => <Found key={f.key} f={f} state={state} send={send} busy={busy} open={setJob} />)}</ul>
                </div>
              )
            })}
          </section>
        )}

        <section className="mt-14 grid gap-x-12 gap-y-8 lg:grid-cols-2">
          <div>
            <h2 className="shout text-3xl">Try to break it</h2>
            <h3 className="mt-5 text-lg font-bold">Switch off a tool while it’s checking</h3>
            <p className="text-soft">It should stop, keep its place, and never count a job twice.</p>
            <ul className="floor mt-2">{TOOLS.map(([tool, name]) => <li key={tool}><Switch on={!off.includes(tool)} flip={() => switchTool(tool)} busy={busy}>{name}</Switch></li>)}</ul>
            <h3 className="mt-6 text-lg font-bold">Lose an answer</h3>
            <p className="text-soft">The invoicing tool saves the next bill, but its answer never comes back. Turn this on, write a bill from the list, and count the bills.</p>
            <div className="floor mt-2"><Switch on={state.lose} flip={() => send({ do: 'lose', on: !state.lose })} busy={busy}>Lose the next answer</Switch></div>
            {state.deliveries.keys.length > 0 && <p className="mt-1 font-semibold">Sent {state.deliveries.keys.length} {state.deliveries.keys.length === 1 ? 'time' : 'times'}. {should !== undefined && `That should make ${should}. `}The invoicing tool has {state.deliveries.bills} new {state.deliveries.bills === 1 ? 'bill' : 'bills'}.</p>}
            <h3 className="mt-6 text-lg font-bold">Fool it</h3>
            <p className="text-soft">Pick any pipe above, make a mistake in its records, then run the check again.</p>
          </div>
          <div>
            <h2 className="shout text-3xl">What it did</h2>
            {state.log.length ? <ol role="log" className="mt-5 max-h-96 space-y-2 overflow-y-auto" tabIndex={0} aria-label="What it did, newest first">{state.log.map((l, i) => <li key={state.log.length - i}>{l}</li>)}</ol>
              : <p className="mt-5 text-soft">Nothing yet. Every step is written here once you run the check.</p>}
          </div>
        </section>

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-cream/20 pt-6">
          <p className="max-w-[62ch]">This is a demo business I created. The system is real. Try to break it. The four tools are practice versions, and no AI is used.</p>
          <button className="btn btn-wall" disabled={busy || checking} onClick={() => send({ do: 'reset' })}>Start the week again</button>
        </footer>
      </main>

      <div className="floor fixed inset-x-0 bottom-0 z-20 bg-deep pb-[env(safe-area-inset-bottom)]">
        <div className="wrap flex items-center gap-3 py-2 sm:gap-4">
          <Bucket cents={open} full={Math.max(total, 100000)} />
          <p className="leading-tight"><span className="block text-2xl font-bold">{money(open)}</span><span className="text-sm text-soft">done, not billed</span></p>
          <div className="ml-auto flex items-center gap-4">
            {done && !run.stale && open > 0 && <a href="#found" className="btn btn-wall max-sm:hidden!">See the list</a>}
            <Switch on={!off.includes('invoicing')} flip={() => switchTool('invoicing')} busy={busy}>Invoicing<span className="max-sm:sr-only"> tool</span></Switch>
          </div>
        </div>
      </div>

      {job && <Job key={job} job={job} state={state} send={send} busy={busy} close={() => setJob(null)} start={start} />}
    </>
  )
}

function Switch({ on, flip, busy, children }: { on: boolean; flip: () => void; busy: boolean; children: React.ReactNode }) {
  return (
    <button role="switch" aria-checked={on} disabled={busy} onClick={flip} className="inline-flex min-h-11 items-center gap-3 font-medium">
      <span className="switch" aria-hidden />{children}
    </button>
  )
}
