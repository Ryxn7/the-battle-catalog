/**
 * Rows that index.html already asked for while this code was downloading (see
 * scripts/startup-plugin.ts). Each answer is used once, by the same request from
 * the same sign-in. Anything else goes to the server as usual.
 */
interface Early {
  token: string
  at: number
  rows: Record<string, Promise<Response | null>>
}

declare global {
  interface Window {
    __early?: Early
  }
}

/** Older than this, another device may have changed the rows since. */
const MAX_AGE = 15_000

export const fetchWithEarlyRows: typeof fetch = async (input, init) => {
  const early = window.__early
  if (!early) return fetch(input, init)
  const method = init?.method ?? 'GET'
  // After an edit an early answer would be out of date.
  if (method !== 'GET' && method !== 'HEAD') {
    delete window.__early
    return fetch(input, init)
  }
  const address = String(input)
  const answer = early.rows[address]
  if (!answer) return fetch(input, init)
  delete early.rows[address]
  const sameSignIn = new Headers(init?.headers).get('authorization') === `Bearer ${early.token}`
  if (!sameSignIn || Date.now() - early.at > MAX_AGE) return fetch(input, init)
  const response = await answer
  return response?.ok ? response : fetch(input, init)
}
