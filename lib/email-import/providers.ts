'use client'

// One-click mailbox connectors. Everything here runs in the user's browser:
// the access token stays in memory, emails are fetched straight from
// Google / Microsoft, parsed locally, and never sent to Dancetify's server.

import type { IPublicClientApplication } from '@azure/msal-browser'
import { BOOKING_SENDERS, SEARCH_KEYWORDS, STUDIO_SEARCH_TERMS, htmlToText, type RawEmail } from './parse'

const MAX_EMAILS = 500
const LOOKBACK_MONTHS = 12

export type Provider = 'gmail' | 'outlook'

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ''
export const MICROSOFT_CLIENT_ID = process.env.NEXT_PUBLIC_MICROSOFT_CLIENT_ID ?? ''

export function isProviderConfigured(p: Provider): boolean {
  return p === 'gmail' ? !!GOOGLE_CLIENT_ID : !!MICROSOFT_CLIENT_ID
}

type Progress = (msg: string) => void

const POPUP_BLOCKED = 'Your browser blocked the sign-in window. Allow pop-ups for Dancetify and try again.'

/**
 * Loads the Google and Microsoft sign-in code ahead of time. Call this when the
 * import dialog opens: browsers (Safari especially) block a sign-in popup that
 * opens only after a slow download that started on the click.
 */
export function preloadProviders(): void {
  if (isProviderConfigured('gmail')) loadGoogleScript().catch(() => {})
  if (isProviderConfigured('outlook')) getMsal().catch(() => {})
}

// ─── Gmail ──────────────────────────────────────────────────────────────────

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'

interface GoogleTokenResponse { access_token?: string; error?: string }
interface GoogleOAuth2 {
  initTokenClient(cfg: {
    client_id: string
    scope: string
    callback: (r: GoogleTokenResponse) => void
    error_callback?: (e: { type: string }) => void
  }): { requestAccessToken(): void }
  revoke(token: string, done?: () => void): void
}
declare global {
  interface Window { google?: { accounts: { oauth2: GoogleOAuth2 } } }
}

let googleScript: Promise<void> | null = null

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  googleScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      s.remove()
      googleScript = null // allow a retry
      reject(new Error('Could not load Google sign-in'))
    }
    document.head.appendChild(s)
  })
  return googleScript
}

async function getGoogleToken(): Promise<string> {
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GMAIL_SCOPE,
      callback: r => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error ?? 'Google sign-in failed'))),
      error_callback: e => reject(new Error(
        e.type === 'popup_closed' ? 'Sign-in window was closed'
          : e.type === 'popup_failed_to_open' ? POPUP_BLOCKED
            : 'Google sign-in failed',
      )),
    })
    client.requestAccessToken()
  })
}

export function buildGmailQuery(): string {
  const senders = BOOKING_SENDERS.map(d => `from:${d}`).join(' OR ')
  const studios = STUDIO_SEARCH_TERMS.map(t => (t.includes(' ') ? `"${t}"` : t)).join(' OR ')
  const keywords = SEARCH_KEYWORDS.map(k => `"${k}"`).join(' OR ')
  // (a booking sender OR a studio name OR a booking phrase) AND about a class/dance
  return `newer_than:${LOOKBACK_MONTHS}m {${senders} ${studios} ${keywords}} {class dance booked booking} -category:promotions`
}

interface GmailPart { mimeType?: string; body?: { data?: string }; parts?: GmailPart[] }
interface GmailMessage {
  id: string
  internalDate: string
  payload: GmailPart & { headers: { name: string; value: string }[] }
}

function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}

function extractGmailBody(part: GmailPart): { plain: string; html: string } {
  let plain = ''
  let html = ''
  const walk = (p: GmailPart) => {
    if (p.body?.data) {
      if (p.mimeType === 'text/plain' && !plain) plain = decodeBase64Url(p.body.data)
      if (p.mimeType === 'text/html' && !html) html = decodeBase64Url(p.body.data)
    }
    p.parts?.forEach(walk)
  }
  walk(part)
  return { plain, html }
}

async function gmailFetch<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Gmail request failed (${res.status})`)
  return res.json() as Promise<T>
}

async function fetchGmail(onProgress: Progress): Promise<RawEmail[]> {
  const token = await getGoogleToken()
  try {
    onProgress('Searching your inbox…')
    const q = encodeURIComponent(buildGmailQuery())
    const ids: string[] = []
    let pageToken = ''
    do {
      const page = await gmailFetch<{ messages?: { id: string }[]; nextPageToken?: string }>(
        token, `messages?q=${q}&maxResults=100${pageToken ? `&pageToken=${pageToken}` : ''}`,
      )
      ids.push(...(page.messages ?? []).map(m => m.id))
      pageToken = page.nextPageToken ?? ''
    } while (pageToken && ids.length < MAX_EMAILS)

    const emails: RawEmail[] = []
    const batchSize = 10
    for (let i = 0; i < Math.min(ids.length, MAX_EMAILS); i += batchSize) {
      onProgress(`Reading booking emails… ${Math.min(i + batchSize, ids.length)} of ${ids.length}`)
      const batch = await Promise.all(
        ids.slice(i, i + batchSize).map(id => gmailFetch<GmailMessage>(token, `messages/${id}?format=full`)),
      )
      for (const m of batch) {
        const header = (n: string) => m.payload.headers.find(h => h.name.toLowerCase() === n)?.value ?? ''
        const { plain, html } = extractGmailBody(m.payload)
        emails.push({
          id: m.id,
          from: header('from'),
          subject: header('subject'),
          date: new Date(Number(m.internalDate)).toISOString(),
          text: html ? htmlToText(html) : plain,
        })
      }
    }
    return emails
  } finally {
    // Drop Dancetify's access as soon as we're done reading.
    window.google?.accounts.oauth2.revoke(token)
  }
}

// ─── Outlook / Hotmail (Microsoft Graph) ────────────────────────────────────

let msalClient: Promise<IPublicClientApplication> | null = null

function getMsal(): Promise<IPublicClientApplication> {
  msalClient ??= import('@azure/msal-browser')
    .then(({ createStandardPublicClientApplication }) => createStandardPublicClientApplication({
      auth: {
        clientId: MICROSOFT_CLIENT_ID,
        authority: 'https://login.microsoftonline.com/common',
        redirectUri: `${window.location.origin}/auth/outlook-redirect`,
      },
      cache: { cacheLocation: 'sessionStorage' },
    }))
    .catch(e => {
      msalClient = null // allow a retry
      throw e
    })
  return msalClient
}

async function getMicrosoftToken(): Promise<string> {
  const msal = await getMsal()
  try {
    const result = await msal.acquireTokenPopup({ scopes: ['Mail.Read'], prompt: 'select_account' })
    return result.accessToken
  } catch (e) {
    const code = (e as { errorCode?: string }).errorCode
    if (code === 'user_cancelled') throw new Error('Sign-in window was closed')
    if (code === 'popup_window_error' || code === 'empty_window_error') throw new Error(POPUP_BLOCKED)
    throw new Error('Microsoft sign-in failed')
  } finally {
    // Forget the account locally once we have the one-off token.
    await msal.clearCache().catch(() => {})
  }
}

interface GraphMessage {
  id: string
  subject: string
  receivedDateTime: string
  from?: { emailAddress?: { name?: string; address?: string } }
  body?: { contentType: string; content: string }
}

async function fetchOutlook(onProgress: Progress): Promise<RawEmail[]> {
  const token = await getMicrosoftToken()
  onProgress('Searching your inbox…')

  const since = new Date()
  since.setMonth(since.getMonth() - LOOKBACK_MONTHS)
  const sinceStr = since.toISOString().slice(0, 10)

  // Graph $search uses KQL. Run a few focused searches and merge them.
  const searches = [
    `(booking OR booked OR confirmation) AND (class OR dance) AND received>=${sinceStr}`,
    ...STUDIO_SEARCH_TERMS.map(t => `"${t}" AND (booking OR booked) AND received>=${sinceStr}`),
  ]

  const byId = new Map<string, RawEmail>()
  for (const [i, kql] of searches.entries()) {
    onProgress(`Searching your inbox… (${i + 1}/${searches.length})`)
    let url: string | null =
      `https://graph.microsoft.com/v1.0/me/messages?$search=${encodeURIComponent(`"${kql.replace(/"/g, '\\"')}"`)}` +
      `&$select=id,subject,from,receivedDateTime,body&$top=50`
    while (url && byId.size < MAX_EMAILS) {
      const res: Response = await fetch(url, {
        // Ask for the original HTML body: Outlook's own text conversion can flatten
        // "Date: … Class Name: …" lines together. htmlToText keeps the layout.
        headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="html"' },
      })
      if (!res.ok) throw new Error(`Outlook request failed (${res.status})`)
      const page: { value: GraphMessage[]; '@odata.nextLink'?: string } = await res.json()
      for (const m of page.value) {
        if (byId.has(m.id)) continue
        const name = m.from?.emailAddress?.name ?? ''
        const addr = m.from?.emailAddress?.address ?? ''
        byId.set(m.id, {
          id: m.id,
          from: `${name} <${addr}>`,
          subject: m.subject ?? '',
          date: m.receivedDateTime,
          text: m.body?.contentType?.toLowerCase() === 'html' ? htmlToText(m.body.content) : (m.body?.content ?? ''),
        })
      }
      url = page['@odata.nextLink'] ?? null
    }
  }
  return [...byId.values()]
}

export async function fetchBookingEmails(provider: Provider, onProgress: Progress): Promise<RawEmail[]> {
  return provider === 'gmail' ? fetchGmail(onProgress) : fetchOutlook(onProgress)
}
