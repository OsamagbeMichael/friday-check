import type { State } from '@/lib/desk'
import { DAYS, GROUP, money } from '@/lib/words'

/** What a job's pipe shows: the most serious thing still open. */
export function look(job: number, state: State): { mark: 'idle' | 'ok' | 'early' | 'leak' | 'fixed' | '?' | '!'; cents: number; say: string } {
  const result = state.checked[job]
  if (!result) return { mark: 'idle', cents: 0, say: 'not checked yet' }
  const mine = state.findings.filter((f) => f.job === job)
  const open = mine.filter((f) => f.state === 'open' || f.state === 'waiting')
  const leaks = open.filter((f) => GROUP[f.kind] === 'money')
  const cents = leaks.reduce((n, f) => n + f.cents, 0)
  if (leaks.length) return { mark: 'leak', cents, say: `${money(cents)} never billed` }
  if (open.some((f) => GROUP[f.kind] === 'ask')) return { mark: '?', cents: 0, say: 'has a question' }
  if (open.length) return { mark: '!', cents: 0, say: 'needs a look' }
  if (mine.some((f) => f.state === 'fixed')) return { mark: 'fixed', cents: 0, say: 'fixed' }
  return result === 'early' ? { mark: 'early', cents: 0, say: 'too soon to need an invoice' } : { mark: 'ok', cents: 0, say: 'everything matches' }
}

export function Pipe({ mark }: { mark: ReturnType<typeof look>['mark'] }) {
  const leak = mark === 'leak'
  return (
    <span aria-hidden className={`pipe ${mark === 'idle' ? '' : 'tested'} ${leak ? 'leak' : ''} ${mark === 'early' ? 'early' : ''} ${mark === 'fixed' ? 'fixed-pipe' : ''}`}>
      <span className="run" />
      <span className="end" />
      <span className="collar" style={{ left: 0 }} />
      <span className="collar" style={{ left: '33%' }} />
      <span className={`collar ${leak ? 'collar-out' : ''}`} style={{ left: '66%' }} />
      <span className="collar" style={{ right: 0 }} />
      {leak && <><span className="drop" /><span className="drop" /></>}
      {(mark === '?' || mark === '!') && <span className="tag">{mark}</span>}
    </span>
  )
}

export function Wall({ state, open }: { state: State; open: (job: number) => void }) {
  return (
    <section aria-label="This week’s 40 jobs" className="grid gap-x-6 gap-y-5 lg:grid-cols-5">
      {[1, 2, 3, 4, 5].map((day) => (
        <div key={day}>
          <h2 className="px-[0.4rem] pb-1 text-sm font-semibold text-soft">{DAYS[day]}</h2>
          <ul className="grid grid-cols-2 gap-x-3 sm:grid-cols-4 lg:grid-cols-1">
            {state.week.visits.filter((v) => v.day === day).map((v) => {
              const l = look(v.job, state)
              return (
                <li key={v.job} className="min-w-0">
                  <button className="job" data-job={v.job} onClick={() => open(v.job)} aria-label={`${v.customer}, job ${v.job}: ${l.say}`}>
                    <span className="job-name"><span>{v.customer}</span>{l.cents > 0 && <span className="font-bold text-water">{money(l.cents)}</span>}</span>
                    <Pipe mark={l.mark} />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}

