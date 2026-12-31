import { PRICES } from '../lib/rules.ts'
import type { Bill, Invoice, Note, Visit, Week } from '../lib/types.ts'

/** A made-up week, 7 to 11 December 2026. Every customer, technician and supplier is invented. */
type Row = [day: number, customer: string, what: string, tech: string, hours: number, parts?: string]

// "PUMP" was bought from a supplier for this job. "FILT*2v" means two filters taken from the van.
const ROWS: Row[] = [
  [1, 'Abernathy', 'No heat upstairs', 'Dev', 1.5, 'ZVALVE'],
  [1, 'Bouchard', 'Furnace won’t light', 'Marcus', 1, 'IGN'],
  [1, 'Castellano', 'Water heater leaking', 'Jo', 2, 'PRV ELEM'],
  [1, 'Dhaliwal', 'Yearly tune-up', 'Linh', 1, 'FILTv'],
  [1, 'Eriksen', 'Cold radiators', 'Pascal', 2, 'RVALVE*4'],
  [1, 'Fofanah', 'Boiler losing pressure', 'Tess', 1.5, 'TANK'],
  [1, 'Gauthier', 'Thermostat blank', 'Dev', 1, 'THERMv'],
  [1, 'Hyland', 'Pump under warranty', 'Marcus', 1, 'PUMP!'],
  [2, 'Ibarra', 'Furnace short cycling', 'Jo', 1, 'FLAMEv'],
  [2, 'Jankowski', 'Water heater element', 'Linh', 1.5, 'ELEM*2'],
  [2, 'Kilbride', 'Boiler inspection', 'Pascal', 1],
  [2, 'Kilbride', 'Boiler repair, second visit', 'Pascal', 2, 'PRV'],
  [2, 'Lindqvist', 'Outdoor unit humming', 'Tess', 1, 'CAPv'],
  [2, 'Okafor', 'No heat, pump seized', 'Dev', 2, 'PUMP'],
  [2, 'Moreau', 'Rotten egg smell in hot water', 'Marcus', 1, 'ANODE'],
  [2, 'Nakagawa', 'Furnace control board', 'Jo', 1.5, 'BOARD'],
  [3, 'Osei', 'Yearly plan visit', 'Linh', 1],
  [3, 'Pelletier', 'Radiator won’t shut off', 'Pascal', 1, 'RVALVE'],
  [3, 'Quigley', 'Frozen pipe thawed', 'Tess', 3.5],
  [3, 'Rahimi', 'Zone two stays cold', 'Dev', 1.5, 'ZVALVE'],
  [3, 'Sorensen', 'Drain backing up', 'Marcus', 1, 'TRAP'],
  [3, 'Tremblay', 'Furnace won’t light', 'Jo', 1, 'IGN'],
  [3, 'Ulrich', 'Boiler banging', 'Linh', 2, 'TANK'],
  [3, 'Vasquez', 'Two valves bought, one returned', 'Pascal', 1.5, 'ZVALVE'],
  [4, 'Whitlock', 'Furnace tripping', 'Tess', 1, 'CAPv'],
  [4, 'Xu', 'New thermostat', 'Dev', 1, 'THERMv'],
  [4, 'Yaremko', 'Water heater flush', 'Marcus', 1.5, 'ANODE'],
  [4, 'Zielinski', 'Noisy circulator', 'Jo', 1],
  [4, 'Adeyemi', 'Yearly tune-up', 'Linh', 1, 'FILTv'],
  [4, 'Beaulieu', 'No hot water', 'Pascal', 1.5, 'ELEM'],
  [4, 'Cormier', 'Three radiator valves', 'Tess', 2, 'RVALVE*3'],
  [4, 'Desrosiers', 'Relief valve dripping', 'Dev', 1, 'PRV'],
  [5, 'Ellsworth', 'Weak airflow', 'Marcus', 1],
  [5, 'Fontaine', 'Furnace control board', 'Jo', 2, 'BOARD'],
  [5, 'Grewal', 'Dusty vents', 'Linh', 1, 'FILTv'],
  [5, 'Haddad', 'Boiler won’t fire', 'Pascal', 1.5, 'IGN'],
  [5, 'Iverson', 'Pilot keeps going out', 'Tess', 1, 'FLAME'],
  [5, 'Joubert', 'Cold basement', 'Dev', 2, 'ZVALVE'],
  [5, 'Kowalczyk', 'Smart thermostat', 'Marcus', 1, 'THERMv'],
  [5, 'Leclair', 'Leak at the tank', 'Jo', 1.5, 'TANK'],
]

export const SUPPLIERS = ['Twelve Elbows Supply', 'Bright Flange Wholesale']

function build(): Week {
  const visits: Visit[] = [], notes: Note[] = [], bills: Bill[] = [], invoices: Invoice[] = []
  ROWS.forEach(([day, customer, what, tech, hours, parts = ''], i) => {
    const job = 1001 + i
    const list = parts.split(' ').filter(Boolean).map((p) => {
      const [, code, qty] = p.match(/^([A-Z]+)(?:\*(\d))?/)!
      return { code, qty: Number(qty ?? 1), van: p.endsWith('v'), warranty: p.endsWith('!') }
    })
    visits.push({ job, day, customer, what, tech })
    notes.push({ job, hours, parts: list.map(({ code, qty, warranty }) => (warranty ? { code, qty, warranty } : { code, qty })) })
    const bought = list.filter((p) => !p.van)
    if (bought.length) {
      bills.push({
        no: `S${7001 + i}`, supplier: SUPPLIERS[i % 2], job: String(job),
        lines: bought.map(({ code, qty }) => ({ code, qty, cost: PRICES[code].cost! })),
      })
    }
    invoices.push({
      no: String(5001 + i), jobs: [job], status: 'sent',
      lines: [{ code: 'LAB', qty: hours }, ...list.filter((p) => !p.warranty)].map(({ code, qty }) => ({ code, qty, price: PRICES[code].price })),
    })
  })
  const week = { visits, notes, bills, invoices }
  plant(week)
  return week
}

const invoice = (w: Week, job: number) => w.invoices.find((i) => i.jobs.includes(job))!
const bill = (w: Week, job: number) => w.bills.find((b) => b.job === String(job))!
const drop = (w: Week, job: number) => { w.invoices = w.invoices.filter((i) => !i.jobs.includes(job)) }
const dropLine = (w: Week, job: number, code: string) => { const i = invoice(w, job); i.lines = i.lines.filter((l) => l.code !== code) }

function plant(w: Week) {
  // Mistakes. PLANTED below is the answer key.
  dropLine(w, 1014, 'PUMP')
  drop(w, 1003)
  invoice(w, 1006).status = 'draft'
  invoice(w, 1019).lines[0].qty = 2.5
  dropLine(w, 1026, 'THERM')
  invoice(w, 1031).lines[1].qty = 1
  w.bills.push({ ...structuredClone(bill(w, 1010)), no: 'S7110' })
  bill(w, 1022).lines[0].cost = 7550
  bill(w, 1032).job = ''
  invoice(w, 1035).lines[1].qty = 2
  w.bills.push({ no: 'S7128', supplier: SUPPLIERS[0], job: '1028', lines: [{ code: 'PUMP', qty: 1, cost: 24800 }] })
  // Job 1033: Marcus took a $28 filter from the van and wrote nothing down. No record holds it, so no rule can see it.

  // Things that look wrong and aren't. A good check stays quiet.
  drop(w, 1012)
  Object.assign(invoice(w, 1011), { jobs: [1011, 1012], lines: [{ code: 'LAB', qty: 3, price: 12000 }, { code: 'PRV', qty: 1, price: 6400 }] })
  w.visits.find((v) => v.job === 1017)!.plan = true
  drop(w, 1017)
  bill(w, 1024).lines[0].qty = 2
  w.bills.push({ no: 'S7124', supplier: bill(w, 1024).supplier, job: '1024', lines: [{ code: 'ZVALVE', qty: -1, cost: 9200 }] })
  for (const job of [1004, 1029]) invoice(w, job).lines = [{ code: 'TUNE', qty: 1, price: 16900 }]
  bill(w, 1036).lines[0].cost = 6600 // up 3%, under the 5% line
  drop(w, 1038) // finished today, so there is no invoice yet
  drop(w, 1040)
}

export const WEEK = build()
export const JOBS = WEEK.visits.map((v) => v.job)

/** The answer key: every mistake put into the week on purpose. */
export const PLANTED = [
  { kind: 'missing', job: 1014, code: 'PUMP' }, { kind: 'not_billed', job: 1003 }, { kind: 'not_sent', job: 1006 },
  { kind: 'missing', job: 1019, code: 'LAB' }, { kind: 'missing', job: 1026, code: 'THERM' }, { kind: 'missing', job: 1031, code: 'RVALVE' },
  { kind: 'double_bill', job: 1010 }, { kind: 'price_up', job: 1022, code: 'IGN' }, { kind: 'no_job', job: null },
  { kind: 'over', job: 1035, code: 'FILT' }, { kind: 'not_noted', job: 1028, code: 'PUMP' },
  { kind: 'missing', job: 1033, code: 'FILT' }, // the one it can't see
]
