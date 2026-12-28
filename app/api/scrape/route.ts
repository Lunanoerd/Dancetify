import { runAllScrapers } from '@/lib/scrapers'
import { NextRequest } from 'next/server'

// Scheduled scraping runs in GitHub Actions (.github/workflows/scrape.yml),
// because Vercel functions have no Chromium for the Playwright scrapers.
// This route is kept for manual runs, e.g. against `next dev`.

async function scrape() {
  try {
    const result = await runAllScrapers()
    // Any failed studio makes the whole run a failure, so it can't look green
    return Response.json(result, { status: result.errors.length > 0 ? 500 : 200 })
  } catch (err) {
    return new Response(err instanceof Error ? err.message : 'Scrape failed', { status: 500 })
  }
}

// GET with Authorization: Bearer CRON_SECRET
export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization')
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  return scrape()
}

// Manual trigger via POST with x-scrape-secret header
export async function POST(request: NextRequest) {
  const secret = request.headers.get('x-scrape-secret')
  if (secret !== process.env.SCRAPE_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }
  return scrape()
}
