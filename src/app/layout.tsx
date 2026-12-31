import type { Metadata, Viewport } from 'next'
import { Bagel_Fat_One, Figtree } from 'next/font/google'
import './globals.css'

const figtree = Figtree({ subsets: ['latin', 'latin-ext'], variable: '--font-figtree' })
const bagel = Bagel_Fat_One({ subsets: ['latin'], weight: '400', variable: '--font-bagel' })

export const metadata: Metadata = {
  title: 'The Friday Check: find work that was done but never billed',
  description: 'A demo with an invented heating company. Forty jobs get a pressure test, and the ones that leak money show it. Fixed rules, no AI.',
}
export const viewport: Viewport = { themeColor: '#12403a' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={`${figtree.variable} ${bagel.variable}`}>
      <body>{children}</body>
    </html>
  )
}
