/**
 * Pineapple Dance Studios scraper
 *
 * Pineapple moved from Mindbody's old "branded web" widget (.bw-session) to the
 * Mindbody "go" widget, which embeds the week's classes as JSON in its HTML.
 * See ./mindbody-go.ts.
 *
 * Names embed price and the regular teacher: "Ballet (Int) £13 Denzil".
 * The listed staff member may be a cover; then the teacher from the name is kept.
 *
 * Booking URLs: the go widget has no public per-class deep link (booking opens
 * an auth-gated Mindbody sign-in), so classes link to the timetable page.
 */
import type { DanceClass } from '@/lib/types'
import { bookableClasses, fetchMindbodySessions, mapLevel } from './mindbody-go'
import { guessGenre } from './utils'

const STUDIO_NAME = 'Pineapple Dance Studios'
const STUDIO_WEBSITE = 'https://www.pineapple.uk.com'
const TIMETABLE_URL = 'https://www.pineapple.uk.com/pages/dance-classes-for-adults-at-pineapple-dance-studios'
const WIDGET_ID = '4a348745cf'
const LOCATION = '7 Langley St, Covent Garden, London WC2H 9JA'

export async function scrape(): Promise<Omit<DanceClass, 'id' | 'lastScraped'>[]> {
  const sessions = bookableClasses(await fetchMindbodySessions(WIDGET_ID))

  return sessions.map(s => {
    const { className, teacherFromName, price } = parseName(s.name)
    const isCover = s.isSubstitute || /\(cover\)/i.test(s.staff)
    const instructor = (isCover ? teacherFromName : s.staff) || teacherFromName || s.staff || 'TBC'

    return {
      studioName: STUDIO_NAME,
      studioWebsite: STUDIO_WEBSITE,
      bookingUrl: TIMETABLE_URL,
      className: toTitleCase(className),
      instructor: instructor.replace(/\s*\(cover\)\s*/i, '').trim() || 'TBC',
      genre: guessGenre(className),
      level: mapLevel(s.levelName, className),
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

/** "Theatre Tap (Adv Beg/Int) £13 Mike Denman" → class, teacher, price */
export function parseName(name: string): { className: string; teacherFromName: string; price: string | null } {
  const m = name.match(/^(.*?)\s*£\s*(\d+(?:\.\d{2})?)\s*(.*)$/)
  if (!m) return { className: name, teacherFromName: '', price: null }
  return { className: m[1].trim() || name, teacherFromName: m[3].trim(), price: `£${m[2]}` }
}

function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}
