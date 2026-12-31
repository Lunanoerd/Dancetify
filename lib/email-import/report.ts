// Builds the email Wrapped report from classes found in the user's inbox.
// Standalone: it uses only these classes, never the user's Dancetify log,
// and runs entirely in the browser.

import type { ImportedClass } from './parse'

export interface Ranked { name: string; count: number }

export interface EmailReport {
  topGenres: Ranked[]       // up to 3, most classes first
  topInstructors: Ranked[]  // up to 3
  topStudios: Ranked[]      // up to 3
  total: number
  totalHours: number
  studios: number
  teachers: number
  topGenre: string
  topStudio: string
  topInstructor: string
  topInstructorCount: number
  genreCounts: Record<string, number>
  studioCounts: Record<string, number>
  monthCounts: Record<string, number> // "YYYY-MM" → classes, every month from first to last class
  busiestMonth: string | null         // "YYYY-MM"
  firstDate: string | null            // "YYYY-MM-DD"
  lastDate: string | null
}

/** Class length in hours; 1h when the email didn't give both times (same rule as the Progress page). */
export function classHours(c: Pick<ImportedClass, 'startTime' | 'endTime'>): number {
  if (!c.startTime || !c.endTime) return 1
  const [sh, sm] = c.startTime.split(':').map(Number)
  const [eh, em] = c.endTime.split(':').map(Number)
  const start = sh * 60 + (sm || 0)
  let end = eh * 60 + (em || 0)
  if (end < start) end += 24 * 60
  const hours = (end - start) / 60
  return Number.isFinite(hours) && hours > 0 ? hours : 1
}

function countBy<T>(items: T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const i of items) {
    const k = key(i)
    if (k) out[k] = (out[k] ?? 0) + 1
  }
  return out
}

function ranked(counts: Record<string, number>): [string, number][] {
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

function top(counts: Record<string, number>): [string, number] {
  return ranked(counts)[0] ?? ['—', 0]
}

function top3(counts: Record<string, number>): Ranked[] {
  return ranked(counts).filter(([, n]) => n > 0).slice(0, 3).map(([name, count]) => ({ name, count }))
}

/** Short genre names, as on the timetable: "Jazz Funk/Commercial" → "Commercial". */
export const GENRE_SHORT: Record<string, string> = {
  'Hip-hop/Street': 'Hip-hop',
  'Ballet': 'Ballet',
  'Contemporary': 'Contemporary',
  'Ballet/Contemporary': 'Ballet',
  'K-pop': 'K-pop',
  'Jazz Funk/Commercial': 'Commercial',
  'Jazz/Musical Theatre': 'Jazz / MT',
  'Heels': 'Heels',
  'Afro': 'Afro',
  'Latin/Salsa/Reggaeton': 'Latin',
  'Other': 'Other',
}

function monthsBetween(first: string, last: string): string[] {
  const out: string[] = []
  let [y, m] = first.slice(0, 7).split('-').map(Number)
  const [ly, lm] = last.slice(0, 7).split('-').map(Number)
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) { m = 1; y++ }
  }
  return out
}

export function buildReport(classes: ImportedClass[]): EmailReport {
  const dates = classes.map(c => c.classDate).sort()
  const firstDate = dates[0] ?? null
  const lastDate = dates[dates.length - 1] ?? null

  const genreCounts = countBy(classes, c => c.genre)
  const studioCounts = countBy(classes, c => c.studioName)
  const instructorCounts = countBy(classes, c => c.instructor.trim())

  const monthCounts: Record<string, number> = {}
  if (firstDate && lastDate) for (const m of monthsBetween(firstDate, lastDate)) monthCounts[m] = 0
  for (const c of classes) monthCounts[c.classDate.slice(0, 7)] = (monthCounts[c.classDate.slice(0, 7)] ?? 0) + 1
  const [busiest, busiestCount] = top(monthCounts)

  const [topInstructor, topInstructorCount] = top(instructorCounts)
  const totalHours = classes.reduce((sum, c) => sum + classHours(c), 0)

  return {
    topGenres: top3(genreCounts),
    topInstructors: top3(instructorCounts),
    topStudios: top3(studioCounts),
    total: classes.length,
    totalHours: Math.round(totalHours * 10) / 10,
    studios: Object.keys(studioCounts).length,
    teachers: Object.keys(instructorCounts).length,
    topGenre: top(genreCounts)[0],
    topStudio: top(studioCounts)[0],
    topInstructor,
    topInstructorCount,
    genreCounts,
    studioCounts,
    monthCounts,
    busiestMonth: busiestCount > 0 ? busiest : null,
    firstDate,
    lastDate,
  }
}
