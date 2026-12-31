'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="wrap py-24">
      <h1 className="shout text-4xl">This page didn’t load</h1>
      <button className="btn btn-main mt-6" onClick={reset}>Try again</button>
    </main>
  )
}
