// Run with: npx tsx scripts/test-email-parser.ts
// Checks the booking-email parser against sample confirmations.
import { findClassDate, guessGenre, htmlToText, parseBookingEmail, parseBookingEmails, type ImportedClass, type RawEmail } from '../lib/email-import/parse'
import { buildReport, classHours } from '../lib/email-import/report'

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

// Non-dance bookings from unknown senders are ignored
const restaurant: RawEmail = {
  id: 'x3', from: 'OpenTable <reservations@opentable.co.uk>', subject: 'Your booking is confirmed at Dishoom',
  date: '2026-06-01T10:00:00Z', text: 'Your booking is confirmed. Table for 2 on Saturday 6 June 2026 at 19:30.',
}
check('Restaurant booking ignored', parseBookingEmail(restaurant), null)
const ballet: RawEmail = {
  id: 'x4', from: 'Royal Opera House <tickets@roh.org.uk>', subject: 'Booking confirmation: The Nutcracker',
  date: '2026-11-01T10:00:00Z', text: 'Thanks for booking. The Royal Ballet: The Nutcracker, 12 December 2026, 19:30. Your seats: Stalls K12, K13.',
}
check('Ballet tickets ignored', parseBookingEmail(ballet), null)

// An unknown studio still works when the email is clearly about a dance class
const unknownStudio: RawEmail = {
  id: 'u1', from: 'Shoreditch Dance Collective <hello@sdc.london>', subject: 'Booking confirmed',
  date: '2026-09-01T10:00:00Z', text: "You're booked in for Waacking Foundations on 4 September 2026 at 19:00. See you in class!",
}
check('Unknown dance studio kept', parseBookingEmail(unknownStudio)?.studioName, 'Shoreditch Dance Collective')

// A later cancellation removes the booking; re-booking afterwards counts again
const manorCancel: RawEmail = {
  ...manor, id: 'manor-cx', date: '2026-11-07T08:00:00Z', subject: 'Your class has been cancelled',
  text: 'Your booking for Intermediate Heels on 7 November 2026 at 15:00 has been cancelled.',
}
const manorEarly: RawEmail = { ...manor, id: 'manor-early', date: '2026-11-06T10:00:00Z' }
check('Cancelled booking dropped', parseBookingEmails([manorEarly, manorCancel]).length, 0)
check('Re-booked after cancel kept', parseBookingEmails([manorCancel, manor]).length, 1)

// Curly apostrophes and HTML entities
const curly: RawEmail = {
  id: 'c1', from: 'Playground London <bookings@playgroundlondon.dance>', subject: 'See you soon',
  date: '2026-08-01T10:00:00Z',
  text: htmlToText('<p>You&#8217;re booked in for Hip Hop Beginners on 3&nbsp;August 2026 at 18:30 &ndash; 20:00</p>'),
}
const cu = parseBookingEmail(curly)
check('Curly quote: matched', cu?.className, 'Hip Hop Beginners')
check('Curly quote: times', [cu?.startTime, cu?.endTime], ['18:30', '20:00'])
check('Entities: &amp; decoded once', htmlToText('Salt &amp;amp; Pepper &amp; Co'), 'Salt &amp; Pepper & Co')

// Date picking
const sent = new Date('2026-03-01T09:00:00Z')
check('Date: first mentioned wins', findClassDate('Date: 03/03/2026\nBooked on 1 March 2026', sent), '2026-03-03')
check('Date: December email, January class', findClassDate('Heels on Saturday 3 January at 14:00', new Date('2025-12-20T10:00:00Z')), '2026-01-03')
check('Date: "March 2026" is not 20 March', findClassDate('Your March 2026 pass. Class on 3 March 2026', sent), '2026-03-03')
check('Date: impossible day rejected', findClassDate('31/04/2026 or 5 April 2026', sent), '2026-04-05')

// The Manor's current format (Lemonbar): "Class Name:" and "Faculty:" labels
const manorLemonbarText = `Click to View in Your Browser
CONTACT US BOOK NOW EVENTS
Hello Val
You have made the following booking:
Date: Sunday, 12 April 2026
Class Name: Heels with Naz Pourzal & QueensMove
Time: 17:30
Faculty: Naz Pourzal
*Please note Manor classes are non-refundable. If you are unable to attend, you must cancel.`
const manorLemonbar: RawEmail = {
  id: 'manor-lb', from: 'Manor LDN / MVMT <info@themanorldn.com>',
  subject: 'Booking Confirmation | The Manor LDN', date: '2026-04-12T09:00:00Z', text: manorLemonbarText,
}
const ml = parseBookingEmail(manorLemonbar)
check('Manor Class Name: class', ml?.className, 'Heels with Naz Pourzal & QueensMove')
check('Manor Class Name: faculty', ml?.instructor, 'Naz Pourzal')
check('Manor Class Name: genre', ml?.genre, 'Heels')
check('Manor Class Name: date & time', [ml?.classDate, ml?.startTime], ['2026-04-12', '17:30'])

// Same email as Outlook can deliver it: each value on the line after its label, and a ref in the subject
const manorSplit: RawEmail = {
  ...manorLemonbar, id: 'manor-split', subject: 'Booking Confirmation | The Manor LDN. Ref 2M7FD',
  text: manorLemonbarText.replace(/^(Date|Class Name|Time|Faculty): /gm, '$1:\n'),
}
const ms = parseBookingEmail(manorSplit)
check('Manor split lines: class / faculty', [ms?.className, ms?.instructor], ['Heels with Naz Pourzal & QueensMove', 'Naz Pourzal'])
check('Manor split lines: date & time', [ms?.classDate, ms?.startTime], ['2026-04-12', '17:30'])

// Nothing useful in the body: a booking ref in the subject is not a class name
const refOnly: RawEmail = { ...manorLemonbar, id: 'ref', subject: 'Booking Confirmation | The Manor LDN. Ref 2M7FD', text: 'Thanks for booking! See you in class.' }
check('Subject ref is not a class name', parseBookingEmail(refOnly)?.className, 'Dance class')

// Duration gives the end time; "with The Manor" is not a teacher
const withDuration: RawEmail = {
  id: 'dur', from: 'XY Studio <hello@xystudiolondon.com>', subject: 'Booking confirmed', date: '2026-02-01T10:00:00Z',
  text: 'Thanks for booking with The Manor team.\nEvent: Choreo Lab\nWhen: Thu 5 Feb 2026, 6:30pm\nDuration: 90 mins',
}
const wd = parseBookingEmail(withDuration)
check('Duration: times', [wd?.startTime, wd?.endTime], ['18:30', '20:00'])
check('Duration: no fake teacher', wd?.instructor, '')

// Class on the line after a booking intro
const introLine: RawEmail = {
  id: 'intro', from: 'Pineapple Dance Studios <noreply@pineapple.uk.com>', subject: 'Your booking is confirmed', date: '2026-03-01T10:00:00Z',
  text: "You're booked into:\nCommercial Beginners\nTuesday 3 March 2026 6:30 PM - 8:00 PM\nwith Sam Lee\nStudio 4",
}
const il = parseBookingEmail(introLine)
check('Intro line: class / teacher', [il?.className, il?.instructor], ['Commercial Beginners', 'Sam Lee'])
check('Intro line: genre / times', [il?.genre, il?.startTime, il?.endTime], ['Jazz Funk/Commercial', '18:30', '20:00'])

// The Manor email as HTML, with line breaks in the source and a table layout
const manorHtml = `<html><head><style>p{color:#fff}</style></head><body>
<table><tr><td>Click to <a href="#">View in Your Browser</a></td></tr></table>
<p>Hello Val</p>
<p>You have made the following
   booking:</p>
<table>
  <tr><td>Date:</td><td>Sunday, 12 April 2026</td></tr>
  <tr><td>Class Name:</td>
      <td>Heels with Naz Pourzal &amp;
          QueensMove</td></tr>
  <tr><td>Time:</td><td>17:30</td></tr>
  <tr><td>Faculty:</td><td>Naz&nbsp;Pourzal</td></tr>
</table></body></html>`
const mh = parseBookingEmail({ ...manorLemonbar, id: 'manor-html', text: htmlToText(manorHtml) })
check('Manor HTML table: class / faculty', [mh?.className, mh?.instructor], ['Heels with Naz Pourzal & QueensMove', 'Naz Pourzal'])
check('Manor HTML table: date & time', [mh?.classDate, mh?.startTime], ['2026-04-12', '17:30'])

// Everything flattened onto one line
const mf = parseBookingEmail({
  ...manorLemonbar, id: 'manor-flat',
  text: 'Hello Val You have made the following booking: Date: Sunday, 12 April 2026 Class Name: Heels with Naz Pourzal & QueensMove Time: 17:30 Faculty: Naz Pourzal *Please note Manor classes are non-refundable.',
})
check('One line: class / faculty', [mf?.className, mf?.instructor], ['Heels with Naz Pourzal & QueensMove', 'Naz Pourzal'])
check('One line: date & time', [mf?.classDate, mf?.startTime], ['2026-04-12', '17:30'])

// Bookwhen style: title on the line above the date
const bookwhenStyle: RawEmail = {
  id: 'bw', from: 'Ventures Studio <no-reply@bookwhen.com>', subject: 'Booking confirmation', date: '2026-03-02T10:00:00Z',
  text: 'Hi Val,\nThank you for your booking with Ventures Studio.\nBooking summary\nHeels Choreography with Lowri Jackson\nSunday 8 March 2026, 15:00 – 16:30\n1 x Drop in £15.00\nBooking reference: 4AKV6',
}
const bw = parseBookingEmail(bookwhenStyle)
check('Title above date: class / teacher', [bw?.className, bw?.instructor], ['Heels Choreography with Lowri Jackson', 'Lowri Jackson'])
check('Title above date: genre / times', [bw?.genre, bw?.startTime, bw?.endTime], ['Heels', '15:00', '16:30'])

// Pineapple (Mindbody): a reservation email and a receipt for the same class
const pineappleReservation: RawEmail = {
  id: 'pdr', from: 'Pineapple Dance Studios <Business479928@mindbodyonline.com>',
  subject: 'Pineapple Dance Studios Reservation for Commercial (Beg) (16yrs+) £13 Aleta Thompson on 21/12/2026 at 17:00',
  date: '2026-12-21T16:13:00Z',
  text: htmlToText(`<p><b>Dear Val,</b></p>
<p><b>This confirms your booking for Commercial (Beg) (16yrs+) &pound;13 Aleta Thompson with Aleta Thompson on Monday, 21/12/2026. Class will start at 17:00.</b></p>
<p>We look forward to dancing with you in Covent Garden. Make sure to sign in and get your name ticked off for all the classes you are attending that day.</p>
<p>For help please email <a href="mailto:live@pineapple.uk.com">live@pineapple.uk.com</a> or reply to this email.</p><p>Happy dancing!</p>`),
}
const pineappleReceipt: RawEmail = {
  id: 'pdx', from: 'Pineapple Dance Studios <Business479928@mindbodyonline.com>',
  subject: 'Receipt for Your Pineapple Dance Studios Purchase', date: '2026-12-21T16:13:00Z',
  text: htmlToText(`<p>Dear Val,</p>
<p>This is a RECEIPT only, please check your SCHEDULE to confirm you are BOOKED. Your "schedule" can be found in your account:</p>
<table><tr><td>Sale Date:</td><td>21/12/2026 - 16:12</td></tr><tr><td>Sale ID:</td><td>1866015</td></tr>
<tr><td>1</td><td>Studio Class £13 (Incl. £3 membership)</td><td>£ 13.00</td></tr></table>`),
}
const pr = parseBookingEmail(pineappleReservation)
check('Pineapple: class (price, age and teacher removed)', pr?.className, 'Commercial (Beg)')
check('Pineapple: teacher / genre', [pr?.instructor, pr?.genre], ['Aleta Thompson', 'Jazz Funk/Commercial'])
check('Pineapple: date & time', [pr?.classDate, pr?.startTime], ['2026-12-21', '17:00'])
check('Pineapple: receipt ignored', parseBookingEmail(pineappleReceipt), null)
check('Pineapple: one class from the pair', parseBookingEmails([pineappleReceipt, pineappleReservation]).length, 1)

// Report: built only from the classes passed in
const cls = (o: Partial<ImportedClass>): ImportedClass => ({
  emailId: Math.random().toString(36), studioName: 'The Manor LDN', className: 'Heels', instructor: 'Sam Lee',
  genre: 'Heels', classDate: '2026-03-03', startTime: '18:00', endTime: '19:30', ...o,
})
const r = buildReport([
  cls({}),
  cls({ classDate: '2026-03-10', startTime: null, endTime: null }),
  cls({ classDate: '2026-05-01', studioName: 'Pineapple Dance Studios', genre: 'K-pop', instructor: '' }),
])
check('Report: total', r.total, 3)
check('Report: hours (1.5 + 1h default + 1.5)', r.totalHours, 4)
check('Report: top genre / studio / teacher', [r.topGenre, r.topStudio, r.topInstructor, r.topInstructorCount], ['Heels', 'The Manor LDN', 'Sam Lee', 2])
check('Report: studios / teachers', [r.studios, r.teachers], [2, 1])
check('Report: months filled in', r.monthCounts, { '2026-03': 2, '2026-04': 0, '2026-05': 1 })
check('Report: busiest month', r.busiestMonth, '2026-03')
check('Report: range', [r.firstDate, r.lastDate], ['2026-03-03', '2026-05-01'])
check('Report: top 3 lists', [r.topGenres, r.topStudios, r.topInstructors], [
  [{ name: 'Heels', count: 2 }, { name: 'K-pop', count: 1 }],
  [{ name: 'The Manor LDN', count: 2 }, { name: 'Pineapple Dance Studios', count: 1 }],
  [{ name: 'Sam Lee', count: 2 }],
])
check('Report: empty',[buildReport([]).total, buildReport([]).topStudio, buildReport([]).busiestMonth], [0, '—', null])
check('Report: overnight class', classHours({ startTime: '23:00', endTime: '00:30' }), 1.5)

// Ballet and Contemporary are separate genres in Wrapped
check('Genre: contemporary', guessGenre('Contemporary with Naz Pourzal'), 'Contemporary')
check('Genre: lyrical', guessGenre('Lyrical Beginners'), 'Contemporary')
check('Genre: contemporary ballet', guessGenre('Contemporary Ballet Open'), 'Contemporary')
check('Genre: ballet', guessGenre('Ballet Barre Basics'), 'Ballet')
check('Genre: modern jazz stays jazz', guessGenre('Modern Jazz'), 'Jazz/Musical Theatre')
const contemp = parseBookingEmail({
  id: 'contemp-1',
  from: 'Studio 68 London <hello@studio68london.net>',
  subject: "You're booked! Contemporary Open Class",
  date: '2026-06-01T12:00:00Z',
  text: `You're booked in for Contemporary Open Class on 03/06/2026 at 18:30. See you in class!`,
})
check('Contemporary class from a new studio', [contemp?.genre, contemp?.classDate], ['Contemporary', '2026-06-03'])

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
