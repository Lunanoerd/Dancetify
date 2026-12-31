'use client'

// The blur-to-sharp reveal used on the email Wrapped report: things start
// blurred, wait a moment, then come into focus. Numbers count up as they do.

import { useEffect, useState, type CSSProperties } from 'react'

export const REVEAL_WAIT = 1300 // ms the report stays blurred before the first reveal
export const NUMBER_TIME = 1500 // ms for a number to count up and sharpen
export const ITEM_TIME = 900    // ms for a genre or instructor to sharpen

/** The soft gold halo around the big numbers, on the page and on the card. */
export const HALO = '0 0 14px rgba(248, 227, 164, .5), 0 0 36px rgba(248, 227, 164, .28)'
export const HALO_CARD = '0 0 34px rgba(248, 227, 164, .55), 0 0 90px rgba(248, 227, 164, .32)'

export const REVEAL_CSS = `
@keyframes ew-reveal-number {
  0% { filter: blur(14px); opacity: .35; transform: scale(.86); }
  55% { opacity: 1; }
  100% { filter: blur(0); opacity: 1; transform: scale(1); }
}
@keyframes ew-reveal-item {
  0% { filter: blur(10px); opacity: .3; transform: translateY(6px); }
  100% { filter: blur(0); opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .ew-reveal { animation: none !important; }
}`

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Animation style: blurred until `delay` ms, then sharpens over `time` ms. */
export function revealStyle(kind: 'number' | 'item', delay: number): CSSProperties {
  const time = kind === 'number' ? NUMBER_TIME : ITEM_TIME
  return { animation: `ew-reveal-${kind} ${time}ms cubic-bezier(.2, .7, .2, 1) ${delay}ms both` }
}

/** Counts from 0 up to n, easing out, starting after delay ms. */
export function useCountUp(n: number, delay: number): number {
  const [value, setValue] = useState(() => (reducedMotion() ? n : 0))
  useEffect(() => {
    if (reducedMotion()) { setValue(n); return }
    let frame = 0
    const start = performance.now() + delay
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / NUMBER_TIME))
      setValue(Math.round(n * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [n, delay])
  return value
}
