import { cookies } from 'next/headers'
import { z } from 'zod'
import { Check } from '@/components/check'
import { deskExists, FRESH, getState } from '@/lib/desk'

export default async function Page() {
  const id = z.uuid().safeParse((await cookies()).get('desk')?.value).data
  let state = FRESH
  try {
    if (id && (await deskExists(id))) state = await getState(id)
  } catch (e) {
    console.error(e) // the week still shows, and pressing the button explains the problem
  }
  return <Check first={state} />
}
