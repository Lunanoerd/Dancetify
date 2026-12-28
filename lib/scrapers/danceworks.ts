/**
 * Danceworks scraper
 *
 * Danceworks moved from Mindbody's old "branded web" widget (.bw-session) to the
 * Mindbody "go" widget, which embeds the week's classes as JSON in its HTML.
 * See ./mindbody-go.ts.
 *
 * Names follow "Class - Regular Teacher - LEVEL - £Price", e.g.
 * "Classical Ballet - Dmitri Gruzdev - BEG 2 - £13". The listed staff member is
 * often a cover, so the regular teacher from the name is preferred.
 */
import type { DanceClass } from '@/lib/types'
import { bookableClasses, fetchMindbodySessions, mapLevel } from './mindbody-go'
import { guessGenre } from './utils'

const STUDIO_NAME = 'Danceworks'
const STUDIO_WEBSITE = 'https://www.danceworks.com'
const TIMETABLE_URL = 'https://www.danceworks.com/london/classes/timetable/'
const WIDGET_ID = '23280703cf'
const LOCATION = '16 Balderton St, London W1K 6TN'

export async function scrape(): Promise<Omit<DanceClass, 'id' | 'lastScraped'>[]> {
  const sessions = bookableClasses(await fetchMindbodySessions(WIDGET_ID))

  return sessions.map(s => {
    const { className, teacher, levelCode, price } = parseName(s.name)
    return {
      studioName: STUDIO_NAME,
      studioWebsite: STUDIO_WEBSITE,
      bookingUrl: TIMETABLE_URL,
      className,
      instructor: teacher || s.staff || 'TBC',
      genre: guessGenre(className),
      level: mapLevel(s.levelName || levelCode, className),
      dayOfWeek: s.dayOfWeek,
      classDate: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      location: LOCATION,
      price,
      notes: null,
    }
  })
}

/** "Bhangra Beats - Absolute Bollywood - ALL- £14" → class, teacher, level code, price */
export function parseName(name: string): { className: string; teacher: string; levelCode: string; price: string | null } {
  const priceMatch = name.match(/£\s*(\d+(?:\.\d{2})?)/)
  const price = priceMatch ? `£${priceMatch[1]}` : null
  const rest = name.replace(/£\s*\d+(?:\.\d{2})?/, '').replace(/[\s-]+$/, '').trim()

  const parts = splitOutsideParens(rest)
  // A level code is a short all-caps token like "BEG", "INT/ADV", "BEG 2"
  const isLevel = (p: string) => /^[A-Z]{2,}(?:[/ ][A-Z0-9]+)*$/.test(p) && p.length <= 10
  const levelCode = parts.slice(1).find(isLevel) ?? ''
  const others = parts.slice(1).filter(p => !isLevel(p))

  return { className: parts[0] || name, teacher: others[0] ?? '', levelCode, price }
}

/** Split on " - " but not inside parentheses: "Baby Ballet (18 months - 3 years) - Jo" */
function splitOutsideParens(s: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && c === '-' && /\s/.test(s[i - 1] ?? '') && /\s/.test(s[i + 1] ?? '')) {
      parts.push(current)
      current = ''
      continue
    }
    current += c
  }
  parts.push(current)
  return parts.map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
}
