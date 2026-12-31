import { cookies } from 'next/headers'
import { z } from 'zod'
import { act, Action, deskExists, newDesk } from '@/lib/desk'

export async function POST(request: Request) {
  // Only this site's own pages may use a visitor's desk.
  const origin = request.headers.get('origin')
  if (origin && new URL(origin).host !== request.headers.get('host')) return new Response(null, { status: 403 })
  const body = Action.safeParse(await request.json().catch(() => null))
  if (!body.success) return Response.json({ error: 'That isn’t something this page can do.' }, { status: 400 })
  try {
    const jar = await cookies()
    let desk = z.uuid().safeParse(jar.get('desk')?.value).data
    if (!desk || !(await deskExists(desk))) {
      desk = await newDesk()
      jar.set('desk', desk, { httpOnly: true, sameSite: 'lax', secure: process.env.VERCEL === '1', path: '/', maxAge: 3 * 24 * 3600 })
    }
    return Response.json(await act(desk, body.data))
  } catch (e) {
    console.error(e)
    return Response.json({ error: 'The database didn’t answer. Try again in a moment.' }, { status: 503 })
  }
}
