// Colours, fonts and the dance-floor background from the
// "Dancetify burgundy redesign" canvas. Used by the email Wrapped page and card.

import type { CSSProperties } from 'react'

export const BURGUNDY = {
  cream: '#FFFAEC',
  gold: '#F8E3A4',
  ink: '#4A0B18',           // text on gold
  deep: '#3B0A16',
  line: 'rgba(255, 250, 236, .3)',
  display: "var(--font-unbounded), Unbounded, 'Arial Black', sans-serif",
  body: "var(--font-nunito), Nunito, 'Trebuchet MS', sans-serif",
  logo: '/brand/dancetify-logo.png',

  /** The speckled burgundy floor: texture tiled over a diagonal gradient. */
  floor(tile = 360, angle = 168): CSSProperties {
    const stops = FLOOR_STOPS.map(([at, c]) => `${c} ${at * 100}%`).join(', ')
    return {
      backgroundColor: '#541020',
      backgroundImage: `url(${FLOOR_TEXTURE}), linear-gradient(${angle}deg, ${stops})`,
      backgroundSize: `${tile}px ${tile}px, 100% 100%`,
    }
  },
}

const FLOOR_TEXTURE = '/brand/floor-texture.webp'
const FLOOR_STOPS: [number, string][] = [[0, '#3B0A16'], [0.5, '#541020'], [1, '#74192B']]

/** Loads the texture tile, ready to draw onto a canvas. */
export async function loadFloorTexture(): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = FLOOR_TEXTURE
  await img.decode()
  return img
}

/**
 * Paints the same floor as BURGUNDY.floor(tile, angle) onto a canvas.
 * Used for the downloaded card: phone browsers (Safari especially) often drop
 * large CSS background images when html-to-image turns a page into a picture.
 */
export function paintFloor(ctx: CanvasRenderingContext2D, w: number, h: number, texture: HTMLImageElement, tile = 360, angle = 168) {
  // A CSS linear-gradient at `angle` runs through the centre, long enough to reach the corners
  const rad = (angle * Math.PI) / 180
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad)
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
  const g = ctx.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half)
  for (const [at, c] of FLOOR_STOPS) g.addColorStop(at, c)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  const pattern = ctx.createPattern(texture, 'repeat')
  if (!pattern) return
  pattern.setTransform(new DOMMatrix().scaleSelf(tile / texture.naturalWidth, tile / texture.naturalHeight))
  ctx.fillStyle = pattern
  ctx.fillRect(0, 0, w, h)
}
