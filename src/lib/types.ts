/** All money is in cents, so adding up never loses a penny. */
export type Visit = { job: number; day: number; customer: string; what: string; tech: string; plan?: boolean }
export type Note = { job: number; hours: number; parts: { code: string; qty: number; warranty?: boolean }[] }
export type Bill = { no: string; supplier: string; job: string; lines: { code: string; qty: number; cost: number }[] }
export type Invoice = {
  no: string
  jobs: number[]
  status: 'draft' | 'ready' | 'sent'
  lines: { code: string; qty: number; price: number }[]
}
/** One week, as the four tools hold it. Nothing links them except the job number people typed. */
export type Week = { visits: Visit[]; notes: Note[]; bills: Bill[]; invoices: Invoice[] }

export type Kind =
  | 'not_billed' | 'not_sent' | 'missing' // done but not billed
  | 'over' | 'twice' // the customer was charged too much
  | 'double_bill' | 'price_up' // ask the supplier
  | 'no_job' | 'not_noted' | 'no_note' // the check can't know, so it asks
export type Finding = {
  key: string
  kind: Kind
  job: number | null
  cents: number
  code?: string
  qty?: number
  ref?: string
  percent?: number
}
