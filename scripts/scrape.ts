import 'dotenv/config'
import { runAllScrapers } from '../lib/scrapers'

async function main() {
  console.log('Running all scrapers...')
  const result = await runAllScrapers()
  console.log(`Done. Added/updated ${result.added} classes.`)
  if (result.errors.length > 0) {
    console.error('Errors:')
    for (const e of result.errors) {
      console.error(`  ${e.studio}: ${e.error}`)
      // Surface each failure as an annotation on the GitHub Actions run
      if (process.env.GITHUB_ACTIONS) console.log(`::error title=${e.studio} scrape failed::${e.error}`)
    }
    // Non-zero exit so the scheduled job fails and GitHub sends a notification
    process.exit(1)
  }
  process.exit(0)
}

main().catch(e => { console.error(e); process.exit(1) })
