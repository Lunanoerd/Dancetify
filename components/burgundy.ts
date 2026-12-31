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
  logo: '/wrapped/dancetify-logo.png',
  texture: '/wrapped/floor-texture.webp',

  /** The speckled burgundy floor: texture tiled over a diagonal gradient. */
  floor(tile = 360, angle = 168): CSSProperties {
    return {
      backgroundColor: '#541020',
      backgroundImage: `url(/wrapped/floor-texture.webp), linear-gradient(${angle}deg, #3B0A16 0%, #541020 50%, #74192B 100%)`,
      backgroundSize: `${tile}px ${tile}px, 100% 100%`,
    }
  },
}
