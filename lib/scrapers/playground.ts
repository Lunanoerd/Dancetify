/**
 * Playground London scraper
 *
 * Reads the Mindbody "go" widget's embedded class data (see ./mindbody-go.ts)
 * instead of parsing the rendered rows, which broke when the widget's text
 * layout changed. Teachers rotate weekly; the soonest session's teacher is kept.
 *
 * Booking URLs: the widget uses JS-modal booking with no per-class link, so
 * classes link to the Playground schedule page.
 */
import type { DanceClass } from '@/lib/types'
import { fetchMindbodySessions, mapLevel, toWeeklyTimetable } from './mindbody-go'
import { guessGenre } from './utils'

const STUDIO_NAME = 'Playground London'
const STUDIO_WEBSITE = 'https://playgroundlondon.dance'
const BOOKING_URL = 'https://playgroundlondon.dance/schedule'
const WIDGET_ID = '1c4758799ec'

export async function scrape(): Promise<Omit<DanceClass, 'id' | 'lastScraped'>[]> {
  const sessions = toWeeklyTimetable(await fetchMindbodySessions(WIDGET_ID))

  return sessions.map(s => ({
    studioName: STUDIO_NAME,
    studioWebsite: STUDIO_WEBSITE,
    bookingUrl: BOOKING_URL,
    className: s.name,
    instructor: s.staff || 'TBC',
    genre: guessGenre(s.name),
    level: mapLevel(s.levelName, s.name),
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    location: '8 Manningtree Street, London E1 1LG',
    price: '£14',
    notes: null,
  }))
}
