import { PRICES } from './rules'
import type { Finding, Kind, Week } from './types'

export const money = (cents: number) =>
  '$' + (cents / 100).toLocaleString('en-CA', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })
export const partName = (code: string) => (code === 'LAB' ? 'Labour' : (PRICES[code]?.name ?? code))
export const amount = (code: string, qty: number) =>
  code === 'LAB' ? `${qty} ${qty === 1 ? 'hour' : 'hours'} of labour` : qty === 1 ? partName(code) : `${qty} × ${partName(code).toLowerCase()}`
export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

export const GROUP: Record<Kind, 'money' | 'customer' | 'supplier' | 'ask'> = {
  missing: 'money', not_billed: 'money', not_sent: 'money',
  over: 'customer', twice: 'customer',
  double_bill: 'supplier', price_up: 'supplier',
  no_job: 'ask', not_noted: 'ask', no_note: 'ask',
}

/** One short title and one plain sentence for each finding. */
export function explain(f: Finding, week: Week): { title: string; why: string } {
  const what = f.code ? amount(f.code, f.qty ?? 1) : ''
  const bill = week.bills.find((b) => b.no === f.ref)
  switch (f.kind) {
    case 'missing': return { title: `${what} never billed`, why: 'It’s in the technician’s note. It isn’t on the invoice.' }
    case 'not_billed': return { title: 'No invoice at all', why: 'The job was finished more than two days ago and nobody billed it.' }
    case 'not_sent': return { title: 'Invoice written, never sent', why: `Invoice ${f.ref} is still a draft.` }
    case 'over': return { title: `Customer overcharged: ${what.toLowerCase()}`, why: 'The invoice says more than the technician’s note.' }
    case 'twice': return { title: 'Customer invoiced twice', why: `Invoice ${f.ref} repeats an earlier one.` }
    case 'double_bill': return { title: 'Supplier billed you twice', why: `Bill ${f.ref} from ${bill?.supplier} repeats an earlier one.` }
    case 'price_up': return { title: `${partName(f.code!)} went up ${f.percent}%`, why: `${bill?.supplier} charged more than last time. The limit is 5%.` }
    case 'no_job': return { title: 'A bill with no job', why: `Bill ${f.ref} from ${bill?.supplier} has no job number that matches. Which job was it for?` }
    case 'not_noted': return { title: `${what}: was it fitted?`, why: 'It was bought for this job, but the technician’s note doesn’t mention it.' }
    case 'no_note': return { title: 'No technician’s note', why: 'The visit is in the calendar. Was the job done?' }
  }
}

/** A message the owner can copy. Filled in by code from the records, so it can't invent anything. */
export function message(f: Finding, week: Week): string | null {
  const bill = week.bills.find((b) => b.no === f.ref)
  const customer = week.visits.find((v) => v.job === f.job)?.customer
  switch (f.kind) {
    case 'double_bill': return `Hello ${bill?.supplier}, bill ${f.ref} looks like a repeat of an earlier bill for job ${bill?.job}. Could you check it and send a credit for ${money(f.cents)}? Thank you, Nadia, Warm by Supper Heating`
    case 'price_up': return `Hello ${bill?.supplier}, on bill ${f.ref} the ${partName(f.code!).toLowerCase()} costs ${f.percent}% more than last time. Is that the new price, or a mistake? Thank you, Nadia, Warm by Supper Heating`
    case 'over': return `Hello ${customer}, your invoice has an extra charge: ${amount(f.code!, f.qty!).toLowerCase()}, ${money(f.cents)}. We’re sorry. We’ll credit it back. Nadia, Warm by Supper Heating`
    case 'twice': return `Hello ${customer}, we sent you the same bill twice. Please ignore invoice ${f.ref}. We’re sorry for the mix-up. Nadia, Warm by Supper Heating`
    default: return null
  }
}
