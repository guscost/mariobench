/**
 * PPU palette RAM resolution.
 *
 * Each `*PaletteData` table in src/constants/palettes.ts is the raw PPU-write byte
 * stream: a 3-byte header ($3F hi-addr, $00 lo-addr, $20 write-length) followed by
 * 32 data bytes ($3F00-$3F1F): 4 background palettes then 4 sprite palettes, 4 colors
 * each. Per docs/FACTS.md, palette entry 0 ($3F00) is the shared backdrop color for
 * ALL 8 palettes on real hardware, and SMB overwrites it at runtime via SetBGColor
 * rather than relying on the raw table value — so callers must supply the actual
 * backdrop color explicitly instead of trusting data[3].
 */
import { nesPalette } from './constants/nesPalette'

const HEADER_LEN = 3
const PALETTES_PER_GROUP = 4
const COLORS_PER_PALETTE = 4

export interface ResolvedPalettes {
  bg: number[][]
  sprite: number[][]
}

export function resolvePalettes(data: Uint8Array, backdropColor: number): ResolvedPalettes {
  const bg: number[][] = []
  const sprite: number[][] = []

  for (let p = 0; p < PALETTES_PER_GROUP; p++) {
    const off = HEADER_LEN + p * COLORS_PER_PALETTE
    bg.push([backdropColor, data[off + 1], data[off + 2], data[off + 3]])
  }
  for (let p = 0; p < PALETTES_PER_GROUP; p++) {
    const off = HEADER_LEN + PALETTES_PER_GROUP * COLORS_PER_PALETTE + p * COLORS_PER_PALETTE
    sprite.push([backdropColor, data[off + 1], data[off + 2], data[off + 3]])
  }

  return { bg, sprite }
}

/** Converts an NES palette index (0-63) into an [r, g, b] triple. */
export function paletteColorToRGB(colorIndex: number): [number, number, number] {
  const hex = nesPalette[colorIndex]
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return [r, g, b]
}
