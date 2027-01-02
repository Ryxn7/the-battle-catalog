import { supabase } from './supabase'
import { TABS } from './tabs'

/**
 * Tells the project owner when the site breaks for a signed-in player. What is
 * sent is the error, the tab, the browser and the site's version, and nothing
 * about who it was. Migration 0008 holds the other half, and its limits.
 *
 * Only for signed-in players: the demo never contacts the database, and letting
 * strangers write to it would invite floods. Reporting must never make things
 * worse, so every failure in here is silent.
 */
export type ErrorKind = 'crash' | 'script' | 'page' | 'save' | 'load'

const MOST_PER_VISIT = 5
const sent = new Set<string>()

/** Takes out anything that could say who the player is or sign in as them. */
export function withoutPersonalInfo(text: string): string {
  return text
    .replaceAll(window.location.origin, '')
    // Signing in puts tokens after the # or ? of the address.
    .replace(/((?:https?:\/\/|\/)[^\s?#)]*)[?#][^\s)]*/g, '$1')
    .replace(/[^\s@"'(<]+@[^\s@"')>]+\.[a-z]{2,}/gi, '[email]')
    // Tokens and account ids. A digit, so long names in the code are kept.
    .replace(/(?=[\w-]*\d)[\w-]{32,}(\.[\w-]+)*/g, '[id]')
    // These quote the data itself.
    .replace(/["“][\s\S]*["”](?= is not valid JSON)/, '"…"')
    .replace(/(invalid input syntax[^:]*|out of range[^:]*): [\s\S]*/, '$1')
    .replace(/value "[\s\S]*" is out of range/, 'value is out of range')
}

/** The lines saying where in the code it happened, without the message on top. */
function frames(error: unknown): string[] {
  const stack = error instanceof Error ? (error.stack ?? '') : ''
  return stack.split('\n').filter((line) => /:\d+:\d+\)?$/.test(line)).slice(0, 12)
}

/** "Safari 18 on iPhone": enough to try the same thing, too little to tell people apart. */
export function browserName(ua: string): string {
  const system =
    /iPhone|iPad|Android|Windows|CrOS|Macintosh|Linux(?!; (?:U; )?Android)/.exec(ua)?.[0].replace('Macintosh', 'Mac') ?? 'unknown'
  const names: [RegExp, string][] = [
    [/\bEdg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
    [/\bOPR\/(\d+)/, 'Opera'],
    [/\bSamsungBrowser\/(\d+)/, 'Samsung Internet'],
    [/\b(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
    [/\b(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
    [/\bVersion\/(\d+).*Safari/, 'Safari'],
  ]
  for (const [pattern, name] of names) {
    const found = pattern.exec(ua)
    if (found) return `${name} ${found[1]} on ${system}`
  }
  return `Unknown on ${system}`
}

function currentPage(): string {
  const { pathname } = window.location
  return TABS.some((tab) => tab.path === pathname) ? pathname : 'other'
}

const siteVersion = () => document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? 'unknown'

export async function reportError(kind: ErrorKind, error: unknown): Promise<void> {
  try {
    const { name, message, code } = (error ?? {}) as { name?: string; message?: string; code?: string }
    const what = withoutPersonalInfo(
      `${code ?? name ?? 'Error'}: ${message ?? (typeof error === 'string' ? error : 'no message')}`,
    )
    const page = currentPage()
    const key = `${kind} ${page} ${what}`
    if (!supabase || sent.has(key) || sent.size >= MOST_PER_VISIT) return
    sent.add(key)
    const { data } = await supabase.auth.getSession()
    if (!data.session) return
    // Until migration 0008 is run this answers with an error, which is ignored.
    await supabase.rpc('report_error', {
      p_kind: kind,
      p_message: what,
      p_page: page,
      p_stack: withoutPersonalInfo(frames(error).join('\n')),
      p_browser: browserName(navigator.userAgent),
      p_version: siteVersion(),
    })
  } catch {
    /* see above */
  }
}

/** Sends what a player wrote, as written. False when it was not kept. */
export async function sendPlayerReport(message: string): Promise<boolean> {
  try {
    // Until migration 0009 is run this answers with an error, so with false.
    const { data } = await supabase!.rpc('send_player_report', {
      p_message: message,
      p_page: currentPage(),
      p_browser: browserName(navigator.userAgent),
      p_version: siteVersion(),
    })
    return data === true
  } catch {
    return false
  }
}

/**
 * Reports a request the database refused. Without a code the answer never came
 * (offline, say), and PGRST3xx is a sign-in that ran out: neither is a fault.
 */
export function reportRefusal(kind: 'save' | 'load', error: { message: string; code?: string }): void {
  if (error.code && !error.code.startsWith('PGRST3')) void reportError(kind, error)
}

/** A dropped connection, as Chrome, Safari and Firefox word it, or a request we stopped. */
const isConnection = (error: Error) =>
  error.name === 'AbortError' || /^(Failed to fetch|Load failed|NetworkError|The network connection)/.test(error.message)

/** Errors nothing caught. Browser extensions cause them too, so one has to come from our code. */
function onUncaught(error: unknown): void {
  if (!(error instanceof Error) || isConnection(error)) return
  if (frames(error).some((line) => line.includes(`${window.location.origin}/assets/`))) void reportError('script', error)
}

export function watchForErrors(): () => void {
  const onError = (e: ErrorEvent) => onUncaught(e.error)
  const onRejection = (e: PromiseRejectionEvent) => onUncaught(e.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
