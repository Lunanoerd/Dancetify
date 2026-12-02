// Run with: npx tsx scripts/test-email-parser.ts
// Checks the booking-email parser against sample confirmations.
import { parseBookingEmail, parseBookingEmails, type RawEmail } from '../lib/email-import/parse'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(actual)}`}`)
}

// Real format: The Manor LDN / MVMT booking confirmation
const manor: RawEmail = {
  id: 'manor-1',
  from: 'Manor LDN / MVMT <info@themanorldn.com>',
  subject: 'Booking Confirmation MVMT LDN',
  date: '2026-11-07T14:53:00Z',
  text: `Can't see this email? View it in your browser
TIMETABLE MY ACCOUNT TOP-UP CREDITS
Hi Val,
Thanks for booking with us!
Here are the details of your class:
You're booked in for Intermediate Heels on 7 November 2026 at 15:00, with Beyoncé Sunley.
We can't wait to see you there!
*Please note, if you are unable to attend you must cancel the class at least 12 hours before the start time to be refunded your MVMT credit. Classes cancelled less than 12 hours before the start time will not receive a credit refund.
BOOK ANOTHER CLASS
The MVMT LDN team
Getting to The Manor LDN
1st Floor, Unit 5, Clifton House, Clifton Terrace, Finsbury Park, London, N4 3JP`,
}

const m = parseBookingEmail(manor)
check('Manor: studio', m?.studioName, 'The Manor LDN')
check('Manor: class name', m?.className, 'Intermediate Heels')
check('Manor: instructor', m?.instructor, 'Beyoncé Sunley')
check('Manor: genre', m?.genre, 'Heels')
check('Manor: date', m?.classDate, '2026-11-07')
check('Manor: start time', m?.startTime, '15:00')

// Generic labelled format (Bookwhen / Mindbody style)
const labelled: RawEmail = {
  id: 'pine-1',
  from: 'Bookwhen <noreply@bookwhen.com>',
  subject: 'Your booking is confirmed – Pineapple Dance Studios',
  date: '2026-03-01T09:00:00Z',
  text: `Booking confirmed
Class: Commercial Jazz Funk
Teacher: Sam Lee
Date: Tuesday 3 March 2026
Time: 6:30pm - 8:00pm
Venue: Pineapple Dance Studios, Covent Garden`,
}
const l = parseBookingEmail(labelled)
check('Labelled: studio', l?.studioName, 'Pineapple Dance Studios')
check('Labelled: class', l?.className, 'Commercial Jazz Funk')
check('Labelled: instructor', l?.instructor, 'Sam Lee')
check('Labelled: genre', l?.genre, 'Jazz Funk/Commercial')
check('Labelled: date', l?.classDate, '2026-03-03')
check('Labelled: times', [l?.startTime, l?.endTime], ['18:30', '20:00'])

// Unknown studio via sender name, day-first numeric date
const other: RawEmail = {
  id: 'other-1',
  from: 'Studio 68 London <hello@studio68london.net>',
  subject: "You're booked! K-Pop Beginners",
  date: '2026-05-10T12:00:00Z',
  text: `You're booked in for K-Pop Beginners on 12/05/2026 at 19:00. See you in class!`,
}
const o = parseBookingEmail(other)
check('Studio 68: studio', o?.studioName, 'Studio 68')
check('Studio 68: genre', o?.genre, 'K-pop')
check('Studio 68: date', o?.classDate, '2026-05-12')

// Should be ignored
const cancelled: RawEmail = { ...manor, id: 'x1', subject: 'Your class has been cancelled' }
check('Cancellation ignored', parseBookingEmail(cancelled), null)
const promo: RawEmail = {
  id: 'x2', from: 'Pineapple <news@pineapple.uk.com>', subject: '20% off all classes this week',
  date: '2026-04-01T00:00:00Z', text: 'Book a class now and save!',
}
check('Promo ignored', parseBookingEmail(promo), null)

// Duplicate emails for the same class collapse into one
check('Dedupe', parseBookingEmails([manor, { ...manor, id: 'manor-2' }]).length, 1)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
