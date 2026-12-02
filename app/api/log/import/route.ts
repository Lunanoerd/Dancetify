import { NextRequest } from 'next/server'
import { auth, currentUser } from '@clerk/nextjs/server'
import { db } from '@/lib/db'
import { GENRES, type Genre } from '@/lib/types'

// Saves classes the user picked from their email import.
// Only parsed class details arrive here — never raw email content.

const MAX_CLASSES = 500
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/

interface IncomingClass {
  studioName?: unknown
  className?: unknown
  instructor?: unknown
  genre?: unknown
  classDate?: unknown
  startTime?: unknown
  endTime?: unknown
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

export async function POST(request: NextRequest) {
  const { userId } = await auth()
  if (!userId) return new Response('Unauthorized', { status: 401 })

  const body = await request.json().catch(() => null)
  const incoming: IncomingClass[] = Array.isArray(body?.classes) ? body.classes.slice(0, MAX_CLASSES) : []

  const classes = incoming
    .map(c => {
      const genre = str(c.genre, 40)
      const startTime = str(c.startTime, 5)
      const endTime = str(c.endTime, 5)
      return {
        studioName: str(c.studioName, 80),
        className: str(c.className, 80) || null,
        instructor: str(c.instructor, 80),
        genre: (GENRES as string[]).includes(genre) ? (genre as Genre) : 'Other',
        classDate: str(c.classDate, 10),
        startTime: TIME_RE.test(startTime) ? startTime : null,
        endTime: TIME_RE.test(endTime) ? endTime : null,
      }
    })
    .filter(c => c.studioName && DATE_RE.test(c.classDate))

  if (classes.length === 0) {
    return Response.json({ error: 'No valid classes' }, { status: 400 })
  }

  const user = await currentUser()
  const email = user?.emailAddresses[0]?.emailAddress ?? ''
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: { id: userId, email },
  })

  // Skip classes the user already has (re-imports, or ones booked via Dancetify).
  const [existingManual, existingBooked] = await Promise.all([
    db.manualClass.findMany({ where: { userId }, select: { studioName: true, classDate: true, startTime: true } }),
    db.bookedClass.findMany({ where: { userId }, select: { studioName: true, classDate: true, startTime: true } }),
  ])
  const key = (c: { studioName: string; classDate: string; startTime: string | null }) =>
    `${c.studioName}|${c.classDate}|${c.startTime ?? ''}`
  const existing = new Set([...existingManual, ...existingBooked].map(key))

  const toCreate = classes.filter(c => {
    const k = key(c)
    if (existing.has(k)) return false
    existing.add(k)
    return true
  })

  if (toCreate.length > 0) {
    await db.manualClass.createMany({
      data: toCreate.map(c => ({ ...c, userId, source: 'email' })),
    })
  }

  return Response.json({ ok: true, added: toCreate.length, skipped: classes.length - toCreate.length })
}
