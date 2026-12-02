'use client'

import { useState } from 'react'
import { parseBookingEmails, type ImportedClass } from '@/lib/email-import/parse'
import { fetchBookingEmails, isProviderConfigured, type Provider } from '@/lib/email-import/providers'
import { GENRES, GENRE_COLORS, type Genre } from '@/lib/types'

interface Props {
  onClose: () => void
  onSaved: () => void
}

type Step = 'choose' | 'loading' | 'review' | 'saving' | 'done' | 'error'

const btn: React.CSSProperties = {
  border: '1px solid var(--line)',
  background: 'var(--panel2)',
  color: 'var(--ink)',
  fontFamily: 'inherit',
  fontWeight: 800,
  fontSize: '13px',
  padding: '12px 18px',
  borderRadius: '999px',
  cursor: 'pointer',
  width: '100%',
}

const primaryBtn: React.CSSProperties = {
  ...btn,
  border: 'none',
  background: 'linear-gradient(120deg, var(--accent), #9B6DFF)',
  color: '#fff',
}

export function EmailImportModal({ onClose, onSaved }: Props) {
  const [step, setStep] = useState<Step>('choose')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [found, setFound] = useState<ImportedClass[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [result, setResult] = useState<{ added: number; skipped: number } | null>(null)

  async function connect(provider: Provider) {
    setStep('loading')
    setError('')
    setProgress('Waiting for you to sign in…')
    try {
      const emails = await fetchBookingEmails(provider, setProgress)
      setProgress('Finding your classes…')
      const classes = parseBookingEmails(emails)
      setFound(classes)
      setSelected(new Set(classes.map(c => c.emailId)))
      setStep('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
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

  function setGenre(id: string, genre: Genre) {
    setFound(f => f.map(c => (c.emailId === id ? { ...c, genre } : c)))
  }

  async function save() {
    setStep('saving')
    try {
      // Only these parsed fields are sent — no email content.
      const classes = found
        .filter(c => selected.has(c.emailId))
        .map(({ studioName, className, instructor, genre, classDate, startTime, endTime }) =>
          ({ studioName, className, instructor, genre, classDate, startTime, endTime }))
      const res = await fetch('/api/log/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classes }),
      })
      if (!res.ok) throw new Error('Could not save your classes')
      setResult(await res.json())
      setStep('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      setStep('error')
    }
  }

  const gmailReady = isProviderConfigured('gmail')
  const outlookReady = isProviderConfigured('outlook')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl"
        style={{ background: 'var(--sheet-bg)', color: 'var(--ink)', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
        onClick={e => e.stopPropagation()}
      >
        <button type="button" onClick={onClose} aria-label="Close"
          style={{ position: 'absolute', top: 14, right: 16, color: 'var(--muted)', fontSize: 18, background: 'none', border: 'none', cursor: 'pointer' }}>
          ✕
        </button>

        <h2 style={{ fontFamily: 'var(--font-unbounded, sans-serif)', fontWeight: 600, fontSize: '17px', marginBottom: '6px' }}>
          Import classes from email
        </h2>

        {step === 'choose' && (
          <>
            <p style={{ color: 'var(--muted)', fontWeight: 700, fontSize: '12px', marginBottom: '16px', lineHeight: 1.5 }}>
              We&apos;ll look for dance class booking confirmations from the last 12 months and build your Wrapped.
              Your emails are read in your browser only. Dancetify never stores them, and access is
              removed as soon as the import finishes.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button style={{ ...btn, opacity: gmailReady ? 1 : 0.5 }} disabled={!gmailReady} onClick={() => connect('gmail')}>
                Connect Gmail
              </button>
              <button style={{ ...btn, opacity: outlookReady ? 1 : 0.5 }} disabled={!outlookReady} onClick={() => connect('outlook')}>
                Connect Outlook / Hotmail
              </button>
            </div>
            {!gmailReady && !outlookReady && (
              <p style={{ color: 'var(--muted)', fontSize: '11px', fontWeight: 700, marginTop: '12px' }}>
                Email import isn&apos;t set up yet.
              </p>
            )}
          </>
        )}

        {(step === 'loading' || step === 'saving') && (
          <p style={{ color: 'var(--muted)', fontWeight: 700, fontSize: '13px', padding: '28px 0', textAlign: 'center' }}>
            {step === 'saving' ? 'Saving your classes…' : progress}
          </p>
        )}

        {step === 'review' && (
          <>
            <p style={{ color: 'var(--muted)', fontWeight: 700, fontSize: '12px', marginBottom: '12px' }}>
              {found.length === 0
                ? 'We couldn\'t find any booking confirmations. You can still add classes manually.'
                : `Found ${found.length} class${found.length === 1 ? '' : 'es'}. Untick any that aren't right.`}
            </p>
            <div style={{ overflowY: 'auto', flex: 1, marginBottom: '14px' }}>
              {found.map(c => (
                <label key={c.emailId} style={{
                  display: 'flex', gap: '10px', alignItems: 'flex-start',
                  padding: '10px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer',
                }}>
                  <input type="checkbox" checked={selected.has(c.emailId)} onChange={() => toggle(c.emailId)} style={{ marginTop: 3 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '12.5px' }}>{c.className}</div>
                    <div style={{ color: 'var(--muted)', fontWeight: 700, fontSize: '11px', marginTop: '1px' }}>
                      {c.studioName}{c.instructor ? ` · ${c.instructor}` : ''} · {c.classDate.split('-').reverse().join('/')}
                      {c.startTime ? ` · ${c.startTime}` : ''}
                    </div>
                  </div>
                  <select
                    value={c.genre}
                    onChange={e => setGenre(c.emailId, e.target.value as Genre)}
                    onClick={e => e.stopPropagation()}
                    style={{
                      fontSize: '10.5px', fontWeight: 800, borderRadius: '999px', padding: '3px 6px',
                      border: `1px solid ${GENRE_COLORS[c.genre]}`, color: GENRE_COLORS[c.genre], background: 'transparent',
                      maxWidth: '110px',
                    }}
                  >
                    {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <button style={primaryBtn} disabled={selected.size === 0} onClick={save}>
              Add {selected.size} class{selected.size === 1 ? '' : 'es'} to my progress
            </button>
          </>
        )}

        {step === 'done' && result && (
          <>
            <p style={{ fontWeight: 800, fontSize: '14px', margin: '12px 0 6px' }}>
              ✨ {result.added} class{result.added === 1 ? '' : 'es'} added
            </p>
            {result.skipped > 0 && (
              <p style={{ color: 'var(--muted)', fontWeight: 700, fontSize: '12px' }}>
                {result.skipped} were already in your log.
              </p>
            )}
            <button style={{ ...primaryBtn, marginTop: '16px' }} onClick={onSaved}>See my progress</button>
          </>
        )}

        {step === 'error' && (
          <>
            <p style={{ color: '#d6336c', fontWeight: 700, fontSize: '12.5px', margin: '12px 0 16px' }}>{error}</p>
            <button style={btn} onClick={() => setStep('choose')}>Try again</button>
          </>
        )}
      </div>
    </div>
  )
}
