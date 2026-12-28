/**
 * Ventures Studio (Bookwhen)
 * DOM: tr.clickable rows — first row in a day group has "D Day HH:mmpm [TITLE]",
 * subsequent rows that day have "HH:mmpm [TITLE]"
 */
import { chromium } from 'playwright'
import type { DanceClass, Genre, Level } from '@/lib/types'
import { guessGenre, guessLevel, normalizeTime } from './utils'

const STUDIO_NAME = 'Ventures Studio'
const STUDIO_WEBSITE = 'https://bookwhen.com/ventures-studio'
const TIMETABLE_URL = 'https://bookwhen.com/ventures-studio'

const DAY_NAME_MAP: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
}

export async function scrape(): Promise<Omit<DanceClass, 'id' | 'lastScraped'>[]> {
  const browser = await chromium.launch()
  const page = await browser.newPage()

  try {
    await page.goto(TIMETABLE_URL, { waitUntil: 'load', timeout: 45000 })
    await page.waitForTimeout(4000)

    // Bookwhen says "No events" when nothing is scheduled (e.g. holiday closures).
    // That is a real empty timetable, not a broken scraper.
    const hasEvents = await page.locator('tr.clickable').count()
    if (hasEvents === 0 && await page.getByText(/^\s*No events\s*$/i).count() > 0) {
      await browser.close()
      return []
    }

    await page.waitForSelector('tr.clickable', { timeout: 15000 })

    const raw = await page.evaluate(() => {
      const results: Array<{
        title: string
        timeRaw: string
        dayName: string
        classDate: string   // "YYYY-MM-DD" parsed from data-event
        link: string
      }> = []

      let currentDay = ''

      document.querySelectorAll('tr').forEach(row => {
        const text = row.textContent?.trim().replace(/\s+/g, ' ') || ''
        if (!text) return

        // Detect day header rows (e.g. "3 Fri", "4 Sat")
        const dayHeaderMatch = text.match(/^\d{1,2}\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i)
        if (dayHeaderMatch) {
          currentDay = dayHeaderMatch[1]
        }

        if (!row.classList.contains('clickable')) return

        // Format: "D Day HH:mmpm BST TITLE" or "HH:mmpm GMT TITLE"
        // Strip "In basket" suffix
        const clean = text.replace(/In basket\s*$/i, '').trim()

        // Extract time — "5:30pm BST" in summer, "7pm GMT" in winter
        const timeMatch = clean.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))\s*(?:BST|GMT)/i)
        const timeRaw = timeMatch?.[1] || ''

        // Title is everything after the time and timezone
        const titleStart = clean.indexOf(timeMatch?.[0] || '') + (timeMatch?.[0]?.length || 0)
        const title = clean.slice(titleStart).trim()

        // Bookwhen event URLs: bookwhen.com/ventures-studio#focus={data-event}
        // data-event format: "ev-xxxxx-20260414190000" — last 14 chars = YYYYMMDDHHmmss
        const eventId = row.getAttribute('data-event') || ''
        const link = eventId
          ? `https://bookwhen.com/ventures-studio#focus=${eventId}`
          : 'https://bookwhen.com/ventures-studio'

        // Parse classDate from eventId: "ev-xxxxx-20260414190000" → "2026-04-14"
        let classDate = ''
        const dateMatch = eventId.match(/-(\d{8})\d{6}$/)
        if (dateMatch) {
          const d = dateMatch[1]
          classDate = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`
        }

        if (title && timeRaw) {
          results.push({ title, timeRaw, dayName: currentDay, classDate, link })
        }
      })

      return results
    })

    await browser.close()

    return raw.map(r => {
      // Prefer classDate (from event ID) over currentDay header tracking — more reliable
      const dayOfWeek = r.classDate
        ? new Date(r.classDate + 'T12:00:00Z').getDay()
        : (DAY_NAME_MAP[r.dayName.toLowerCase()] ?? 1)
      const startTime = normalizeTime(r.timeRaw)

      // Estimate end time +1.5h
      const [h, m] = startTime.split(':').map(Number)
      const endMins = h * 60 + m + 90
      const endTime = `${String(Math.floor(endMins / 60) % 24).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`

      return {
        studioName: STUDIO_NAME,
        studioWebsite: STUDIO_WEBSITE,
        bookingUrl: r.link,
        className: r.title,
        instructor: extractInstructor(r.title),
        genre: guessGenre(r.title) as Genre,
        level: guessLevel(r.title) as Level,
        dayOfWeek,
        classDate: r.classDate || null,
        startTime,
        endTime,
        location: '13 Miles Street, London, SW8 1RZ',
        notes: null,
        price: '£12',
      }
    })
  } catch (err) {
    await browser.close()
    throw err
  }
}

/** Ventures titles often look like "INSTRUCTOR CHOREOGRAPHY - ARTIST 'SONG' [LEVEL]" */
function extractInstructor(title: string): string {
  // Try "INSTRUCTOR - ..." or "INSTRUCTOR CHOREOGRAPHY"
  const match = title.match(/^([A-Z][A-Z\s&]+?)(?:\s+CHOREOGRAPHY|\s+-|\s+\[)/i)
  if (match) return toTitleCase(match[1].trim())
  return 'TBC'
}

function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}
