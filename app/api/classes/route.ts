import { db } from '@/lib/db'
import { NextRequest } from 'next/server'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl

  const genre = searchParams.get('genre')
  const day = searchParams.get('day')
  const date = searchParams.get('date') // "YYYY-MM-DD"
  const studio = searchParams.get('studio')
  const level = searchParams.get('level')

  const where: Record<string, unknown> = {}
  if (genre) where.genre = genre
  if (date !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return Response.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 })
    }
    // Weekly classes for that weekday, plus one-off classes dated exactly that day.
    // One-off classes from other dates (including past ones) are excluded.
    where.dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay()
    where.OR = [{ classDate: null }, { classDate: date }]
  } else if (day !== null) {
    where.dayOfWeek = parseInt(day)
  }
  if (studio) where.studioName = studio
  if (level) where.level = level

  const classes = await db.danceClass.findMany({
    where,
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  })

  return Response.json(classes)
}
