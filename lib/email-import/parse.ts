// Parses dance class booking confirmation emails into class records.
// Runs in the browser: raw email content never leaves the user's device.
// Only the parsed fields below are sent to Dancetify when the user saves.

import type { Genre } from '@/lib/types'

export interface RawEmail {
  id: string
  from: string      // "Pineapple Dance Studios <noreply@pineapple.uk.com>"
  subject: string
  date: string      // RFC 2822 or ISO date of the email itself
  text: string      // plain-text body (HTML already stripped)
}

export interface ImportedClass {
  emailId: string
  studioName: string
  className: string
  instructor: string
  genre: Genre
  classDate: string        // "YYYY-MM-DD"
  startTime: string | null // "18:00"
  endTime: string | null   // "19:30"
}

// Studios Dancetify lists, matched by name or email domain.
const KNOWN_STUDIOS: { name: string; patterns: RegExp[] }[] = [
  { name: 'Pineapple Dance Studios', patterns: [/pineapple/i] },
  { name: 'Playground London',       patterns: [/playground\s*(london|ldn)?/i, /playgroundlondon/i] },
  { name: 'The Manor LDN',           patterns: [/\bmanor\s*ldn/i, /the\s*manor/i, /themanorldn/i, /\bmvmt\s*ldn/i] },
  { name: 'Base Dance Studios',      patterns: [/base\s*dance/i, /basedancestudios/i] },
  { name: 'Ventures Studio',         patterns: [/ventures\s*studio/i, /venturesstudio/i] },
  { name: 'XY Studio',               patterns: [/\bxy\s*studio/i, /xystudio/i] },
  { name: 'Danceworks',              patterns: [/danceworks/i] },
  // Not on the Dancetify timetable yet, but common in users' inboxes
  { name: 'Dancetalk',               patterns: [/dance\s*talk/i] },
  { name: 'Studio 68',               patterns: [/studio\s*68/i] },
]

// Studio names used in the mailbox search (rule of thumb from studio owners' emails).
export const STUDIO_SEARCH_TERMS = [
  'manor', 'mvmt', 'playground', 'pineapple', 'dancetalk', 'studio 68',
  'base dance', 'ventures studio', 'xy studio', 'danceworks',
]

// Booking platforms London studios use. Used to build the mailbox search.
export const BOOKING_SENDERS = [
  'bookwhen.com', 'mindbodyonline.com', 'mindbody.io', 'bsport.io', 'momence.com',
  'glofox.com', 'teamup.com', 'fitogram.pro', 'eversports.com', 'classpass.com',
  'pineapple.uk.com', 'playgroundlondon.dance', 'themanorldn.com',
  'basedancestudios.com', 'xystudiolondon.com', 'danceworks.com', 'lemonbar.uk',
]

export const SEARCH_KEYWORDS = [
  'booking confirmed', 'booking confirmation', 'your booking', 'you\'re booked',
  'you are booked', 'reservation confirmed', 'class confirmation', 'see you in class',
]

const GENRE_KEYWORDS: [Genre, RegExp][] = [
  ['Heels',                 /\bheels?\b|stiletto/i],
  ['K-pop',                 /k-?pop/i],
  ['Afro',                  /\bafro|amapiano|dancehall|azonto/i],
  ['Latin/Salsa/Reggaeton', /salsa|bachata|reggaeton|latin|kizomba|tango|zouk/i],
  ['Jazz Funk/Commercial',  /jazz\s*-?\s*funk|commercial|choreo(graphy)?\b/i],
  ['Jazz/Musical Theatre',  /musical\s*theatre|\bjazz\b|tap\b|broadway/i],
  ['Ballet/Contemporary',   /ballet|contemporary|lyrical|barre|pointe/i],
  ['Hip-hop/Street',        /hip\s*-?\s*hop|street|breaking|popping|locking|krump|house|waacking|vogue|dancehall/i],
]

const CONFIRM_RE = /(booking|reservation|class|spot|place)\s+(is\s+)?(confirmed|confirmation|booked|reserved)|you('| a)re (booked|in)|thanks? for (your )?booking|booking (receipt|details)|order confirmation|see you (in|at) (class|the studio)/i
const NEGATIVE_RE = /cancel+ed|cancel+ation|refund|waitlist|wait list|has been removed|reminder to book|newsletter|unsubscribe from (our )?offers|% off|sale\b/i

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}

function pad(n: number) { return String(n).padStart(2, '0') }

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Finds the class date in the email text. Falls back to null. */
export function findClassDate(text: string, emailDate: Date): string | null {
  const year = emailDate.getFullYear()
  const candidates: string[] = []

  // "Monday 3 March 2026", "3rd Mar 2026", "3 March"
  const dmy = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s*(\d{4})?/gi
  // "March 3, 2026", "Mar 3rd"
  const mdy = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?/gi
  // "2026-03-03"
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/g
  // "03/03/2026" (UK day-first)
  const slash = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g

  for (const m of text.matchAll(dmy)) {
    const d = isoDate(m[3] ? +m[3] : year, MONTHS[m[2].toLowerCase()], +m[1])
    if (d) candidates.push(d)
  }
  for (const m of text.matchAll(mdy)) {
    const d = isoDate(m[3] ? +m[3] : year, MONTHS[m[1].toLowerCase()], +m[2])
    if (d) candidates.push(d)
  }
  for (const m of text.matchAll(iso)) {
    const d = isoDate(+m[1], +m[2], +m[3])
    if (d) candidates.push(d)
  }
  for (const m of text.matchAll(slash)) {
    const d = isoDate(+m[3], +m[2], +m[1])
    if (d) candidates.push(d)
  }

  // A booking is for a class on/after the email was sent (allow 1 day of slack,
  // and up to 6 months ahead). Pick the first date in that window.
  const from = new Date(emailDate); from.setDate(from.getDate() - 1)
  const to = new Date(emailDate); to.setMonth(to.getMonth() + 6)
  const fromStr = from.toISOString().slice(0, 10)
  const toStr = to.toISOString().slice(0, 10)
  return candidates.find(d => d >= fromStr && d <= toStr) ?? null
}

function to24h(h: number, m: number, ampm?: string): string | null {
  if (ampm) {
    const pm = ampm.toLowerCase().startsWith('p')
    if (h === 12) h = pm ? 12 : 0
    else if (pm) h += 12
  }
  if (h > 23 || m > 59) return null
  return `${pad(h)}:${pad(m)}`
}

/** Finds "18:00 - 19:30", "6pm-7:30pm", "6:00 PM to 7:30 PM", or a single start time. */
export function findTimes(text: string): { start: string | null; end: string | null } {
  const range = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/gi
  for (const m of text.matchAll(range)) {
    // Require a colon or am/pm so "3 - 4" in other contexts doesn't match
    if (!m[2] && !m[3] && !m[5] && !m[6]) continue
    const endAmPm = m[6]
    const startAmPm = m[3] ?? endAmPm
    const start = to24h(+m[1], m[2] ? +m[2] : 0, startAmPm)
    const end = to24h(+m[4], m[5] ? +m[5] : 0, endAmPm)
    if (start && end) return { start, end }
  }
  const single = /\b(?:at|time:?|starts?:?)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i.exec(text)
  if (single && (single[2] || single[3])) {
    return { start: to24h(+single[1], single[2] ? +single[2] : 0, single[3]), end: null }
  }
  return { start: null, end: null }
}

function findStudio(email: RawEmail): string | null {
  const haystack = `${email.from}\n${email.subject}\n${email.text.slice(0, 3000)}`
  for (const s of KNOWN_STUDIOS) {
    if (s.patterns.some(p => p.test(haystack))) return s.name
  }
  // Unknown studio: use the sender's display name if it's not a generic platform
  const display = email.from.replace(/<.*>/, '').replace(/"/g, '').trim()
  if (display && !/no-?reply|bookwhen|mindbody|bsport|momence|glofox|team\s*up|classpass|eversports/i.test(display)) {
    return display.slice(0, 60)
  }
  const studioLine = /(?:studio|venue|location)\s*:\s*([^\n]{3,60})/i.exec(email.text)
  return studioLine ? studioLine[1].trim() : null
}

function findLabelled(text: string, labels: string): string | null {
  const re = new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*:\\s*([^\\n]{2,80})`, 'i')
  const m = re.exec(text)
  return m ? m[1].trim() : null
}

function findInstructor(text: string, subject: string): string {
  const labelled = findLabelled(text, 'instructor|teacher|tutor|choreographer|taught by|coach')
  if (labelled) return labelled.replace(/\s{2,}.*/, '')
  const withName = /\bwith\s+(\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+){0,2})/u.exec(`${subject}\n${text}`)
  return withName ? withName[1] : ''
}

function findClassName(text: string, subject: string, studio: string): string {
  // "You're booked in for Intermediate Heels on 7 November 2026 at 15:00"
  const sentence = /\bbooked\s+(?:in\s+)?(?:for|on|into)\s+(?:the\s+)?(.{3,60}?)\s+(?:on|at)\s+(?:\w+day,?\s+)?\d/i.exec(text)
  if (sentence) return sentence[1].trim()
  const labelled = findLabelled(text, 'class|event|session|course|workshop|activity|service')
  if (labelled) return labelled
  const cleaned = subject
    .replace(/^(re|fwd?):\s*/i, '')
    .replace(/booking (confirmed|confirmation)|your booking( for)?|you('| a)re booked( in)?( for)?|reservation confirmed|confirmed|confirmation/gi, '')
    .replace(new RegExp(studio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
    .replace(/[-–:|!]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || 'Dance class'
}

export function guessGenre(...texts: string[]): Genre {
  const t = texts.join(' ')
  for (const [genre, re] of GENRE_KEYWORDS) if (re.test(t)) return genre
  return 'Other'
}

/** Returns a class record if the email looks like a dance booking confirmation. */
export function parseBookingEmail(email: RawEmail): ImportedClass | null {
  const header = `${email.subject}\n${email.text.slice(0, 1500)}`
  if (!CONFIRM_RE.test(header)) return null
  if (NEGATIVE_RE.test(email.subject)) return null

  const studio = findStudio(email)
  if (!studio) return null

  const emailDate = new Date(email.date)
  if (isNaN(emailDate.getTime())) return null

  const classDate = findClassDate(email.text, emailDate) ?? emailDate.toISOString().slice(0, 10)
  const { start, end } = findTimes(email.text)
  const className = findClassName(email.text, email.subject, studio)
  const instructor = findInstructor(email.text, email.subject)

  return {
    emailId: email.id,
    studioName: studio,
    className,
    instructor,
    genre: guessGenre(className, email.subject),
    classDate,
    startTime: start,
    endTime: end,
  }
}

/** Parses many emails and drops duplicates (same studio, date and start time). */
export function parseBookingEmails(emails: RawEmail[]): ImportedClass[] {
  const seen = new Set<string>()
  const out: ImportedClass[] = []
  for (const e of emails) {
    const c = parseBookingEmail(e)
    if (!c) continue
    const key = `${c.studioName}|${c.classDate}|${c.startTime ?? c.className}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out.sort((a, b) => b.classDate.localeCompare(a.classDate))
}

/** Converts an HTML email body to readable plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, '\'')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&ndash;/g, '–')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}
