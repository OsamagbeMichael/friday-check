import type { Metadata } from 'next'
import Link from 'next/link'
import score from '@/data/score.json'

export const metadata: Metadata = { title: 'What you’d get: The Friday Check' }

const n = (x: number) => x.toLocaleString('en-CA')
const { week: w, generated: g } = score
const H = ({ children }: { children: React.ReactNode }) => <h2 className="shout text-3xl">{children}</h2>

export default function Page() {
  return (
    <div className="on-cream min-h-dvh bg-cream text-deep">
      <header className="wrap flex flex-wrap items-center justify-between gap-x-6 py-4">
        <p className="shout text-xl">Warm by Supper Heating</p>
        <Link href="/" className="inline-flex min-h-11 items-center font-medium underline">Back to the demo</Link>
      </header>
      <main className="wrap space-y-14 pb-20 pt-6">
        <div>
          <h1 className="shout max-w-[16ch] text-[clamp(2.4rem,6vw,5rem)]">Your tools, checked against each other every Friday</h1>
          <p className="mt-4 max-w-[62ch] text-lg">The part was fitted. The supplier charged you for it. Nobody put it on the customer’s invoice, so you paid for it. Each tool looks right alone, which is why nobody sees it.</p>
        </div>

        <section className="grid gap-8 md:grid-cols-2">
          <div><H>Before</H><p className="mt-3 max-w-[52ch]">Someone opens the calendar, the job notes, the supplier’s bills and the invoices, and compares them by eye. On a busy week, nobody does.</p></div>
          <div><H>After</H><p className="mt-3 max-w-[52ch]">On Friday you get a short list: what was never billed, what the supplier got wrong, and what only you can answer. You approve each bill. Nothing goes out without you.</p></div>
        </section>

        <section className="grid gap-8 md:grid-cols-2">
          <div><H>What I’d set up</H>
            <ul className="mt-3 max-w-[52ch] list-disc space-y-2 pl-5">
              <li>A connection to the tools you already use, in your own accounts</li>
              <li>Your rules, written in plain English first, then in code</li>
              <li>The Friday list, and missing bills ready for your approval</li>
              <li>A record of every step, and a safe restart when a tool goes down</li>
              <li>One page that says how to use it, pause it and turn it off</li>
            </ul></div>
          <div><H>How we’d do it</H>
            <ol className="mt-3 max-w-[52ch] list-decimal space-y-2 pl-5">
              <li>You show me how a job goes from booking to invoice.</li>
              <li>We write the rules together. You approve them.</li>
              <li>I run them on old weeks. You tell me which flags were right.</li>
              <li>It runs beside your normal Friday until you trust it.</li>
              <li>You keep it, with the guide.</li>
            </ol></div>
          <div><H>What you’d bring</H>
            <ul className="mt-3 max-w-[52ch] list-disc space-y-2 pl-5">
              <li>Read-only access, or exports, from your tools</li>
              <li>Your price list, and what warranties and plans cover</li>
              <li>About an hour to explain how you work (my estimate)</li>
              <li>Job numbers on your supplier bills, or the habit of adding them</li>
            </ul></div>
          <div><H>What isn’t included</H>
            <ul className="mt-3 max-w-[52ch] list-disc space-y-2 pl-5">
              <li>Bookkeeping, tax or payment collection</li>
              <li>Sending anything to your customers or suppliers for you</li>
              <li>Replacing the software you use now</li>
              <li>Reading paper or photos of bills. That needs an extra step</li>
            </ul></div>
        </section>

        <section>
          <H>How well it works</H>
          <p className="mt-3 max-w-[68ch]">I hid {w.planted} mistakes in the demo week. It found {w.found}, missed {w.missed} and raised {w.wrong || 'no'} false alarms. Then a separate program made {g.weeks} random weeks with mistakes in them:</p>
          <table className="mt-5 w-full max-w-3xl text-left">
            <thead className="text-sm text-ink-soft"><tr><th scope="col" className="py-1 pr-3 font-medium">On {n(g.jobs)} made-up jobs</th><th scope="col" className="py-1 text-right font-medium">Count</th></tr></thead>
            <tbody>
              {[['Mistakes hidden', g.planted], ['Found', g.found], ['Missed', g.missed], ['Wrongly flagged', g.wrong]].map(([label, x]) => (
                <tr key={label} className="border-t border-deep/15"><th scope="row" className="py-2.5 pr-3 font-semibold">{label}</th><td className="text-right text-xl font-bold">{n(x as number)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-5 max-w-[68ch] space-y-3">
            <p><b>What it missed:</b> all {g.missed} were parts or hours nobody wrote down. If no record mentions it, no rule can find it. In the demo week that’s job 1033: a $28 filter from the van.</p>
            <p><b>What it wrongly flagged:</b> {g.wrongBecause.owner_gave_a_discount} discounts the owner gave by phone and {g.wrongBecause.spare_put_on_van} spare parts kept on the van. You’d say so once, and it remembers for that job.</p>
            <p><b>Read this with care:</b> I wrote both the test weeks and the rules, so real records will be messier. Your own old weeks are the real test. Measured {score.measured}.</p>
          </div>
        </section>

        <section>
          <H>What’s real here</H>
          <p className="mt-3 max-w-[68ch]">The company, customers and suppliers are invented. This is a demo business I created, not a past client. The rules, the database, the restart after a failure and the protection against billing twice are real and tested. The calendar, notes, supplier and invoicing tools are practice versions I made. Connecting your real ones is the work.</p>
          <Link href="/" className="btn btn-dark mt-6 min-h-14 text-lg">Try to break the demo</Link>
        </section>
      </main>
    </div>
  )
}
