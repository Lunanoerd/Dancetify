// Shows what the email parser extracts from real booking emails.
// 1. On /email-wrapped (running locally), import your emails and click
//    "Download email samples (local testing only)".
// 2. Run: npx tsx scripts/check-email-samples.ts ~/Downloads/dancetify-email-samples.json
//    Add --text to also print the start of each email as the parser sees it.
// The samples file contains your emails: keep it out of git and delete it when done.
import { readFileSync } from 'fs'
import { parseBookingEmail, parseBookingEmails, type RawEmail } from '../lib/email-import/parse'

const file = process.argv[2]
if (!file) {
  console.error('Usage: npx tsx scripts/check-email-samples.ts <samples.json> [--text]')
  process.exit(1)
}
const showText = process.argv.includes('--text')
const emails: RawEmail[] = JSON.parse(readFileSync(file, 'utf8'))

const byStudio = new Map<string, { total: number; generic: number; noTeacher: number; other: number; noTime: number }>()
for (const e of [...emails].sort((a, b) => a.from.localeCompare(b.from) || a.date.localeCompare(b.date))) {
  const c = parseBookingEmail(e)
  console.log(`\n${e.date.slice(0, 10)}  ${e.from}\n  subject: ${e.subject}`)
  if (!c) {
    console.log('  → not counted as a booking')
  } else {
    const time = c.startTime ? ` ${c.startTime}${c.endTime ? `–${c.endTime}` : ''}` : ' (no time)'
    console.log(`  → ${c.studioName} | ${c.className} | ${c.instructor || '(no teacher)'} | ${c.genre} | ${c.classDate}${time}`)
    const s = byStudio.get(c.studioName) ?? { total: 0, generic: 0, noTeacher: 0, other: 0, noTime: 0 }
    s.total++
    if (c.className === 'Dance class') s.generic++
    if (!c.instructor) s.noTeacher++
    if (c.genre === 'Other') s.other++
    if (!c.startTime) s.noTime++
    byStudio.set(c.studioName, s)
  }
  if (showText) console.log(e.text.slice(0, 1200).replace(/^/gm, '    | '))
}

console.log(`\n${emails.length} emails, ${parseBookingEmails(emails).length} classes after removing duplicates and cancellations\n`)
console.log('Studio'.padEnd(26), 'classes', 'no name', 'no teacher', 'genre Other', 'no time')
for (const [studio, s] of [...byStudio].sort((a, b) => b[1].total - a[1].total)) {
  console.log(studio.slice(0, 25).padEnd(26), String(s.total).padStart(7), String(s.generic).padStart(7), String(s.noTeacher).padStart(10), String(s.other).padStart(11), String(s.noTime).padStart(7))
}
