import { db } from '@/lib/db'
import type { DanceClass } from '@/lib/types'
import { scrape as scrapePineapple } from './pineapple'
import { scrape as scrapeManor } from './manor'
import { scrape as scrapeBase } from './base'
import { scrape as scrapeVentures } from './ventures'
import { scrape as scrapePlayground } from './playground'
import { scrape as scrapeXY } from './xy'
import { scrape as scrapeDanceworks } from './danceworks'

type RawClass = Omit<DanceClass, 'id' | 'lastScraped'>

// allowEmpty: the scraper only returns [] when the site explicitly says nothing is
// scheduled, so an empty result is trusted. For all others, 0 classes is an error.
const scrapers: Array<{ name: string; fn: () => Promise<RawClass[]>; allowEmpty?: boolean }> = [
  { name: 'Pineapple Dance Studios', fn: scrapePineapple },
  { name: 'The Manor LDN', fn: scrapeManor },
  { name: 'Base Dance Studios', fn: scrapeBase },
  { name: 'Ventures Studio', fn: scrapeVentures, allowEmpty: true },
  { name: 'Playground London', fn: scrapePlayground },
  { name: 'XY Studio', fn: scrapeXY },
  { name: 'Danceworks', fn: scrapeDanceworks },
]

function makeId(cls: RawClass): string {
  const datePart = cls.classDate ? `-${cls.classDate}` : ''
  return `${cls.studioName}-${cls.className}-${cls.dayOfWeek}-${cls.startTime}${datePart}`
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 191) // Prisma cuid max safe length
}

export async function runAllScrapers(): Promise<{
  added: number
  errors: Array<{ studio: string; error: string }>
}> {
  const errors: Array<{ studio: string; error: string }> = []
  let added = 0

  for (const { name, fn, allowEmpty } of scrapers) {
    try {
      console.log(`Scraping ${name}…`)
      const classes = await fn()
      console.log(`  → ${classes.length} classes found`)

      // An empty result almost always means the site changed or blocked us, not
      // that the studio has no classes. Fail loudly and keep the existing rows.
      if (classes.length === 0 && !allowEmpty) {
        throw new Error('Scraper returned 0 classes; existing rows were kept')
      }

      // Delete all existing records for this studio before inserting fresh data
      // This prevents stale records (e.g. wrong-day classes) from accumulating
      await db.danceClass.deleteMany({ where: { studioName: name } })

      const seenIds = new Set<string>()
      for (const cls of classes) {
        let id = makeId(cls)
        // Handle duplicates within the same scrape batch
        let suffix = 1
        while (seenIds.has(id)) { id = `${makeId(cls)}-${suffix++}` }
        seenIds.add(id)
        await db.danceClass.create({ data: { id, ...cls, lastScraped: new Date() } })
        added++
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`  Error scraping ${name}: ${message}`)
      errors.push({ studio: name, error: message })
    }
  }

  return { added, errors }
}
