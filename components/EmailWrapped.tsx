'use client'

// Email Wrapped: a standalone report built only from booking emails.
// Everything happens in the browser. Nothing is saved to Dancetify and
// nothing from the user's class log is used.
// Look: the "Dancetify burgundy redesign" canvas.

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { guessGenre, isStudioEmail, parseBookingEmail, parseBookingEmails, STUDIO_NAMES, WRAPPED_GENRES, type ImportedClass, type RawEmail, type WrappedGenre } from '@/lib/email-import/parse'
import { fetchBookingEmails, isProviderConfigured, preloadProviders, type Provider } from '@/lib/email-import/providers'
import { buildReport, GENRE_SHORT, type Ranked } from '@/lib/email-import/report'
import { MonthlyChart } from './charts/MonthlyChart'
import { Divider, EmailWrappedCard, Sparkle } from './EmailWrappedCard'
import { BURGUNDY as B } from './burgundy'
import { HALO, REVEAL_CSS, REVEAL_WAIT, revealStyle, useCountUp } from './reveal'

type Step = 'choose' | 'loading' | 'review' | 'report' | 'error'

// The classes found are kept in this browser tab only (sessionStorage), so a
// refresh doesn't lose them. Closing the tab or Start over clears them, and
// nothing is sent to Dancetify.
const SAVED_KEY = 'dancetify-wrapped'
interface Saved { step: 'review' | 'report'; found: ImportedClass[]; selected: string[]; upcoming: number }

function readSaved(): Saved | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SAVED_KEY) ?? 'null') as Saved | null
    if (!s || (s.step !== 'review' && s.step !== 'report') || !Array.isArray(s.found) || !Array.isArray(s.selected)) return null
    return s
  } catch {
    return null
  }
}

function clearSaved() {
  try { sessionStorage.removeItem(SAVED_KEY) } catch { /* storage unavailable */ }
}

const IS_DEV = process.env.NODE_ENV === 'development'

// Gmail stays invite-only until Google verifies the app: only accounts added
// as test users in Google Cloud can sign in. People ask for access here.
const GMAIL_ACCESS_EMAIL = 'hello@dancetify.com'
const GMAIL_ACCESS_HREF = `mailto:${GMAIL_ACCESS_EMAIL}?subject=${encodeURIComponent('Gmail access for Dancetify Wrapped')}&body=${encodeURIComponent('Hi! Please add my Gmail address to Dancetify Wrapped: ')}`

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthName = (ym: string) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`

/** "Jan – Dec 2026", or "Dec 2025 – Nov 2026" across years. */
function rangeLabel(first: string, last: string): string {
  const [fy, fm] = [first.slice(0, 4), MONTHS[+first.slice(5, 7) - 1]]
  const [ly, lm] = [last.slice(0, 4), MONTHS[+last.slice(5, 7) - 1]]
  if (first.slice(0, 7) === last.slice(0, 7)) return `${lm} ${ly}`
  return fy === ly ? `${fm} – ${lm} ${ly}` : `${fm} ${fy} – ${lm} ${ly}`
}

/** "2026", or "2025–26" when the classes span two years. */
function yearLabel(first: string | null, last: string | null): string {
  if (!first || !last) return String(new Date().getFullYear())
  return first.slice(0, 4) === last.slice(0, 4) ? last.slice(0, 4) : `${first.slice(0, 4)}–${last.slice(2, 4)}`
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`

const goldPill: React.CSSProperties = {
  width: '100%', minHeight: 58, padding: '0 24px', border: 0, borderRadius: 29, background: B.gold, color: B.ink,
  fontFamily: B.display, fontWeight: 600, fontSize: 17, lineHeight: 1.1, cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 13,
}

const outlinePill: React.CSSProperties = {
  ...goldPill, background: 'transparent', color: B.cream, boxShadow: `inset 0 0 0 1px ${B.cream}`,
}

const textButton: React.CSSProperties = {
  minHeight: 44, padding: 0, border: 0, background: 'none', color: B.cream,
  fontFamily: 'inherit', fontWeight: 700, fontSize: 15, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer',
}

const sectionH: React.CSSProperties = { margin: 0, fontWeight: 700, fontSize: 17, lineHeight: 1.2, color: B.gold }

function Chevron({ color = B.ink }: { color?: string }) {
  return (
    <svg aria-hidden="true" width="8" height="13" viewBox="0 0 8 13" fill="none" stroke={color} strokeWidth="2" style={{ flex: 'none' }}>
      <path d="M1 1l5.5 5.5L1 12" />
    </svg>
  )
}

export function EmailWrapped() {
  const [step, setStep] = useState<Step>('choose')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [failedProvider, setFailedProvider] = useState<Provider | null>(null)
  const [found, setFound] = useState<ImportedClass[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [upcoming, setUpcoming] = useState(0)
  const [showCard, setShowCard] = useState(false)
  const [adding, setAdding] = useState(false)
  const rawEmails = useRef<RawEmail[]>([]) // kept only for the local debugging export

  // Load the sign-in code now, so the popup can open straight from the click.
  useEffect(() => { preloadProviders() }, [])

  // Back to the review list or report after a refresh in this tab
  useEffect(() => {
    const saved = readSaved()
    if (!saved) return
    // Kept from before Ballet and Contemporary were split
    setFound(saved.found.map(c => ((c.genre as string) === 'Ballet/Contemporary'
      ? { ...c, genre: guessGenre(c.className) === 'Contemporary' ? 'Contemporary' : 'Ballet' }
      : c)))
    setSelected(new Set(saved.selected))
    setUpcoming(saved.upcoming ?? 0)
    setStep(saved.step)
  }, [])

  useEffect(() => {
    if (step !== 'review' && step !== 'report') return
    const saved: Saved = { step, found, selected: [...selected], upcoming }
    try { sessionStorage.setItem(SAVED_KEY, JSON.stringify(saved)) } catch { /* storage full or off: just not kept */ }
  }, [step, found, selected, upcoming])
  // Each step starts at the top of the page
  useEffect(() => { window.scrollTo({ top: 0 }) }, [step])

  const chosen = useMemo(() => found.filter(c => selected.has(c.emailId)), [found, selected])
  const report = useMemo(() => buildReport(chosen), [chosen])

  async function connect(provider: Provider) {
    clearSaved()
    setStep('loading')
    setError('')
    setFailedProvider(null)
    setProgress('Waiting for you to sign in…')
    try {
      const emails = await fetchBookingEmails(provider, setProgress)
      rawEmails.current = IS_DEV ? emails : []
      setProgress('Finding your classes…')
      // Only classes that have already happened go into the report.
      const today = new Date().toLocaleDateString('en-CA') // local YYYY-MM-DD
      const all = parseBookingEmails(emails)
      const classes = all.filter(c => c.classDate <= today)
      setUpcoming(all.length - classes.length)
      setFound(classes)
      setSelected(new Set(classes.map(c => c.emailId)))
      setStep('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      setFailedProvider(provider)
      setStep('error')
    }
  }

  function toggle(id: string) {
    setSelected(s => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // A class the emails missed, added by hand. It counts like any other class
  // (1 hour, as there's no end time) and is kept only in this tab.
  function addClass(c: ImportedClass) {
    setFound(f => [c, ...f])
    setSelected(s => new Set(s).add(c.emailId))
    setAdding(false)
  }

  function removeClass(id: string) {
    setFound(f => f.filter(c => c.emailId !== id))
    setSelected(s => { const next = new Set(s); next.delete(id); return next })
  }

  function setGenre(id: string, genre: WrappedGenre) {
    setFound(f => f.map(c => (c.emailId === id ? { ...c, genre } : c)))
  }

  // Local development only: saves the studio booking emails from this import as
  // a file, so the parser can be checked against real emails. Never on the live site.
  function downloadSamples() {
    const samples = rawEmails.current
      .filter(e => isStudioEmail(e) || parseBookingEmail(e))
      .map(e => ({ id: e.id, from: e.from, subject: e.subject, date: e.date, text: e.text.slice(0, 6000) }))
    const url = URL.createObjectURL(new Blob([JSON.stringify(samples, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'dancetify-email-samples.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  function startOver() {
    clearSaved()
    setAdding(false)
    setFound([])
    setSelected(new Set())
    setUpcoming(0)
    setStep('choose')
  }

  const gmailReady = isProviderConfigured('gmail')
  const outlookReady = isProviderConfigured('outlook')
  const range = report.firstDate && report.lastDate ? rangeLabel(report.firstDate, report.lastDate) : ''
  const allTicked = selected.size === found.length

  return (
    <div className="ew" style={{
      minHeight: '100vh', ...B.floor(360, 168), color: B.cream,
      fontFamily: B.body, fontWeight: 600, fontSize: 15, lineHeight: 1.35,
    }}>
      {/* Native dropdown lists can't inherit the burgundy, so give their options a light sheet */}
      <style>{`.ew option{color:${B.ink};background:#FFF9E8}.ew :focus-visible{outline:2px solid ${B.gold};outline-offset:2px}`}</style>

      <div style={{ maxWidth: 480, margin: '0 auto', padding: '10px 20px 120px' }}>
        <header style={{ height: 44, display: 'flex', alignItems: 'center' }}>
          <Link href="/" aria-label="Dancetify home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={B.logo} alt="Dancetify" style={{ display: 'block', width: 182, height: 'auto', aspectRatio: '1549 / 186' }} />
          </Link>
        </header>

        <h1 style={{ margin: '22px 0 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
          <span style={{ fontFamily: B.display, fontSize: 'clamp(52px, 16vw, 68px)', fontWeight: 600, lineHeight: 0.95, letterSpacing: '-.035em' }}>WRAPPED</span>
          <Divider size={17} />
          <span style={{ fontWeight: 700, fontSize: 16, letterSpacing: '.2em', textIndent: '.2em', textTransform: 'uppercase', lineHeight: 1.2 }}>
            {step === 'report' && range ? range : 'from your inbox'}
          </span>
        </h1>

        {step === 'choose' && (
          <section style={{ marginTop: 28, textAlign: 'center' }}>
            <p style={{ margin: '0 auto', maxWidth: 340, fontSize: 19, textWrap: 'balance' }}>
              Connect your email and we&apos;ll turn a year of dance class bookings into your Wrapped.
            </p>
            <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button type="button" style={{ ...goldPill, opacity: outlookReady ? 1 : 0.45, cursor: outlookReady ? 'pointer' : 'not-allowed' }} disabled={!outlookReady} onClick={() => connect('outlook')}>
                {outlookReady ? <>Connect Outlook / Hotmail <Chevron /></> : 'Outlook · coming soon'}
              </button>
              <button type="button" style={{ ...outlinePill, opacity: gmailReady ? 1 : 0.45, cursor: gmailReady ? 'pointer' : 'not-allowed' }} disabled={!gmailReady} onClick={() => connect('gmail')}>
                {gmailReady ? <>Connect Gmail · invite only <Chevron /></> : 'Gmail · coming soon'}
              </button>
            </div>
            {gmailReady && <GmailAccessNote />}
            {!gmailReady && !outlookReady && (
              <p style={{ margin: '14px 0 0', fontSize: 14 }}>Email import isn&apos;t set up yet.</p>
            )}
            <ul style={{ margin: '30px 0 0', padding: '18px 0 0', borderTop: `1px solid ${B.line}`, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', fontSize: 14.5 }}>
              <Point>Your emails are read in your browser only. Nothing from your inbox is saved to Dancetify.</Point>
              <Point>We look for booking confirmations from the last 12 months, and don&apos;t keep access afterwards.</Point>
              <Point>This is separate from your Progress page: nothing is added to your class log.</Point>
            </ul>
          </section>
        )}

        {step === 'loading' && (
          <section aria-live="polite" style={{ marginTop: 60, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, textAlign: 'center' }}>
            <Sparkle size={30} />
            <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>{progress}</p>
          </section>
        )}

        {step === 'review' && (
          <section style={{ marginTop: 28 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
              <h2 style={{ margin: 0, fontFamily: B.display, fontSize: 28, fontWeight: 600, lineHeight: 1, letterSpacing: '-.02em', color: B.gold }}>
                {found.length === 0 ? 'No classes found' : plural(found.length, 'class')}
              </h2>
              {found.length > 0 && (
                <button type="button" onClick={() => setSelected(allTicked ? new Set() : new Set(found.map(c => c.emailId)))} style={textButton}>
                  {allTicked ? 'Untick all' : 'Tick all'}
                </button>
              )}
            </div>
            <p style={{ margin: '10px 0 16px', fontSize: 15 }}>
              {found.length === 0
                ? 'We couldn\'t find any dance class booking confirmations from the last 12 months.'
                : 'Untick anything that isn\'t a class you went to, and fix a style if we guessed wrong.'}
              {upcoming > 0 && ` ${plural(upcoming, 'upcoming class')} ${upcoming === 1 ? 'isn\'t' : 'aren\'t'} included, since you haven't been yet.`}
            </p>

            {adding ? (
              <AddClassForm
                studios={[...new Set([...found.map(c => c.studioName), ...STUDIO_NAMES])].filter(Boolean).sort()}
                instructors={[...new Set(found.map(c => c.instructor))].filter(Boolean).sort()}
                onAdd={addClass}
                onCancel={() => setAdding(false)}
              />
            ) : (
              <button type="button" style={{ ...outlinePill, minHeight: 48, fontSize: 15, marginBottom: 16 }} onClick={() => setAdding(true)}>
                + Add a class we missed
              </button>
            )}

            {found.map(c => {
              const on = selected.has(c.emailId)
              const manual = isManual(c)
              const title = manual ? `${GENRE_SHORT[c.genre] ?? c.genre} class` : c.className
              return (
                <article key={c.emailId} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', columnGap: 10, padding: '14px 0', borderTop: `1px solid ${B.line}`, opacity: on ? 1 : 0.5 }}>
                  <input
                    id={`c-${c.emailId}`}
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(c.emailId)}
                    style={{ width: 22, height: 22, margin: '1px 0 0', accentColor: B.gold, cursor: 'pointer' }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                    <label htmlFor={`c-${c.emailId}`} style={{ fontFamily: B.display, fontSize: 14.5, fontWeight: 600, lineHeight: 1.35, textWrap: 'pretty', cursor: 'pointer' }}>
                      {title}
                      {manual && <span style={{ marginLeft: 8, fontFamily: B.body, fontWeight: 700, fontSize: 12.5, color: B.gold, whiteSpace: 'nowrap' }}>Added by you</span>}
                    </label>
                    <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4, columnGap: 12 }}>
                      <span style={{ fontWeight: 700, fontSize: 15.5 }}>{c.instructor || c.studioName}</span>
                      <GenrePicker value={c.genre} onChange={g => setGenre(c.emailId, g)} label={`Style for ${title}`} />
                    </span>
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14.5 }}>
                      <span>
                        {c.instructor ? `${c.studioName} · ` : ''}
                        {manual ? monthName(c.classDate.slice(0, 7)) : c.classDate.split('-').reverse().join('/')}
                        {c.startTime ? ` · ${c.startTime}` : ''}
                      </span>
                      {manual && (
                        <button type="button" onClick={() => removeClass(c.emailId)} style={{ ...textButton, minHeight: 0, fontSize: 14 }}>Remove</button>
                      )}
                    </span>
                  </div>
                </article>
              )
            })}

            {found.length > 0 && !adding && (
              <div style={{ position: 'sticky', bottom: 92, zIndex: 2, marginTop: 8, paddingTop: 12 }}>
                <button type="button" style={{ ...goldPill, opacity: chosen.length ? 1 : 0.45, boxShadow: '0 10px 30px rgba(22, 2, 7, .45)' }} disabled={chosen.length === 0} onClick={() => setStep('report')}>
                  See my Wrapped · {plural(chosen.length, 'class')} <Chevron />
                </button>
              </div>
            )}
            <button type="button" style={{ ...outlinePill, marginTop: 12 }} onClick={startOver}>
              {found.length === 0 ? 'Try another account' : 'Start over'}
            </button>
            {IS_DEV && rawEmails.current.length > 0 && (
              <div style={{ textAlign: 'center', marginTop: 8 }}>
                <button type="button" onClick={downloadSamples} style={{ ...textButton, fontSize: 13, fontWeight: 600, opacity: 0.8 }}>
                  Download email samples (local testing only)
                </button>
              </div>
            )}
          </section>
        )}

        {step === 'report' && (
          <section style={{ marginTop: 30 }}>
            {/* Blurred when the report opens, then revealed in turn. Replays each time. */}
            <style>{REVEAL_CSS}</style>
            <dl style={{ margin: 0, display: 'flex', gap: 22 }}>
              <BigStat label="Total classes" value={report.total} delay={REVEAL_WAIT} />
              <div aria-hidden="true" style={{ width: 1, background: B.line }} />
              <BigStat label="Hours on the dance floor" value={Math.round(report.totalHours)} delay={REVEAL_WAIT + 300} />
            </dl>
            <dl style={{ margin: '22px 0 0', paddingTop: 16, borderTop: `1px solid ${B.line}`, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <SmallStat label="Studios" value={report.studios} delay={REVEAL_WAIT + 700} />
              <SmallStat label="Teachers" value={report.teachers} delay={REVEAL_WAIT + 850} />
            </dl>

            <Ranking title="Top 3 genres" items={report.topGenres} sizes={[40, 30, 23]} label={g => GENRE_SHORT[g] ?? g} delay={REVEAL_WAIT + 1300} />
            <Ranking title="Top 3 instructors" items={report.topInstructors} sizes={[26, 22, 19]} delay={REVEAL_WAIT + 2100} />
            <Ranking title="Top studios" items={report.topStudios} sizes={[22, 19, 17]} />

            {report.busiestMonth && (
              <section style={{ marginTop: 26, paddingTop: 16, borderTop: `1px solid ${B.line}` }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
                  <h2 style={sectionH}>Busiest month</h2>
                  <span style={{ fontWeight: 700 }}>{plural(report.monthCounts[report.busiestMonth], 'class')}</span>
                </div>
                <p style={{ margin: '6px 0 0', fontFamily: B.display, fontSize: 26, fontWeight: 600, letterSpacing: '-.02em' }}>{monthName(report.busiestMonth)}</p>
                <div style={{ marginTop: 14 }}>
                  <MonthlyChart monthCounts={report.monthCounts} barColor={B.gold} tickColor={B.cream} tooltipColor={B.ink} />
                </div>
              </section>
            )}

            <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <button type="button" style={goldPill} onClick={() => setShowCard(true)}>
                <Sparkle size={15} color={B.ink} /> Get my Wrapped card
              </button>
              <button type="button" style={outlinePill} onClick={() => setStep('review')}>Edit classes</button>
            </div>
            <p style={{ margin: '14px 0 0', fontSize: 14, textAlign: 'center' }}>
              This report isn&apos;t saved anywhere. Download your card to keep it.
            </p>
          </section>
        )}

        {step === 'error' && (
          <section role="alert" style={{ marginTop: 40, textAlign: 'center' }}>
            <p style={{ margin: '0 0 22px', fontWeight: 700, fontSize: 18, textWrap: 'balance' }}>{error}</p>
            {failedProvider === 'gmail' && (
              <p style={{ margin: '-6px auto 22px', maxWidth: 340, fontSize: 15, textWrap: 'balance' }}>
                If Google said access is blocked, your Gmail isn&apos;t on the invite list yet.{' '}
                <a href={GMAIL_ACCESS_HREF} style={{ color: B.gold, fontWeight: 700 }}>Ask for access</a>{' '}
                and we&apos;ll add you, or use Outlook / Hotmail.
              </p>
            )}
            <button type="button" style={goldPill} onClick={() => setStep('choose')}>Try again <Chevron /></button>
          </section>
        )}
      </div>

      {showCard && (
        <EmailWrappedCard report={report} year={yearLabel(report.firstDate, report.lastDate)} onClose={() => setShowCard(false)} />
      )}
    </div>
  )
}

function GmailAccessNote() {
  return (
    <p style={{ margin: '14px auto 0', maxWidth: 340, fontSize: 14, textWrap: 'balance' }}>
      Gmail is invite-only while Google reviews Dancetify. Email{' '}
      <a href={GMAIL_ACCESS_HREF} style={{ color: B.gold, fontWeight: 700 }}>{GMAIL_ACCESS_EMAIL}</a>{' '}
      for access.
    </p>
  )
}

function Point({ children }: { children: React.ReactNode }) {
  return (
    <li style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
      <span style={{ position: 'relative', top: 2 }}><Sparkle size={11} /></span>
      <span>{children}</span>
    </li>
  )
}

function GenrePicker({ value, onChange, label }: { value: WrappedGenre; onChange: (g: WrappedGenre) => void; label: string }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <select
        aria-label={label}
        value={value}
        onChange={e => onChange(e.target.value as WrappedGenre)}
        style={{
          height: 34, padding: '0 30px 0 14px', border: `1px solid ${B.gold}`, borderRadius: 17, background: 'transparent',
          color: B.gold, fontFamily: 'inherit', fontWeight: 700, fontSize: 14, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
        }}
      >
        {WRAPPED_GENRES.map(g => <option key={g} value={g}>{GENRE_SHORT[g] ?? g}</option>)}
      </select>
      <svg aria-hidden="true" width="10" height="7" viewBox="0 0 12 8" fill="none" stroke={B.gold} strokeWidth="2" style={{ position: 'absolute', right: 12, top: 14, pointerEvents: 'none' }}>
        <path d="M1 1l5 5 5-5" />
      </svg>
    </span>
  )
}

function BigStat({ label, value, delay }: { label: string; value: number; delay: number }) {
  const shown = useCountUp(value, delay)
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', gap: 12 }}>
      <dt style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.2 }}>{label}</dt>
      <dd
        className="ew-reveal"
        aria-label={String(value)}
        style={{
          margin: 0, fontFamily: B.display, fontSize: value >= 1000 ? 54 : 72, fontWeight: 600, lineHeight: 0.85, letterSpacing: '-.05em',
          color: B.gold, textShadow: HALO, transformOrigin: '20% 70%', ...revealStyle('number', delay),
        }}
      >
        {shown}
      </dd>
    </div>
  )
}

function SmallStat({ label, value, delay }: { label: string; value: number; delay: number }) {
  const shown = useCountUp(value, delay)
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
      <dd className="ew-reveal" aria-label={String(value)} style={{ margin: 0, fontFamily: B.display, fontSize: 30, fontWeight: 600, lineHeight: 1, letterSpacing: '-.03em', transformOrigin: '0 70%', ...revealStyle('number', delay) }}>{shown}</dd>
      <dt style={{ fontWeight: 700, fontSize: 15 }}>{label}</dt>
    </div>
  )
}

function Ranking({ title, items, sizes, label, delay }: { title: string; items: Ranked[]; sizes: number[]; label?: (s: string) => string; delay?: number }) {
  if (items.length === 0) return null
  return (
    <section style={{ marginTop: 26, paddingTop: 16, borderTop: `1px solid ${B.line}` }}>
      <h2 style={sectionH}>{title}</h2>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {items.map((it, i) => (
          <li
            key={it.name}
            className={delay === undefined ? undefined : 'ew-reveal'}
            style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 14, paddingTop: i === 0 ? 10 : 6, ...(delay === undefined ? {} : revealStyle('item', delay + i * 220)) }}
          >
            <span style={{ minWidth: 0, fontFamily: B.display, fontSize: fitSize(label ? label(it.name) : it.name, sizes[i]), fontWeight: 600, lineHeight: 1.15, letterSpacing: '-.03em', overflowWrap: 'anywhere' }}>
              {label ? label(it.name) : it.name}
            </span>
            <span style={{ flex: 'none', fontWeight: 700, fontSize: 15 }}>{plural(it.count, 'class')}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/**
 * Shrinks a ranking name so it fits on one line beside its count, on any
 * phone width: about 0.8em a letter in Unbounded, and ~135px kept for the
 * page padding and "12 classes". Very long names still wrap.
 */
function fitSize(text: string, size: number): string {
  if (text.length <= 6) return `${size}px`
  return `max(17px, min(${size}px, calc((min(100vw, 480px) - 135px) / ${(text.length * 0.8).toFixed(2)})))`
}

const isManual = (c: ImportedClass) => c.emailId.startsWith('manual-')

const fieldStyle: React.CSSProperties = {
  width: '100%', height: 48, boxSizing: 'border-box', padding: '0 14px', border: `1px solid ${B.line}`, borderRadius: 12,
  background: 'rgba(22, 2, 7, .25)', color: B.cream, fontFamily: 'inherit', fontWeight: 700, fontSize: 16,
}
const SELECT_ARROW = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="#F8E3A4" stroke-width="2"><path d="M1 1l5 5 5-5"/></svg>')}")`
const selectStyle: React.CSSProperties = {
  ...fieldStyle, paddingRight: 38, appearance: 'none', WebkitAppearance: 'none', cursor: 'pointer',
  backgroundImage: SELECT_ARROW, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center',
}

/** Add a class by hand: just studio, instructor, style and month. */
function AddClassForm({ studios, instructors, onAdd, onCancel }: {
  studios: string[]; instructors: string[]; onAdd: (c: ImportedClass) => void; onCancel: () => void
}) {
  const now = new Date()
  const thisYear = now.getFullYear()
  const [studio, setStudio] = useState('')
  const [instructor, setInstructor] = useState('')
  const [genre, setGenre] = useState<WrappedGenre | ''>('')
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(thisYear)
  const [problem, setProblem] = useState('')
  const future = year === thisYear && month > now.getMonth() + 1
  // A problem message goes once they change something
  useEffect(() => { setProblem('') }, [studio, instructor, genre, month, year])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!studio.trim()) return setProblem('Add the studio.')
    if (!genre) return setProblem('Choose a style.')
    if (future) return setProblem('Choose a month you\'ve already danced in.')
    onAdd({
      emailId: `manual-${Date.now()}`,
      studioName: studio.trim(),
      className: '',
      instructor: instructor.trim(),
      genre,
      classDate: `${year}-${String(month).padStart(2, '0')}-01`,
      startTime: null,
      endTime: null,
    })
  }

  const field = (id: string, label: string, input: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={id} style={{ fontSize: 14.5, fontWeight: 700 }}>{label}</label>
      {input}
    </div>
  )

  return (
    <form onSubmit={submit} style={{ margin: '0 0 18px', padding: 16, border: `1px solid ${B.line}`, borderRadius: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h3 style={{ margin: 0, fontFamily: B.display, fontSize: 18, fontWeight: 600, color: B.gold }}>Add a class</h3>
      {field('ew-add-studio', 'Studio', <input id="ew-add-studio" list="ew-studios" value={studio} onChange={e => setStudio(e.target.value)} placeholder="e.g. The Manor LDN" autoComplete="off" style={fieldStyle} />)}
      <datalist id="ew-studios">{studios.map(s => <option key={s} value={s} />)}</datalist>
      {field('ew-add-instructor', 'Instructor', <input id="ew-add-instructor" list="ew-instructors" value={instructor} onChange={e => setInstructor(e.target.value)} placeholder="Leave blank if you're not sure" autoComplete="off" style={fieldStyle} />)}
      <datalist id="ew-instructors">{instructors.map(s => <option key={s} value={s} />)}</datalist>
      {field('ew-add-style', 'Style', (
        <select id="ew-add-style" value={genre} onChange={e => setGenre(e.target.value as WrappedGenre)} style={selectStyle}>
          <option value="" disabled>Choose a style</option>
          {WRAPPED_GENRES.map(g => <option key={g} value={g}>{GENRE_SHORT[g] ?? g}</option>)}
        </select>
      ))}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {field('ew-add-month', 'Month', (
          <select id="ew-add-month" value={month} onChange={e => setMonth(+e.target.value)} style={selectStyle}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        ))}
        {field('ew-add-year', 'Year', (
          <select id="ew-add-year" value={year} onChange={e => setYear(+e.target.value)} style={selectStyle}>
            {[thisYear, thisYear - 1, thisYear - 2].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        ))}
      </div>
      {problem && <p role="alert" style={{ margin: 0, fontWeight: 700, color: B.gold }}>{problem}</p>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" style={{ ...goldPill, minHeight: 48, fontSize: 15 }}>Add class</button>
        <button type="button" onClick={onCancel} style={{ ...outlinePill, minHeight: 48, fontSize: 15 }}>Cancel</button>
      </div>
    </form>
  )
}
