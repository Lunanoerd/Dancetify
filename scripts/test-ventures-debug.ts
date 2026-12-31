import { scrape } from '../lib/scrapers/ventures'

async function main() {
  const classes = await scrape()
  classes.forEach(c => console.log(JSON.stringify({ date: c.classDate, dow: c.dayOfWeek, time: c.startTime, name: c.className, instructor: c.instructor })))
}

main().catch(e => { console.error(e); process.exit(1) })
