// Clicks through the whole demo in a real browser, desktop and phone at once.
// Start the site first (npm run build, npm start), then: node tools/walk.mjs
import { globSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const out = fileURLToPath(new URL('./tmp/', import.meta.url))
mkdirSync(out, { recursive: true })
const exe = process.env.CHROME ?? globSync(`${process.env.HOME}/Library/Caches/ms-playwright/chromium-*/**/{Chromium,Google Chrome for Testing}`).find((p) => p.includes('MacOS'))
const browser = await chromium.launch({ executablePath: exe })
const base = process.env.URL ?? 'http://localhost:3096'
let failed = 0

async function walk(name, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: name === 'phone' ? 'reduce' : 'no-preference' })
  const page = await context.newPage()
  const noise = []
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && noise.push(m.text()))
  page.on('pageerror', (e) => noise.push(e.message))
  const ok = (yes, what) => { if (!yes) failed++; console.log(`${yes ? 'ok  ' : 'FAIL'} ${name}: ${what}`) }
  const says = async (text, what) => {
    const seen = await page.waitForFunction((t) => document.querySelector('h1')?.textContent.includes(t), text, { timeout: 20000 }).then(() => true, () => false)
    ok(seen, `${what}${seen ? '' : ` (heading: ${await page.locator('h1').textContent()})`}`)
  }
  const click = (role, label, exact = true) => page.getByRole(role, { name: label, exact }).first().click()
  const flat = async (where) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll, ${where}`)
  const shot = (n, fullPage = false) => page.screenshot({ path: `${out}${name}-${n}.png`, fullPage })
  const row = (text) => page.locator('#found li').filter({ hasText: text }).first()

  await page.goto(base); await says('$412 pump', 'opens on the story'); ok(await page.locator('.floor.fixed').evaluate((e) => e.scrollWidth <= innerWidth && e.offsetHeight < 90), 'bottom bar fits'); await flat('start'); await shot('0-start')
  await click('button', 'Run Friday’s check')
  await page.waitForTimeout(1600)
  await page.locator('.floor.fixed').getByRole('switch', { name: 'Invoicing tool' }).click()
  await says('It stopped', 'stops when the invoicing tool goes off')
  await page.waitForTimeout(700); await shot('1-stopped')
  await page.reload(); await says('It stopped', 'a page reload keeps the place')
  await page.locator('.floor.fixed').getByRole('switch', { name: 'Invoicing tool' }).click()
  await says('$1,533 of work', 'carries on and finds $1,533')
  await page.waitForTimeout(1300); await shot('2-done'); await flat('results'); await shot('3-all', true)
  ok(await page.locator('.job[aria-label*="not checked"]').count() === 0, 'all 40 jobs checked')

  await page.locator('[data-job="1014"]').click(); await page.locator('dialog[open]').waitFor(); await page.waitForTimeout(400); await shot('4-job'); await flat('job open')
  ok((await page.locator('dialog tr', { hasText: 'Circulator pump' }).innerText()).includes('none'), 'the job shows the pump is not on the invoice')
  await page.keyboard.press('Escape'); ok(await page.locator('dialog[open]').count() === 0, 'Escape closes the job')

  // A lost answer must not make two bills.
  await click('switch', 'Lose the next answer'); await page.waitForTimeout(300)
  await row('circulator pump never billed').getByRole('button', { name: 'Write the bill' }).click()
  await row('circulator pump never billed').getByText('Ready to send').waitFor({ timeout: 8000 })
  ok(/Sent 2 times\. .*has 1 new bill/.test(await page.locator('main').innerText()), 'answer lost: sent twice, one bill made')

  // Approve everything else.
  const waiting = page.locator('#found').getByRole('button', { name: /Write the bill|Get it ready/ })
  for (let left = await waiting.count(); left > 0; left = await waiting.count()) {
    const t = Date.now()
    await waiting.first().click()
    // Wait for this bill to be saved before the next click: a hosted site answers slower than this Mac.
    await page.waitForFunction((n) => [...document.querySelectorAll('#found button')].filter((b) => /Write the bill|Get it ready/.test(b.textContent)).length < n, left, { timeout: 20000 })
    console.log(`ok   ${name}: bill saved in ${Date.now() - t} ms`)
  }
  await says('No leaks left', 'every bill written, no leaks left'); await shot('5-fixed')
  await page.locator('#found').getByLabel('Which job was this bill for?').selectOption('1032')
  await click('button', 'Save job'); await says('You changed something', 'an answer marks the check as old')
  await click('button', 'Run the check again'); await says('No money is leaking', 'second check finds no missing money')
  ok(await page.locator('#found').getByText('A bill with no job').count() === 0, 'the answered question is gone')

  // Try to fool it, starting from the keyboard.
  await page.locator('[data-job="1001"]').focus(); await page.keyboard.press('Enter')
  await click('button', 'Leave zone valve off the invoice'); await page.getByText('Will it notice?').waitFor(); await shot('6-fool')
  await page.locator('dialog').getByRole('button', { name: 'Run the check again' }).click()
  await says('$174 of work', 'notices a valve left off by the visitor')
  ok(await page.getByText('it noticed.').count() === 1, 'says it noticed')

  await click('button', 'Start the week again'); await says('$412 pump', 'the week can start again')
  await click('link', 'What you’d get'); await says('Your tools, checked', 'the What you’d get page opens'); await flat('what you’d get'); await shot('7-get', true)
  const small = await page.evaluate(() => [...document.querySelectorAll('a,button')].filter((e) => e.getBoundingClientRect().height < 40).map((e) => e.textContent))
  ok(!small.length, `no tiny buttons ${small}`)
  ok(!noise.length, `clean console ${noise.join(' | ').slice(0, 300)}`)
  await context.close()
}

await Promise.all([walk('desk', 1280, 800), walk('phone', 375, 812)])
await browser.close()
console.log(failed ? `${failed} FAILED` : 'All good')
process.exit(failed ? 1 : 0)
