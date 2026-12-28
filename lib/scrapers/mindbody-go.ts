/**
 * Shared loader for Mindbody's "go" schedule widget
 * (https://go.mindbodyonline.com/book/widgets/schedules/view/{widgetId}/schedule).
 *
 * The widget is a server-rendered Next.js page: the next ~7 days of class
 * instances are embedded in the HTML as React Server Component payloads
 * (`self.__next_f.push([1, "..."])`). Each instance is a JSON object starting
 * with `{"id":"cinst_…"` that carries name, staff, level, room, cancellation
 * flag and UTC start/end times. Reading that data is far sturdier than parsing
 * the rendered DOM, and needs no browser.
 *
 * Used by Pineapple, Danceworks and Playground.
 */
import type { Level } from '@/lib/types'
import { DAY_MAP, guessLevel } from './utils'

export interface MindbodySession {
  id: string
  name: string            // raw class name, studios often embed teacher/level/price in it
  staff: string           // first listed teacher, '' if none
  isSubstitute: boolean   // staff is covering for the regular teacher
  levelName: string       // Mindbody level label, e.g. "Beg/Int", "Advanced/Prof"
  room: string
  type: string            // "Class" for drop-ins; "Enrollment" for multi-week courses
  cancelled: boolean
  date: string            // London date, "2026-12-29"
  dayOfWeek: number       // London weekday, 0=Sun … 6=Sat
  startTime: string       // London time, "09:15"
  endTime: string         // London time, "10:30"
}

interface RawInstance {
  id: string
  name?: string
  startDateTime?: string
  endDateTime?: string
  cancelled?: boolean
  type?: string
  roomName?: string | null
  staff?: Array<{ displayLabel?: string | null }> | null
  classInfo?: { levelName?: string | null; isSubstitute?: boolean | null } | null
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

export function widgetUrl(widgetId: string): string {
  return `https://go.mindbodyonline.com/book/widgets/schedules/view/${widgetId}/schedule`
}

/** Fetch and parse every class instance currently listed by a widget, sorted by start time. */
export async function fetchMindbodySessions(widgetId: string): Promise<MindbodySession[]> {
  const html = await loadWidgetHtml(widgetUrl(widgetId))
  return parseWidgetHtml(html)
}

async function loadWidgetHtml(url: string): Promise<string> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, 'accept-language': 'en-GB,en;q=0.9' } })
    if (res.ok) {
      const html = await res.text()
      if (html.includes('"cinst_') || html.includes('\\"cinst_')) return html
    }
  } catch {
    // fall through to the browser
  }

  // The widget sits behind Cloudflare. If a plain request is challenged (more
  // likely from datacenter IPs such as GitHub Actions), load it in Chromium.
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ userAgent: USER_AGENT })
    await page.goto(url, { waitUntil: 'load', timeout: 45000 })
    await page.waitForTimeout(3000)
    return await page.content()
  } finally {
    await browser.close()
  }
}

export function parseWidgetHtml(html: string): MindbodySession[] {
  // Reassemble the RSC payload from its string chunks
  let payload = ''
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    payload += JSON.parse(m[1]) as string
  }

  const byId = new Map<string, MindbodySession>()
  for (const m of payload.matchAll(/\{"id":"cinst_/g)) {
    const json = objectAt(payload, m.index)
    if (!json) continue
    let raw: RawInstance
    try { raw = JSON.parse(json) } catch { continue }
    if (byId.has(raw.id) || !raw.startDateTime || !raw.endDateTime) continue

    const start = toLondon(raw.startDateTime)
    const end = toLondon(raw.endDateTime)
    byId.set(raw.id, {
      id: raw.id,
      name: clean(raw.name ?? ''),
      staff: clean(raw.staff?.[0]?.displayLabel ?? ''),
      isSubstitute: !!raw.classInfo?.isSubstitute,
      levelName: clean(raw.classInfo?.levelName ?? ''),
      room: clean(raw.roomName ?? ''),
      type: raw.type ?? 'Class',
      cancelled: !!raw.cancelled,
      date: start.date,
      dayOfWeek: start.dayOfWeek,
      startTime: start.time,
      endTime: end.time,
    })
  }

  return [...byId.values()].sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
}

/**
 * Collapse dated sessions into a recurring weekly timetable: one entry per
 * class/weekday/time/room, keeping the soonest occurrence. Skips cancelled
 * sessions and multi-week courses.
 */
export function toWeeklyTimetable(sessions: MindbodySession[]): MindbodySession[] {
  const seen = new Set<string>()
  return sessions.filter(s => {
    if (s.cancelled || s.type !== 'Class') return false
    const key = `${s.name}|${s.dayOfWeek}|${s.startTime}|${s.room}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Map a Mindbody level label ("Beg/Int", "Advanced/Prof", "Gen", "All Levels"…)
 * to the app's levels, falling back to keywords in the class name.
 */
export function mapLevel(levelName: string, className: string): Level {
  const l = levelName.toLowerCase()
  if (/pro/.test(l)) return 'ADV/PRO'
  if (/adv/.test(l)) return 'INT/ADV'
  if (/beg|elem|imp|int/.test(l)) return 'BEG/INT'
  if (/gen|all|open/.test(l)) return 'All levels'
  return guessLevel(className)
}

/** Return the balanced JSON object that starts at `start`, respecting strings. */
function objectAt(s: string, start: number): string | null {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < s.length; i++) {
    const c = s[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return s.slice(start, i + 1)
  }
  return null
}

const londonFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  weekday: 'short',
})

/** "2026-12-29T09:15:00.0000000Z" (UTC) → London date, weekday and HH:mm */
function toLondon(iso: string): { date: string; dayOfWeek: number; time: string } {
  const d = new Date(iso.replace(/\.\d+Z$/, 'Z'))
  const p = Object.fromEntries(londonFormat.formatToParts(d).map(x => [x.type, x.value]))
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    dayOfWeek: DAY_MAP[p.weekday.toLowerCase()],
    time: `${p.hour}:${p.minute}`,
  }
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\s+\.$/, '').trim()
}
