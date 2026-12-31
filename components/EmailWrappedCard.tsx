'use client'

// The shareable email Wrapped card: 1080×1920 (story size), from the
// "Dancetify burgundy redesign" canvas. Filled only from the email report.

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { toPng } from 'html-to-image'
import { GENRE_SHORT, type EmailReport, type Ranked } from '@/lib/email-import/report'
import { BURGUNDY as B, loadFloorTexture, paintFloor } from './burgundy'

const W = 1080
const H = 1920
const INNER = W - 72 * 2   // card width inside its padding
const COUNT_W = 250        // room kept for "19 classes"
const TILE = 720           // texture tile size on the card
const ANGLE = 164          // gradient angle on the card

/** Shrinks a line of Unbounded text so it fits beside its count on one line. */
function fit(text: string, size: number): number {
  // Unbounded runs about 0.78em per character at this tracking
  return Math.max(30, Math.min(size, Math.floor((INNER - COUNT_W) / (text.length * 0.78))))
}

const plural = (n: number) => `${n} class${n === 1 ? '' : 'es'}`

function RankList({ title, items, sizes, label }: { title: string; items: Ranked[]; sizes: number[]; label?: (s: string) => string }) {
  if (items.length === 0) return null
  return (
    <section style={{ paddingTop: 34, borderTop: `2px solid ${B.line}` }}>
      <h2 style={{ margin: 0, fontWeight: 700, fontSize: 42, lineHeight: 1, color: B.gold }}>{title}</h2>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {items.map((it, i) => {
          const name = label ? label(it.name) : it.name
          return (
            <li key={it.name} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 24, paddingTop: i === 0 ? 22 : 14 }}>
              <span style={{ fontFamily: B.display, fontSize: fit(name, sizes[i]), fontWeight: 600, lineHeight: 1.1, letterSpacing: '-.03em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {name}
              </span>
              <span style={{ flex: 'none', fontWeight: 700, fontSize: 38, lineHeight: 1.1 }}>{plural(it.count)}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// The two big numbers start blurred when the card opens, then come into focus
// while counting up. They keep a soft gold halo.
const REVEAL_START = 450   // ms after the card opens
const REVEAL_TIME = 1400   // ms for each number
const REVEAL_GAP = 250     // ms between the two numbers
export const REVEAL_DONE = REVEAL_START + REVEAL_GAP + REVEAL_TIME + 100
const HALO = '0 0 34px rgba(248, 227, 164, .55), 0 0 90px rgba(248, 227, 164, .32)'
const REVEAL_CSS = `@keyframes ew-reveal {
  0% { filter: blur(26px); opacity: .35; transform: scale(.86); }
  55% { opacity: 1; }
  100% { filter: blur(0); opacity: 1; transform: scale(1); }
}`

/** Counts from 0 up to n, easing out, starting after delay ms. */
function useCountUp(n: number, run: boolean, delay: number): number {
  const [value, setValue] = useState(run ? 0 : n)
  useEffect(() => {
    if (!run) { setValue(n); return }
    let frame = 0
    const start = performance.now() + delay
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / REVEAL_TIME))
      setValue(Math.round(n * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [n, run, delay])
  return value
}

function StatNumber({ n, revealed, delay }: { n: number; revealed: boolean; delay: number }) {
  const shown = useCountUp(n, !revealed, delay)
  return (
    <dd
      style={{
        margin: '0 0 0 -10px', fontFamily: B.display, fontSize: n >= 1000 ? 170 : 236, fontWeight: 600,
        lineHeight: 0.76, letterSpacing: '-.05em', color: B.gold, textShadow: HALO, transformOrigin: '20% 70%',
        animation: revealed ? 'none' : `ew-reveal ${REVEAL_TIME}ms cubic-bezier(.2, .7, .2, 1) ${delay}ms both`,
      }}
    >
      {revealed ? n : shown}
    </dd>
  )
}

function Card({ report, year, revealed }: { report: EmailReport; year: string; revealed: boolean }) {
  const stat = (n: number, delay: number) => <StatNumber n={n} revealed={revealed} delay={delay} />
  return (
    <main
      style={{
        width: W, height: H, boxSizing: 'border-box', padding: '120px 72px 104px', overflow: 'hidden',
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        fontFamily: B.body, fontWeight: 600, fontSize: 40, lineHeight: 1.2, color: B.cream,
      }}
    >
      {!revealed && <style>{REVEAL_CSS}</style>}
      <h1 style={{ margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={B.logo} alt="Dancetify" style={{ alignSelf: 'flex-start', display: 'block', width: 560, height: 'auto', aspectRatio: '1549 / 186' }} />
        <span style={{ fontFamily: B.display, fontSize: 151, fontWeight: 600, lineHeight: 0.86, letterSpacing: '-.035em' }}>WRAPPED</span>
        <Divider size={40} thickness={2} />
        <span style={{ fontWeight: 700, fontSize: 46, letterSpacing: '.5em', textIndent: '.5em', lineHeight: 1 }}>{year}</span>
      </h1>

      <dl style={{ margin: 0, display: 'flex', gap: 48 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', gap: 26 }}>
          <dt style={{ fontWeight: 700, fontSize: 42, lineHeight: 1.15, height: 97 }}>Total classes</dt>
          {stat(report.total, REVEAL_START)}
        </div>
        <div aria-hidden="true" style={{ width: 2, background: B.line }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', gap: 26 }}>
          <dt style={{ fontWeight: 700, fontSize: 42, lineHeight: 1.15, height: 97 }}>Hours on<br />the dance floor</dt>
          {stat(Math.round(report.totalHours), REVEAL_START + REVEAL_GAP)}
        </div>
      </dl>

      <RankList title="Top 3 genres" items={report.topGenres} sizes={[104, 76, 56]} label={g => GENRE_SHORT[g] ?? g} />
      <RankList title="Top 3 instructors" items={report.topInstructors} sizes={[56, 48, 40]} />

      <p style={{ margin: 0, alignSelf: 'center', padding: '22px 48px 24px', border: `2px solid ${B.cream}`, borderRadius: 50, fontWeight: 700, fontSize: 40, lineHeight: 1.1 }}>
        Make yours at dancetify.com/wrapped
      </p>
    </main>
  )
}

/** The line–sparkle–line divider used under headings. */
export function Divider({ size, thickness = 1 }: { size: number; thickness?: number }) {
  const rule = { flex: 1, height: thickness, background: B.cream, opacity: 0.7 }
  return (
    <span aria-hidden="true" style={{ alignSelf: 'stretch', display: 'flex', alignItems: 'center', gap: size * 0.75 }}>
      <span style={rule} />
      <Sparkle size={size} />
      <span style={rule} />
    </span>
  )
}

export function Sparkle({ size, color = B.gold }: { size: number; color?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={color} style={{ flex: 'none' }}>
      <path d="M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z" />
    </svg>
  )
}

/** Full-screen view of the card, scaled to the screen, with Download and Share. */
export function EmailWrappedCard({ report, year, onClose }: { report: EmailReport; year: string; onClose: () => void }) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.3)
  const [busy, setBusy] = useState(false)
  const [canShare, setCanShare] = useState(false)
  // Skip the reveal for people who turn animations off
  const [revealed, setRevealed] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    if (revealed) return
    const t = setTimeout(() => setRevealed(true), REVEAL_DONE)
    return () => clearTimeout(t)
  }, [revealed])

  useEffect(() => {
    const resize = () => setScale(Math.min((window.innerHeight - 150) / H, (window.innerWidth - 32) / W))
    resize()
    window.addEventListener('resize', resize)
    const probe = new File([''], 'x.png', { type: 'image/png' })
    setCanShare(typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] }))
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('keydown', onKey) }
  }, [onClose])

  async function render(): Promise<string | null> {
    // Saved mid-reveal: show the finished numbers first, so the picture isn't blurred
    if (!revealed) {
      flushSync(() => setRevealed(true))
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    }
    if (!cardRef.current) return null
    // Exported at its real size, 1080×1920, whatever size it shows on screen.
    // The floor is painted straight onto a canvas and only the text and logo go
    // through html-to-image, because phones drop the big texture background.
    const [texture, content] = await Promise.all([
      loadFloorTexture(),
      toPng(cardRef.current, { width: W, height: H, pixelRatio: 1, style: { background: 'none' } }),
    ])
    const layer = new Image()
    layer.src = content
    await layer.decode()
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) return content
    paintFloor(ctx, W, H, texture, TILE, ANGLE)
    ctx.drawImage(layer, 0, 0, W, H)
    return canvas.toDataURL('image/png')
  }

  async function download() {
    setBusy(true)
    try {
      const url = await render()
      if (!url) return
      const a = document.createElement('a')
      a.download = `dancetify-wrapped-${year}.png`
      a.href = url
      a.click()
    } catch (e) {
      console.error('Could not make the image', e)
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    setBusy(true)
    try {
      const url = await render()
      if (!url) return
      const blob = await (await fetch(url)).blob()
      const file = new File([blob], `dancetify-wrapped-${year}.png`, { type: 'image/png' })
      await navigator.share({ files: [file], title: 'My Dancetify Wrapped' })
    } catch {
      // Cancelled, or sharing isn't available: nothing to do
    } finally {
      setBusy(false)
    }
  }

  const pill: React.CSSProperties = {
    height: 52, padding: '0 26px', borderRadius: 26, fontFamily: B.display, fontWeight: 600, fontSize: 15,
    display: 'flex', alignItems: 'center', gap: 10, cursor: busy ? 'wait' : 'pointer',
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Your Dancetify Wrapped card"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(22, 2, 7, .82)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 16 }}
    >
      <div onClick={e => e.stopPropagation()} style={{ width: W * scale, height: H * scale, flex: 'none', borderRadius: 18, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.45)' }}>
        <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <div ref={cardRef} style={{ width: W, height: H, ...B.floor(TILE, ANGLE) }}><Card report={report} year={year} revealed={revealed} /></div>
        </div>
      </div>
      <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        {canShare && (
          <button type="button" onClick={share} disabled={busy} style={{ ...pill, border: 0, background: B.gold, color: B.ink }}>Share</button>
        )}
        <button type="button" onClick={download} disabled={busy} style={{ ...pill, border: 0, background: canShare ? 'transparent' : B.gold, color: canShare ? B.cream : B.ink, boxShadow: canShare ? `inset 0 0 0 1px ${B.cream}` : 'none' }}>
          {busy ? 'Making image…' : 'Download image'}
        </button>
        <button type="button" onClick={onClose} style={{ ...pill, border: 0, background: 'transparent', color: B.cream, boxShadow: `inset 0 0 0 1px ${B.cream}` }}>Close</button>
      </div>
    </div>
  )
}
