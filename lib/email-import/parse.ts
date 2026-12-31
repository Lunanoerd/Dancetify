// Parses dance class booking confirmation emails into class records.
// Runs in the browser: neither the emails nor the parsed classes are sent
// to Dancetify. They only feed the standalone email Wrapped report.

import type { Genre } from '@/lib/types'

/**
 * Wrapped's own genres: the timetable's, with Ballet and Contemporary as two.
 * (The timetable still groups them as 'Ballet/Contemporary'.)
 */
export type WrappedGenre = Exclude<Genre, 'Ballet/Contemporary'> | 'Ballet' | 'Contemporary'

export const WRAPPED_GENRES: WrappedGenre[] = [
  'Hip-hop/Street',
  'Ballet',
  'Contemporary',
  'K-pop',
  'Jazz Funk/Commercial',
  'Jazz/Musical Theatre',
  'Heels',
  'Afro',
  'Latin/Salsa/Reggaeton',
  'Other',
]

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
  genre: WrappedGenre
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

/** Names of the studios Dancetify lists, for suggestions when adding a class by hand. */
export const STUDIO_NAMES = KNOWN_STUDIOS.map(s => s.name)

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

const GENRE_KEYWORDS: [WrappedGenre, RegExp][] = [
  ['Heels',                 /\bheels?\b|stiletto/i],
  ['K-pop',                 /k-?pop/i],
  ['Afro',                  /\bafro|amapiano|dancehall|azonto/i],
  ['Latin/Salsa/Reggaeton', /salsa|bachata|reggaeton|latin|kizomba|tango|zouk/i],
  ['Jazz Funk/Commercial',  /jazz\s*-?\s*funk|commercial|choreo(graphy)?\b/i],
  ['Jazz/Musical Theatre',  /musical\s*theatre|\bjazz\b|tap\b|broadway/i],
  // Before Ballet, so "Contemporary Ballet" counts as Contemporary
  ['Contemporary',          /contemporary|\bcontemp\b|lyrical|\bmodern\b/i],
  ['Ballet',                /ballet|barre|pointe/i],
  ['Hip-hop/Street',        /hip\s*-?\s*hop|street|breaking|popping|locking|krump|house|waacking|vogue|dancehall/i],
]

const CONFIRM_RE = /(booking|reservation|class|spot|place)\s+(is\s+)?(confirmed|confirmation|booked|reserved)|you('| a)re (booked|in)|thanks? for (your )?booking|booking (receipt|details)|order confirmation|see you (in|at) (class|the studio)|confirms? your (booking|reservation|place|spot)|\breservation for\b|you have made the following booking/i
// Payment receipts aren't bookings (Mindbody sends one alongside each reservation email)
const NEGATIVE_RE = /cancel+ed|cancel+ation|refund|waitlist|wait list|has been removed|reminder to book|newsletter|unsubscribe from (our )?offers|% off|sale\b|\breceipt for\b|\bpurchase\b|\binvoice\b/i
const RECEIPT_ONLY_RE = /\bthis is a receipt\b|\breceipt only\b/i
const CANCEL_RE = /cancel+ed|cancel+ation/i

// For studios we don't recognise, the email must clearly be about a dance
// class — otherwise restaurant, hotel and theatre bookings would slip in.
const DANCE_RE = /\bdanc(e|es|er|ers|ing)\b|choreo|\bheels\b|hip\s*-?\s*hop|\bballet\b|\bcontemporary\b|\blyrical\b|k-?pop|jazz\s*-?\s*funk|salsa|bachata|kizomba|reggaeton|dancehall|amapiano|\b(waacking|krump|popping|locking|breaking|vogue)\b/i
const CLASS_RE = /\bclass(es)?\b|\bworkshop\b|\blesson\b|\bcourse\b|\bdrop-?in\b|\bintensive\b/i

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}

function pad(n: number) { return String(n).padStart(2, '0') }

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1) return null
  // Rejects impossible days like 31 April or 30 February
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Finds the class date in the email text. Falls back to null. */
export function findClassDate(text: string, emailDate: Date): string | null {
  const year = emailDate.getFullYear()

  // A booking is for a class on/after the email was sent (allow 1 day of slack,
  // and up to 6 months ahead). We pick the earliest-mentioned date in that window.
  const from = new Date(emailDate); from.setDate(from.getDate() - 1)
  const to = new Date(emailDate); to.setMonth(to.getMonth() + 6)
  const fromStr = from.toISOString().slice(0, 10)
  const toStr = to.toISOString().slice(0, 10)

  const candidates: { at: number; date: string }[] = []
  const add = (at: number, y: number | undefined, m: number, d: number) => {
    let date = isoDate(y ?? year, m, d)
    // No year given and the date is already past: a December email about a
    // January class means next year.
    if (date && y === undefined && date < fromStr) date = isoDate(year + 1, m, d)
    if (date) candidates.push({ at, date })
  }

  // "Monday 3 March 2026", "3rd Mar 2026", "3 March"
  const dmy = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s*(\d{4})?/gi
  // "March 3, 2026", "Mar 3rd" (but not the "20" of "March 2026")
  const mdy = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?,?\s*(\d{4})?/gi
  // "2026-03-03"
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/g
  // "03/03/2026" (UK day-first)
  const slash = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g

  for (const m of text.matchAll(dmy)) add(m.index, m[3] ? +m[3] : undefined, MONTHS[m[2].toLowerCase()], +m[1])
  for (const m of text.matchAll(mdy)) add(m.index, m[3] ? +m[3] : undefined, MONTHS[m[1].toLowerCase()], +m[2])
  for (const m of text.matchAll(iso)) add(m.index, +m[1], +m[2], +m[3])
  for (const m of text.matchAll(slash)) add(m.index, +m[3], +m[2], +m[1])

  candidates.sort((a, b) => a.at - b.at)
  return candidates.find(c => c.date >= fromStr && c.date <= toStr)?.date ?? null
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

function findKnownStudio(email: RawEmail): string | null {
  const haystack = `${email.from}\n${email.subject}\n${email.text.slice(0, 3000)}`
  for (const s of KNOWN_STUDIOS) {
    if (s.patterns.some(p => p.test(haystack))) return s.name
  }
  return null
}

function findOtherStudio(email: RawEmail): string | null {
  // Unknown studio: use the sender's display name if it's not a generic platform
  const display = email.from.replace(/<.*>/, '').replace(/"/g, '').trim()
  if (display && !/no-?reply|bookwhen|mindbody|bsport|momence|glofox|team\s*up|classpass|eversports/i.test(display)) {
    return display.slice(0, 60)
  }
  const studioLine = /(?:studio|venue|location)\s*:\s*([^\n]{3,60})/i.exec(email.text)
  return studioLine ? studioLine[1].trim() : null
}

// Field labels booking emails use, most specific first. "Class Name:" and
// "Faculty:" are The Manor's (Lemonbar); the rest cover Mindbody, Bookwhen,
// bsport, Momence and similar platforms.
const LABELS = {
  className: ['class name', 'class title', 'event name', 'event title', 'session name', 'service name', 'class', 'event', 'session', 'course', 'workshop', 'activity', 'service'],
  instructor: ['instructors?', 'teachers?', 'tutors?', 'choreographers?', 'faculty', 'staff', 'trainer', 'coach', 'taught by', 'led by', 'hosted by', 'host'],
  date: ['date & time', 'date and time', 'class date', 'event date', 'session date', 'date', 'when'],
  time: ['date & time', 'date and time', 'class time', 'start time', 'starts', 'time', 'when'],
  duration: ['duration', 'length', 'class length'],
  style: ['dance style', 'style', 'genre', 'category', 'class type'],
}

const IS_LABEL_LINE = /^[\p{L} &]{2,25}:/u

/**
 * Finds a labelled field: "Label: value" on one line, a table-style
 * "Label<tab>value", or "Label:" with the value on the next line.
 */
export function findLabelled(text: string, labels: string[]): string | null {
  const alt = labels.map(l => l.replace(/ /g, '\\s+')).join('|')
  const re = new RegExp(
    `(?:^|\\n)[ \\t]*(?:${alt})[ \\t]*(?:(?::|\\t| {2,})[ \\t]*([^\\n]{2,120})|:?[ \\t]*\\r?\\n\\s*([^\\n]{2,120}))`,
    'giu',
  )
  for (const m of text.matchAll(re)) {
    const sameLine = m[1] !== undefined
    const value = cutAtNextLabel((m[1] ?? m[2]).replace(/(\t| {2,}).*$/, '')).trim()
    // A value on the next line must not itself be another "Label:" line
    if (!sameLine && IS_LABEL_LINE.test(value)) continue
    if (value.length >= 2) return value
  }
  // Labels in the middle of a line: "… 2026 Class Name: Heels with Naz Time: 17:30"
  const inline = new RegExp(`(?<!\\p{L})(?:${alt})[ \\t]*:[ \\t]*([^\\n]{2,160})`, 'giu')
  for (const m of text.matchAll(inline)) {
    const value = cutAtNextLabel(m[1]).trim()
    if (value.length >= 2) return value
  }
  return null
}

const ANY_LABEL = new RegExp(
  `[ \\t]*(?<!\\p{L})(?:${[...new Set(Object.values(LABELS).flat())].map(l => l.replace(/ /g, '\\s+')).join('|')})[ \\t]*:.*$`,
  'iu',
)

/** "Heels with Naz Time: 17:30" → "Heels with Naz" */
function cutAtNextLabel(value: string): string {
  return value.replace(ANY_LABEL, '')
}

const NOT_A_TEACHER = /^(the|our|your|us|you|dancetify|mindbody|bookwhen|bsport|momence|classpass)\b/i

/** The first "with Name" that looks like a person, e.g. "Heels with Naz Pourzal". */
function findWithName(text: string, studio: string): string | null {
  for (const m of text.matchAll(/\bwith[ \t]+(\p{Lu}[\p{L}'’-]+(?:[ \t]+\p{Lu}[\p{L}'’-]+){0,2})/gu)) {
    const name = m[1]
    if (NOT_A_TEACHER.test(name) || studio.toLowerCase().includes(name.toLowerCase())) continue
    return name
  }
  return null
}

function findInstructor(text: string, subject: string, className: string, studio: string): string {
  const labelled = findLabelled(text, LABELS.instructor)
  if (labelled && !/^(tbc|tba|n\/a|-)$/i.test(labelled)) {
    // Keep just the names: "Naz Pourzal *Please note…" → "Naz Pourzal", "Sam & Jo Lee" stays
    const names = /^\p{Lu}[\p{L}'’-]*(?:\s*(?:&|,|and)?\s+\p{Lu}[\p{L}'’-]*){0,5}/u.exec(labelled)
    return (names ? names[0] : labelled.replace(/\s*[(*•|.!].*$/, '')).trim().slice(0, 80)
  }
  return findWithName(className, studio) ?? findWithName(`${subject}\n${text}`, studio) ?? ''
}

const BOOKING_SENTENCES = [
  // "You're booked in for Intermediate Heels on 7 November 2026 at 15:00"
  /\bbooked\s+(?:in\s+)?(?:for|on|into)\s+(?:the\s+)?(.{3,80}?)\s+(?:on|at)\s+(?:\w+day,?\s+)?\d/i,
  // "You're registered for Heels Beginners on Monday…", "reserved a spot in K-Pop Open on…"
  /\b(?:registered|signed\s+up|reserved\s+a\s+(?:spot|place)|booked\s+a\s+(?:spot|place))\s+(?:for|in|on|into)\s+(?:the\s+)?(.{3,80}?)\s+(?:on|at|with)\s+/i,
  // Mindbody (Pineapple): "This confirms your booking for Commercial (Beg) £13 Aleta Thompson with Aleta Thompson on Monday…"
  /\bconfirms?\s+your\s+(?:booking|reservation)\s+for\s+(?:the\s+)?(.{3,120}?)\s+(?:with|on|at)\s+/i,
  // "Your booking for Waacking Foundations is confirmed"
  /\byour\s+booking\s+for\s+(?:the\s+)?(.{3,80}?)\s+(?:is|has|on|at|with)\b/i,
]

// "You have made the following booking:" / "You're booked into:" then the class on its own line
const INTRO_THEN_LINE = /(?:you\s+have\s+made\s+the\s+following\s+booking|you('re|\s+are)\s+booked(?:\s+in)?(?:\s+for|\s+into)?|you\s+have\s+booked|your\s+booking(?:\s+details)?|booking\s+details|class\s+details)\s*:?[ \t]*\r?\n\s*([^\n]{3,80})/i
const LOOKS_LIKE_DATE_OR_TIME = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|^\d{1,2}[:./ ]\d|^\d{1,2}(st|nd|rd|th)?\s+[a-z]{3}/i

function cleanSubject(subject: string, studio: string): string {
  const studioPatterns = KNOWN_STUDIOS.find(s => s.name === studio)?.patterns ?? []
  let s = subject
    .replace(/^(re|fwd?):\s*/i, '')
    .replace(new RegExp(studio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '')
  for (const p of studioPatterns) s = s.replace(new RegExp(p.source, 'gi'), '')
  return s
    // Booking references like "Ref 2M7FD", "Booking ref: AB12CD", "Order #12345"
    .replace(/\b(?:booking\s+)?(?:ref(?:erence)?|order|booking\s+no)\b\.?\s*(?:no\.?|number)?\s*[:#]?\s*[a-z0-9-]*\d[a-z0-9-]*/gi, '')
    .replace(/booking (confirmed|confirmation)|your booking( for)?|you('| a)re booked( in)?( for)?|reservation confirmed|confirmed|confirmation/gi, '')
    .replace(/[-–:|!]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.,;]+|[\s.,;]+$/g, '')
}

// Lines that are never a class title
const NOT_A_TITLE = /\b(hi|hello|dear|thanks?|thank you|booking|booked|confirm\w*|receipt|order|purchase|payment|paid|view|click|unsubscribe|account|password|cancel\w*|policy|please|reminder|summary|details|welcome|team|ticket|tickets|total|qty|quantity|price|address|map|directions)\b|@|https?:|[£$€]/i

function isTitleLike(line: string, studio: string): boolean {
  const l = line.trim()
  return l.length >= 3 && l.length <= 80
    && /\p{L}{3,}/u.test(l)
    && !IS_LABEL_LINE.test(l)
    && !LOOKS_LIKE_DATE_OR_TIME.test(l)
    && !NOT_A_TITLE.test(l)
    && l.toLowerCase() !== studio.toLowerCase()
    && !(KNOWN_STUDIOS.find(s => s.name === studio)?.patterns.some(p => new RegExp(`^\\s*${p.source}\\s*$`, 'i').test(l)))
}

/**
 * Bookwhen / Mindbody style: the class title sits just above (or before, on the
 * same line as) the class date, e.g. "Heels Choreography\nSunday 8 March 2026 15:00".
 */
function titleNearDate(text: string, classDate: string, emailDate: Date, studio: string): string | null {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    if (findClassDate(lines[i], emailDate) !== classDate) continue
    // Same line: "Heels Choreography – Sun 8 Mar 2026, 15:00"
    const before = lines[i].split(/\s+[-–—|,]\s+|\t/)[0]
    if (before !== lines[i] && isTitleLike(before, studio)) return before.trim()
    for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
      if (isTitleLike(lines[j], studio)) return lines[j].trim()
    }
  }
  return null
}

function findClassName(text: string, subject: string, studio: string, classDate: string, emailDate: Date): string {
  const labelled = findLabelled(text, LABELS.className)
  if (labelled && !LOOKS_LIKE_DATE_OR_TIME.test(labelled)) return labelled.slice(0, 80)
  for (const re of BOOKING_SENTENCES) {
    const m = re.exec(text)
    if (m) return m[1].trim()
  }
  const intro = INTRO_THEN_LINE.exec(text)
  if (intro && !IS_LABEL_LINE.test(intro[2]) && !LOOKS_LIKE_DATE_OR_TIME.test(intro[2].trim())) return intro[2].trim()
  const nearDate = titleNearDate(text, classDate, emailDate, studio)
  if (nearDate) return nearDate
  const fromSubject = cleanSubject(subject, studio)
  // Whatever is left of the subject is only useful if it has real words in it
  return /\p{L}{3,}/u.test(fromSubject) ? fromSubject : 'Dance class'
}

/**
 * Mindbody class names carry the price, age limit and teacher:
 * "Commercial (Beg) (16yrs+) £13 Aleta Thompson" → "Commercial (Beg)".
 */
function tidyClassName(name: string, instructor: string): string {
  let n = name
    .replace(/[£$€]\s?\d+(?:\.\d{2})?/g, '')
    .replace(/\(\s*\d+\s*(?:yrs?|years?)\s*\+?\s*\)|\b\d+\s*(?:yrs?|years?)\s*\+/gi, '')
  if (instructor) {
    const esc = instructor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Only a bare trailing name; "Heels Choreography with Lowri Jackson" stays as it is
    n = n.replace(new RegExp(`(?<!\\bwith)\\s+${esc}\\s*$`, 'i'), '')
  }
  n = n.replace(/\s{2,}/g, ' ').replace(/^[\s\-–|,]+|[\s\-–|,]+$/g, '').trim()
  return n.length >= 3 ? n : name.trim()
}

/** A time on its own, as in a labelled "Time: 17:30" or "Starts: 6pm". */
function findBareTime(value: string): string | null {
  const m = /\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b|\b(\d{1,2})\s*(am|pm)\b/i.exec(value)
  if (!m) return null
  return m[1] ? to24h(+m[1], +m[2], m[3]) : to24h(+m[4], 0, m[5])
}

/** "60 mins", "1 hour", "1h 30m", "90 minutes" → minutes. */
function parseDuration(value: string): number | null {
  const h = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(value)
  const m = /(\d+)\s*(?:m|min|mins|minute|minutes)\b/i.exec(value)
  const total = (h ? parseFloat(h[1]) * 60 : 0) + (m ? +m[1] : 0)
  return total > 0 && total <= 600 ? Math.round(total) : null
}

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const t = (h * 60 + m + minutes) % (24 * 60)
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

export function guessGenre(...texts: string[]): WrappedGenre {
  const t = texts.join(' ')
  for (const [genre, re] of GENRE_KEYWORDS) if (re.test(t)) return genre
  return 'Other'
}

/** Straightens curly quotes and non-breaking spaces so the patterns above match. */
function normalise(email: RawEmail): RawEmail {
  const fix = (s: string) => s
    .replace(/[\u2018\u2019\u02BC]/g, '\'')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, ' ')
  return { ...email, from: fix(email.from), subject: fix(email.subject), text: fix(email.text) }
}

/** Pulls class details out of an email that is about a dance class. */
function extractClass(email: RawEmail): ImportedClass | null {
  const known = findKnownStudio(email)
  if (!known) {
    const about = `${email.subject}\n${email.text.slice(0, 3000)}`
    if (!DANCE_RE.test(about) || !CLASS_RE.test(about)) return null
  }
  const studio = known ?? findOtherStudio(email)
  if (!studio) return null

  const emailDate = new Date(email.date)
  if (isNaN(emailDate.getTime())) return null

  // Labelled fields ("Date: …", "Time: …") beat dates and times found elsewhere in the email
  const dateValue = findLabelled(email.text, LABELS.date)
  const classDate = (dateValue && findClassDate(dateValue, emailDate))
    ?? findClassDate(email.text, emailDate)
    ?? emailDate.toISOString().slice(0, 10)

  const timeValue = findLabelled(email.text, LABELS.time)
  let { start, end } = timeValue ? findTimes(timeValue) : { start: null as string | null, end: null as string | null }
  if (!start && timeValue) start = findBareTime(timeValue)
  if (!start) ({ start, end } = findTimes(email.text))
  if (start && !end) {
    const duration = findLabelled(email.text, LABELS.duration)
    const minutes = duration ? parseDuration(duration) : null
    if (minutes) end = addMinutes(start, minutes)
  }

  const rawClassName = findClassName(email.text, email.subject, studio, classDate, emailDate)
  const instructor = findInstructor(email.text, email.subject, rawClassName, studio)
  const className = tidyClassName(rawClassName, instructor)
  const style = findLabelled(email.text, LABELS.style) ?? ''

  return {
    emailId: email.id,
    studioName: studio,
    className,
    instructor,
    genre: guessGenre(className, style, email.subject),
    classDate,
    startTime: start,
    endTime: end,
  }
}

/** Returns a class record if the email looks like a dance booking confirmation. */
export function parseBookingEmail(raw: RawEmail): ImportedClass | null {
  const email = normalise(raw)
  const header = `${email.subject}\n${email.text.slice(0, 1500)}`
  if (!CONFIRM_RE.test(header)) return null
  if (NEGATIVE_RE.test(email.subject)) return null
  if (RECEIPT_ONLY_RE.test(email.text.slice(0, 1500))) return null
  return extractClass(email)
}

/** True if the email mentions a studio we know (used for the local debugging export). */
export function isStudioEmail(raw: RawEmail): boolean {
  return findKnownStudio(normalise(raw)) !== null
}

/** Returns the class an email cancels, if it is a cancellation for a dance class. */
function parseCancellation(raw: RawEmail): ImportedClass | null {
  const email = normalise(raw)
  if (!CANCEL_RE.test(email.subject)) return null
  return extractClass(email)
}

/**
 * Parses many emails, drops duplicates (same studio, date and start time),
 * and drops bookings that a later cancellation email cancels.
 */
export function parseBookingEmails(emails: RawEmail[]): ImportedClass[] {
  const time = (e: RawEmail) => new Date(e.date).getTime() || 0

  // studio|date|start (or studio|date|* when the cancellation has no time) → when it was cancelled
  const cancelledAt = new Map<string, number>()
  for (const e of emails) {
    const c = parseCancellation(e)
    if (!c) continue
    const k = `${c.studioName}|${c.classDate}|${c.startTime ?? '*'}`
    cancelledAt.set(k, Math.max(cancelledAt.get(k) ?? 0, time(e)))
  }
  const isCancelled = (c: ImportedClass, bookedAt: number) => {
    const exact = cancelledAt.get(`${c.studioName}|${c.classDate}|${c.startTime ?? '*'}`) ?? 0
    const anyTime = cancelledAt.get(`${c.studioName}|${c.classDate}|*`) ?? 0
    // A booking made after the cancellation (re-booked) still counts.
    return Math.max(exact, anyTime) > bookedAt
  }

  const seen = new Set<string>()
  const out: ImportedClass[] = []
  for (const e of emails) {
    const c = parseBookingEmail(e)
    if (!c || isCancelled(c, time(e))) continue
    const key = `${c.studioName}|${c.classDate}|${c.startTime ?? c.className}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out.sort((a, b) => b.classDate.localeCompare(a.classDate))
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', quot: '"', apos: '\'', lt: '<', gt: '>',
  rsquo: '\'', lsquo: '\'', rdquo: '"', ldquo: '"',
  ndash: '–', mdash: '—', pound: '£', euro: '€', hellip: '…', middot: '·', bull: '•',
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (all, n) => (+n <= 0x10FFFF ? String.fromCodePoint(+n) : all))
    .replace(/&#x([0-9a-f]+);/gi, (all, h) => (parseInt(h, 16) <= 0x10FFFF ? String.fromCodePoint(parseInt(h, 16)) : all))
    .replace(/&([a-z]+);/gi, (all, name) => NAMED_ENTITIES[name.toLowerCase()] ?? all)
    .replace(/&amp;/gi, '&') // last, so "&amp;lt;" stays "&lt;"
}

/** Converts an HTML email body to readable plain text. */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<(script|style|head|title)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Line breaks in HTML source aren't real line breaks: collapse them like a browser does
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|tr|li|ul|ol|h\d|table|tbody|thead|section|article|header|footer|center|blockquote|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' \t')
    .replace(/<[^>]+>/g, '')
  return decodeEntities(stripped)
    .replace(/\u00A0/g, ' ')
    .replace(/ *\t[ \t]*/g, '\t') // table cells: "Class Name:<tab>Heels"
    .replace(/ {2,}/g, ' ')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}
